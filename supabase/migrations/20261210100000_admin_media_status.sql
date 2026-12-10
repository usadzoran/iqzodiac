begin;

-- Reels need the same moderation lifecycle already used by the video library.
alter table public.reels add column if not exists status text not null default 'published';
alter table public.reels drop constraint if exists reels_status_check;
alter table public.reels add constraint reels_status_check check (status in ('pending', 'published'));
create index if not exists reels_status_created_idx on public.reels(status, created_at desc);

drop policy if exists reels_authenticated_read on public.reels;
create policy reels_authenticated_read on public.reels
  for select to authenticated using (status = 'published' or auth.uid() = author_id or public.iqzodiac_is_admin());

commit;
