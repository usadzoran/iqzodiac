begin;

create table if not exists public.news_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name_en text not null check (char_length(trim(name_en)) between 1 and 80),
  name_ar text not null check (char_length(trim(name_ar)) between 1 and 80),
  is_active boolean not null default true,
  sort_order integer not null default 500 check (sort_order between 0 and 10000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.news_categories(id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 240),
  summary text not null default '' check (char_length(summary) <= 1200),
  body text not null default '' check (char_length(body) <= 30000),
  source_type text not null default 'text' check (source_type in ('api','url','text')),
  source_url text check (source_url is null or source_url ~ '^https://'),
  source_name text not null default '' check (char_length(source_name) <= 120),
  image_url text check (image_url is null or image_url ~ '^https://'),
  is_published boolean not null default false,
  published_at timestamptz,
  author_id uuid references auth.users(id) on delete set null,
  view_count bigint not null default 0 check (view_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists news_articles_public_recent_idx on public.news_articles(is_published, published_at desc nulls last, created_at desc);
create index if not exists news_articles_public_popular_idx on public.news_articles(is_published, view_count desc, published_at desc nulls last);
create index if not exists news_articles_category_idx on public.news_articles(category_id, published_at desc nulls last);

create table if not exists public.news_article_views (
  article_id uuid not null references public.news_articles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (article_id, user_id)
);

alter table public.news_categories enable row level security;
alter table public.news_articles enable row level security;
alter table public.news_article_views enable row level security;
revoke all on public.news_categories, public.news_articles, public.news_article_views from public, anon, authenticated;
grant select on public.news_categories, public.news_articles to authenticated;
grant all on public.news_categories, public.news_articles, public.news_article_views to service_role;
create policy news_categories_active_read on public.news_categories for select to authenticated using (is_active);
create policy news_articles_published_read on public.news_articles for select to authenticated using (is_published and published_at <= now());

create or replace function public.record_news_article_view(p_article_id uuid)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_view_count bigint;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  if not exists (select 1 from public.news_articles where id = p_article_id and is_published and published_at <= now()) then
    raise exception 'news_article_not_found';
  end if;
  insert into public.news_article_views(article_id, user_id) values (p_article_id, v_user_id) on conflict do nothing;
  if found then update public.news_articles set view_count = view_count + 1 where id = p_article_id; end if;
  select view_count into v_view_count from public.news_articles where id = p_article_id;
  return v_view_count;
end;
$$;
revoke all on function public.record_news_article_view(uuid) from public, anon;
grant execute on function public.record_news_article_view(uuid) to authenticated;

commit;
