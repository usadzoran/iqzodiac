-- Additive, reversible Visual Website Builder storage and guarded workflows.
-- Original IQZodiac HTML/CSS/JavaScript and existing content tables remain untouched.

create table if not exists public.visual_builder_permissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);

create table if not exists public.visual_builder_documents (
  id uuid primary key default gen_random_uuid(),
  page_key text not null unique check (page_key ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(page_key) <= 80),
  page_path text not null check (char_length(trim(page_path)) between 1 and 240),
  page_name text not null check (char_length(trim(page_name)) between 1 and 160),
  draft_config jsonb not null default '{}'::jsonb check (jsonb_typeof(draft_config) = 'object'),
  published_config jsonb not null default '{}'::jsonb check (jsonb_typeof(published_config) = 'object'),
  draft_css text not null default '' check (char_length(draft_css) <= 120000),
  published_css text not null default '' check (char_length(published_css) <= 120000),
  draft_script text not null default '' check (char_length(draft_script) <= 120000),
  published_script text not null default '' check (char_length(published_script) <= 120000),
  draft_revision integer not null default 0 check (draft_revision >= 0),
  published_revision integer not null default 0 check (published_revision >= 0),
  draft_updated_by uuid references auth.users(id) on delete set null,
  draft_updated_at timestamptz,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  custom_scripts_enabled boolean not null default false,
  emergency_scripts_disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists visual_builder_documents_page_path_idx
  on public.visual_builder_documents(page_path);

create table if not exists public.visual_builder_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.visual_builder_documents(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  version_kind text not null check (version_kind in ('pre_publish', 'published', 'pre_restore', 'manual_snapshot')),
  description text not null default '' check (char_length(description) <= 500),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, version_number)
);

create index if not exists visual_builder_versions_document_created_idx
  on public.visual_builder_versions(document_id, created_at desc);

alter table public.visual_builder_permissions enable row level security;
alter table public.visual_builder_permissions force row level security;
alter table public.visual_builder_documents enable row level security;
alter table public.visual_builder_documents force row level security;
alter table public.visual_builder_versions enable row level security;
alter table public.visual_builder_versions force row level security;

revoke all on table public.visual_builder_permissions from anon, authenticated;
revoke all on table public.visual_builder_documents from anon, authenticated;
revoke all on table public.visual_builder_versions from anon, authenticated;
grant select on table public.visual_builder_documents to authenticated;
grant select on table public.visual_builder_versions to authenticated;

create or replace function public.iqzodiac_visual_builder_can_manage()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(public.iqzodiac_is_admin(), false)
    or exists (
      select 1
      from public.visual_builder_permissions p
      where p.user_id = auth.uid() and p.is_active = true
    );
$$;
revoke all on function public.iqzodiac_visual_builder_can_manage() from public;
grant execute on function public.iqzodiac_visual_builder_can_manage() to anon, authenticated;

create or replace function public.iqzodiac_visual_builder_snapshot(
  p_config jsonb,
  p_css text,
  p_script text,
  p_custom_scripts_enabled boolean,
  p_emergency_scripts_disabled boolean
)
returns jsonb
language sql
immutable
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'config', coalesce(p_config, '{}'::jsonb),
    'css', coalesce(p_css, ''),
    'script', coalesce(p_script, ''),
    'custom_scripts_enabled', coalesce(p_custom_scripts_enabled, false),
    'emergency_scripts_disabled', coalesce(p_emergency_scripts_disabled, false)
  );
$$;
revoke all on function public.iqzodiac_visual_builder_snapshot(jsonb, text, text, boolean, boolean) from public;

drop policy if exists visual_builder_documents_manager_read on public.visual_builder_documents;
create policy visual_builder_documents_manager_read on public.visual_builder_documents
  for select to authenticated
  using (public.iqzodiac_visual_builder_can_manage());

drop policy if exists visual_builder_versions_manager_read on public.visual_builder_versions;
create policy visual_builder_versions_manager_read on public.visual_builder_versions
  for select to authenticated
  using (public.iqzodiac_visual_builder_can_manage());

create or replace function public.iqzodiac_get_published_visual_builder(p_page_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.visual_builder_documents;
begin
  if p_page_key is null or p_page_key !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    return null;
  end if;
  select * into v
  from public.visual_builder_documents
  where page_key = p_page_key
  limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'page_key', v.page_key,
    'page_path', v.page_path,
    'config', coalesce(v.published_config, '{}'::jsonb),
    'css', coalesce(v.published_css, ''),
    'published_revision', v.published_revision,
    'published_at', v.published_at
  );
end;
$$;
revoke all on function public.iqzodiac_get_published_visual_builder(text) from public;
grant execute on function public.iqzodiac_get_published_visual_builder(text) to anon, authenticated;

create or replace function public.iqzodiac_visual_builder_save_draft(
  p_page_key text,
  p_page_path text,
  p_page_name text,
  p_config jsonb,
  p_css text,
  p_script text,
  p_expected_draft_revision integer default null
)
returns public.visual_builder_documents
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.visual_builder_documents;
  v_user uuid := auth.uid();
  v_key text := lower(trim(coalesce(p_page_key, '')));
  v_path text := trim(coalesce(p_page_path, ''));
  v_name text := trim(coalesce(p_page_name, ''));
  v_css text := coalesce(p_css, '');
  v_script text := coalesce(p_script, '');
begin
  if v_user is null or not public.iqzodiac_visual_builder_can_manage() then
    raise exception 'visual_builder_permission_required' using errcode = '42501';
  end if;
  if v_key !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' or char_length(v_key) > 80 then
    raise exception 'invalid_visual_builder_page_key' using errcode = '22023';
  end if;
  if char_length(v_path) not between 1 and 240 or v_path !~ '^/[A-Za-z0-9._~/?=&%-]+$' then
    raise exception 'invalid_visual_builder_page_path' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 160 then
    raise exception 'invalid_visual_builder_page_name' using errcode = '22023';
  end if;
  if p_config is null or jsonb_typeof(p_config) <> 'object' or octet_length(p_config::text) > 500000 then
    raise exception 'invalid_visual_builder_config' using errcode = '22023';
  end if;
  if char_length(v_css) > 120000 or char_length(v_script) > 120000 then
    raise exception 'visual_builder_code_too_large' using errcode = '22023';
  end if;

  select * into v
  from public.visual_builder_documents
  where page_key = v_key
  for update;

  if not found then
    if p_expected_draft_revision is not null and p_expected_draft_revision <> 0 then
      raise exception 'visual_builder_revision_conflict' using errcode = '40001';
    end if;
    insert into public.visual_builder_documents(
      page_key, page_path, page_name, draft_config, draft_css, draft_script,
      draft_revision, draft_updated_by, draft_updated_at, updated_at
    ) values (
      v_key, v_path, v_name, p_config, v_css, v_script,
      1, v_user, now(), now()
    ) returning * into v;
  else
    if p_expected_draft_revision is not null and v.draft_revision <> p_expected_draft_revision then
      raise exception 'visual_builder_revision_conflict' using errcode = '40001';
    end if;
    update public.visual_builder_documents
    set page_path = v_path,
        page_name = v_name,
        draft_config = p_config,
        draft_css = v_css,
        draft_script = v_script,
        draft_revision = v.draft_revision + 1,
        draft_updated_by = v_user,
        draft_updated_at = now(),
        updated_at = now()
    where id = v.id
    returning * into v;
  end if;
  return v;
end;
$$;
revoke all on function public.iqzodiac_visual_builder_save_draft(text, text, text, jsonb, text, text, integer) from public, anon;
grant execute on function public.iqzodiac_visual_builder_save_draft(text, text, text, jsonb, text, text, integer) to authenticated;

create or replace function public.iqzodiac_visual_builder_publish(
  p_page_key text,
  p_expected_draft_revision integer,
  p_description text default ''
)
returns public.visual_builder_documents
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.visual_builder_documents;
  v_user uuid := auth.uid();
  v_next integer;
  v_description text := left(trim(coalesce(p_description, '')), 500);
  v_previous jsonb;
  v_next_published jsonb;
begin
  if v_user is null or not public.iqzodiac_visual_builder_can_manage() then
    raise exception 'visual_builder_permission_required' using errcode = '42501';
  end if;
  select * into v from public.visual_builder_documents where page_key = lower(trim(p_page_key)) for update;
  if not found then raise exception 'visual_builder_document_not_found' using errcode = 'P0002'; end if;
  if p_expected_draft_revision is null or v.draft_revision <> p_expected_draft_revision then
    raise exception 'visual_builder_revision_conflict' using errcode = '40001';
  end if;

  v_previous := public.iqzodiac_visual_builder_snapshot(
    v.published_config, v.published_css, v.published_script,
    v.custom_scripts_enabled, v.emergency_scripts_disabled
  );
  select coalesce(max(version_number), 0) + 1 into v_next
  from public.visual_builder_versions where document_id = v.id;
  insert into public.visual_builder_versions(document_id, version_number, version_kind, description, snapshot, created_by)
  values (v.id, v_next, 'pre_publish', coalesce(v_description, ''), v_previous, v_user);

  update public.visual_builder_documents
  set published_config = draft_config,
      published_css = draft_css,
      published_script = draft_script,
      published_revision = draft_revision,
      published_by = v_user,
      published_at = now(),
      updated_at = now()
  where id = v.id
  returning * into v;

  v_next_published := public.iqzodiac_visual_builder_snapshot(
    v.published_config, v.published_css, v.published_script,
    v.custom_scripts_enabled, v.emergency_scripts_disabled
  );
  insert into public.visual_builder_versions(document_id, version_number, version_kind, description, snapshot, created_by)
  values (v.id, v_next + 1, 'published', coalesce(v_description, 'Published Visual Builder changes'), v_next_published, v_user);
  return v;
end;
$$;
revoke all on function public.iqzodiac_visual_builder_publish(text, integer, text) from public, anon;
grant execute on function public.iqzodiac_visual_builder_publish(text, integer, text) to authenticated;

create or replace function public.iqzodiac_visual_builder_restore_version(
  p_page_key text,
  p_version_id uuid,
  p_expected_draft_revision integer,
  p_restore_published boolean default false
)
returns public.visual_builder_documents
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.visual_builder_documents;
  r public.visual_builder_versions;
  v_user uuid := auth.uid();
  v_next integer;
  v_config jsonb;
  v_css text;
  v_script text;
  v_enabled boolean;
  v_emergency boolean;
begin
  if v_user is null or not public.iqzodiac_visual_builder_can_manage() then
    raise exception 'visual_builder_permission_required' using errcode = '42501';
  end if;
  select * into v from public.visual_builder_documents where page_key = lower(trim(p_page_key)) for update;
  if not found then raise exception 'visual_builder_document_not_found' using errcode = 'P0002'; end if;
  if p_expected_draft_revision is null or v.draft_revision <> p_expected_draft_revision then
    raise exception 'visual_builder_revision_conflict' using errcode = '40001';
  end if;
  select * into r from public.visual_builder_versions where id = p_version_id and document_id = v.id limit 1;
  if not found then raise exception 'visual_builder_version_not_found' using errcode = 'P0002'; end if;
  v_config := coalesce(r.snapshot->'config', '{}'::jsonb);
  v_css := coalesce(r.snapshot->>'css', '');
  v_script := coalesce(r.snapshot->>'script', '');
  v_enabled := coalesce((r.snapshot->>'custom_scripts_enabled')::boolean, false);
  v_emergency := coalesce((r.snapshot->>'emergency_scripts_disabled')::boolean, false);

  select coalesce(max(version_number), 0) + 1 into v_next
  from public.visual_builder_versions where document_id = v.id;
  insert into public.visual_builder_versions(document_id, version_number, version_kind, description, snapshot, created_by)
  values (
    v.id, v_next, 'pre_restore', 'Snapshot before restoring version ' || r.version_number,
    public.iqzodiac_visual_builder_snapshot(
      case when p_restore_published then v.published_config else v.draft_config end,
      case when p_restore_published then v.published_css else v.draft_css end,
      case when p_restore_published then v.published_script else v.draft_script end,
      v.custom_scripts_enabled, v.emergency_scripts_disabled
    ), v_user
  );

  update public.visual_builder_documents
  set draft_config = v_config,
      draft_css = v_css,
      draft_script = v_script,
      draft_revision = v.draft_revision + 1,
      draft_updated_by = v_user,
      draft_updated_at = now(),
      published_config = case when p_restore_published then v_config else published_config end,
      published_css = case when p_restore_published then v_css else published_css end,
      published_script = case when p_restore_published then v_script else published_script end,
      published_revision = case when p_restore_published then published_revision + 1 else published_revision end,
      published_by = case when p_restore_published then v_user else published_by end,
      published_at = case when p_restore_published then now() else published_at end,
      custom_scripts_enabled = case when p_restore_published then v_enabled else custom_scripts_enabled end,
      emergency_scripts_disabled = case when p_restore_published then v_emergency else emergency_scripts_disabled end,
      updated_at = now()
  where id = v.id
  returning * into v;
  return v;
end;
$$;
revoke all on function public.iqzodiac_visual_builder_restore_version(text, uuid, integer, boolean) from public, anon;
grant execute on function public.iqzodiac_visual_builder_restore_version(text, uuid, integer, boolean) to authenticated;

create or replace function public.iqzodiac_visual_builder_set_script_state(
  p_page_key text,
  p_enabled boolean,
  p_emergency_disabled boolean
)
returns public.visual_builder_documents
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.visual_builder_documents;
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.iqzodiac_visual_builder_can_manage() then
    raise exception 'visual_builder_permission_required' using errcode = '42501';
  end if;
  update public.visual_builder_documents
  set custom_scripts_enabled = coalesce(p_enabled, false),
      emergency_scripts_disabled = coalesce(p_emergency_disabled, true),
      updated_at = now()
  where page_key = lower(trim(p_page_key))
  returning * into v;
  if not found then raise exception 'visual_builder_document_not_found' using errcode = 'P0002'; end if;
  return v;
end;
$$;
revoke all on function public.iqzodiac_visual_builder_set_script_state(text, boolean, boolean) from public, anon;
grant execute on function public.iqzodiac_visual_builder_set_script_state(text, boolean, boolean) to authenticated;

create or replace function public.iqzodiac_admin_list_visual_builder_permissions()
returns table (
  user_id uuid,
  email text,
  is_active boolean,
  granted_at timestamptz,
  revoked_at timestamptz,
  display_name text,
  handle text
)
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
begin
  if not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  return query
    select p.user_id, u.email::text, p.is_active, p.granted_at, p.revoked_at,
           pr.display_name, pr.handle
    from public.visual_builder_permissions p
    join auth.users u on u.id = p.user_id
    left join public.profiles pr on pr.user_id = p.user_id
    order by p.is_active desc, p.granted_at desc
    limit 300;
end;
$$;
revoke all on function public.iqzodiac_admin_list_visual_builder_permissions() from public, anon;
grant execute on function public.iqzodiac_admin_list_visual_builder_permissions() to authenticated;

create or replace function public.iqzodiac_admin_set_visual_builder_permission(
  p_email text,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_catalog
as $$
declare
  v_uid uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_active boolean := coalesce(p_is_active, false);
begin
  if not public.iqzodiac_is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  if char_length(v_email) not between 5 and 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  select id into v_uid from auth.users where lower(email) = v_email and email_confirmed_at is not null limit 1;
  if v_uid is null then raise exception 'confirmed_user_not_found' using errcode = 'P0002'; end if;
  if v_active then
    insert into public.visual_builder_permissions(user_id, is_active, granted_by, granted_at, revoked_by, revoked_at)
    values (v_uid, true, auth.uid(), now(), null, null)
    on conflict (user_id) do update set is_active = true, granted_by = auth.uid(), granted_at = now(), revoked_by = null, revoked_at = null;
  else
    update public.visual_builder_permissions
    set is_active = false, revoked_by = auth.uid(), revoked_at = now()
    where user_id = v_uid;
    if not found then raise exception 'visual_builder_permission_not_found' using errcode = 'P0002'; end if;
  end if;
  perform public.iqzodiac_admin_audit(
    case when v_active then 'grant_visual_builder_permission' else 'revoke_visual_builder_permission' end,
    'visual_builder_permission', v_uid,
    jsonb_build_object('email', v_email, 'is_active', v_active)
  );
  return jsonb_build_object('user_id', v_uid, 'email', v_email, 'is_active', v_active);
end;
$$;
revoke all on function public.iqzodiac_admin_set_visual_builder_permission(text, boolean) from public, anon;
grant execute on function public.iqzodiac_admin_set_visual_builder_permission(text, boolean) to authenticated;

create or replace function public.iqzodiac_visual_builder_touch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists visual_builder_documents_touch on public.visual_builder_documents;
create trigger visual_builder_documents_touch
before update on public.visual_builder_documents
for each row execute function public.iqzodiac_visual_builder_touch();
