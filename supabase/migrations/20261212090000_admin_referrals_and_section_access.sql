-- Referral administration UI read API and current user's section-access summary.
-- Standard users and existing personal referrals retain the site's current public access.

alter table public.referral_links
  add column if not exists access_mode text not null default 'standard';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'referral_links_access_mode_check'
      and conrelid = 'public.referral_links'::regclass
  ) then
    alter table public.referral_links
      add constraint referral_links_access_mode_check check (access_mode in ('standard', 'restricted'));
  end if;
end;
$$;

create or replace function public.iqzodiac_admin_create_referral_link(
  p_label text,
  p_owner_email text default null,
  p_max_signups integer default null,
  p_expires_at timestamptz default null,
  p_scopes jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  x uuid;
  o uuid;
  t text;
  s jsonb;
begin
  if not public.iqzodiac_is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_label, ''))) not between 1 and 120 then
    raise exception 'invalid_label' using errcode = '22023';
  end if;
  if p_owner_email is not null and trim(p_owner_email) <> '' then
    select id into o from auth.users where lower(email) = lower(trim(p_owner_email)) limit 1;
    if o is null then raise exception 'owner_not_found' using errcode = 'P0002'; end if;
  end if;
  if o is null then
    if p_max_signups is distinct from 1 then
      raise exception 'one_signup_required' using errcode = '22023';
    end if;
    if jsonb_typeof(coalesce(p_scopes, '[]'::jsonb)) <> 'array' then
      raise exception 'sections_array_required' using errcode = '22023';
    end if;
    if jsonb_array_length(coalesce(p_scopes, '[]'::jsonb)) = 0 then
      raise exception 'sections_required' using errcode = '22023';
    end if;
  end if;

  insert into public.referral_links(owner_user_id, created_by, label, token, max_signups, expires_at, access_mode)
  values(o, auth.uid(), trim(p_label), public.iqzodiac_referral_token(), p_max_signups, p_expires_at, case when o is null then 'restricted' else 'standard' end)
  returning id, token into x, t;

  for s in select value from jsonb_array_elements(coalesce(p_scopes, '[]'::jsonb)) loop
    if not exists(select 1 from public.access_sections where key = s->>'section_key' and is_active) then
      raise exception 'invalid_section' using errcode = '22023';
    end if;
    insert into public.referral_link_scopes(referral_link_id, section_key, permission_key)
    values(x, s->>'section_key', coalesce(s->>'permission_key', 'view'));
  end loop;

  insert into public.referral_audit_log(actor_user_id, action_code, entity_type, entity_id, metadata)
  values(auth.uid(), 'referral_created', 'referral_link', x, jsonb_build_object('label', trim(p_label), 'scope_count', jsonb_array_length(coalesce(p_scopes, '[]'::jsonb))));
  return jsonb_build_object('id', x, 'token', t);
end;
$$;
revoke all on function public.iqzodiac_admin_create_referral_link(text, text, integer, timestamptz, jsonb) from public, anon;
grant execute on function public.iqzodiac_admin_create_referral_link(text, text, integer, timestamptz, jsonb) to authenticated;

create or replace function public.iqzodiac_admin_list_section_referral_links()
returns table(
  id uuid,
  label text,
  token text,
  status text,
  max_signups integer,
  signup_count integer,
  expires_at timestamptz,
  created_at timestamptz,
  scopes jsonb,
  invitee_email text,
  invitee_name text
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if not public.iqzodiac_is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  return query
  select
    l.id,
    l.label,
    l.token,
    l.status,
    l.max_signups,
    l.signup_count,
    l.expires_at,
    l.created_at,
    coalesce((
      select jsonb_agg(jsonb_build_object('section_key', s.section_key, 'permission_key', s.permission_key) order by s.section_key)
      from public.referral_link_scopes s
      where s.referral_link_id = l.id
    ), '[]'::jsonb),
    u.email::text,
    coalesce(p.display_name, p.handle)
  from public.referral_links l
  left join lateral (
    select r.user_id
    from public.user_referrals r
    where r.referral_link_id = l.id and r.status = 'confirmed'
    order by r.confirmed_at desc nulls last
    limit 1
  ) r on true
  left join auth.users u on u.id = r.user_id
  left join public.profiles p on p.user_id = r.user_id
  where l.access_mode = 'restricted'
  order by l.created_at desc
  limit 500;
end;
$$;
revoke all on function public.iqzodiac_admin_list_section_referral_links() from public, anon;
grant execute on function public.iqzodiac_admin_list_section_referral_links() to authenticated;

create or replace function public.iqzodiac_my_section_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_restricted boolean := false;
  v_sections jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('restricted', false, 'sections', '[]'::jsonb);
  end if;

  if public.iqzodiac_is_admin() then
    return jsonb_build_object('restricted', false, 'sections', '[]'::jsonb);
  end if;

  select exists (
    select 1
    from public.user_referrals r
    join public.referral_links l on l.id = r.referral_link_id
    where r.user_id = auth.uid()
      and r.status = 'confirmed'
      and l.access_mode = 'restricted'
  ) into v_restricted;

  if not v_restricted then
    return jsonb_build_object('restricted', false, 'sections', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(x.key order by x.sort_order, x.key), '[]'::jsonb)
    into v_sections
  from (
    select distinct a.key, a.sort_order
    from public.user_access_scopes s
    join public.access_sections a on a.key = s.section_key
    where s.user_id = auth.uid()
      and s.is_active
      and s.permission_key in ('view', 'create', 'edit', 'delete', 'moderate', 'reports')
  ) x;

  return jsonb_build_object('restricted', true, 'sections', v_sections);
end;
$$;
revoke all on function public.iqzodiac_my_section_access() from public, anon;
grant execute on function public.iqzodiac_my_section_access() to authenticated;

create or replace function public.iqzodiac_has_access(p_section text, p_permission text default 'view')
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_catalog
as $$
  select
    coalesce(public.iqzodiac_is_admin(), false)
    or not exists (
      select 1
      from public.user_referrals r
      join public.referral_links l on l.id = r.referral_link_id
      where r.user_id = auth.uid()
        and r.status = 'confirmed'
        and l.access_mode = 'restricted'
    )
    or exists (
      select 1
      from public.user_access_scopes s
      where s.user_id = auth.uid()
        and s.section_key = p_section
        and s.is_active
        and (
          s.permission_key = p_permission
          or (p_permission = 'view' and s.permission_key in ('view', 'create', 'edit', 'delete', 'moderate', 'reports'))
        )
    );
$$;
revoke all on function public.iqzodiac_has_access(text, text) from public, anon;
grant execute on function public.iqzodiac_has_access(text, text) to authenticated;
