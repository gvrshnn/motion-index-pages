create table public.portfolio_home (
  id integer primary key check (id = 1),
  headline text not null check (char_length(btrim(headline)) between 1 and 120),
  contact_intro text not null default '' check (char_length(contact_intro) <= 120),
  contacts jsonb not null default '[]'::jsonb check (
    jsonb_typeof(contacts) = 'array' and jsonb_array_length(contacts) <= 12
    and octet_length(contacts::text) <= 32000
  ),
  revision integer not null default 0
);

insert into public.portfolio_home (id, headline)
values (1, E'Превращаю идеи\nв движение.');

alter table public.portfolio_home enable row level security;
revoke all on public.portfolio_home from public, anon, authenticated;
grant select on public.portfolio_home to anon, authenticated;
grant update (headline, contact_intro, contacts, revision) on public.portfolio_home to authenticated;

create policy "Read portfolio home" on public.portfolio_home
for select to anon, authenticated using (true);

create policy "Administrators update portfolio home" on public.portfolio_home
for update to authenticated using ((select public.is_portfolio_admin()))
with check ((select public.is_portfolio_admin()));
