begin;

-- Isolated Adult Zone foundation. Existing Reels, Videos, Live tables and
-- buckets are intentionally untouched. All features remain disabled by default.
create table if not exists public.adult_zone_settings (
  singleton boolean primary key default true check (singleton),
  reels_enabled boolean not null default false,
  live_enabled boolean not null default false,
  age_assurance_ready boolean not null default false,
  live_provider_approved boolean not null default false,
  payment_provider_ready boolean not null default false,
  require_manual_moderation boolean not null default true,
  reel_max_bytes bigint not null default 52428800 check (reel_max_bytes between 1048576 and 524288000),
  reel_max_duration_seconds integer not null default 180 check (reel_max_duration_seconds between 5 and 900),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.adult_zone_settings(singleton) values (true) on conflict (singleton) do nothing;

-- Only a verification outcome and opaque reference hash are retained. No ID
-- document, image, date of birth, or raw provider token is stored here.
create table if not exists public.adult_user_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','verified','rejected','revoked')),
  provider_code text check (provider_code is null or provider_code in ('manual_external','age_assurance_provider')),
  reference_hash text check (reference_hash is null or reference_hash ~ '^[0-9a-f]{64}$'),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status <> 'verified' or (provider_code is not null and verified_at is not null and reviewed_at is not null))
);
create index if not exists adult_user_verifications_queue_idx
  on public.adult_user_verifications(status, requested_at desc);

create table if not exists public.adult_user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('zone_access','publisher_terms','live_host','live_performer')),
  terms_version text not null check (char_length(trim(terms_version)) between 1 and 80),
  context_type text not null default 'global' check (context_type in ('global','reel','live_session')),
  context_id uuid,
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check ((context_type = 'global' and context_id is null) or (context_type <> 'global' and context_id is not null))
);
create index if not exists adult_user_consents_user_type_idx
  on public.adult_user_consents(user_id, consent_type, accepted_at desc);

create table if not exists public.adult_reels (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  caption text not null default '' check (char_length(caption) <= 2000),
  storage_path text not null unique,
  media_mime text not null check (media_mime in ('video/mp4','video/webm','video/quicktime')),
  media_size_bytes bigint not null check (media_size_bytes > 0),
  duration_seconds numeric(8,2) not null check (duration_seconds > 0),
  status text not null default 'pending' check (status in ('pending','published','rejected','removed')),
  is_archived boolean not null default false,
  moderation_note text,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  view_count bigint not null default 0 check (view_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists adult_reels_feed_idx
  on public.adult_reels(status, is_archived, created_at desc);
create index if not exists adult_reels_author_idx
  on public.adult_reels(author_id, created_at desc);

create table if not exists public.adult_reel_likes (
  reel_id uuid not null references public.adult_reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create table if not exists public.adult_reel_comments (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.adult_reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.adult_reel_comments(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  status text not null default 'visible' check (status in ('visible','hidden','removed')),
  created_at timestamptz not null default now()
);
create index if not exists adult_reel_comments_feed_idx
  on public.adult_reel_comments(reel_id, created_at asc);
create table if not exists public.adult_reel_saves (
  reel_id uuid not null references public.adult_reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create table if not exists public.adult_reel_views (
  reel_id uuid not null references public.adult_reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  view_count integer not null default 1 check (view_count > 0),
  last_viewed_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create table if not exists public.adult_creator_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, creator_id),
  check (follower_id <> creator_id)
);

create table if not exists public.adult_premium_live_sessions (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'scheduled' check (status in ('scheduled','live','ended','suspended','cancelled')),
  stream_provider text not null default 'livekit' check (stream_provider = 'livekit'),
  provider_room_name text not null unique,
  viewer_count integer not null default 0 check (viewer_count >= 0),
  max_viewers integer not null default 100 check (max_viewers between 2 and 10000),
  ticket_price_cents integer not null check (ticket_price_cents between 1 and 100000000),
  ticket_currency text not null default 'USD' check (ticket_currency ~ '^[A-Z]{3}$'),
  allow_chat boolean not null default true,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists adult_premium_live_sessions_directory_idx
  on public.adult_premium_live_sessions(status, created_at desc);
create index if not exists adult_premium_live_sessions_host_idx
  on public.adult_premium_live_sessions(host_user_id, created_at desc);

create table if not exists public.adult_premium_live_participants (
  live_session_id uuid not null references public.adult_premium_live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('host','performer')),
  status text not null default 'invited' check (status in ('invited','accepted','declined','removed')),
  consent_id uuid references public.adult_user_consents(id) on delete set null,
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (live_session_id, user_id)
);
create table if not exists public.adult_premium_live_viewers (
  live_session_id uuid not null references public.adult_premium_live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (live_session_id, user_id)
);
create index if not exists adult_premium_live_viewers_seen_idx
  on public.adult_premium_live_viewers(live_session_id, last_seen_at desc);
create table if not exists public.adult_premium_live_chat_messages (
  id uuid primary key default gen_random_uuid(),
  live_session_id uuid not null references public.adult_premium_live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  status text not null default 'visible' check (status in ('visible','hidden','removed')),
  created_at timestamptz not null default now()
);
create index if not exists premium_live_chat_feed_idx
  on public.adult_premium_live_chat_messages(live_session_id, created_at asc);
create table if not exists public.adult_premium_live_bans (
  live_session_id uuid not null references public.adult_premium_live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid not null references auth.users(id) on delete restrict,
  reason text check (reason is null or char_length(reason) <= 1000),
  banned_at timestamptz not null default now(),
  primary key (live_session_id, user_id)
);

-- Only a verified payment backend may write a successful ticket. A single
-- ticket row per session/user makes retries idempotent and prevents client fraud.
create table if not exists public.adult_premium_live_tickets (
  id uuid primary key default gen_random_uuid(),
  live_session_id uuid not null references public.adult_premium_live_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider_code text not null check (char_length(provider_code) between 2 and 40),
  provider_checkout_id text unique,
  provider_event_id text unique,
  status text not null default 'pending' check (status in ('pending','paid','failed','refunded','cancelled')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (live_session_id, user_id),
  check (status <> 'paid' or paid_at is not null)
);
create index if not exists adult_premium_live_tickets_access_idx
  on public.adult_premium_live_tickets(live_session_id, user_id, status, paid_at desc);

create table if not exists public.adult_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  content_type text not null check (content_type in ('reel','live_session','user','live_message')),
  content_id uuid not null,
  reported_user_id uuid references auth.users(id) on delete set null,
  reason_code text not null check (char_length(trim(reason_code)) between 2 and 80),
  details text check (details is null or char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists adult_content_reports_queue_idx
  on public.adult_content_reports(status, created_at desc);
create table if not exists public.adult_moderation_actions (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  content_type text check (content_type is null or content_type in ('reel','live_session','user','live_message')),
  content_id uuid,
  action_code text not null check (action_code in ('approve_reel','reject_reel','remove_reel','suspend_live','end_live','ban_viewer','unban_viewer','verify_user','reject_verification','revoke_verification','resolve_report')),
  reason text check (reason is null or char_length(reason) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists adult_moderation_actions_created_idx
  on public.adult_moderation_actions(created_at desc);

create or replace function public.adult_user_is_verified()
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
set row_security = off
as $$
  select auth.uid() is not null and exists (
    select 1 from public.adult_user_verifications v
    where v.user_id = auth.uid() and v.status = 'verified'
      and v.verified_at is not null
      and (v.expires_at is null or v.expires_at > now())
  ) and coalesce((select s.age_assurance_ready from public.adult_zone_settings s where s.singleton), false);
$$;

create or replace function public.adult_has_global_consent(p_consent_type text)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
set row_security = off
as $$
  select auth.uid() is not null and exists (
    select 1 from public.adult_user_consents c
    where c.user_id = auth.uid() and c.consent_type = p_consent_type
      and c.context_type = 'global' and c.context_id is null and c.revoked_at is null
  );
$$;

create or replace function public.adult_user_can_access()
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
set row_security = off
as $$
  select public.adult_user_is_verified()
    and public.adult_has_global_consent('zone_access');
$$;

create or replace function public.adult_get_status()
returns table (
  eligible boolean,
  verification_status text,
  reels_enabled boolean,
  live_enabled boolean,
  require_manual_moderation boolean,
  reel_max_bytes bigint,
  reel_max_duration_seconds integer,
  age_assurance_ready boolean,
  live_provider_approved boolean,
  payment_provider_ready boolean
)
language sql stable security definer
set search_path = pg_catalog, public
set row_security = off
as $$
  select public.adult_user_can_access(),
    coalesce((select v.status from public.adult_user_verifications v where v.user_id = auth.uid()), 'not_requested'),
    coalesce(s.reels_enabled and s.age_assurance_ready, false),
    coalesce(s.live_enabled and s.age_assurance_ready and s.live_provider_approved and s.payment_provider_ready, false),
    coalesce(s.require_manual_moderation, true), coalesce(s.reel_max_bytes, 52428800),
    coalesce(s.reel_max_duration_seconds, 180), coalesce(s.age_assurance_ready, false),
    coalesce(s.live_provider_approved, false), coalesce(s.payment_provider_ready, false)
  from (select 1) seed
  left join public.adult_zone_settings s on s.singleton = true
  where auth.uid() is not null;
$$;

create or replace function public.adult_request_verification()
returns text
language plpgsql security definer
set search_path = pg_catalog, public
set row_security = off
as $$
declare v_status text;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not coalesce((select s.age_assurance_ready from public.adult_zone_settings s where s.singleton), false) then
    raise exception 'age_assurance_not_configured' using errcode = '55000';
  end if;
  select status into v_status from public.adult_user_verifications where user_id = auth.uid();
  if v_status = 'verified' and public.adult_user_is_verified() then return 'verified'; end if;
  if v_status = 'pending' then return 'pending'; end if;
  insert into public.adult_user_verifications(user_id, status, requested_at, updated_at)
    values (auth.uid(), 'pending', now(), now())
    on conflict (user_id) do update set status = 'pending', requested_at = now(),
      provider_code = null, reference_hash = null, reviewed_at = null, reviewed_by = null,
      verified_at = null, expires_at = null, updated_at = now();
  return 'pending';
end;
$$;

create or replace function public.adult_record_global_consent(p_consent_type text, p_terms_version text)
returns uuid
language plpgsql security definer
set search_path = pg_catalog, public
set row_security = off
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_consent_type not in ('zone_access','publisher_terms') then raise exception 'invalid_consent_type' using errcode = '22023'; end if;
  if nullif(trim(p_terms_version), '') is null or char_length(p_terms_version) > 80 then raise exception 'invalid_terms_version' using errcode = '22023'; end if;
  insert into public.adult_user_consents(user_id, consent_type, terms_version, context_type)
    values (auth.uid(), p_consent_type, trim(p_terms_version), 'global') returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.adult_admin_review_verification(
  p_user_id uuid, p_decision text, p_provider_code text, p_reference text, p_expires_at timestamptz default null
)
returns boolean
language plpgsql security definer
set search_path = pg_catalog, public
set row_security = off
as $$
declare v_status text; v_hash text;
begin
  if auth.uid() is null or not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  if p_decision not in ('verified','rejected','revoked') then raise exception 'invalid_verification_decision' using errcode = '22023'; end if;
  if p_decision = 'verified' and p_provider_code <> 'age_assurance_provider' then raise exception 'invalid_verification_provider' using errcode = '22023'; end if;
  if p_decision = 'verified' and not coalesce((select s.age_assurance_ready from public.adult_zone_settings s where s.singleton), false) then
    raise exception 'age_assurance_not_configured' using errcode = '55000';
  end if;
  if p_decision = 'verified' and nullif(trim(p_reference), '') is null then raise exception 'verification_reference_required' using errcode = '22023'; end if;
  if nullif(trim(p_reference), '') is not null then v_hash := encode(extensions.digest(trim(p_reference), 'sha256'), 'hex'); end if;
  update public.adult_user_verifications
    set status = p_decision, provider_code = case when p_decision = 'verified' then p_provider_code else null end,
      reference_hash = v_hash, reviewed_at = now(), reviewed_by = auth.uid(),
      verified_at = case when p_decision = 'verified' then now() else null end,
      expires_at = case when p_decision = 'verified' then p_expires_at else null end,
      updated_at = now()
    where user_id = p_user_id returning status into v_status;
  if not found then raise exception 'verification_request_not_found' using errcode = 'P0002'; end if;
  insert into public.adult_moderation_actions(actor_user_id, target_user_id, action_code, reason)
    values (auth.uid(), p_user_id,
      case p_decision when 'verified' then 'verify_user' when 'rejected' then 'reject_verification' else 'revoke_verification' end,
      'Eligibility review');
  return true;
end;
$$;

create or replace function public.adult_admin_set_features(p_reels_enabled boolean, p_live_enabled boolean)
returns boolean
language plpgsql security definer
set search_path = pg_catalog, public
set row_security = off
as $$
declare v_age_ready boolean; v_live_approved boolean; v_payment_ready boolean;
begin
  if auth.uid() is null or not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select age_assurance_ready, live_provider_approved, payment_provider_ready into v_age_ready, v_live_approved, v_payment_ready
    from public.adult_zone_settings where singleton = true;
  if coalesce(p_reels_enabled, false) and not coalesce(v_age_ready, false) then raise exception 'age_assurance_not_configured' using errcode = '55000'; end if;
  if coalesce(p_live_enabled, false) and (not coalesce(v_age_ready, false) or not coalesce(v_live_approved, false)
      or not coalesce(v_payment_ready, false)) then
    raise exception 'premium_live_readiness_gates_incomplete' using errcode = '55000'; end if;
  update public.adult_zone_settings set reels_enabled = coalesce(p_reels_enabled, false),
    live_enabled = coalesce(p_live_enabled, false), updated_by = auth.uid(), updated_at = now()
    where singleton = true;
  return found;
end;
$$;

-- All Adult tables are isolated and protected by their own row-level policies.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'adult_zone_settings','adult_user_verifications','adult_user_consents','adult_reels',
    'adult_reel_likes','adult_reel_comments','adult_reel_saves','adult_reel_views','adult_creator_follows',
    'adult_premium_live_sessions','adult_premium_live_participants','adult_premium_live_viewers','adult_premium_live_chat_messages',
    'adult_premium_live_bans','adult_premium_live_tickets','adult_content_reports','adult_moderation_actions'
  ] LOOP
    EXECUTE format('alter table public.%I enable row level security', t);
  END LOOP;
END $$;

revoke all on public.adult_zone_settings, public.adult_user_verifications, public.adult_user_consents,
  public.adult_reels, public.adult_reel_likes, public.adult_reel_comments, public.adult_reel_saves,
  public.adult_reel_views, public.adult_creator_follows, public.adult_premium_live_sessions,
  public.adult_premium_live_participants, public.adult_premium_live_viewers, public.adult_premium_live_chat_messages,
  public.adult_premium_live_bans, public.adult_premium_live_tickets, public.adult_content_reports, public.adult_moderation_actions
  from public, anon, authenticated;

grant select, update on public.adult_zone_settings to authenticated;
grant select on public.adult_user_verifications, public.adult_user_consents to authenticated;
grant select, insert, update, delete on public.adult_reels to authenticated;
grant select, insert, delete on public.adult_reel_likes, public.adult_reel_saves, public.adult_creator_follows to authenticated;
grant select, insert on public.adult_reel_comments, public.adult_reel_views to authenticated;
grant select on public.adult_premium_live_sessions, public.adult_premium_live_participants, public.adult_premium_live_viewers to authenticated;
grant select, insert on public.adult_premium_live_chat_messages to authenticated;
grant select, insert on public.adult_content_reports to authenticated;
grant select on public.adult_premium_live_bans, public.adult_moderation_actions to authenticated;
grant all on public.adult_zone_settings, public.adult_user_verifications, public.adult_user_consents,
  public.adult_reels, public.adult_reel_likes, public.adult_reel_comments, public.adult_reel_saves,
  public.adult_reel_views, public.adult_creator_follows, public.adult_premium_live_sessions,
  public.adult_premium_live_participants, public.adult_premium_live_viewers, public.adult_premium_live_chat_messages,
  public.adult_premium_live_bans, public.adult_premium_live_tickets, public.adult_content_reports, public.adult_moderation_actions to service_role;

drop policy if exists adult_settings_admin_read on public.adult_zone_settings;
create policy adult_settings_admin_read on public.adult_zone_settings for select to authenticated using (public.iqzodiac_is_admin());
create policy adult_settings_admin_update on public.adult_zone_settings for update to authenticated using (public.iqzodiac_is_admin()) with check (public.iqzodiac_is_admin());
create policy adult_verifications_owner_read on public.adult_user_verifications for select to authenticated using (user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_verifications_admin_read on public.adult_user_verifications for select to authenticated using (public.iqzodiac_is_admin());
create policy adult_consents_owner_read on public.adult_user_consents for select to authenticated using (user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_consents_admin_read on public.adult_user_consents for select to authenticated using (public.iqzodiac_is_admin());

create policy adult_reels_eligible_read on public.adult_reels for select to authenticated
  using ((status = 'published' and not is_archived and public.adult_user_can_access()) or author_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_reels_owner_insert on public.adult_reels for insert to authenticated
  with check (author_id = auth.uid() and public.adult_user_can_access()
    and public.adult_has_global_consent('publisher_terms') and status = 'pending');
create policy adult_reels_owner_update on public.adult_reels for update to authenticated
  using (author_id = auth.uid() and public.adult_user_can_access())
  with check (author_id = auth.uid() and public.adult_user_can_access());
create policy adult_reels_admin_manage on public.adult_reels for all to authenticated
  using (public.iqzodiac_is_admin()) with check (public.iqzodiac_is_admin());
create policy adult_reels_owner_delete on public.adult_reels for delete to authenticated
  using (author_id = auth.uid());

create policy adult_reel_likes_eligible_read on public.adult_reel_likes for select to authenticated using (user_id = auth.uid() or public.adult_user_can_access());
create policy adult_reel_likes_owner_insert on public.adult_reel_likes for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access() and exists (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
create policy adult_reel_likes_owner_delete on public.adult_reel_likes for delete to authenticated using (user_id = auth.uid());
create policy adult_reel_comments_eligible_read on public.adult_reel_comments for select to authenticated
  using (status = 'visible' and public.adult_user_can_access() and exists (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
create policy adult_reel_comments_owner_insert on public.adult_reel_comments for insert to authenticated
  with check (user_id = auth.uid() and status = 'visible' and public.adult_user_can_access() and exists (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
create policy adult_reel_comments_owner_delete on public.adult_reel_comments for delete to authenticated using (user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_reel_saves_owner_read on public.adult_reel_saves for select to authenticated using (user_id = auth.uid());
create policy adult_reel_saves_owner_insert on public.adult_reel_saves for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access() and exists (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
create policy adult_reel_saves_owner_delete on public.adult_reel_saves for delete to authenticated using (user_id = auth.uid());
create policy adult_reel_views_owner_read on public.adult_reel_views for select to authenticated using (user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_reel_views_owner_insert on public.adult_reel_views for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access() and exists (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
create policy adult_reel_views_owner_update on public.adult_reel_views for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy adult_creator_follows_read_own on public.adult_creator_follows for select to authenticated using (follower_id = auth.uid());
create policy adult_creator_follows_insert_own on public.adult_creator_follows for insert to authenticated
  with check (follower_id = auth.uid() and creator_id <> auth.uid() and public.adult_user_can_access());
create policy adult_creator_follows_delete_own on public.adult_creator_follows for delete to authenticated using (follower_id = auth.uid());

create policy adult_premium_live_sessions_eligible_read on public.adult_premium_live_sessions for select to authenticated
  using ((status in ('scheduled','live') and public.adult_user_can_access()) or host_user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_premium_live_sessions_host_insert on public.adult_premium_live_sessions for insert to authenticated
  with check (host_user_id = auth.uid() and public.adult_user_can_access() and public.adult_has_global_consent('publisher_terms') and status = 'scheduled');
create policy adult_premium_live_sessions_host_update on public.adult_premium_live_sessions for update to authenticated
  using (host_user_id = auth.uid() and public.adult_user_can_access()) with check (host_user_id = auth.uid() and public.adult_user_can_access());
create policy adult_premium_live_sessions_admin_manage on public.adult_premium_live_sessions for all to authenticated
  using (public.iqzodiac_is_admin()) with check (public.iqzodiac_is_admin());
create policy adult_premium_live_participants_eligible_read on public.adult_premium_live_participants for select to authenticated
  using (user_id = auth.uid() or public.iqzodiac_is_admin() or exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.host_user_id = auth.uid()));
create policy adult_premium_live_participants_owner_insert on public.adult_premium_live_participants for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access() and role = 'performer' and status = 'accepted');
create policy adult_premium_live_viewers_owner_read on public.adult_premium_live_viewers for select to authenticated
  using (user_id = auth.uid() or public.iqzodiac_is_admin() or exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.host_user_id = auth.uid()));
create policy premium_live_chat_eligible_read on public.adult_premium_live_chat_messages for select to authenticated
  using (status = 'visible' and public.adult_user_can_access() and exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.status = 'live'));
create policy premium_live_chat_eligible_insert on public.adult_premium_live_chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access() and exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.status = 'live' and s.allow_chat)
    and not exists (select 1 from public.adult_premium_live_bans b where b.live_session_id = adult_premium_live_chat_messages.live_session_id and b.user_id = auth.uid()));
create policy adult_premium_live_tickets_owner_read on public.adult_premium_live_tickets for select to authenticated
  using (user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_premium_live_bans_host_read on public.adult_premium_live_bans for select to authenticated
  using (public.iqzodiac_is_admin() or exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.host_user_id = auth.uid()));
create policy adult_reports_owner_insert on public.adult_content_reports for insert to authenticated
  with check (reporter_user_id = auth.uid() and public.adult_user_can_access());
create policy adult_reports_owner_read on public.adult_content_reports for select to authenticated using (reporter_user_id = auth.uid() or public.iqzodiac_is_admin());
create policy adult_reports_admin_update on public.adult_content_reports for update to authenticated
  using (public.iqzodiac_is_admin()) with check (public.iqzodiac_is_admin());
create policy adult_moderation_admin_read on public.adult_moderation_actions for select to authenticated using (public.iqzodiac_is_admin());

revoke all on function public.adult_user_is_verified(), public.adult_has_global_consent(text), public.adult_user_can_access(), public.adult_get_status(), public.adult_request_verification(), public.adult_record_global_consent(text,text), public.adult_admin_review_verification(uuid,text,text,text,timestamptz), public.adult_admin_set_features(boolean,boolean) from public, anon;
grant execute on function public.adult_user_is_verified(), public.adult_has_global_consent(text), public.adult_user_can_access(), public.adult_get_status(), public.adult_request_verification(), public.adult_record_global_consent(text,text) to authenticated;
grant execute on function public.adult_admin_review_verification(uuid,text,text,text,timestamptz), public.adult_admin_set_features(boolean,boolean) to authenticated;

-- Dedicated private bucket; uploaded content cannot be read anonymously.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('iqzodiac-adult-private', 'iqzodiac-adult-private', false, 524288000,
  array['video/mp4','video/webm','video/quicktime']::text[])
on conflict (id) do update set name = excluded.name, public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy adult_media_owner_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'iqzodiac-adult-private' and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] = 'reels' and public.adult_user_can_access()
    and public.adult_has_global_consent('publisher_terms'));
create policy adult_media_eligible_read on storage.objects for select to authenticated
  using (bucket_id = 'iqzodiac-adult-private' and public.adult_user_can_access()
    and exists (select 1 from public.adult_reels r where r.storage_path = storage.objects.name
      and ((r.status = 'published' and not r.is_archived) or r.author_id = auth.uid() or public.iqzodiac_is_admin())));
create policy adult_media_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'iqzodiac-adult-private' and (storage.foldername(name))[1] = auth.uid()::text and public.adult_user_can_access())
  with check (bucket_id = 'iqzodiac-adult-private' and (storage.foldername(name))[1] = auth.uid()::text and public.adult_user_can_access());
create policy adult_media_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'iqzodiac-adult-private' and ((storage.foldername(name))[1] = auth.uid()::text or public.iqzodiac_is_admin()));

-- Hardened entry points: public Adult access is gated by both eligibility and
-- independent feature switches. Client-side checks are never authoritative.
create or replace function public.adult_reels_enabled()
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$ select coalesce((select s.reels_enabled and s.age_assurance_ready from public.adult_zone_settings s where s.singleton), false) $$;

create or replace function public.premium_live_enabled()
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$ select coalesce((select s.live_enabled and s.age_assurance_ready and s.live_provider_approved
  and s.payment_provider_ready from public.adult_zone_settings s where s.singleton), false) $$;

create or replace function public.adult_uploaded_asset_matches(p_path text, p_mime text, p_size bigint)
returns boolean language sql stable security definer
set search_path = pg_catalog, public, storage set row_security = off
as $$
  select auth.uid() is not null and p_path ~ ('^' || auth.uid()::text || '/reels/[A-Za-z0-9_-]+\.(mp4|webm|mov)$')
    and exists (select 1 from storage.objects o join public.adult_zone_settings s on s.singleton
      where o.bucket_id = 'iqzodiac-adult-private' and o.name = p_path
        and (o.metadata->>'size') ~ '^[0-9]+$'
        and case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint else -1 end = p_size
        and p_size between 1 and s.reel_max_bytes
        and ((p_mime = 'video/mp4' and p_path ~ '\.mp4$')
          or (p_mime = 'video/webm' and p_path ~ '\.webm$')
          or (p_mime = 'video/quicktime' and p_path ~ '\.mov$')))
$$;

create or replace function public.adult_user_can_access_reels()
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$ select public.adult_user_can_access() and public.adult_reels_enabled() $$;

create or replace function public.adult_user_can_access_live()
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$ select public.adult_user_can_access() and public.premium_live_enabled() $$;

create or replace function public.premium_live_has_paid_ticket(p_live_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$
  select auth.uid() is not null and public.adult_user_can_access_live() and exists (
    select 1 from public.adult_premium_live_tickets t
    join public.adult_premium_live_sessions s on s.id = t.live_session_id
    where t.live_session_id = p_live_id and t.user_id = auth.uid()
      and t.status = 'paid' and t.paid_at is not null and s.status = 'live'
  )
$$;

create or replace function public.premium_live_is_consented_participant(p_live_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$
  select auth.uid() is not null and public.adult_user_can_access_live() and exists (
    select 1 from public.adult_premium_live_participants p
    join public.adult_user_consents c on c.id = p.consent_id
    join public.adult_premium_live_sessions s on s.id = p.live_session_id
    where p.live_session_id = p_live_id and p.user_id = auth.uid()
      and p.status = 'accepted' and s.status = 'live'
      and ((p.role = 'host' and c.consent_type = 'live_host')
        or (p.role = 'performer' and c.consent_type = 'live_performer'))
      and c.user_id = auth.uid() and c.context_type = 'live_session'
      and c.context_id = p_live_id and c.revoked_at is null
  )
$$;

create or replace function public.adult_has_context_consent(p_type text, p_context_id uuid)
returns boolean language sql stable security definer
set search_path = pg_catalog, public set row_security = off
as $$ select auth.uid() is not null and exists (
  select 1 from public.adult_user_consents c where c.user_id = auth.uid()
    and c.consent_type = p_type and c.context_type = 'live_session'
    and c.context_id = p_context_id and c.revoked_at is null
) $$;

create or replace function public.adult_revoke_global_consent(p_consent_type text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_consent_type not in ('zone_access','publisher_terms') then raise exception 'invalid_consent_type' using errcode = '22023'; end if;
  update public.adult_user_consents set revoked_at = now()
    where user_id = auth.uid() and consent_type = p_consent_type
      and context_type = 'global' and context_id is null and revoked_at is null;
  return found;
end;
$$;

create or replace function public.adult_admin_moderate_reel(p_reel_id uuid, p_decision text, p_reason text default null)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
begin
  if auth.uid() is null or not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  if p_decision not in ('published','rejected','removed') then raise exception 'invalid_moderation_decision' using errcode = '22023'; end if;
  if p_reason is not null and char_length(p_reason) > 2000 then raise exception 'reason_too_long' using errcode = '22023'; end if;
  update public.adult_reels set status = p_decision, moderation_note = p_reason,
    moderated_by = auth.uid(), moderated_at = now(), updated_at = now()
    where id = p_reel_id;
  if not found then raise exception 'reel_not_found' using errcode = 'P0002'; end if;
  insert into public.adult_moderation_actions(actor_user_id, target_user_id, content_type, content_id, action_code, reason)
    select auth.uid(), r.author_id, 'reel', r.id,
      case p_decision when 'published' then 'approve_reel' when 'rejected' then 'reject_reel' else 'remove_reel' end,
      p_reason from public.adult_reels r where r.id = p_reel_id;
  return true;
end;
$$;

create or replace function public.adult_record_reel_view(p_reel_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_last timestamptz;
begin
  if auth.uid() is null or not public.adult_user_can_access_reels() then raise exception 'adult_access_required' using errcode = '42501'; end if;
  perform 1 from public.adult_reels where id = p_reel_id and status = 'published' and not is_archived for update;
  if not found then raise exception 'reel_unavailable' using errcode = 'P0002'; end if;
  select last_viewed_at into v_last from public.adult_reel_views where reel_id = p_reel_id and user_id = auth.uid() for update;
  if not found then
    insert into public.adult_reel_views(reel_id, user_id) values (p_reel_id, auth.uid());
    update public.adult_reels set view_count = view_count + 1 where id = p_reel_id;
    return true;
  end if;
  if v_last < now() - interval '30 minutes' then
    update public.adult_reel_views set view_count = view_count + 1, last_viewed_at = now()
      where reel_id = p_reel_id and user_id = auth.uid();
    update public.adult_reels set view_count = view_count + 1 where id = p_reel_id;
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.premium_live_create_session(
  p_title text, p_description text, p_max_viewers integer, p_allow_chat boolean,
  p_ticket_price_cents integer, p_ticket_currency text, p_terms_version text
)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_id uuid := gen_random_uuid(); v_consent_id uuid;
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  if not public.adult_has_global_consent('publisher_terms') then raise exception 'publisher_consent_required' using errcode = '42501'; end if;
  if nullif(trim(p_title), '') is null or char_length(p_title) > 120 then raise exception 'invalid_title' using errcode = '22023'; end if;
  if p_description is null or char_length(p_description) > 2000 then raise exception 'invalid_description' using errcode = '22023'; end if;
  if p_max_viewers not between 2 and 10000 then raise exception 'invalid_viewer_limit' using errcode = '22023'; end if;
  if p_ticket_price_cents not between 1 and 100000000 then raise exception 'invalid_ticket_price' using errcode = '22023'; end if;
  if upper(trim(coalesce(p_ticket_currency, ''))) !~ '^[A-Z]{3}$' then raise exception 'invalid_ticket_currency' using errcode = '22023'; end if;
  if nullif(trim(p_terms_version), '') is null or char_length(trim(p_terms_version)) > 80 then raise exception 'live_host_consent_required' using errcode = '22023'; end if;
  insert into public.adult_premium_live_sessions(id, host_user_id, title, description, provider_room_name, max_viewers, ticket_price_cents, ticket_currency, allow_chat)
    values (v_id, auth.uid(), trim(p_title), p_description, 'iqz-premium-live-' || v_id::text,
      p_max_viewers, p_ticket_price_cents, upper(trim(p_ticket_currency)), coalesce(p_allow_chat, true));
  insert into public.adult_user_consents(user_id, consent_type, terms_version, context_type, context_id)
    values (auth.uid(), 'live_host', trim(p_terms_version), 'live_session', v_id) returning id into v_consent_id;
  insert into public.adult_premium_live_participants(live_session_id, user_id, role, status, consent_id, invited_by, accepted_at)
    values (v_id, auth.uid(), 'host', 'accepted', v_consent_id, auth.uid(), now());
  return v_id;
end;
$$;

create or replace function public.premium_live_invite_performer(p_live_id uuid, p_user_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  if p_user_id = auth.uid() then raise exception 'cannot_invite_self' using errcode = '22023'; end if;
  if not exists (select 1 from public.adult_premium_live_sessions s where s.id = p_live_id and s.host_user_id = auth.uid() and s.status = 'scheduled') then
    raise exception 'host_or_session_invalid' using errcode = '42501'; end if;
  if not exists (select 1 from public.adult_user_verifications v join public.adult_user_consents c on c.user_id = v.user_id
    where v.user_id = p_user_id and v.status = 'verified' and v.verified_at is not null and (v.expires_at is null or v.expires_at > now())
      and c.consent_type = 'zone_access' and c.context_type = 'global' and c.revoked_at is null) then
    raise exception 'performer_not_eligible' using errcode = '42501'; end if;
  insert into public.adult_premium_live_participants(live_session_id, user_id, role, status, invited_by)
    values (p_live_id, p_user_id, 'performer', 'invited', auth.uid())
    on conflict (live_session_id, user_id) do update set status = 'invited', invited_by = auth.uid(), invited_at = now(),
      consent_id = null, accepted_at = null where public.adult_premium_live_participants.status in ('declined','removed');
  return true;
end;
$$;

create or replace function public.premium_live_accept_invite(p_live_id uuid, p_terms_version text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_consent_id uuid;
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  if nullif(trim(p_terms_version), '') is null or char_length(p_terms_version) > 80 then raise exception 'performer_consent_required' using errcode = '22023'; end if;
  if not exists (select 1 from public.adult_premium_live_participants p join public.adult_premium_live_sessions s on s.id = p.live_session_id
    where p.live_session_id = p_live_id and p.user_id = auth.uid() and p.role = 'performer' and p.status = 'invited' and s.status = 'scheduled') then
    raise exception 'invitation_not_found' using errcode = 'P0002'; end if;
  insert into public.adult_user_consents(user_id, consent_type, terms_version, context_type, context_id)
    values (auth.uid(), 'live_performer', trim(p_terms_version), 'live_session', p_live_id) returning id into v_consent_id;
  update public.adult_premium_live_participants set status = 'accepted', consent_id = v_consent_id, accepted_at = now()
    where live_session_id = p_live_id and user_id = auth.uid() and status = 'invited';
  return found;
end;
$$;

create or replace function public.premium_live_start(p_live_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  if not exists (select 1 from public.adult_premium_live_sessions s join public.adult_premium_live_participants p on p.live_session_id = s.id
    where s.id = p_live_id and s.host_user_id = auth.uid() and s.status = 'scheduled' and p.user_id = auth.uid()
      and p.role = 'host' and p.status = 'accepted' and public.adult_has_context_consent('live_host', p_live_id)) then
    raise exception 'host_consent_or_session_invalid' using errcode = '42501'; end if;
  if exists (select 1 from public.adult_premium_live_participants p where p.live_session_id = p_live_id and p.role = 'performer'
      and p.status = 'accepted' and not exists (select 1 from public.adult_user_consents c
        where c.id = p.consent_id and c.user_id = p.user_id and c.consent_type = 'live_performer'
          and c.context_type = 'live_session' and c.context_id = p_live_id and c.revoked_at is null)) then
    raise exception 'performer_consent_invalid' using errcode = '42501'; end if;
  update public.adult_premium_live_sessions set status = 'live', started_at = now(), updated_at = now()
    where id = p_live_id and host_user_id = auth.uid() and status = 'scheduled';
  return found;
end;
$$;

create or replace function public.premium_live_end(p_live_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_host uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  select host_user_id into v_host from public.adult_premium_live_sessions where id = p_live_id for update;
  if not found then raise exception 'live_session_not_found' using errcode = 'P0002'; end if;
  if v_host <> auth.uid() and not public.iqzodiac_is_admin() then raise exception 'host_or_admin_required' using errcode = '42501'; end if;
  update public.adult_premium_live_sessions set status = 'ended', ended_at = now(), updated_at = now(), viewer_count = 0
    where id = p_live_id and status in ('scheduled','live');
  delete from public.adult_premium_live_viewers where live_session_id = p_live_id;
  return found;
end;
$$;

create or replace function public.premium_live_get_token_access(p_live_id uuid)
returns table(room_name text, can_publish boolean)
language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_room text; v_host uuid; v_status text; v_publish boolean := false; v_allowed boolean := false;
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  select s.provider_room_name, s.host_user_id, s.status into v_room, v_host, v_status
    from public.adult_premium_live_sessions s where s.id = p_live_id;
  if not found or v_status <> 'live' then raise exception 'live_unavailable' using errcode = 'P0002'; end if;
  if exists (select 1 from public.adult_premium_live_bans b where b.live_session_id = p_live_id and b.user_id = auth.uid()) then
    raise exception 'viewer_banned' using errcode = '42501';
  end if;
  if auth.uid() = v_host then
    select exists (select 1 from public.adult_premium_live_participants p join public.adult_user_consents c on c.id = p.consent_id
      where p.live_session_id = p_live_id and p.user_id = auth.uid() and p.role = 'host' and p.status = 'accepted'
        and c.user_id = auth.uid() and c.consent_type = 'live_host' and c.context_type = 'live_session'
        and c.context_id = p_live_id and c.revoked_at is null) into v_allowed;
    v_publish := v_allowed;
  else
    select exists (select 1 from public.adult_premium_live_participants p join public.adult_user_consents c on c.id = p.consent_id
      where p.live_session_id = p_live_id and p.user_id = auth.uid() and p.role = 'performer' and p.status = 'accepted'
        and c.user_id = auth.uid() and c.consent_type = 'live_performer' and c.context_type = 'live_session'
        and c.context_id = p_live_id and c.revoked_at is null) into v_allowed;
    if v_allowed then
      v_publish := true;
    else
      select exists (select 1 from public.adult_premium_live_viewers v
        where v.live_session_id = p_live_id and v.user_id = auth.uid())
        and public.premium_live_has_paid_ticket(p_live_id) into v_allowed;
    end if;
  end if;
  if not v_allowed then raise exception 'room_membership_or_consent_required' using errcode = '42501'; end if;
  return query select v_room, v_publish;
end;
$$;

create or replace function public.premium_live_join(p_live_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_limit integer; v_count integer; v_existing boolean; v_is_participant boolean;
begin
  if auth.uid() is null or not public.adult_user_can_access_live() then raise exception 'premium_live_access_required' using errcode = '42501'; end if;
  select max_viewers, viewer_count into v_limit, v_count from public.adult_premium_live_sessions
    where id = p_live_id and status = 'live' for update;
  if not found then raise exception 'live_unavailable' using errcode = 'P0002'; end if;
  if exists (select 1 from public.adult_premium_live_bans b where b.live_session_id = p_live_id and b.user_id = auth.uid()) then raise exception 'viewer_banned' using errcode = '42501'; end if;
  v_is_participant := public.premium_live_is_consented_participant(p_live_id);
  if v_is_participant then return true; end if;
  if not public.premium_live_has_paid_ticket(p_live_id) then raise exception 'paid_ticket_required' using errcode = '42501'; end if;
  select exists(select 1 from public.adult_premium_live_viewers v where v.live_session_id = p_live_id and v.user_id = auth.uid()) into v_existing;
  if not v_existing and v_count >= v_limit then raise exception 'live_full' using errcode = 'P0001'; end if;
  insert into public.adult_premium_live_viewers(live_session_id, user_id) values (p_live_id, auth.uid())
    on conflict (live_session_id, user_id) do update set last_seen_at = now();
  if not v_existing then update public.adult_premium_live_sessions set viewer_count = viewer_count + 1 where id = p_live_id; end if;
  return true;
end;
$$;

create or replace function public.premium_live_leave(p_live_id uuid)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_deleted integer;
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  delete from public.adult_premium_live_viewers where live_session_id = p_live_id and user_id = auth.uid();
  get diagnostics v_deleted = row_count;
  if v_deleted > 0 then update public.adult_premium_live_sessions set viewer_count = greatest(0, viewer_count - 1) where id = p_live_id; end if;
  return v_deleted > 0;
end;
$$;

-- Called only by the trusted payment webhook after provider signature and
-- payment-status validation. Unique session/user and provider IDs make retries safe.
create or replace function public.premium_live_confirm_ticket_payment(
  p_live_id uuid, p_user_id uuid, p_provider_code text,
  p_checkout_id text, p_event_id text, p_amount_cents integer, p_currency text
)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
declare v_price integer; v_currency text; v_ticket_id uuid; v_existing public.adult_premium_live_tickets%rowtype;
begin
  if auth.role() <> 'service_role' then raise exception 'trusted_payment_backend_required' using errcode = '42501'; end if;
  if not coalesce((select s.payment_provider_ready from public.adult_zone_settings s where s.singleton), false) then
    raise exception 'payment_provider_not_ready' using errcode = '55000';
  end if;
  if nullif(trim(p_provider_code), '') is null or char_length(p_provider_code) > 40
    or nullif(trim(p_checkout_id), '') is null or char_length(p_checkout_id) > 200
    or nullif(trim(p_event_id), '') is null or char_length(p_event_id) > 200 then
    raise exception 'invalid_payment_reference' using errcode = '22023';
  end if;
  select ticket_price_cents, ticket_currency into v_price, v_currency
    from public.adult_premium_live_sessions where id = p_live_id and status in ('scheduled','live');
  if not found then raise exception 'live_session_not_payable' using errcode = 'P0002'; end if;
  if p_amount_cents <> v_price or upper(trim(coalesce(p_currency, ''))) <> v_currency then
    raise exception 'ticket_payment_amount_mismatch' using errcode = '22023';
  end if;
  insert into public.adult_premium_live_tickets(live_session_id,user_id,amount_cents,currency,provider_code,
      provider_checkout_id,provider_event_id,status,paid_at,updated_at)
    values (p_live_id,p_user_id,p_amount_cents,v_currency,trim(p_provider_code),trim(p_checkout_id),
      trim(p_event_id),'paid',now(),now())
    on conflict do nothing
    returning id into v_ticket_id;
  if v_ticket_id is not null then return v_ticket_id; end if;
  select * into v_existing from public.adult_premium_live_tickets
    where live_session_id = p_live_id and user_id = p_user_id;
  if not found or v_existing.status <> 'paid' or v_existing.amount_cents <> p_amount_cents
    or v_existing.currency <> v_currency or v_existing.provider_code <> trim(p_provider_code)
    or v_existing.provider_checkout_id <> trim(p_checkout_id)
    or v_existing.provider_event_id <> trim(p_event_id) then
    raise exception 'ticket_payment_conflict' using errcode = '23505';
  end if;
  return v_existing.id;
end;
$$;

create or replace function public.adult_admin_set_limits(p_max_bytes bigint, p_max_duration_seconds integer)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public set row_security = off
as $$
begin
  if auth.uid() is null or not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  if p_max_bytes not between 1048576 and 524288000 or p_max_duration_seconds not between 5 and 900 then raise exception 'invalid_upload_limits' using errcode = '22023'; end if;
  update public.adult_zone_settings set reel_max_bytes = p_max_bytes,
    reel_max_duration_seconds = p_max_duration_seconds, updated_by = auth.uid(), updated_at = now() where singleton = true;
  return found;
end;
$$;

-- Replace permissive read policies with feature-gated versions. Admin review is
-- independent of the administrator's own Adult eligibility.
drop policy adult_reels_eligible_read on public.adult_reels;
create policy adult_reels_eligible_read on public.adult_reels for select to authenticated
  using ((status = 'published' and not is_archived and public.adult_user_can_access_reels())
    or (author_id = auth.uid() and public.adult_user_can_access()) or public.iqzodiac_is_admin());
drop policy adult_premium_live_sessions_eligible_read on public.adult_premium_live_sessions;
create policy adult_premium_live_sessions_eligible_read on public.adult_premium_live_sessions for select to authenticated
  using ((status in ('scheduled','live') and public.adult_user_can_access_live())
    or (host_user_id = auth.uid() and public.adult_user_can_access()) or public.iqzodiac_is_admin());
drop policy adult_reel_likes_eligible_read on public.adult_reel_likes;
create policy adult_reel_likes_eligible_read on public.adult_reel_likes for select to authenticated
  using (user_id = auth.uid() or public.adult_user_can_access_reels());
drop policy adult_reel_likes_owner_insert on public.adult_reel_likes;
create policy adult_reel_likes_owner_insert on public.adult_reel_likes for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access_reels() and exists
    (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
drop policy adult_reel_comments_eligible_read on public.adult_reel_comments;
create policy adult_reel_comments_eligible_read on public.adult_reel_comments for select to authenticated
  using (status = 'visible' and public.adult_user_can_access_reels() and exists
    (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
drop policy adult_reel_comments_owner_insert on public.adult_reel_comments;
create policy adult_reel_comments_owner_insert on public.adult_reel_comments for insert to authenticated
  with check (user_id = auth.uid() and status = 'visible' and public.adult_user_can_access_reels() and exists
    (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
drop policy adult_reel_saves_owner_insert on public.adult_reel_saves;
create policy adult_reel_saves_owner_insert on public.adult_reel_saves for insert to authenticated
  with check (user_id = auth.uid() and public.adult_user_can_access_reels() and exists
    (select 1 from public.adult_reels r where r.id = reel_id and r.status = 'published' and not r.is_archived));
drop policy adult_creator_follows_insert_own on public.adult_creator_follows;
create policy adult_creator_follows_insert_own on public.adult_creator_follows for insert to authenticated
  with check (follower_id = auth.uid() and creator_id <> auth.uid() and public.adult_user_can_access_reels());
drop policy premium_live_chat_eligible_read on public.adult_premium_live_chat_messages;
create policy premium_live_chat_eligible_read on public.adult_premium_live_chat_messages for select to authenticated
  using (status = 'visible' and public.adult_user_can_access_live()
    and (public.premium_live_has_paid_ticket(live_session_id) or public.premium_live_is_consented_participant(live_session_id)));
drop policy premium_live_chat_eligible_insert on public.adult_premium_live_chat_messages;
create policy premium_live_chat_eligible_insert on public.adult_premium_live_chat_messages for insert to authenticated
  with check (user_id = auth.uid() and status = 'visible' and public.adult_user_can_access_live()
    and exists (select 1 from public.adult_premium_live_sessions s where s.id = live_session_id and s.status = 'live' and s.allow_chat)
    and (public.premium_live_has_paid_ticket(live_session_id) or public.premium_live_is_consented_participant(live_session_id))
    and not exists (select 1 from public.adult_premium_live_bans b where b.live_session_id = adult_premium_live_chat_messages.live_session_id and b.user_id = auth.uid()));

drop policy adult_media_eligible_read on storage.objects;
create policy adult_media_eligible_read on storage.objects for select to authenticated
  using (bucket_id = 'iqzodiac-adult-private' and exists (
    select 1 from public.adult_reels r where r.storage_path = storage.objects.name and (
      (r.status = 'published' and not r.is_archived and public.adult_user_can_access_reels())
      or (r.author_id = auth.uid() and public.adult_user_can_access())
      or public.iqzodiac_is_admin())));
drop policy adult_media_owner_upload on storage.objects;
create policy adult_media_owner_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'iqzodiac-adult-private'
    and name ~ ('^' || auth.uid()::text || '/reels/[A-Za-z0-9_-]+\.(mp4|webm|mov)$')
    and (metadata->>'size') ~ '^[0-9]+$'
    and case when (metadata->>'size') ~ '^[0-9]+$' then (metadata->>'size')::bigint else -1 end <= coalesce((select s.reel_max_bytes from public.adult_zone_settings s where s.singleton), 52428800)
    and public.adult_user_can_access_reels() and public.adult_has_global_consent('publisher_terms'));
drop policy adult_media_owner_update on storage.objects;

drop policy adult_reels_owner_insert on public.adult_reels;
create policy adult_reels_owner_insert on public.adult_reels for insert to authenticated
  with check (author_id = auth.uid() and status = 'pending' and not is_archived
    and public.adult_user_can_access_reels() and public.adult_has_global_consent('publisher_terms')
    and media_size_bytes <= coalesce((select s.reel_max_bytes from public.adult_zone_settings s where s.singleton), 52428800)
    and duration_seconds <= coalesce((select s.reel_max_duration_seconds from public.adult_zone_settings s where s.singleton), 180)
    and public.adult_uploaded_asset_matches(storage_path, media_mime, media_size_bytes));

-- Least privilege: clients cannot set moderation fields/statuses or write
-- counters, participants, viewer memberships, verification outcomes, or consent.
revoke all on public.adult_zone_settings, public.adult_user_verifications, public.adult_user_consents,
  public.adult_reels, public.adult_reel_likes, public.adult_reel_comments, public.adult_reel_saves,
  public.adult_reel_views, public.adult_creator_follows, public.adult_premium_live_sessions,
  public.adult_premium_live_participants, public.adult_premium_live_viewers, public.adult_premium_live_chat_messages,
  public.adult_premium_live_bans, public.adult_premium_live_tickets, public.adult_content_reports, public.adult_moderation_actions from authenticated;
grant select on public.adult_zone_settings, public.adult_user_verifications, public.adult_user_consents,
  public.adult_reels, public.adult_reel_likes, public.adult_reel_comments, public.adult_reel_saves,
  public.adult_reel_views, public.adult_creator_follows, public.adult_premium_live_sessions,
  public.adult_premium_live_participants, public.adult_premium_live_viewers, public.adult_premium_live_chat_messages,
  public.adult_premium_live_bans, public.adult_content_reports, public.adult_moderation_actions to authenticated;
grant delete on public.adult_reels to authenticated;
grant insert (author_id,title,caption,storage_path,media_mime,media_size_bytes,duration_seconds) on public.adult_reels to authenticated;
grant update (title,caption,is_archived) on public.adult_reels to authenticated;
grant select,insert,delete on public.adult_reel_likes, public.adult_reel_saves, public.adult_creator_follows to authenticated;
grant insert (reel_id,user_id,parent_id,body), delete on public.adult_reel_comments to authenticated;
grant insert (live_session_id,user_id,body) on public.adult_premium_live_chat_messages to authenticated;
grant insert (reporter_user_id,content_type,content_id,reported_user_id,reason_code,details) on public.adult_content_reports to authenticated;
grant update (status,reviewed_by,reviewed_at) on public.adult_content_reports to authenticated;
grant select (id,live_session_id,user_id,amount_cents,currency,status,paid_at,created_at,updated_at)
  on public.adult_premium_live_tickets to authenticated;

revoke all on function public.adult_reels_enabled(), public.premium_live_enabled(), public.adult_user_can_access_reels(),
  public.adult_user_can_access_live(), public.adult_has_context_consent(text,uuid), public.adult_revoke_global_consent(text),
  public.premium_live_has_paid_ticket(uuid), public.premium_live_is_consented_participant(uuid),
  public.adult_uploaded_asset_matches(text,text,bigint),
  public.adult_admin_moderate_reel(uuid,text,text), public.adult_record_reel_view(uuid),
  public.premium_live_create_session(text,text,integer,boolean,integer,text,text), public.premium_live_invite_performer(uuid,uuid),
  public.premium_live_accept_invite(uuid,text), public.premium_live_start(uuid), public.premium_live_end(uuid),
  public.premium_live_get_token_access(uuid), public.premium_live_join(uuid), public.premium_live_leave(uuid),
  public.premium_live_confirm_ticket_payment(uuid,uuid,text,text,text,integer,text),
  public.adult_admin_set_limits(bigint,integer) from public, anon, authenticated;
grant execute on function public.adult_reels_enabled(), public.premium_live_enabled(), public.adult_user_can_access_reels(),
  public.adult_user_can_access_live(), public.adult_revoke_global_consent(text), public.adult_record_reel_view(uuid),
  public.premium_live_has_paid_ticket(uuid), public.premium_live_is_consented_participant(uuid),
  public.adult_uploaded_asset_matches(text,text,bigint),
  public.premium_live_create_session(text,text,integer,boolean,integer,text,text), public.premium_live_invite_performer(uuid,uuid),
  public.premium_live_accept_invite(uuid,text), public.premium_live_start(uuid), public.premium_live_end(uuid),
  public.premium_live_get_token_access(uuid), public.premium_live_join(uuid), public.premium_live_leave(uuid) to authenticated;
grant execute on function public.adult_admin_moderate_reel(uuid,text,text), public.adult_admin_set_limits(bigint,integer) to authenticated;
grant execute on function public.premium_live_confirm_ticket_payment(uuid,uuid,text,text,text,integer,text) to service_role;

commit;
