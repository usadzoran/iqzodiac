begin;

create table if not exists public.reel_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null check (char_length(trim(name_en)) between 1 and 80),
  name_ar text not null check (char_length(trim(name_ar)) between 1 and 80),
  is_active boolean not null default true,
  sort_order integer not null default 500 check (sort_order between 0 and 10000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.reels add column if not exists category_id uuid;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.reels'::regclass and conname = 'reels_category_id_fkey'
  ) then
    alter table public.reels add constraint reels_category_id_fkey
      foreign key (category_id) references public.reel_categories(id) on delete set null;
  end if;
end;
$$;
create index if not exists reels_category_created_idx on public.reels(category_id, created_at desc);

alter table public.reel_categories enable row level security;
revoke all on public.reel_categories from public, anon, authenticated;
grant select on public.reel_categories to anon, authenticated;
grant all on public.reel_categories to service_role;
drop policy if exists reel_categories_active_read on public.reel_categories;
create policy reel_categories_active_read on public.reel_categories
  for select to anon, authenticated using (is_active);

create table if not exists public.admin_media_warnings (
  id uuid primary key default gen_random_uuid(),
  media_type text not null check (media_type in ('reel', 'video')),
  media_id uuid not null,
  media_label text not null check (char_length(trim(media_label)) between 1 and 180),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(trim(message)) between 1 and 450),
  created_at timestamptz not null default now()
);
create index if not exists admin_media_warnings_recipient_created_idx
  on public.admin_media_warnings(recipient_id, created_at desc);

alter table public.admin_media_warnings enable row level security;
revoke all on public.admin_media_warnings from public, anon, authenticated;
grant select on public.admin_media_warnings to authenticated;
grant all on public.admin_media_warnings to service_role;
drop policy if exists admin_media_warnings_recipient_read on public.admin_media_warnings;
create policy admin_media_warnings_recipient_read on public.admin_media_warnings
  for select to authenticated using (recipient_id = auth.uid());

alter table public.notifications
  add column if not exists video_id uuid,
  add column if not exists admin_media_warning_id uuid;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifications'::regclass and conname = 'notifications_video_id_fkey'
  ) then
    alter table public.notifications add constraint notifications_video_id_fkey
      foreign key (video_id) references public.videos(id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.notifications'::regclass and conname = 'notifications_admin_media_warning_id_fkey'
  ) then
    alter table public.notifications add constraint notifications_admin_media_warning_id_fkey
      foreign key (admin_media_warning_id) references public.admin_media_warnings(id) on delete cascade;
  end if;
end;
$$;

alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check
  check (notification_type in (
    'post_like', 'post_comment', 'private_message', 'profile_like', 'profile_follow',
    'comment_reply', 'reel_like', 'reel_comment', 'friend_request', 'admin_content_warning'
  )) not valid;

create index if not exists notifications_video_warning_idx
  on public.notifications(video_id, created_at desc)
  where notification_type = 'admin_content_warning' and video_id is not null;
create index if not exists notifications_admin_warning_idx
  on public.notifications(admin_media_warning_id)
  where admin_media_warning_id is not null;

comment on table public.admin_media_warnings is
  'Owner-created moderation warning records. Writes are performed by the owner-checked admin-media Edge Function.';
comment on column public.reels.category_id is
  'Optional administrative Reel category. Public category reads are restricted to active categories.';

commit;
