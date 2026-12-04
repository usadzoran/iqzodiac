import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const origins = new Set(["https://usadzoran.github.io", "http://localhost:3000", "http://127.0.0.1:3000"]);
const headers = (origin: string | null) => ({ "Access-Control-Allow-Origin": origin && origins.has(origin) ? origin : "https://usadzoran.github.io", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store, private", "Content-Type": "application/json; charset=utf-8" });
const reply = (status: number, data: unknown, origin: string | null) => new Response(JSON.stringify(data), { status, headers: headers(origin) });
const text = (v: unknown, max: number) => typeof v === "string" ? v.trim().slice(0, max) : "";
const privateV4 = (ip: string) => {
  const [a, b] = ip.split(".").map(Number);
  return !Number.isInteger(a) || !Number.isInteger(b) || a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19));
};
const privateIp = (ip: string) => {
  const value = ip.toLowerCase();
  if (value.includes(".")) return privateV4(value.replace(/^::ffff:/, ""));
  return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80:") || value.startsWith("ff");
};
const safeUrl = async (raw: string) => {
  const u = new URL(raw);
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "metadata.google.internal" || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.startsWith("[")) throw new Error("unsafe_url");
  if (/^\d+(?:\.\d+){3}$/.test(h)) { if (privateIp(h)) throw new Error("unsafe_url"); }
  else {
    const records = await Promise.allSettled([Deno.resolveDns(h, "A"), Deno.resolveDns(h, "AAAA")]);
    const addresses = records.flatMap(r => r.status === "fulfilled" ? r.value : []);
    if (!addresses.length || addresses.some(privateIp)) throw new Error("unsafe_url");
  }
  return u;
};
const getText = (html: string, re: RegExp) => html.match(re)?.[1]?.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim() || "";
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);
  if (origin && !origins.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!url || !anon || !key || !token) return reply(401, { error: "unauthorized" }, origin);
  const auth = createClient(url, anon, { auth: { persistSession: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(token);
  if (authError || !userData.user) return reply(401, { error: "unauthorized" }, origin);
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: owner, error: ownerError } = await db.from("salon_owner_roles").select("user_id").eq("user_id", userData.user.id).eq("role", "owner").maybeSingle();
  if (ownerError) return reply(503, { error: "owner_authorization_unavailable" }, origin);
  const { data: moderator, error: moderatorError } = await db.from("admin_panel_moderators").select("user_id").eq("user_id", userData.user.id).eq("is_active", true).maybeSingle();
  if (moderatorError && moderatorError.code !== "PGRST205") return reply(503, { error: "moderator_authorization_unavailable" }, origin);
  if (!owner && !moderator) return reply(403, { error: "owner_required" }, origin);
  const { data: scope } = moderator ? await db.from("admin_panel_moderator_scopes").select("can_view,can_edit,can_create,can_moderate,can_reports").eq("user_id", userData.user.id).eq("section_key", "news").maybeSingle() : { data: null };
  const can = (permission: string) => Boolean(owner) || Boolean(scope && (permission === "view" ? scope.can_view || scope.can_edit || scope.can_create || scope.can_moderate || scope.can_reports : scope[`can_${permission}`]));
  const denied = (permission: string) => can(permission) ? null : reply(403, { error: "admin_scope_required", section: "news", permission }, origin);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "invalid_json" }, origin); }
  try {
    if (b.action === "list") {
      const block = denied("view"); if (block) return block;
      const [{ data: articles, error }, { data: categories, error: ce }] = await Promise.all([
        db.from("news_articles").select("id,category_id,title,summary,body,source_type,source_url,source_name,image_url,is_published,published_at,view_count,created_at").order("created_at", { ascending: false }).limit(1000),
        db.from("news_categories").select("id,slug,name_en,name_ar,is_active,sort_order").order("sort_order").limit(100),
      ]);
      if (error || ce) return reply(502, { error: "news_list_unavailable" }, origin);
      return reply(200, { ok: true, articles: articles || [], categories: categories || [] }, origin);
    }
    if (b.action === "save_article") {
      const block = denied(b.id ? "edit" : "create"); if (block) return block;
      const row = { category_id: text(b.category_id, 36) || null, title: text(b.title, 240), summary: text(b.summary, 1200), body: text(b.body, 30000), source_type: ["api", "url", "text"].includes(String(b.source_type)) ? b.source_type : "text", source_url: text(b.source_url, 2000) || null, source_name: text(b.source_name, 120), image_url: text(b.image_url, 2000) || null, is_published: b.is_published === true, published_at: b.is_published === true ? (text(b.published_at, 40) || new Date().toISOString()) : null, updated_at: new Date().toISOString() };
      if (!row.title) return reply(400, { error: "title_required" }, origin);
      if (row.source_url) await safeUrl(row.source_url);
      if (row.image_url) await safeUrl(row.image_url);
      if (b.id) {
        const { data, error } = await db.from("news_articles").update(row).eq("id", text(b.id, 36)).select("id").maybeSingle();
        if (error || !data) return reply(502, { error: "news_save_failed" }, origin);
      } else {
        const { error } = await db.from("news_articles").insert({ ...row, author_id: userData.user.id });
        if (error) return reply(502, { error: "news_save_failed" }, origin);
      }
      return reply(200, { ok: true }, origin);
    }
    if (b.action === "delete_article") {
      const block = denied("moderate"); if (block) return block;
      const { error } = await db.from("news_articles").delete().eq("id", text(b.id, 36));
      if (error) return reply(502, { error: "news_delete_failed" }, origin);
      return reply(200, { ok: true }, origin);
    }
    if (b.action === "save_category") {
      const block = denied(b.id ? "edit" : "create"); if (block) return block;
      const en = text(b.name_en, 80), ar = text(b.name_ar, 80), order = Math.max(0, Math.min(10000, Math.trunc(Number(b.sort_order) || 0)));
      if (!en || !ar) return reply(400, { error: "category_name_required" }, origin);
      if (b.id) {
        const { error } = await db.from("news_categories").update({ name_en: en, name_ar: ar, sort_order: order, is_active: b.is_active !== false, updated_at: new Date().toISOString() }).eq("id", text(b.id, 36));
        if (error) return reply(502, { error: "category_save_failed" }, origin);
      } else {
        const slug = `${en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "category")}-${crypto.randomUUID().slice(0, 8)}`;
        const { error } = await db.from("news_categories").insert({ slug, name_en: en, name_ar: ar, sort_order: order, created_by: userData.user.id });
        if (error) return reply(502, { error: "category_save_failed" }, origin);
      }
      return reply(200, { ok: true }, origin);
    }
    if (b.action === "import") {
      const block = denied("create"); if (block) return block;
      let current = await safeUrl(text(b.url, 2000)), response: Response | null = null;
      const timeout = AbortSignal.timeout(12000);
      for (let i = 0; i <= 3; i++) {
        response = await fetch(current, { redirect: "manual", signal: timeout, headers: { "User-Agent": "IQZodiacNews/1.0", Accept: "application/json,text/html,application/rss+xml,application/atom+xml" } });
        if (![301,302,303,307,308].includes(response.status)) break;
        const location = response.headers.get("location");
        if (!location || i === 3) throw new Error("redirect_limit");
        current = await safeUrl(new URL(location, current).toString());
      }
      if (!response?.ok) throw new Error("source_unavailable");
      if (Number(response.headers.get("content-length") || 0) > 1_500_000) throw new Error("source_too_large");
      const reader = response.body?.getReader(); if (!reader) throw new Error("empty_source");
      let raw = "", size = 0; const decoder = new TextDecoder();
      while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 1_500_000) { await reader.cancel(); throw new Error("source_too_large"); } raw += decoder.decode(part.value, { stream: true }); }
      let result = { title: "", summary: "", body: "", image_url: "", source_name: current.hostname };
      if ((response.headers.get("content-type") || "").includes("json") || b.mode === "api") {
        const json = JSON.parse(raw); const item = Array.isArray(json) ? json[0] : (json.articles?.[0] || json.items?.[0] || json.data?.[0] || json.article || json);
        const field = (name: string, fallback: string) => text(item?.[text(b[`${name}_field`], 80) || fallback], name === "body" ? 30000 : 1200);
        result.title = field("title", "title"); result.summary = field("summary", "description"); result.body = field("body", "content");
        result.image_url = field("image", "image") || field("image", "url"); result.source_name = current.hostname;
      } else {
        result.title = getText(raw, /<title[^>]*>([\s\S]*?)<\/title>/i) || getText(raw, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
        result.summary = getText(raw, /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)/i);
        result.image_url = getText(raw, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
        const articleHtml = raw.replace(/<(script|style|svg|iframe|noscript|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?\s*>|<\/(?:p|div|article|h[1-6]|li)>/gi, "\n").replace(/<[^>]+>/g, " ");
        result.body = articleHtml.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").trim().slice(0, 30000);
      }
      return reply(200, { ok: true, item: { ...result, source_url: current.toString(), source_type: b.mode === "api" ? "api" : "url" } }, origin);
    }
    return reply(400, { error: "unknown_action" }, origin);
  } catch (e) {
    const code = e instanceof Error ? e.message : "news_operation_failed";
    return reply(code === "unsafe_url" ? 400 : 502, { error: code }, origin);
  }
});
