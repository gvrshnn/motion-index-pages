create schema if not exists portfolio_private;
revoke all on schema portfolio_private from public, anon, authenticated;
grant usage on schema portfolio_private to authenticated;

create table if not exists public.portfolio_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists portfolio_private.admin_emails (
  email text primary key check (email = lower(btrim(email)))
);
alter table portfolio_private.admin_emails enable row level security;
alter table public.portfolio_admins enable row level security;
revoke all on public.portfolio_admins from public, anon, authenticated;

create or replace function portfolio_private.is_portfolio_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.portfolio_admins where user_id = (select auth.uid())
  ) or exists (
    select 1 from auth.users as u
    join portfolio_private.admin_emails as a on a.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;

revoke all on function portfolio_private.is_portfolio_admin() from public, anon, authenticated;
grant execute on function portfolio_private.is_portfolio_admin() to authenticated;
create or replace function public.is_portfolio_admin()
returns boolean language sql stable security invoker
set search_path = ''
as $$ select portfolio_private.is_portfolio_admin(); $$;
revoke all on function public.is_portfolio_admin() from public, anon, authenticated;
grant execute on function public.is_portfolio_admin() to authenticated;

create table if not exists public.portfolio_cases (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  category text not null default '' check (char_length(category) <= 60),
  summary text not null default '' check (char_length(summary) <= 300),
  description text not null default '' check (char_length(description) <= 20000),
  cover_path text check (split_part(cover_path, '/', 1) = id::text),
  video_path text check (split_part(video_path, '/', 1) = id::text),
  video_url text check (char_length(video_url) <= 2048 and video_url like 'https://%'),
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision bigint not null default 1,
  check (video_path is null or video_url is null)
);

create index if not exists portfolio_published_order on public.portfolio_cases (published_at desc, id) where published;
create index if not exists portfolio_cover_path on public.portfolio_cases (cover_path) where published;
create index if not exists portfolio_video_path on public.portfolio_cases (video_path) where published;

create or replace function public.set_portfolio_case_timestamps()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.created_at := old.created_at;
  else
    new.revision := 1;
    new.created_at := now();
  end if;
  new.updated_at := now();
  if not new.published then
    new.published_at := null;
  elsif tg_op = 'INSERT' then
    new.published_at := now();
  else
    new.published_at := coalesce(old.published_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists set_portfolio_case_timestamps on public.portfolio_cases;
create trigger set_portfolio_case_timestamps
before insert or update on public.portfolio_cases
for each row execute function public.set_portfolio_case_timestamps();

alter table public.portfolio_cases enable row level security;
revoke all on public.portfolio_cases from public, anon, authenticated;
grant select on public.portfolio_cases to anon, authenticated;
grant insert, update, delete on public.portfolio_cases to authenticated;

drop policy if exists "Read published portfolio cases" on public.portfolio_cases;
create policy "Read published portfolio cases" on public.portfolio_cases
for select to anon, authenticated using (published);

drop policy if exists "Administrators manage portfolio cases" on public.portfolio_cases;
create policy "Administrators manage portfolio cases" on public.portfolio_cases
for all to authenticated
using ((select public.is_portfolio_admin()))
with check ((select public.is_portfolio_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'case-media', 'case-media', false, 52428800,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Read media for published portfolio cases" on storage.objects;
create policy "Read media for published portfolio cases" on storage.objects
for select to anon, authenticated using (
  bucket_id = 'case-media' and exists (
    select 1 from public.portfolio_cases
    where published and (cover_path = storage.objects.name or video_path = storage.objects.name)
  )
);

drop policy if exists "Administrators read portfolio media" on storage.objects;
create policy "Administrators read portfolio media" on storage.objects
for select to authenticated
using (bucket_id = 'case-media' and (select public.is_portfolio_admin()));

drop policy if exists "Administrators upload portfolio media" on storage.objects;
create policy "Administrators upload portfolio media" on storage.objects
for insert to authenticated
with check (bucket_id = 'case-media' and (select public.is_portfolio_admin()));

drop policy if exists "Administrators delete detached portfolio media" on storage.objects;
create policy "Administrators delete detached portfolio media" on storage.objects
for delete to authenticated
using (
  bucket_id = 'case-media' and (select public.is_portfolio_admin()) and not exists (
    select 1 from public.portfolio_cases
    where cover_path = storage.objects.name or video_path = storage.objects.name
  )
);

