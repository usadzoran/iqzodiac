import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const origins = new Set(["https://usadzoran.github.io", "http://localhost:3000", "http://127.0.0.1:3000"]);
const headers = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && origins.has(origin) ? origin : "https://usadzoran.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store, private",
  "Content-Type": "application/json; charset=utf-8",
});
const reply = (status: number, data: unknown, origin: string | null) => new Response(JSON.stringify(data), { status, headers: headers(origin) });
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sections = new Set(["reels", "videos", "news"]);
const reasons = new Set(["spam", "harassment", "copyright", "misinformation", "unsafe", "other"]);
const statuses = new Set(["open", "reviewing", "resolved", "dismissed"]);

type Section = "reels" | "videos" | "news";
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);
  if (origin && !origins.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!url || !anon || !serviceKey || !token) return reply(401, { error: "unauthorized" }, origin);

  const auth = createClient(url, anon, { auth: { persistSession: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(token);
  if (authError || !userData.user) return reply(401, { error: "unauthorized" }, origin);
  const userId = userData.user.id;
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply(400, { error: "invalid_json" }, origin);
    body = parsed as Record<string, unknown>;
  } catch { return reply(400, { error: "invalid_json" }, origin); }

  const action = text(body.action, 20);
  const sectionKey = text(body.section_key, 16);
  if (!sections.has(sectionKey)) return reply(400, { error: "invalid_section" }, origin);
  const section = sectionKey as Section;
  try {
    if (action === "submit") {
      const contentId = text(body.content_id, 36);
      const reason = text(body.reason, 24);
      const details = text(body.details, 1200);
      if (!uuid.test(contentId)) return reply(400, { error: "invalid_content_id" }, origin);
      if (!reasons.has(reason)) return reply(400, { error: "invalid_reason" }, origin);
      if (details.length < 3 && reason === "other") return reply(400, { error: "details_required" }, origin);

      let content: Record<string, unknown> | null = null;
      if (section === "reels") {
        const result = await db.from("reels").select("id,author_id").eq("id", contentId).eq("status", "published").maybeSingle();
        if (result.error) throw result.error;
        content = result.data as Record<string, unknown> | null;
      } else if (section === "videos") {
        const result = await db.from("videos").select("id,author_id").eq("id", contentId).eq("status", "published").maybeSingle();
        if (result.error) throw result.error;
        content = result.data as Record<string, unknown> | null;
      } else {
        const result = await db.from("news_articles").select("id,author_id").eq("id", contentId).eq("is_published", true).lte("published_at", new Date().toISOString()).maybeSingle();
        if (result.error) throw result.error;
        content = result.data as Record<string, unknown> | null;
      }
      if (!content) return reply(404, { error: "content_not_found" }, origin);
      if (content.author_id === userId) return reply(403, { error: "cannot_report_own_content" }, origin);

      const { error } = await db.from("admin_panel_section_reports").insert({
        section_key: section,
        content_id: contentId,
        reporter_id: userId,
        reason,
        details,
      });
      if (error?.code === "23505") return reply(409, { error: "report_already_submitted" }, origin);
      if (error) throw error;
      return reply(200, { ok: true }, origin);
    }

    if (action !== "list" && action !== "update_status") return reply(400, { error: "unknown_action" }, origin);
    const [{ data: owner, error: ownerError }, { data: moderator, error: moderatorError }] = await Promise.all([
      db.from("salon_owner_roles").select("user_id").eq("user_id", userId).eq("role", "owner").maybeSingle(),
      db.from("admin_panel_moderators").select("user_id").eq("user_id", userId).eq("is_active", true).maybeSingle(),
    ]);
    if (ownerError) return reply(503, { error: "owner_authorization_unavailable" }, origin);
    if (moderatorError) return reply(503, { error: "moderator_authorization_unavailable" }, origin);
    if (!owner && !moderator) return reply(403, { error: "moderator_required" }, origin);
    let allowed = Boolean(owner);
    if (moderator && !owner) {
      const { data: scope, error: scopeError } = await db.from("admin_panel_moderator_scopes").select("can_reports").eq("user_id", userId).eq("section_key", section).maybeSingle();
      if (scopeError) return reply(503, { error: "scope_authorization_unavailable" }, origin);
      allowed = scope?.can_reports === true;
    }
    if (!allowed) return reply(403, { error: "admin_scope_required", section, permission: "reports" }, origin);

    if (action === "update_status") {
      const reportId = text(body.report_id, 36);
      const status = text(body.status, 16);
      if (!uuid.test(reportId)) return reply(400, { error: "invalid_report_id" }, origin);
      if (!statuses.has(status)) return reply(400, { error: "invalid_status" }, origin);
      const now = new Date().toISOString();
      const { data, error } = await db.from("admin_panel_section_reports")
        .update({ status, handled_by: userId, handled_at: now, updated_at: now })
        .eq("id", reportId).eq("section_key", section)
        .select("id,status,updated_at").maybeSingle();
      if (error) throw error;
      if (!data) return reply(404, { error: "report_not_found" }, origin);
      return reply(200, { ok: true, report: data }, origin);
    }

    const { data: reports, error: listError } = await db.from("admin_panel_section_reports")
      .select("id,section_key,content_id,reporter_id,reason,details,status,created_at,updated_at,handled_at")
      .eq("section_key", section).order("created_at", { ascending: false }).limit(100);
    if (listError) throw listError;
    const rows = reports || [];
    const ids = [...new Set(rows.map((item) => item.content_id))];
    const reporterIds = [...new Set(rows.map((item) => item.reporter_id))];
    const [contentResult, profilesResult] = await Promise.all([
      ids.length ? db.from(section === "reels" ? "reels" : section === "videos" ? "videos" : "news_articles")
        .select(section === "reels" ? "id,caption" : "id,title").in("id", ids) : Promise.resolve({ data: [], error: null }),
      reporterIds.length ? db.from("profiles").select("user_id,display_name,handle").in("user_id", reporterIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (contentResult.error || profilesResult.error) throw contentResult.error || profilesResult.error;
    const contentMap = new Map((contentResult.data || []).map((item: Record<string, unknown>) => [String(item.id), String(item.title || item.caption || "") ]));
    const profileMap = new Map((profilesResult.data || []).map((item: Record<string, unknown>) => [String(item.user_id), String(item.display_name || item.handle || "مستخدم") ]));
    const result = rows.map((item) => ({
      id: item.id,
      section_key: item.section_key,
      content_id: item.content_id,
      content_title: contentMap.get(item.content_id) || "محتوى محذوف أو غير متاح",
      reporter_name: profileMap.get(item.reporter_id) || "مستخدم",
      reason: item.reason,
      details: item.details,
      status: item.status,
      created_at: item.created_at,
      updated_at: item.updated_at,
      handled_at: item.handled_at,
    }));
    return reply(200, { ok: true, reports: result }, origin);
  } catch (error) {
    console.error("moderator_reports_operation_failed", error instanceof Error ? error.message : "unknown");
    return reply(502, { error: "moderator_reports_operation_failed" }, origin);
  }
});
