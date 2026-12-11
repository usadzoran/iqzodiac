import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const defaultOrigins = ["https://usadzoran.github.io", "http://localhost:3000", "http://127.0.0.1:3000"];
const configuredOrigins = (Deno.env.get("IQZODIAC_ALLOWED_ORIGINS") || "").split(",").map((value) => value.trim()).filter(Boolean);
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : defaultOrigins);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const profileColumns = "user_id,first_name,last_name,age,phone,display_name,handle,privacy,created_at,updated_at,country,city,preferred_language,birth_country,birth_city,residence_country,residence_city";

function headers(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "https://usadzoran.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store, private",
    "Pragma": "no-cache",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  };
}
function reply(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}
function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);
  if (origin && !allowedOrigins.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16_384) return reply(413, { error: "request_too_large" }, origin);

  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !supabaseUrl || !anonKey || !serviceKey) return reply(401, { error: "unauthorized" }, origin);

  const auth = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "unauthorized" }, origin);
  const actorId = authData.user.id;
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner, error: ownerError } = await admin.from("salon_owner_roles")
    .select("user_id").eq("user_id", actorId).eq("role", "owner").maybeSingle();
  if (ownerError) return reply(503, { error: "owner_authorization_unavailable" }, origin);
  const { data: moderator, error: moderatorError } = await admin.from("admin_panel_moderators")
    .select("user_id,is_active").eq("user_id", actorId).eq("is_active", true).maybeSingle();
  if (moderatorError && moderatorError.code !== "PGRST205") return reply(503, { error: "moderator_authorization_unavailable" }, origin);
  if (!owner && !moderator) return reply(403, { error: "owner_required" }, origin);
  const isOwner = Boolean(owner);
  const { data: actorScopes } = moderator
    ? await admin.from("admin_panel_moderator_scopes").select("section_key,can_view,can_edit,can_create,can_moderate,can_reports").eq("user_id", actorId).limit(20)
    : { data: [] };
  const can = (section: string, permission: string) => isOwner || Boolean((actorScopes || []).some((scope) => {
    if (scope.section_key !== section) return false;
    if (permission === "view") return scope.can_view || scope.can_edit || scope.can_create || scope.can_moderate || scope.can_reports;
    return scope[`can_${permission}`] === true;
  }));
  const requireOwner = () => isOwner ? null : reply(403, { error: "owner_required" }, origin);
  const requireScope = (section: string, permission: string) => can(section, permission) ? null : reply(403, { error: "admin_scope_required", section, permission }, origin);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch {
    return reply(400, { error: "invalid_json" }, origin);
  }
  const action = cleanText(body.action, 40);

  const isOwnerTarget = async (userId: string) => {
    const { data, error } = await admin.from("salon_owner_roles").select("user_id")
      .eq("user_id", userId).eq("role", "owner").maybeSingle();
    if (error) throw new Error("owner_lookup_failed");
    return Boolean(data);
  };
  const audit = async (actionCode: string, targetId: string | null, metadata: Record<string, unknown> = {}) => {
    const { error } = await admin.from("vip_admin_audit_log").insert({
      actor_user_id: actorId,
      action_code: actionCode,
      entity_type: "user_account",
      entity_id: targetId,
      metadata: { ...metadata, source: "admin_users_edge_function" },
    });
    if (error) console.error("admin_users_audit_write_failed", actionCode, error.code || "unknown");
  };

  try {
    const vipFeatureKeys = ["live_streaming", "coin_purchases", "gift_sending", "payouts", "paid_live_admissions"];
    if (action === "list_vip") {
      const denied = requireOwner(); if (denied) return denied;
      const { data: vipRows, error: listError } = await admin.rpc("iqzodiac_admin_list_vip_users");
      if (listError) {
        console.error("admin_vip_user_list_failed", listError.code || "unknown");
        return reply(502, { error: "vip_user_list_unavailable" }, origin);
      }
      const users = ((vipRows || []) as Array<Record<string, unknown>>)
        .filter((row) => uuid.test(String(row.user_id || "")))
        .map((row) => {
          const sections = (row.sections && typeof row.sections === "object" ? row.sections : {}) as Record<string, unknown>;
          return {
            id: String(row.user_id),
            email: String(row.email || ""),
            is_active: row.is_active === true,
            granted_at: row.granted_at || null,
            display_name: String(row.display_name || row.email || "مستخدم بلا اسم"),
            handle: String(row.handle || ""),
            sections: Object.fromEntries(vipFeatureKeys.map((feature) => [feature, sections[feature] !== false])),
          };
        });
      return reply(200, { ok: true, users }, origin);
    }

    if (action === "set_vip_access") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      const rawSections = body.sections;
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (userId === actorId || await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      if (!rawSections || typeof rawSections !== "object" || Array.isArray(rawSections)) return reply(400, { error: "invalid_vip_sections" }, origin);
      const requested = rawSections as Record<string, unknown>;
      if (Object.keys(requested).length !== vipFeatureKeys.length || Object.keys(requested).some((key) => !vipFeatureKeys.includes(key))) {
        return reply(400, { error: "invalid_vip_sections" }, origin);
      }
      const sections: Record<string, boolean> = {};
      for (const key of vipFeatureKeys) {
        if (typeof requested[key] !== "boolean") return reply(400, { error: "invalid_vip_sections" }, origin);
        sections[key] = requested[key] as boolean;
      }
      const { error } = await admin.rpc("iqzodiac_admin_set_vip_access", { p_actor_id: actorId, p_user_id: userId, p_sections: sections });
      if (error) {
        const message = String(error.message || "");
        if (message.includes("vip_user_not_found")) return reply(404, { error: "vip_user_not_found" }, origin);
        if (message.includes("owner_account_protected")) return reply(403, { error: "owner_account_protected" }, origin);
        console.error("admin_vip_access_update_failed", error.code || "unknown");
        return reply(502, { error: "vip_access_update_failed" }, origin);
      }
      return reply(200, { ok: true, user_id: userId }, origin);
    }

    if (action === "remove_vip") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (userId === actorId || await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      const { error } = await admin.rpc("iqzodiac_admin_remove_vip_user", { p_actor_id: actorId, p_user_id: userId });
      if (error) {
        const message = String(error.message || "");
        if (message.includes("vip_user_not_found")) return reply(404, { error: "vip_user_not_found" }, origin);
        if (message.includes("vip_role_not_found")) return reply(404, { error: "vip_role_not_found" }, origin);
        if (message.includes("owner_account_protected")) return reply(403, { error: "owner_account_protected" }, origin);
        console.error("admin_vip_role_removal_failed", error.code || "unknown");
        return reply(502, { error: "vip_role_removal_failed" }, origin);
      }
      return reply(200, { ok: true, user_id: userId, removed: true }, origin);
    }

    const movieSection = "movies";
    const movieBucket = "iqzodiac-movies";
    const movieId = cleanText(body.movie_id, 36);
    const movieUrl = (value: unknown, max = 2000) => {
      const valueText = cleanText(value, max);
      if (!valueText) return "";
      try { const parsed = new URL(valueText); if (!['http:', 'https:'].includes(parsed.protocol)) return ""; return parsed.toString(); } catch { return ""; }
    };
    const movieGenres = (value: unknown) => Array.isArray(value)
      ? value.map((item) => cleanText(item, 60)).filter(Boolean).slice(0, 12)
      : cleanText(value, 500).split(',').map((item) => item.trim().slice(0, 60)).filter(Boolean).slice(0, 12);
    const moviePayload = (item: Record<string, unknown>, sourceType: string, createdBy: string) => {
      const title = cleanText(item.title || item.name, 180);
      if (!title) return null;
      const yearNumber = Number(item.year || item.release_year);
      const ratingNumber = Number(item.rating || item.vote_average);
      return {
        title,
        description: cleanText(item.description || item.overview, 5000),
        image_url: movieUrl(item.image || item.poster || item.poster_path, 1200),
        big_image_url: movieUrl(item.big_image || item.backdrop || item.backdrop_path || item.image, 1200),
        year: Number.isInteger(yearNumber) && yearNumber >= 1888 && yearNumber <= 2200 ? yearNumber : null,
        rating: Number.isFinite(ratingNumber) && ratingNumber >= 0 && ratingNumber <= 10 ? Number(ratingNumber.toFixed(1)) : null,
        genre: movieGenres(item.genre || item.genres),
        imdb_link: movieUrl(item.imdb_link || item.imdb_url || item.imdb, 1200),
        source_type: sourceType,
        embed_url: movieUrl(item.embed_url || item.iframe || item.url, 2000),
        source_url: movieUrl(item.source_url, 2000),
        created_by: createdBy,
        status: 'published',
      };
    };

    if (action === "list_movies") {
      const denied = requireScope(movieSection, "view"); if (denied) return denied;
      const page = Math.max(1, Math.min(10000, Math.trunc(Number(body.page) || 1)));
      const perPage = Math.max(1, Math.min(50, Math.trunc(Number(body.per_page) || 24)));
      const { data, error } = await admin.from("movies").select("id,title,description,image_url,big_image_url,year,rating,genre,imdb_link,source_type,embed_url,storage_path,media_mime,media_size_bytes,source_url,status,created_at,updated_at").order("created_at", { ascending: false }).range((page - 1) * perPage, page * perPage - 1);
      if (error) return reply(502, { error: "movie_list_unavailable" }, origin);
      const items = (data || []).map((item: Record<string, unknown>) => ({ ...item, video_url: item.storage_path ? admin.storage.from(movieBucket).getPublicUrl(String(item.storage_path)).data.publicUrl : "" }));
      return reply(200, { ok: true, items, page, per_page: perPage, has_next: items.length === perPage }, origin);
    }

    if (action === "create_movie") {
      const denied = requireScope(movieSection, "create"); if (denied) return denied;
      const sourceType = cleanText(body.source_type, 20);
      if (!['api', 'iframe', 'upload'].includes(sourceType)) return reply(400, { error: "invalid_movie_source" }, origin);
      const payload = moviePayload(body, sourceType, actorId);
      if (!payload) return reply(400, { error: "movie_title_required" }, origin);
      if (sourceType === 'iframe' && !payload.embed_url) return reply(400, { error: "movie_embed_required" }, origin);
      if (['iframe', 'upload'].includes(sourceType) && body.rights_confirmed !== true) return reply(400, { error: "movie_rights_required" }, origin);
      if (sourceType === 'upload') {
        const storagePath = cleanText(body.storage_path, 500);
        const mediaMime = cleanText(body.media_mime, 100).toLowerCase();
        const mediaBytes = Math.trunc(Number(body.media_size_bytes));
        if (!storagePath.startsWith(`${actorId}/movies/`) || storagePath.includes('..') || !/^[A-Za-z0-9._/-]+$/.test(storagePath) || !['video/mp4','video/webm','video/quicktime','video/x-matroska'].includes(mediaMime) || !Number.isFinite(mediaBytes) || mediaBytes < 1 || mediaBytes > 2147483648) return reply(400, { error: "invalid_movie_file" }, origin);
        payload.storage_path = storagePath; payload.media_mime = mediaMime; payload.media_size_bytes = mediaBytes;
      }
      const { data, error } = await admin.from('movies').insert(payload).select('id').single();
      if (error || !data) return reply(502, { error: "movie_create_failed" }, origin);
      return reply(200, { ok: true, movie_id: data.id }, origin);
    }

    if (action === "import_movies_api") {
      const denied = requireScope(movieSection, "create"); if (denied) return denied;
      const apiUrl = movieUrl(body.api_url, 2000);
      if (!apiUrl || !apiUrl.startsWith('https://')) return reply(400, { error: "invalid_movie_api_url" }, origin);
      try {
        const response = await fetch(apiUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
        if (!response.ok) return reply(502, { error: "movie_api_unavailable" }, origin);
        const json = await response.json();
        const list = Array.isArray(json) ? json : (Array.isArray(json?.results) ? json.results : (Array.isArray(json?.data) ? json.data : []));
        const rows = list.slice(0, 50).map((item: unknown) => moviePayload({ ...(item as Record<string, unknown>), source_url: apiUrl }, 'api', actorId)).filter(Boolean);
        if (!rows.length) return reply(400, { error: "movie_api_empty" }, origin);
        const { data, error } = await admin.from('movies').insert(rows).select('id');
        if (error) return reply(502, { error: "movie_import_failed" }, origin);
        return reply(200, { ok: true, imported: data?.length || 0 }, origin);
      } catch (error) { console.error('movie_api_import_failed', error); return reply(502, { error: "movie_api_unavailable" }, origin); }
    }

    if (action === "set_movie_status") {
      const denied = requireScope(movieSection, "moderate"); if (denied) return denied;
      if (!uuid.test(movieId)) return reply(400, { error: "invalid_movie_id" }, origin);
      const status = cleanText(body.status, 20);
      if (!['pending','published','hidden'].includes(status)) return reply(400, { error: "invalid_movie_status" }, origin);
      const { data, error } = await admin.from('movies').update({ status, updated_at: new Date().toISOString() }).eq('id', movieId).select('id,status').maybeSingle();
      if (error) return reply(502, { error: "movie_status_update_failed" }, origin);
      if (!data) return reply(404, { error: "movie_not_found" }, origin);
      return reply(200, { ok: true, status: data.status }, origin);
    }

    if (action === "delete_movie") {
      const denied = requireScope(movieSection, "moderate"); if (denied) return denied;
      if (!uuid.test(movieId)) return reply(400, { error: "invalid_movie_id" }, origin);
      const { data: target, error: lookupError } = await admin.from('movies').select('id,storage_path').eq('id', movieId).maybeSingle();
      if (lookupError) return reply(502, { error: "movie_lookup_failed" }, origin);
      if (!target) return reply(404, { error: "movie_not_found" }, origin);
      const { error } = await admin.from('movies').delete().eq('id', movieId);
      if (error) return reply(502, { error: "movie_delete_failed" }, origin);
      if (target.storage_path) await admin.storage.from(movieBucket).remove([String(target.storage_path)]);
      return reply(200, { ok: true, deleted: true }, origin);
    }

    const mediaKind = cleanText(body.media_type, 16);
    const isMediaKind = mediaKind === "reel" || mediaKind === "video";
    const mediaTable = (kind: string) => kind === "reel" ? "reels" : "videos";
    const categoryTable = (kind: string) => kind === "reel" ? "reel_categories" : "video_categories";
    const storageBucket = (kind: string) => kind === "reel" ? "iqzodiac-media" : "iqzodiac-video-library";
    const mediaId = cleanText(body.media_id, 36);
    const mediaSection = mediaKind === "reel" ? "reels" : "videos";

    if (action === "list_categories") {
      const denied = requireScope(mediaSection, "view"); if (denied) return denied;
      if (!isMediaKind) return reply(400, { error: "invalid_media_type" }, origin);
      const { data: categories, error } = await admin.from(categoryTable(mediaKind))
        .select("id,slug,name_en,name_ar,is_active,sort_order")
        .order("sort_order", { ascending: true }).order("name_en", { ascending: true }).limit(100);
      if (error) return reply(502, { error: "category_list_unavailable" }, origin);
      return reply(200, { ok: true, categories: categories || [] }, origin);
    }

    if (action === "create_category") {
      const denied = requireScope(mediaSection, "create"); if (denied) return denied;
      if (!isMediaKind) return reply(400, { error: "invalid_media_type" }, origin);
      const nameEn = cleanText(body.name_en, 80);
      const nameAr = cleanText(body.name_ar, 80);
      const sortOrder = Math.max(0, Math.min(10_000, Math.trunc(Number(body.sort_order) || 0)));
      if (!nameEn || !nameAr) return reply(400, { error: "invalid_category" }, origin);
      const slugBase = nameEn.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "category";
      const slug = `${slugBase}-${crypto.randomUUID().slice(0, 8)}`;
      const { data, error } = await admin.from(categoryTable(mediaKind)).insert({
        slug, name_en: nameEn, name_ar: nameAr, is_active: true, sort_order: sortOrder, created_by: actorId,
      }).select("id,slug,name_en,name_ar,is_active,sort_order").single();
      if (error || !data) return reply(502, { error: "category_create_failed" }, origin);
      return reply(200, { ok: true, category: data }, origin);
    }

    if (action === "update_category") {
      const denied = requireScope(mediaSection, "edit"); if (denied) return denied;
      if (!isMediaKind) return reply(400, { error: "invalid_media_type" }, origin);
      const categoryId = cleanText(body.category_id, 36);
      const nameEn = cleanText(body.name_en, 80);
      const nameAr = cleanText(body.name_ar, 80);
      const isActive = body.is_active === true;
      const sortOrder = Math.max(0, Math.min(10_000, Math.trunc(Number(body.sort_order) || 0)));
      if (!uuid.test(categoryId) || !nameEn || !nameAr) return reply(400, { error: "invalid_category" }, origin);
      const { data, error } = await admin.from(categoryTable(mediaKind)).update({
        name_en: nameEn, name_ar: nameAr, is_active: isActive, sort_order: sortOrder,
      }).eq("id", categoryId).select("id").maybeSingle();
      if (error) return reply(502, { error: "category_update_failed" }, origin);
      if (!data) return reply(404, { error: "category_not_found" }, origin);
      return reply(200, { ok: true }, origin);
    }

    if (action === "list_media") {
      const denied = requireScope(mediaSection, "view"); if (denied) return denied;
      if (!isMediaKind) return reply(400, { error: "invalid_media_type" }, origin);
      const page = Math.max(1, Math.min(10_000, Math.trunc(Number(body.page) || 1)));
      const perPage = Math.max(1, Math.min(50, Math.trunc(Number(body.per_page) || 20)));
      const start = (page - 1) * perPage;
      const columns = mediaKind === "reel"
        ? "id,author_id,caption,media_path,media_mime,media_size_bytes,duration_seconds,category_id,status,created_at"
        : "id,author_id,category_id,title,description,storage_path,media_mime,media_size_bytes,status,created_at";
      const pathColumn = mediaKind === "reel" ? "media_path" : "storage_path";
      const requestedCategory = cleanText(body.category_id, 36);
      if (requestedCategory && !uuid.test(requestedCategory)) return reply(400, { error: "invalid_category" }, origin);
      let mediaQuery = admin.from(mediaTable(mediaKind)).select(columns).order("created_at", { ascending: false });
      if (requestedCategory) mediaQuery = mediaQuery.eq("category_id", requestedCategory);
      const { data: rawItems, error } = await mediaQuery.range(start, start + perPage - 1);
      if (error) return reply(502, { error: "media_list_unavailable" }, origin);
      const items = (rawItems || []) as Array<Record<string, unknown>>;
      const authorIds = [...new Set(items.map((item) => String(item.author_id || "")).filter(Boolean))];
      const categoryIds = [...new Set(items.map((item) => String(item.category_id || "")).filter(Boolean))];
      const [{ data: profiles, error: profileError }, { data: categories, error: categoryError }] = await Promise.all([
        authorIds.length ? admin.from("profiles").select("user_id,display_name,handle").in("user_id", authorIds).limit(100)
          : Promise.resolve({ data: [], error: null }),
        categoryIds.length ? admin.from(categoryTable(mediaKind)).select("id,name_en,name_ar,is_active").in("id", categoryIds).limit(100)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (profileError || categoryError) return reply(502, { error: "media_metadata_unavailable" }, origin);
      const profileRows = (profiles || []) as Array<Record<string, unknown>>;
      const categoryRows = (categories || []) as Array<Record<string, unknown>>;
      const profileById = new Map<string, Record<string, unknown>>(profileRows.map((profile) => [String(profile.user_id || ""), profile] as const));
      const categoryById = new Map<string, Record<string, unknown>>(categoryRows.map((category) => [String(category.id || ""), category] as const));
      const paths = items.map((item) => String(item[pathColumn] || "")).filter(Boolean);
      const { data: signedItems, error: signedError } = paths.length
        ? await admin.storage.from(storageBucket(mediaKind)).createSignedUrls(paths, 900)
        : { data: [], error: null };
      if (signedError) return reply(502, { error: "media_preview_unavailable" }, origin);
      const signedRows = (signedItems || []) as Array<Record<string, string>>;
      const signedByPath = new Map<string, string>(signedRows.map((item) => [item.path, item.signedUrl || ""] as const));
      const safeItems = items.map((item) => {
        const authorId = String(item.author_id || "");
        const profile = profileById.get(authorId);
        const categoryId = String(item.category_id || "");
        const category = categoryById.get(categoryId);
        const storagePath = String(item[pathColumn] || "");
        return {
          id: item.id,
          publisher_id: authorId,
          publisher_name: String(profile?.display_name || profile?.handle || "عضو في المجتمع"),
          publisher_handle: String(profile?.handle || ""),
          title: mediaKind === "reel" ? String(item.caption || "") : String(item.title || ""),
          description: mediaKind === "reel" ? "" : String(item.description || ""),
          media_mime: item.media_mime,
          media_size_bytes: item.media_size_bytes,
          duration_seconds: mediaKind === "reel" ? item.duration_seconds : null,
          status: String(item.status || "published"),
          category_id: item.category_id || null,
          category_name_en: String(category?.name_en || ""),
          category_name_ar: String(category?.name_ar || ""),
          category_active: category?.is_active ?? null,
          created_at: item.created_at,
          preview_url: signedByPath.get(storagePath) || "",
        };
      });
      return reply(200, { ok: true, items: safeItems, page, per_page: perPage, has_next: items.length === perPage }, origin);
    }

    if (action === "set_media_status") {
      const denied = requireScope(mediaSection, "moderate"); if (denied) return denied;
      if (!isMediaKind || !uuid.test(mediaId)) return reply(400, { error: "invalid_media_id" }, origin);
      const status = cleanText(body.status, 20);
      if (!["pending", "published"].includes(status)) return reply(400, { error: "invalid_media_status" }, origin);
      const { data, error } = await admin.from(mediaTable(mediaKind)).update({ status })
        .eq("id", mediaId).select("id,status").maybeSingle();
      if (error) return reply(502, { error: "media_status_update_failed" }, origin);
      if (!data) return reply(404, { error: "media_not_found" }, origin);
      return reply(200, { ok: true, status: data.status }, origin);
    }

    if (action === "add_media") {
      const denied = requireScope(mediaSection, "create"); if (denied) return denied;
      if (!isMediaKind) return reply(400, { error: "invalid_media_type" }, origin);
      const storagePath = cleanText(body.storage_path, 500);
      const expectedPrefix = mediaKind === "reel" ? `${actorId}/reels/` : `${actorId}/uploads/`;
      const mediaMime = cleanText(body.media_mime, 100).toLowerCase();
      const mediaBytes = Math.trunc(Number(body.media_size_bytes));
      const allowedTypes = mediaKind === "reel"
        ? ["video/mp4", "video/webm", "video/quicktime"]
        : ["video/mp4", "video/webm"];
      if (!storagePath.startsWith(expectedPrefix) || storagePath.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(storagePath)) {
        return reply(400, { error: "invalid_storage_path" }, origin);
      }
      if (!allowedTypes.includes(mediaMime) || !Number.isFinite(mediaBytes) || mediaBytes < 1 || mediaBytes > 50 * 1024 * 1024) {
        return reply(400, { error: "invalid_media_file" }, origin);
      }
      const categoryId = cleanText(body.category_id, 36);
      if (categoryId) {
        if (!uuid.test(categoryId)) return reply(400, { error: "invalid_category" }, origin);
        const { data: category, error: categoryError } = await admin.from(categoryTable(mediaKind)).select("id")
          .eq("id", categoryId).eq("is_active", true).maybeSingle();
        if (categoryError) return reply(503, { error: "category_lookup_failed" }, origin);
        if (!category) return reply(400, { error: "category_not_found" }, origin);
      }
      const base = {
        author_id: actorId,
        category_id: categoryId || null,
        media_mime: mediaMime,
        media_size_bytes: mediaBytes,
      };
      let insertRow: Record<string, unknown>;
      if (mediaKind === "reel") {
        const duration = Number(body.duration_seconds);
        if (!Number.isFinite(duration) || duration <= 0 || duration > 360) return reply(400, { error: "invalid_reel_duration" }, origin);
        insertRow = { ...base, caption: cleanText(body.caption, 280), media_path: storagePath, duration_seconds: Number(duration.toFixed(3)) };
      } else {
        const title = cleanText(body.title, 120);
        if (!title || body.rights_confirmed !== true) return reply(400, { error: "video_rights_or_title_required" }, origin);
        insertRow = {
          ...base, title, description: cleanText(body.description, 2000), storage_path: storagePath,
          rights_confirmed: true, rights_confirmed_at: new Date().toISOString(), status: "published",
        };
      }
      const { data, error } = await admin.from(mediaTable(mediaKind)).insert(insertRow).select("id").single();
      if (error || !data) return reply(502, { error: "media_create_failed" }, origin);
      return reply(200, { ok: true, media_id: data.id }, origin);
    }

    if (action === "set_category") {
      const denied = requireScope(mediaSection, "edit"); if (denied) return denied;
      if (!isMediaKind || !uuid.test(mediaId)) return reply(400, { error: "invalid_media_id" }, origin);
      const categoryId = body.category_id === null || body.category_id === "" ? null : cleanText(body.category_id, 36);
      if (categoryId) {
        if (!uuid.test(categoryId)) return reply(400, { error: "invalid_category" }, origin);
        const { data: category, error: categoryError } = await admin.from(categoryTable(mediaKind)).select("id")
          .eq("id", categoryId).maybeSingle();
        if (categoryError) return reply(503, { error: "category_lookup_failed" }, origin);
        if (!category) return reply(404, { error: "category_not_found" }, origin);
      }
      const { data, error } = await admin.from(mediaTable(mediaKind)).update({ category_id: categoryId })
        .eq("id", mediaId).select("id").maybeSingle();
      if (error) return reply(502, { error: "media_category_update_failed" }, origin);
      if (!data) return reply(404, { error: "media_not_found" }, origin);
      return reply(200, { ok: true }, origin);
    }

    if (action === "delete_media") {
      const denied = requireScope(mediaSection, "moderate"); if (denied) return denied;
      if (!isMediaKind || !uuid.test(mediaId)) return reply(400, { error: "invalid_media_id" }, origin);
      const pathColumn = mediaKind === "reel" ? "media_path" : "storage_path";
      const { data: target, error: targetError } = await admin.from(mediaTable(mediaKind)).select(`id,${pathColumn}`)
        .eq("id", mediaId).maybeSingle();
      if (targetError) return reply(502, { error: "media_lookup_failed" }, origin);
      if (!target) return reply(404, { error: "media_not_found" }, origin);
      const storagePath = String(target[pathColumn] || "");
      const { data: deleted, error: deleteError } = await admin.from(mediaTable(mediaKind)).delete()
        .eq("id", mediaId).select("id").maybeSingle();
      if (deleteError) return reply(502, { error: "media_delete_failed" }, origin);
      if (!deleted) return reply(404, { error: "media_not_found" }, origin);
      const { error: storageError } = storagePath
        ? await admin.storage.from(storageBucket(mediaKind)).remove([storagePath])
        : { error: null };
      if (storageError) console.error("admin_media_storage_cleanup_failed", mediaKind, storageError.message || "unknown");
      return reply(200, { ok: true, deleted: true, storage_cleanup_pending: Boolean(storageError) }, origin);
    }

    if (action === "warn_media") {
      const denied = requireScope(mediaSection, "reports"); if (denied) return denied;
      if (!isMediaKind || !uuid.test(mediaId)) return reply(400, { error: "invalid_media_id" }, origin);
      const message = cleanText(body.message, 450);
      if (!message) return reply(400, { error: "warning_message_required" }, origin);
      const labelColumn = mediaKind === "reel" ? "caption" : "title";
      const { data: target, error: targetError } = await admin.from(mediaTable(mediaKind))
        .select(`id,author_id,${labelColumn}`).eq("id", mediaId).maybeSingle();
      if (targetError) return reply(502, { error: "media_lookup_failed" }, origin);
      if (!target) return reply(404, { error: "media_not_found" }, origin);
      const recipientId = String(target.author_id || "");
      if (!uuid.test(recipientId) || recipientId === actorId) return reply(400, { error: "self_warning_not_supported" }, origin);
      const mediaLabel = cleanText(target[labelColumn] || (mediaKind === "reel" ? "Reel" : "Video"), 180) || (mediaKind === "reel" ? "Reel" : "Video");
      const { data: warning, error: warningError } = await admin.from("admin_media_warnings").insert({
        media_type: mediaKind, media_id: mediaId, media_label: mediaLabel,
        recipient_id: recipientId, actor_id: actorId, message,
      }).select("id").single();
      if (warningError || !warning) return reply(502, { error: "warning_save_failed" }, origin);
      const notification = {
        recipient_id: recipientId, actor_id: actorId, notification_type: "admin_content_warning",
        reel_id: mediaKind === "reel" ? mediaId : null,
        video_id: mediaKind === "video" ? mediaId : null,
        admin_media_warning_id: warning.id,
        message: `تنبيه من إدارة IQZodiac بخصوص ${mediaKind === "reel" ? "Reel" : "الفيديو"} «${mediaLabel}»: ${message}`.slice(0, 500),
      };
      const { error: notificationError } = await admin.from("notifications").insert(notification);
      if (notificationError) {
        await admin.from("admin_media_warnings").delete().eq("id", warning.id);
        return reply(502, { error: "warning_notification_failed" }, origin);
      }
      return reply(200, { ok: true, warning_id: warning.id, notification_sent: true }, origin);
    }

    if (action === "user_suggestions") {
      const denied = requireOwner(); if (denied) return denied;
      const page = Math.max(1, Math.min(10_000, Math.trunc(Number(body.page) || 1)));
      const perPage = Math.max(1, Math.min(100, Math.trunc(Number(body.per_page) || 100)));
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) return reply(502, { error: "user_list_unavailable" }, origin);
      const users = data.users || [];
      const ids = users.map((user) => user.id);
      const { data: profiles, error: profilesError } = ids.length
        ? await admin.from("profiles").select("user_id,display_name,handle,first_name,last_name").in("user_id", ids).limit(perPage)
        : { data: [], error: null };
      if (profilesError) return reply(502, { error: "profile_list_unavailable" }, origin);
      const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
      const limitedUsers = users.map((user) => ({
        id: user.id,
        email: user.email || "",
        profile: profileById.get(user.id) || null,
      }));
      return reply(200, { ok: true, users: limitedUsers, page, per_page: perPage, has_next: users.length === perPage }, origin);
    }

    if (action === "list") {
      const denied = requireOwner(); if (denied) return denied;
      const page = Math.max(1, Math.min(10_000, Math.trunc(Number(body.page) || 1)));
      const perPage = Math.max(1, Math.min(100, Math.trunc(Number(body.per_page) || 50)));
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) return reply(502, { error: "user_list_unavailable" }, origin);
      const users = data.users || [];
      const ids = users.map((user) => user.id);
      const { data: profiles, error: profilesError } = ids.length
        ? await admin.from("profiles").select(profileColumns).in("user_id", ids)
        : { data: [], error: null };
      if (profilesError) return reply(502, { error: "profile_list_unavailable" }, origin);
      const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
      const limitedUsers = users.map((user) => ({
        id: user.id,
        email: user.email || "",
        auth_phone: user.phone || "",
        created_at: user.created_at || null,
        last_sign_in_at: user.last_sign_in_at || null,
        email_confirmed_at: user.email_confirmed_at || null,
        phone_confirmed_at: user.phone_confirmed_at || null,
        banned_until: user.banned_until || null,
        profile: profileById.get(user.id) || null,
      }));
      return reply(200, { ok: true, users: limitedUsers, page, per_page: perPage, has_next: users.length === perPage }, origin);
    }

    if (action === "user_details") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      const { data: authResult, error: authUserError } = await admin.auth.admin.getUserById(userId);
      if (authUserError || !authResult.user) return reply(404, { error: "user_not_found" }, origin);
      const limit = 50;
      const [profileResult, discoveryResult, mediaResult, postsResult, commentsResult, reelsResult, reelCommentsResult, videosResult,
        postLikesResult, reelLikesResult, followingResult, followersResult, postSavesResult, reelSavesResult] = await Promise.all([
        admin.from("profiles").select(`${profileColumns},privacy`).eq("user_id", userId).maybeSingle(),
        admin.from("discovery_profiles").select("birth_date,zodiac_sign,personality_element,personality_summary,interests,discoverable,discovery_status,questionnaire_version,completed_at,updated_at").eq("user_id", userId).maybeSingle(),
        admin.from("profile_media").select("id,storage_path,preview_storage_path,media_type,mime_type,size_bytes,is_public,gallery_section,description,sale_price,currency_code,sale_active,created_at,updated_at", { count: "exact" }).eq("user_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("posts").select("id,body,media_type,media_path,media_mime,media_size_bytes,created_at,updated_at", { count: "exact" }).eq("author_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("comments").select("id,post_id,parent_comment_id,body,media_type,media_path,media_mime,media_size_bytes,is_pinned,created_at", { count: "exact" }).eq("author_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("reels").select("id,caption,media_path,media_mime,media_size_bytes,duration_seconds,status,created_at", { count: "exact" }).eq("author_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("reel_comments").select("id,reel_id,parent_comment_id,body,media_type,media_path,media_mime,media_size_bytes,is_pinned,created_at", { count: "exact" }).eq("author_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("videos").select("id,title,description,storage_path,media_mime,media_size_bytes,status,created_at", { count: "exact" }).eq("author_id", userId).order("created_at", { ascending: false }).limit(limit),
        admin.from("post_likes").select("post_id", { count: "exact", head: true }).eq("user_id", userId),
        admin.from("reel_likes").select("reel_id", { count: "exact", head: true }).eq("user_id", userId),
        admin.from("follows").select("followed_id", { count: "exact", head: true }).eq("follower_id", userId),
        admin.from("follows").select("follower_id", { count: "exact", head: true }).eq("followed_id", userId),
        admin.from("post_saves").select("post_id", { count: "exact", head: true }).eq("user_id", userId),
        admin.from("reel_saves").select("reel_id", { count: "exact", head: true }).eq("user_id", userId),
      ]);
      const requiredResults = [profileResult, discoveryResult, mediaResult, postsResult, commentsResult, reelsResult, reelCommentsResult,
        postLikesResult, reelLikesResult, followingResult, followersResult, postSavesResult, reelSavesResult];
      if (requiredResults.some((result) => result.error)) {
        console.error("admin_user_details_query_failed", requiredResults.find((result) => result.error)?.error?.code || "unknown");
        return reply(502, { error: "user_details_unavailable" }, origin);
      }
      const rows = (result: { data: unknown[] | null }) => (result.data || []) as Array<Record<string, unknown>>;
      const signedUrlMap = async (bucket: string, paths: string[]) => {
        const uniquePaths = [...new Set(paths.filter(Boolean))];
        const signed = new Map<string, string>();
        for (let offset = 0; offset < uniquePaths.length; offset += 80) {
          const batch = uniquePaths.slice(offset, offset + 80);
          const { data, error } = await admin.storage.from(bucket).createSignedUrls(batch, 900);
          if (error) throw new Error("user_media_signing_failed");
          for (const item of (data || []) as Array<{ path: string; signedUrl?: string | null }>) {
            if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
          }
        }
        return signed;
      };
      const mediaRows = rows(mediaResult); const postRows = rows(postsResult); const commentRows = rows(commentsResult);
      const reelRows = rows(reelsResult); const reelCommentRows = rows(reelCommentsResult); const videoRows = rows(videosResult);
      const mediaPaths = [
        ...mediaRows.flatMap((item) => [String(item.storage_path || ""), String(item.preview_storage_path || "")]),
        ...postRows.map((item) => String(item.media_path || "")),
        ...commentRows.map((item) => String(item.media_path || "")),
        ...reelRows.map((item) => String(item.media_path || "")),
        ...reelCommentRows.map((item) => String(item.media_path || "")),
      ];
      let mediaUrls: Map<string, string>;
      let videoUrls = new Map<string, string>();
      let videosAvailable = !videosResult.error;
      try {
        mediaUrls = await signedUrlMap("iqzodiac-media", mediaPaths);
        if (videosAvailable) {
          try { videoUrls = await signedUrlMap("iqzodiac-video-library", videoRows.map((item) => String(item.storage_path || ""))); }
          catch { videosAvailable = false; }
        }
      } catch {
        return reply(502, { error: "user_media_signing_failed" }, origin);
      }
      const attachMediaUrl = ({ media_path: storagePath, ...item }: Record<string, unknown>) => ({
        ...item,
        media_url: storagePath ? mediaUrls.get(String(storagePath)) || "" : "",
      });
      const safeMedia = mediaRows.map((item) => ({
        id: item.id, media_type: item.media_type, mime_type: item.mime_type, size_bytes: item.size_bytes,
        is_public: item.is_public, gallery_section: item.gallery_section, description: item.description,
        sale_price: item.sale_price, currency_code: item.currency_code, sale_active: item.sale_active,
        created_at: item.created_at, updated_at: item.updated_at,
        media_url: mediaUrls.get(String(item.storage_path || "")) || "",
        preview_url: mediaUrls.get(String(item.preview_storage_path || item.storage_path || "")) || "",
      }));
      const safeVideos = !videosAvailable ? [] : videoRows.map((item) => ({
        id: item.id, title: item.title, description: item.description, media_mime: item.media_mime,
        media_size_bytes: item.media_size_bytes, status: item.status, created_at: item.created_at,
        media_url: videoUrls.get(String(item.storage_path || "")) || "",
      }));
      const authUser = authResult.user;
      return reply(200, {
        ok: true,
        account: {
          id: authUser.id, email: authUser.email || "", phone: authUser.phone || "",
          created_at: authUser.created_at || null, last_sign_in_at: authUser.last_sign_in_at || null,
          email_confirmed_at: authUser.email_confirmed_at || null, phone_confirmed_at: authUser.phone_confirmed_at || null,
          banned_until: authUser.banned_until || null,
        },
        profile: profileResult.data || null,
        discovery: discoveryResult.data || null,
        counts: {
          profile_media: mediaResult.count || 0, posts: postsResult.count || 0, comments: commentsResult.count || 0,
          reels: reelsResult.count || 0, reel_comments: reelCommentsResult.count || 0,
          videos: videosAvailable ? (videosResult.count || 0) : null,
          likes_given: (postLikesResult.count || 0) + (reelLikesResult.count || 0),
          following: followingResult.count || 0, followers: followersResult.count || 0,
          saved_posts: postSavesResult.count || 0, saved_reels: reelSavesResult.count || 0,
        },
        truncated: {
          profile_media: (mediaResult.count || 0) > limit, posts: (postsResult.count || 0) > limit,
          comments: (commentsResult.count || 0) > limit, reels: (reelsResult.count || 0) > limit,
          reel_comments: (reelCommentsResult.count || 0) > limit,
          videos: videosAvailable && (videosResult.count || 0) > limit,
        },
        videos_available: videosAvailable,
        profile_media: safeMedia,
        posts: postRows.map(attachMediaUrl),
        comments: commentRows.map(attachMediaUrl),
        reels: reelRows.map(({ media_path: storagePath, ...item }) => ({
          ...item, media_url: mediaUrls.get(String(storagePath || "")) || "",
        })),
        reel_comments: reelCommentRows.map(attachMediaUrl),
        videos: safeVideos,
        media_link_ttl_seconds: 900,
      }, origin);
    }

    if (action === "invite") {
      const denied = requireOwner(); if (denied) return denied;
      const email = cleanText(body.email, 254).toLowerCase();
      const firstName = cleanText(body.first_name, 80);
      const lastName = cleanText(body.last_name, 80);
      if (!emailPattern.test(email)) return reply(400, { error: "invalid_email" }, origin);
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { first_name: firstName, last_name: lastName },
      });
      if (error || !data.user) return reply(502, { error: "invite_failed" }, origin);
      await audit("invite_user", data.user.id);
      return reply(200, { ok: true, user_id: data.user.id, invite_sent: true }, origin);
    }

    if (action === "reset_password") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !target.user?.email) return reply(404, { error: "user_not_found" }, origin);
      const configuredSiteUrl = Deno.env.get("PUBLIC_APP_URL") || "https://usadzoran.github.io/iqzodiac/";
      const siteUrl = configuredSiteUrl.endsWith("/") ? configuredSiteUrl : `${configuredSiteUrl}/`;
      const { error } = await auth.auth.resetPasswordForEmail(target.user.email, { redirectTo: new URL("account-password-recovery.html", siteUrl).toString() });
      if (error) return reply(502, { error: "password_reset_email_failed" }, origin);
      await audit("request_password_reset", userId);
      return reply(200, { ok: true, email_sent: true }, origin);
    }

    if (action === "update") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      const profileInput = body.profile;
      if (!profileInput || typeof profileInput !== "object" || Array.isArray(profileInput)) return reply(400, { error: "invalid_profile" }, origin);
      const raw = profileInput as Record<string, unknown>;
      const displayName = cleanText(raw.display_name, 80);
      const handle = cleanText(raw.handle, 24).replace(/^@/, "");
      const language = cleanText(raw.preferred_language, 5).toLowerCase();
      const ageValue = raw.age === "" || raw.age === null || raw.age === undefined ? null : Number(raw.age);
      if (!displayName || !/^[A-Za-z0-9._-]{1,24}$/.test(handle) || !["en", "ar"].includes(language)
        || (ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 18 || ageValue > 120))) {
        return reply(400, { error: "invalid_profile_fields" }, origin);
      }
      const profilePatch = {
        first_name: cleanText(raw.first_name, 80),
        last_name: cleanText(raw.last_name, 80),
        age: ageValue,
        phone: cleanText(raw.phone, 40),
        display_name: displayName,
        handle: `@${handle}`,
        country: cleanText(raw.country, 100),
        city: cleanText(raw.city, 100),
        preferred_language: language,
        birth_country: cleanText(raw.birth_country, 100),
        birth_city: cleanText(raw.birth_city, 100),
        residence_country: cleanText(raw.residence_country, 100),
        residence_city: cleanText(raw.residence_city, 100),
      };
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !target.user) return reply(404, { error: "user_not_found" }, origin);
      const newEmail = cleanText(body.email, 254).toLowerCase();
      if (newEmail && newEmail !== (target.user.email || "").toLowerCase()) {
        if (!emailPattern.test(newEmail)) return reply(400, { error: "invalid_email" }, origin);
        const { error } = await admin.auth.admin.updateUserById(userId, { email: newEmail });
        if (error) return reply(502, { error: "email_update_failed" }, origin);
      }
      const { data: profileRow, error: profileError } = await admin.from("profiles").update(profilePatch)
        .eq("user_id", userId).select("user_id").maybeSingle();
      if (profileError) return reply(502, { error: "profile_update_failed" }, origin);
      if (!profileRow) return reply(404, { error: "profile_not_found" }, origin);
      await audit("update_user_profile", userId, { fields: Object.keys(profilePatch) });
      return reply(200, { ok: true }, origin);
    }

    if (action === "set_ban") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      const banned = body.banned === true;
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (userId === actorId || await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? "876000h" : "none" });
      if (error) return reply(502, { error: "account_status_update_failed" }, origin);
      await audit(banned ? "suspend_user" : "restore_user", userId);
      return reply(200, { ok: true, banned }, origin);
    }

    if (action === "delete") {
      const denied = requireOwner(); if (denied) return denied;
      const userId = cleanText(body.user_id, 36);
      const confirmationEmail = cleanText(body.confirm_email, 254).toLowerCase();
      if (!uuid.test(userId)) return reply(400, { error: "invalid_user_id" }, origin);
      if (userId === actorId || await isOwnerTarget(userId)) return reply(403, { error: "owner_account_protected" }, origin);
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !target.user?.email) return reply(404, { error: "user_not_found" }, origin);
      if (confirmationEmail !== target.user.email.toLowerCase()) return reply(400, { error: "email_confirmation_mismatch" }, origin);
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) return reply(502, { error: "account_delete_failed" }, origin);
      await audit("delete_user", userId);
      return reply(200, { ok: true, deleted: true }, origin);
    }

    return reply(400, { error: "unknown_action" }, origin);
  } catch (error) {
    console.error("admin_users_request_failed", error instanceof Error ? error.message : "unknown");
    return reply(500, { error: "admin_users_operation_failed" }, origin);
  }
});
