-- Enforce referral section scopes on the server for authenticated users.
-- Existing permissive policies remain intact; this restrictive policy is ANDed
-- with them. Ordinary users/admins retain their current access because
-- iqzodiac_has_access() returns true unless a confirmed restricted referral
-- applies to the current user.
do $migration$
declare
  item record;
  policy_name text;
begin
  for item in
    select * from (values
      ('posts', 'home'),
      ('comments', 'home'),
      ('post_likes', 'home'),
      ('post_saves', 'home'),
      ('matches', 'match'),
      ('match_likes', 'match'),
      ('match_skips', 'match'),
      ('daily_moods', 'daily'),
      ('discover_news_articles', 'discover'),
      ('discover_news_sources', 'discover'),
      ('marketplace_categories', 'marketplace'),
      ('marketplace_listing_images', 'marketplace'),
      ('marketplace_listings', 'marketplace'),
      ('marketplace_reviews', 'marketplace'),
      ('marketplace_favorites', 'marketplace'),
      ('reels', 'reels'),
      ('reel_categories', 'reels'),
      ('reel_comments', 'reels'),
      ('reel_likes', 'reels'),
      ('reel_saves', 'reels'),
      ('reel_views', 'reels'),
      ('videos', 'videos'),
      ('video_categories', 'videos'),
      ('video_comments', 'videos'),
      ('video_reactions', 'videos'),
      ('video_saves', 'videos'),
      ('video_shares', 'videos'),
      ('profile_media', 'profile'),
      ('profile_body_models', 'profile'),
      ('audio_rooms', 'audio_rooms'),
      ('audio_room_members', 'audio_rooms'),
      ('audio_room_moderation_actions', 'audio_rooms'),
      ('movies', 'movies'),
      ('news_articles', 'news'),
      ('news_categories', 'news'),
      ('conversations', 'messages'),
      ('conversation_participants', 'messages'),
      ('conversation_message_settings', 'messages'),
      ('messages', 'messages'),
      ('call_signals', 'messages'),
      ('vault_items', 'vault'),
      ('discovery_profiles', 'discovery_profile'),
      ('discovery_answers', 'discovery_profile'),
      ('vip_live_sessions', 'live'),
      ('vip_live_chat_messages', 'live'),
      ('vip_live_likes', 'live'),
      ('vip_live_viewers', 'live')
    ) as scopes(table_name, section_key)
  loop
    if to_regclass(format('public.%I', item.table_name)) is null then
      raise exception 'Referral access migration expected table public.%', item.table_name;
    end if;

    policy_name := 'referral_section_access_' || item.table_name;
    execute format('drop policy if exists %I on public.%I', policy_name, item.table_name);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using (public.iqzodiac_has_access(%L, %L)) with check (public.iqzodiac_has_access(%L, %L))',
      policy_name,
      item.table_name,
      item.section_key,
      'view',
      item.section_key,
      'view'
    );
  end loop;
end
$migration$;
