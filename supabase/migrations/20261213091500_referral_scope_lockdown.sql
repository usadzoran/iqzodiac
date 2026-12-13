-- A restricted referral's own scopes are authoritative for that account.
-- Unrelated manual scopes cannot reopen a section excluded by its invite.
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
    from public.user_referrals r
    join public.referral_links l on l.id = r.referral_link_id
    join public.user_access_scopes s
      on s.user_id = r.user_id
     and s.source_referral_id = r.referral_link_id
    join public.access_sections a on a.key = s.section_key
    where r.user_id = auth.uid()
      and r.status = 'confirmed'
      and l.access_mode = 'restricted'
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
      from public.user_referrals r
      join public.referral_links l on l.id = r.referral_link_id
      join public.user_access_scopes s
        on s.user_id = r.user_id
       and s.source_referral_id = r.referral_link_id
      where r.user_id = auth.uid()
        and r.status = 'confirmed'
        and l.access_mode = 'restricted'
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
