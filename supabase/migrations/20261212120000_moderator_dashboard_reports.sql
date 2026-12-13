begin;

create table if not exists public.admin_panel_section_reports (
  id uuid primary key default gen_random_uuid(),
  section_key text not null check (section_key in ('reels','videos','news')),
  content_id uuid not null,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam','harassment','copyright','misinformation','unsafe','other')),
  details text not null default '' check (char_length(details) <= 1200),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists admin_panel_section_reports_inbox_idx
  on public.admin_panel_section_reports(section_key, status, created_at desc);
create index if not exists admin_panel_section_reports_reporter_idx
  on public.admin_panel_section_reports(reporter_id, created_at desc);
create unique index if not exists admin_panel_section_reports_one_open_per_user_idx
  on public.admin_panel_section_reports(reporter_id, section_key, content_id)
  where status in ('open','reviewing');

alter table public.admin_panel_section_reports enable row level security;
revoke all on public.admin_panel_section_reports from anon, authenticated;
grant all on public.admin_panel_section_reports to service_role;

alter table public.notifications drop constraint if exists notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check
  check (notification_type in (
    'post_like', 'post_comment', 'private_message', 'profile_like', 'profile_follow',
    'comment_reply', 'reel_like', 'reel_comment', 'friend_request', 'admin_content_warning',
    'admin_moderator_assigned'
  )) not valid;

create or replace function public.iqzodiac_notify_panel_moderator_assignment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.is_active
     and new.granted_by is not null
     and new.granted_by <> new.user_id
     and (tg_op = 'INSERT' or old.is_active is distinct from true or new.granted_at is distinct from old.granted_at) then
    insert into public.notifications(recipient_id, actor_id, notification_type, message)
    values (
      new.user_id,
      new.granted_by,
      'admin_moderator_assigned',
      'تم اختيارك من طرف صاحب الموقع للإشراف على أقسام محددة. افتح ملفك الشخصي ثم لوحة المشرف لمعرفة صلاحياتك.'
    );
  end if;
  return new;
end;
$$;

revoke all on function public.iqzodiac_notify_panel_moderator_assignment() from public, anon, authenticated;
drop trigger if exists admin_panel_moderator_assignment_notification on public.admin_panel_moderators;
create trigger admin_panel_moderator_assignment_notification
after insert or update of is_active, granted_at on public.admin_panel_moderators
for each row execute function public.iqzodiac_notify_panel_moderator_assignment();

comment on table public.admin_panel_section_reports is
  'Section reports submitted by signed-in users. All access is mediated by the moderator-reports Edge Function and per-section reports scopes.';

commit;
