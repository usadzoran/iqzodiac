-- PostgreSQL POSIX regular expressions do not support JavaScript's (?:...) groups.
-- Replace the invalid page-key constraint and guarded functions without touching data.
alter table public.visual_builder_documents
  drop constraint if exists visual_builder_documents_page_key_check;

alter table public.visual_builder_documents
  add constraint visual_builder_documents_page_key_check
  check (page_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(page_key) <= 80);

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
  if p_page_key is null or p_page_key !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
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
  if v_key !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_key) > 80 then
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

revoke all on function public.iqzodiac_get_published_visual_builder(text) from public;
grant execute on function public.iqzodiac_get_published_visual_builder(text) to anon, authenticated;
revoke all on function public.iqzodiac_visual_builder_save_draft(text, text, text, jsonb, text, text, integer) from public, anon;
grant execute on function public.iqzodiac_visual_builder_save_draft(text, text, text, jsonb, text, text, integer) to authenticated;
