begin;

-- Publicly inert readiness record for the announced Coming Soon page.
-- All access switches remain false until age assurance, provider approval,
-- and the payment integration are configured through an approved workflow.
create table if not exists public.adult_zone_settings (
  singleton boolean primary key default true check (singleton),
  reels_enabled boolean not null default false,
  live_enabled boolean not null default false,
  age_assurance_ready boolean not null default false,
  live_provider_approved boolean not null default false,
  payment_provider_ready boolean not null default false,
  require_manual_moderation boolean not null default true,
  reel_max_bytes bigint not null default 52428800 check (reel_max_bytes between 1048576 and 524288000),
  reel_max_duration_seconds integer not null default 180 check (reel_max_duration_seconds between 5 and 900),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.adult_zone_settings(singleton) values (true) on conflict (singleton) do nothing;

alter table public.adult_zone_settings enable row level security;
revoke all on public.adult_zone_settings from public, anon, authenticated;
grant select on public.adult_zone_settings to authenticated;
drop policy if exists adult_settings_admin_read on public.adult_zone_settings;
create policy adult_settings_admin_read on public.adult_zone_settings for select to authenticated
  using (public.iqzodiac_is_admin());

commit;
