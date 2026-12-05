create table if not exists public.portfolio_showreel (
  id integer primary key check (id = 1),
  cover_path text check (cover_path like 'showreel/%'),
  video_path text check (video_path like 'showreel/%'),
  video_url text check (video_url ~ '^https://[^/]+'),
  published boolean not null default false,
  revision integer not null default 0,
  check (video_path is null or video_url is null),
  check (not published or video_path is not null or video_url is not null)
);

insert into public.portfolio_showreel (id) values (1) on conflict do nothing;
alter table public.portfolio_showreel enable row level security;
revoke all on public.portfolio_showreel from public, anon, authenticated;
grant select on public.portfolio_showreel to anon, authenticated;
grant update (cover_path, video_path, video_url, published, revision) on public.portfolio_showreel to authenticated;

create policy "Read published showreel" on public.portfolio_showreel
for select to anon, authenticated using (published);

create policy "Administrators read showreel" on public.portfolio_showreel
for select to authenticated using ((select public.is_portfolio_admin()));

create policy "Administrators update showreel" on public.portfolio_showreel
for update to authenticated using ((select public.is_portfolio_admin()))
with check ((select public.is_portfolio_admin()));

create policy "Read published showreel media" on storage.objects
for select to anon, authenticated using (
  bucket_id = 'case-media' and exists (
    select 1 from public.portfolio_showreel
    where published and (cover_path = storage.objects.name or video_path = storage.objects.name)
  )
);

create policy "Keep attached showreel media" on storage.objects
as restrictive for delete to authenticated using (
  bucket_id <> 'case-media' or not exists (
    select 1 from public.portfolio_showreel
    where cover_path = storage.objects.name or video_path = storage.objects.name
  )
);
