create table public.portfolio_about (
  id integer primary key check (id = 1),
  body text not null check (char_length(body) <= 4000),
  revision integer not null default 0
);

insert into public.portfolio_about (id, body)
values (1, E'German Vershinin\nMotion designer');

alter table public.portfolio_about enable row level security;
revoke all on public.portfolio_about from public, anon, authenticated;
grant select on public.portfolio_about to anon, authenticated;
grant update (body, revision) on public.portfolio_about to authenticated;

create policy "Read portfolio About" on public.portfolio_about
for select to anon, authenticated using (true);

create policy "Administrators update portfolio About" on public.portfolio_about
for update to authenticated using ((select public.is_portfolio_admin()))
with check ((select public.is_portfolio_admin()));
