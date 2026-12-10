begin;

create table if not exists public.vip_user_section_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  section_key text not null check (section_key in (
    'live_streaming', 'coin_purchases', 'gift_sending', 'payouts', 'paid_live_admissions'
  )),
  is_allowed boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, section_key)
);

create index if not exists vip_user_section_access_key_user_idx
  on public.vip_user_section_access(section_key, user_id);

alter table public.vip_user_section_access enable row level security;
alter table public.vip_user_section_access force row level security;
revoke all on public.vip_user_section_access from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.vip_user_section_access from authenticated;
grant select on public.vip_user_section_access to authenticated;
grant all on public.vip_user_section_access to service_role;
drop policy if exists vip_user_section_access_self_read on public.vip_user_section_access;
create policy vip_user_section_access_self_read on public.vip_user_section_access
  for select to authenticated using (user_id = auth.uid());

create or replace function public.iqzodiac_admin_list_vip_users()
returns table (
  user_id uuid,
  email text,
  is_active boolean,
  granted_at timestamptz,
  display_name text,
  handle text,
  sections jsonb
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select r.user_id,
    u.email::text,
    r.is_active,
    r.granted_at,
    coalesce(nullif(trim(p.display_name), ''), nullif(concat_ws(' ', nullif(trim(p.first_name), ''), nullif(trim(p.last_name), '')), ''), u.email::text, 'مستخدم بلا اسم'),
    coalesce(p.handle, ''),
    jsonb_build_object(
      'live_streaming', coalesce((select a.is_allowed from public.vip_user_section_access a where a.user_id = r.user_id and a.section_key = 'live_streaming'), true),
      'coin_purchases', coalesce((select a.is_allowed from public.vip_user_section_access a where a.user_id = r.user_id and a.section_key = 'coin_purchases'), true),
      'gift_sending', coalesce((select a.is_allowed from public.vip_user_section_access a where a.user_id = r.user_id and a.section_key = 'gift_sending'), true),
      'payouts', coalesce((select a.is_allowed from public.vip_user_section_access a where a.user_id = r.user_id and a.section_key = 'payouts'), true),
      'paid_live_admissions', coalesce((select a.is_allowed from public.vip_user_section_access a where a.user_id = r.user_id and a.section_key = 'paid_live_admissions'), true)
    )
  from public.vip_user_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.user_id = r.user_id
  where r.role = 'vip'
  order by r.is_active desc, r.granted_at desc
  limit 1000;
$$;
revoke all on function public.iqzodiac_admin_list_vip_users() from public, anon, authenticated;
grant execute on function public.iqzodiac_admin_list_vip_users() to service_role;

create or replace function public.iqzodiac_vip_has_feature(p_feature_key text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select coalesce(
    auth.uid() is not null
    and p_feature_key = any(array[
      'live_streaming', 'coin_purchases', 'gift_sending', 'payouts', 'paid_live_admissions'
    ]::text[])
    and (
      public.iqzodiac_vip_has_role('admin')
      or (
        public.iqzodiac_vip_has_role('vip')
        and coalesce((
          select a.is_allowed
          from public.vip_user_section_access a
          where a.user_id = auth.uid() and a.section_key = p_feature_key
        ), true)
      )
    ),
    false
  );
$$;
revoke all on function public.iqzodiac_vip_has_feature(text) from public, anon;
grant execute on function public.iqzodiac_vip_has_feature(text) to authenticated;

create or replace function public.iqzodiac_create_live_session(
  p_title text, p_description text, p_category text,
  p_visibility text default 'public', p_room_settings jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_id uuid;
  v_visibility text := case when p_visibility = 'private' then 'private' else 'public' end;
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if public.iqzodiac_vip_has_role('vip') and not public.iqzodiac_vip_has_feature('live_streaming') then
    raise exception 'vip_feature_access_denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vip_feature_status where singleton = true and live_streaming_enabled = true) then
    raise exception 'live_streaming_disabled';
  end if;
  insert into public.vip_live_sessions(host_user_id, title, description, category, status, visibility, room_settings)
  values (
    auth.uid(),
    left(trim(coalesce(p_title, '')), 120),
    left(coalesce(p_description, ''), 2000),
    left(trim(coalesce(p_category, 'ترفيه')), 80),
    'scheduled',
    v_visibility,
    jsonb_build_object(
      'max_viewers', greatest(2, least(coalesce((p_room_settings->>'max_viewers')::integer, 100), 10000)),
      'allow_chat', coalesce((p_room_settings->>'allow_chat')::boolean, true),
      'welcome_message', left(coalesce(p_room_settings->>'welcome_message', ''), 180)
    )
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.iqzodiac_create_live_session(text, text, text, text, jsonb) from public, anon;
grant execute on function public.iqzodiac_create_live_session(text, text, text, text, jsonb) to authenticated;

create or replace function public.iqzodiac_start_live_session(p_live_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if public.iqzodiac_vip_has_role('vip') and not public.iqzodiac_vip_has_feature('live_streaming') then
    raise exception 'vip_feature_access_denied' using errcode = '42501';
  end if;
  update public.vip_live_sessions
  set status = 'live', started_at = coalesce(started_at, now()), updated_at = now()
  where id = p_live_session_id
    and host_user_id = auth.uid()
    and status in ('scheduled', 'live');
  return found;
end;
$$;
revoke all on function public.iqzodiac_start_live_session(uuid) from public, anon;
grant execute on function public.iqzodiac_start_live_session(uuid) to authenticated;

create or replace function public.iqzodiac_send_live_gift(
  p_live_session_id uuid, p_gift_id uuid, p_quantity integer default 1,
  p_idempotency_key text default null, p_message text default null
) returns public.vip_gift_transactions
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_sender uuid := auth.uid(); v_session public.vip_live_sessions%rowtype; v_gift public.vip_gifts%rowtype;
  v_wallet public.vip_wallets%rowtype; v_rule public.vip_gift_conversion_settings%rowtype;
  v_existing public.vip_gift_transactions%rowtype; v_tx public.vip_gift_transactions%rowtype;
  v_total bigint; v_total_usd numeric(14,2); v_creator numeric(14,2); v_platform numeric(14,2);
  v_ledger_id uuid;
begin
  if v_sender is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not public.iqzodiac_vip_has_feature('gift_sending') then raise exception 'vip_feature_access_denied' using errcode='42501'; end if;
  if p_quantity is null or p_quantity not between 1 and 20 then raise exception 'invalid_quantity' using errcode='22023'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 8 and 200 then raise exception 'invalid_idempotency_key' using errcode='22023'; end if;
  if p_message is not null and char_length(p_message) > 500 then raise exception 'message_too_long' using errcode='22023'; end if;
  if not exists (select 1 from public.vip_feature_status where singleton and live_streaming_enabled and gift_sending_enabled and live_provider_ready and gift_backend_ready) then raise exception 'gift_backend_not_ready' using errcode='55000'; end if;
  select * into v_existing from public.vip_gift_transactions where idempotency_key=trim(p_idempotency_key) limit 1;
  if found then if v_existing.sender_user_id <> v_sender or v_existing.live_session_id <> p_live_session_id or v_existing.gift_id <> p_gift_id or v_existing.quantity <> p_quantity then raise exception 'idempotency_key_conflict' using errcode='23505'; end if; return v_existing; end if;
  select * into v_session from public.vip_live_sessions where id=p_live_session_id and status='live' for share;
  if not found then raise exception 'live_session_not_active' using errcode='55000'; end if;
  if v_session.host_user_id = v_sender then raise exception 'self_gifting_not_allowed' using errcode='22023'; end if;
  select * into v_gift from public.vip_gifts where id=p_gift_id and is_active for share;
  if not found then raise exception 'gift_not_available' using errcode='22023'; end if;
  select * into v_rule from public.vip_gift_conversion_settings where singleton=true;
  v_total := v_gift.price_coins * p_quantity;
  v_total_usd := round(v_gift.usd_value * p_quantity, 2);
  v_creator := round(v_total_usd * v_rule.creator_share_percent / 100, 2);
  v_platform := v_total_usd - v_creator;
  perform pg_advisory_xact_lock(hashtextextended(v_sender::text, 0));
  select * into v_wallet from public.vip_wallets where user_id=v_sender for update;
  if not found or v_wallet.spendable_coins < v_total then raise exception 'insufficient_coins' using errcode='22023'; end if;
  update public.vip_wallets set spendable_coins=spendable_coins-v_total, updated_at=now() where user_id=v_sender;
  insert into public.vip_gift_transactions(sender_user_id,recipient_user_id,live_session_id,gift_id,gift_code_snapshot,gift_name_snapshot,price_coins_snapshot,creator_share_percent,platform_share_percent,creator_share_coins,platform_share_coins,status,idempotency_key,settled_at,quantity,total_price_coins,usd_value_snapshot,total_usd_value,creator_earnings_usd,platform_commission_usd,message)
  values(v_sender,v_session.host_user_id,p_live_session_id,v_gift.id,v_gift.gift_code,coalesce(v_gift.name_en,v_gift.name),v_gift.price_coins,v_rule.creator_share_percent,v_rule.platform_share_percent,round(v_gift.price_coins*p_quantity*v_rule.creator_share_percent/100),v_total-round(v_gift.price_coins*p_quantity*v_rule.creator_share_percent/100),'settled',trim(p_idempotency_key),now(),p_quantity,v_total,v_gift.usd_value,v_total_usd,v_creator,v_platform,nullif(trim(p_message),'')) returning * into v_tx;
  insert into public.vip_wallet_ledger(user_id,delta_coins,entry_type,reference_type,reference_id,idempotency_key,actor_user_id) values(v_sender,-v_total,'gift_debit','gift_transaction',v_tx.id,'gift-debit:'||trim(p_idempotency_key),v_sender);
  insert into public.vip_gift_earnings_usd_ledger(gift_transaction_id,creator_user_id,recognized_gross_usd,creator_share_percent,platform_share_percent,creator_earnings_usd,platform_commission_usd) values(v_tx.id,v_session.host_user_id,v_total_usd,v_rule.creator_share_percent,v_rule.platform_share_percent,v_creator,v_platform) returning id into v_ledger_id;
  return v_tx;
end;
$$;
revoke all on function public.iqzodiac_send_live_gift(uuid,uuid,integer,text,text) from public, anon;
grant execute on function public.iqzodiac_send_live_gift(uuid,uuid,integer,text,text) to authenticated;

create or replace function public.iqzodiac_admin_set_vip_access(
  p_actor_id uuid,
  p_user_id uuid,
  p_sections jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_key text;
  v_value jsonb;
  v_allowed_keys text[] := array[
    'live_streaming', 'coin_purchases', 'gift_sending', 'payouts', 'paid_live_admissions'
  ];
begin
  if p_actor_id is null or not exists (
    select 1 from public.salon_owner_roles where user_id = p_actor_id and role = 'owner'
  ) then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'vip_user_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.salon_owner_roles where user_id = p_user_id and role = 'owner') then
    raise exception 'owner_account_protected' using errcode = '42501';
  end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'object' then
    raise exception 'invalid_vip_sections' using errcode = '22023';
  end if;
  if jsonb_object_length(p_sections) <> cardinality(v_allowed_keys) then
    raise exception 'invalid_vip_sections' using errcode = '22023';
  end if;
  for v_key, v_value in select key, value from jsonb_each(p_sections) loop
    if not (v_key = any(v_allowed_keys)) or jsonb_typeof(v_value) <> 'boolean' then
      raise exception 'invalid_vip_sections' using errcode = '22023';
    end if;
  end loop;

  insert into public.vip_user_roles(user_id, role, is_active, granted_by)
  values (p_user_id, 'vip', true, p_actor_id)
  on conflict (user_id, role) do update set is_active = true;

  foreach v_key in array v_allowed_keys loop
    insert into public.vip_user_section_access(user_id, section_key, is_allowed, updated_by, updated_at)
    values (p_user_id, v_key, (p_sections ->> v_key)::boolean, p_actor_id, now())
    on conflict (user_id, section_key) do update
      set is_allowed = excluded.is_allowed, updated_by = excluded.updated_by, updated_at = now();
  end loop;

  insert into public.vip_admin_audit_log(actor_user_id, action_code, entity_type, entity_id, metadata)
  values (p_actor_id, 'set_user_vip_sections', 'vip_user_role', p_user_id, jsonb_build_object('sections', p_sections));
end;
$$;
revoke all on function public.iqzodiac_admin_set_vip_access(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.iqzodiac_admin_set_vip_access(uuid, uuid, jsonb) to service_role;

create or replace function public.iqzodiac_admin_remove_vip_user(
  p_actor_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_deleted_user_id uuid;
begin
  if p_actor_id is null or not exists (
    select 1 from public.salon_owner_roles where user_id = p_actor_id and role = 'owner'
  ) then
    raise exception 'owner_required' using errcode = '42501';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'vip_user_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.salon_owner_roles where user_id = p_user_id and role = 'owner') then
    raise exception 'owner_account_protected' using errcode = '42501';
  end if;

  delete from public.vip_user_roles
  where user_id = p_user_id and role = 'vip'
  returning user_id into v_deleted_user_id;
  if v_deleted_user_id is null then
    raise exception 'vip_role_not_found' using errcode = 'P0002';
  end if;
  delete from public.vip_user_section_access where user_id = p_user_id;
  insert into public.vip_admin_audit_log(actor_user_id, action_code, entity_type, entity_id, metadata)
  values (p_actor_id, 'remove_user_vip_role', 'vip_user_role', p_user_id, '{}'::jsonb);
end;
$$;
revoke all on function public.iqzodiac_admin_remove_vip_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.iqzodiac_admin_remove_vip_user(uuid, uuid) to service_role;

-- Respect per-user permissions when listing the VIP coin catalog, gift catalog and payout settings.
drop policy if exists vip_coin_packages_read_active_vip on public.vip_coin_packages;
create policy vip_coin_packages_read_active_vip on public.vip_coin_packages
  for select to authenticated using (public.iqzodiac_is_admin() or (is_active and public.iqzodiac_vip_has_feature('coin_purchases')));
drop policy if exists vip_gifts_read_admin_control_center on public.vip_gifts;
create policy vip_gifts_read_admin_control_center on public.vip_gifts
  for select to authenticated using (public.iqzodiac_is_admin() or (is_active and public.iqzodiac_vip_has_feature('gift_sending')));
drop policy if exists vip_revenue_share_read_active_vip on public.vip_revenue_share_settings;
create policy vip_revenue_share_read_active_vip on public.vip_revenue_share_settings
  for select to authenticated using (public.iqzodiac_is_admin() or (is_active and public.iqzodiac_vip_has_feature('payouts')));

comment on table public.vip_user_section_access is
  'Per-user allow/deny overrides for VIP features. An absent row defaults to allowed for active VIP members; writes use owner-checked service functions only.';
comment on function public.iqzodiac_vip_has_feature(text) is
  'Returns whether the authenticated active VIP member is allowed to use a specific VIP feature.';

commit;
