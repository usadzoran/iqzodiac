begin;

alter table public.reels
  add column if not exists is_archived boolean not null default false;

create index if not exists reels_author_archive_created_idx
  on public.reels(author_id, is_archived, created_at desc);

-- A restrictive policy applies in addition to all existing permissive policies,
-- including the referral section's ALL policy.
drop policy if exists reels_archive_visibility_guard on public.reels;
create policy reels_archive_visibility_guard on public.reels
  as restrictive
  for select to authenticated
  using (is_archived = false or auth.uid() = author_id or public.iqzodiac_is_admin());

comment on column public.reels.is_archived is
  'When true, hides the Reel from public feeds and profiles while preserving the media for owner restoration.';

commit;
