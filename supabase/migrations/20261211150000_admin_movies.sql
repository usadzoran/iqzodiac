begin;

create table if not exists public.movies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text not null default '' check (char_length(description) <= 5000),
  image_url text not null default '' check (char_length(image_url) <= 1200),
  big_image_url text not null default '' check (char_length(big_image_url) <= 1200),
  year integer check (year is null or year between 1888 and 2200),
  rating numeric(3,1) check (rating is null or (rating >= 0 and rating <= 10)),
  genre text[] not null default '{}',
  imdb_link text not null default '' check (char_length(imdb_link) <= 1200),
  source_type text not null default 'iframe' check (source_type in ('api','iframe','upload')),
  embed_url text not null default '' check (char_length(embed_url) <= 2000),
  storage_path text not null default '' check (char_length(storage_path) <= 500),
  media_mime text not null default '' check (char_length(media_mime) <= 100),
  media_size_bytes bigint check (media_size_bytes is null or media_size_bytes between 1 and 2147483648),
  source_url text not null default '' check (char_length(source_url) <= 2000),
  status text not null default 'published' check (status in ('pending','published','hidden')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists movies_status_created_idx on public.movies(status, created_at desc);
alter table public.movies enable row level security;
revoke all on public.movies from anon, authenticated;
grant select on public.movies to anon, authenticated;
grant all on public.movies to service_role;
drop policy if exists movies_published_read on public.movies;
create policy movies_published_read on public.movies for select to anon, authenticated using (status = 'published');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('iqzodiac-movies', 'iqzodiac-movies', true, 2147483648, array['video/mp4','video/webm','video/quicktime','video/x-matroska'])
on conflict (id) do update set public = true, file_size_limit = 2147483648, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists movies_public_read on storage.objects;
create policy movies_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'iqzodiac-movies');
drop policy if exists movies_admin_insert on storage.objects;
create policy movies_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'iqzodiac-movies' and (storage.foldername(name))[1] = (select auth.uid()::text));
drop policy if exists movies_admin_delete on storage.objects;
create policy movies_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'iqzodiac-movies' and (storage.foldername(name))[1] = (select auth.uid()::text));

commit;
