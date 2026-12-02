-- Defense in depth: Visual Builder CSS is intentionally same-origin and self-contained.
-- Reject network imports/URLs and executable CSS constructs even when a client bypasses the UI validator.
create or replace function public.iqzodiac_visual_builder_validate_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if coalesce(new.draft_css, '') ~* '(@import|@font-face|url[[:space:]]*\(|expression[[:space:]]*\(|javascript[[:space:]]*:|data:|https?:|<\/?style)' then
    raise exception 'visual_builder_css_not_allowed' using errcode = '22023';
  end if;
  if coalesce(new.published_css, '') ~* '(@import|@font-face|url[[:space:]]*\(|expression[[:space:]]*\(|javascript[[:space:]]*:|data:|https?:|<\/?style)' then
    raise exception 'visual_builder_css_not_allowed' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists visual_builder_documents_validate_code on public.visual_builder_documents;
create trigger visual_builder_documents_validate_code
before insert or update of draft_css, published_css on public.visual_builder_documents
for each row execute function public.iqzodiac_visual_builder_validate_code();
