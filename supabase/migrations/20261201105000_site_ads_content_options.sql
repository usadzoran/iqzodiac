-- Additive Ads Studio fields. Existing ads keep their current HTML behavior and values.
alter table public.site_ads
  add column if not exists ad_type text not null default 'html',
  add column if not exists title text not null default '',
  add column if not exists description text not null default '',
  add column if not exists cta_text text not null default '',
  add column if not exists destination_url text,
  add column if not exists open_in_new_tab boolean not null default true,
  add column if not exists size_preset text not null default 'responsive',
  add column if not exists embed_url text;

alter table public.site_ads drop constraint if exists site_ads_ad_type_allowed;
alter table public.site_ads add constraint site_ads_ad_type_allowed check (ad_type in ('html','embed'));
alter table public.site_ads drop constraint if exists site_ads_size_preset_allowed;
alter table public.site_ads add constraint site_ads_size_preset_allowed check (size_preset in ('leaderboard','medium_rectangle','square','half_page','billboard','responsive'));
alter table public.site_ads drop constraint if exists site_ads_destination_url_allowed;
alter table public.site_ads add constraint site_ads_destination_url_allowed check (destination_url is null or destination_url ~* '^https?://');
alter table public.site_ads drop constraint if exists site_ads_embed_url_allowed;
alter table public.site_ads add constraint site_ads_embed_url_allowed check (embed_url is null or embed_url ~* '^https?://');
