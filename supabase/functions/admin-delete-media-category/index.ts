import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const defaultOrigins = ["https://usadzoran.github.io", "http://localhost:3000", "http://127.0.0.1:3000"];
const configuredOrigins = (Deno.env.get("IQZODIAC_ALLOWED_ORIGINS") || "").split(",").map((value) => value.trim()).filter(Boolean);
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : defaultOrigins);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const headers = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://usadzoran.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store, private",
  "Content-Type": "application/json; charset=utf-8",
});
const reply = (status: number, payload: unknown, origin: string | null) =>
  new Response(JSON.stringify(payload), { status, headers: headers(origin) });
const cleanText = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);
  if (origin && !allowedOrigins.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);
  if (Number(request.headers.get("content-length") || 0) > 16_384) return reply(413, { error: "request_too_large" }, origin);

  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !url || !anonKey || !serviceKey) return reply(401, { error: "unauthorized" }, origin);

  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "unauthorized" }, origin);
  const actorId = authData.user.id;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: owner, error: ownerError } = await admin.from("salon_owner_roles")
    .select("user_id").eq("user_id", actorId).eq("role", "owner").maybeSingle();
  if (ownerError) return reply(503, { error: "owner_authorization_unavailable" }, origin);
  const { data: moderator, error: moderatorError } = await admin.from("admin_panel_moderators")
    .select("user_id").eq("user_id", actorId).eq("is_active", true).maybeSingle();
  if (moderatorError && moderatorError.code !== "PGRST205") return reply(503, { error: "moderator_authorization_unavailable" }, origin);
  if (!owner && !moderator) return reply(403, { error: "owner_required" }, origin);

  let body: Record<string, unknown>;
  try {
    const value = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_json");
    body = value as Record<string, unknown>;
  } catch {
    return reply(400, { error: "invalid_json" }, origin);
  }

  const mediaType = cleanText(body.media_type, 16);
  if (mediaType !== "reel" && mediaType !== "video") return reply(400, { error: "invalid_media_type" }, origin);
  if (!owner) {
    const sectionKey = mediaType === "reel" ? "reels" : "videos";
    const { data: scope, error: scopeError } = await admin.from("admin_panel_moderator_scopes")
      .select("can_edit").eq("user_id", actorId).eq("section_key", sectionKey).maybeSingle();
    if (scopeError) return reply(503, { error: "moderator_scope_unavailable" }, origin);
    if (scope?.can_edit !== true) return reply(403, { error: "admin_scope_required", section: sectionKey, permission: "edit" }, origin);
  }

  const categoryId = cleanText(body.category_id, 36);
  if (!uuid.test(categoryId)) return reply(400, { error: "invalid_category" }, origin);
  const table = mediaType === "reel" ? "reel_categories" : "video_categories";
  const { data, error } = await admin.from(table).delete().eq("id", categoryId).select("id").maybeSingle();
  if (error) return reply(502, { error: "category_delete_failed" }, origin);
  if (!data) return reply(404, { error: "category_not_found" }, origin);
  return reply(200, { ok: true, deleted: true }, origin);
});
