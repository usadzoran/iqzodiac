-- Additive moderator roles for the existing IQZodiac admin panel.
-- Deliberately separate from site_content_moderators and room/live moderators.

create table if not exists public.admin_panel_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);

create table if not exists public.admin_panel_moderator_scopes (
  user_id uuid not null references public.admin_panel_moderators(user_id) on delete cascade,
  section_key text not null check (section_key in ('reels','videos','news','visual-builder')),
  can_view boolean not null default false,
  can_edit boolean not null default false,
  can_create boolean not null default false,
  can_moderate boolean not null default false,
  can_reports boolean not null default false,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, section_key),
  check (can_edit or can_create or can_moderate or can_reports or can_view)
);

alter table public.admin_panel_moderators enable row level security;
alter table public.admin_panel_moderator_scopes enable row level security;
revoke all on table public.admin_panel_moderators, public.admin_panel_moderator_scopes from anon, authenticated;

create or replace function public.iqzodiac_has_admin_panel_scope(p_section text, p_permission text default 'view')
returns boolean language sql stable security definer
set search_path = public, pg_catalog
as $$
  select coalesce(public.iqzodiac_is_admin(), false)
    or exists (
      select 1 from public.admin_panel_moderators m
      join public.admin_panel_moderator_scopes s on s.user_id = m.user_id
      where m.user_id = auth.uid() and m.is_active = true
        and s.section_key = p_section
        and case p_permission
          when 'view' then s.can_view or s.can_edit or s.can_create or s.can_moderate or s.can_reports
          when 'edit' then s.can_edit
          when 'create' then s.can_create
          when 'moderate' then s.can_moderate
          when 'reports' then s.can_reports
          else false
        end
    );
$$;
revoke all on function public.iqzodiac_has_admin_panel_scope(text,text) from public;
grant execute on function public.iqzodiac_has_admin_panel_scope(text,text) to authenticated;

create or replace function public.iqzodiac_my_admin_panel_access()
returns jsonb language sql stable security definer
set search_path = public, pg_catalog
as $$
  select case when coalesce(public.iqzodiac_is_admin(), false) then
    jsonb_build_object('role','owner','sections',jsonb_build_object(
      'reels',jsonb_build_object('view',true,'edit',true,'create',true,'moderate',true,'reports',true),
      'videos',jsonb_build_object('view',true,'edit',true,'create',true,'moderate',true,'reports',true),
      'news',jsonb_build_object('view',true,'edit',true,'create',true,'moderate',true,'reports',true),
      'visual-builder',jsonb_build_object('view',true,'edit',true,'create',true,'moderate',true,'reports',true)
    ))
  else jsonb_build_object('role', case when exists (select 1 from public.admin_panel_moderators where user_id=auth.uid() and is_active) then 'moderator' else 'none' end,
    'sections', coalesce((select jsonb_object_agg(section_key, jsonb_build_object('view',can_view,'edit',can_edit,'create',can_create,'moderate',can_moderate,'reports',can_reports)) from public.admin_panel_moderator_scopes where user_id=auth.uid()), '{}'::jsonb)) end;
$$;
revoke all on function public.iqzodiac_my_admin_panel_access() from public, anon;
grant execute on function public.iqzodiac_my_admin_panel_access() to authenticated;

create or replace function public.iqzodiac_admin_list_panel_moderators()
returns table (user_id uuid, email text, is_active boolean, granted_at timestamptz, revoked_at timestamptz, display_name text, handle text, scopes jsonb)
language plpgsql security definer set search_path = public, auth, pg_catalog
as $$
begin
  if not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  return query select m.user_id,u.email::text,m.is_active,m.granted_at,m.revoked_at,p.display_name,p.handle,
    coalesce((select jsonb_object_agg(s.section_key,jsonb_build_object('view',s.can_view,'edit',s.can_edit,'create',s.can_create,'moderate',s.can_moderate,'reports',s.can_reports)) from public.admin_panel_moderator_scopes s where s.user_id=m.user_id),'{}'::jsonb)
    from public.admin_panel_moderators m join auth.users u on u.id=m.user_id left join public.profiles p on p.user_id=m.user_id
    order by m.is_active desc,m.granted_at desc limit 300;
end; $$;
revoke all on function public.iqzodiac_admin_list_panel_moderators() from public, anon;
grant execute on function public.iqzodiac_admin_list_panel_moderators() to authenticated;

create or replace function public.iqzodiac_admin_set_panel_moderator(p_email text, p_is_active boolean, p_scopes jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, auth, pg_catalog
as $$
declare v_uid uuid; v_email text; v_section text; v_data jsonb; v_any boolean := false;
begin
  if not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode='42501'; end if;
  v_email := lower(trim(coalesce(p_email,'')));
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'invalid_email' using errcode='22023'; end if;
  select id,lower(email) into v_uid,v_email from auth.users where lower(email)=v_email and email_confirmed_at is not null limit 1;
  if v_uid is null then raise exception 'confirmed_user_not_found' using errcode='P0002'; end if;
  if exists(select 1 from public.salon_owner_roles where user_id=v_uid and role='owner') then raise exception 'owner_account_protected' using errcode='42501'; end if;
  insert into public.admin_panel_moderators(user_id,is_active,granted_by,granted_at,revoked_by,revoked_at) values(v_uid,coalesce(p_is_active,true),auth.uid(),now(),null,null)
    on conflict(user_id) do update set is_active=excluded.is_active,granted_by=auth.uid(),granted_at=now(),revoked_by=null,revoked_at=null;
  delete from public.admin_panel_moderator_scopes where user_id=v_uid;
  if coalesce(p_is_active,true) then
    for v_section,v_data in select key,value from jsonb_each(coalesce(p_scopes,'{}'::jsonb)) loop
      if v_section not in ('reels','videos','news','visual-builder') then raise exception 'invalid_admin_panel_section' using errcode='22023'; end if;
      if coalesce((v_data->>'view')::boolean,false) or coalesce((v_data->>'edit')::boolean,false) or coalesce((v_data->>'create')::boolean,false) or coalesce((v_data->>'moderate')::boolean,false) or coalesce((v_data->>'reports')::boolean,false) then v_any := true; end if;
      insert into public.admin_panel_moderator_scopes(user_id,section_key,can_view,can_edit,can_create,can_moderate,can_reports,granted_by)
      values(v_uid,v_section,coalesce((v_data->>'view')::boolean,false),coalesce((v_data->>'edit')::boolean,false),coalesce((v_data->>'create')::boolean,false),coalesce((v_data->>'moderate')::boolean,false),coalesce((v_data->>'reports')::boolean,false),auth.uid());
    end loop;
    if not v_any then raise exception 'admin_panel_scopes_required' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('user_id',v_uid,'email',v_email,'is_active',coalesce(p_is_active,true));
end; $$;
revoke all on function public.iqzodiac_admin_set_panel_moderator(text,boolean,jsonb) from public, anon;
grant execute on function public.iqzodiac_admin_set_panel_moderator(text,boolean,jsonb) to authenticated;

-- Visual Builder RPCs use the same additive scope in addition to existing grants.
create or replace function public.iqzodiac_visual_builder_can_manage()
returns boolean language sql stable security definer set search_path=public,pg_catalog
as $$ select coalesce(public.iqzodiac_is_admin(),false) or exists(select 1 from public.visual_builder_permissions p where p.user_id=auth.uid() and p.is_active=true) or public.iqzodiac_has_admin_panel_scope('visual-builder','edit') or public.iqzodiac_has_admin_panel_scope('visual-builder','create'); $$;
revoke all on function public.iqzodiac_visual_builder_can_manage() from public;
grant execute on function public.iqzodiac_visual_builder_can_manage() to anon, authenticated;
