begin;

grant select on public.news_categories, public.news_articles to anon;
create policy news_categories_active_anon_read on public.news_categories
  for select to anon using (is_active);
create policy news_articles_published_anon_read on public.news_articles
  for select to anon using (is_published and published_at <= now());

commit;
