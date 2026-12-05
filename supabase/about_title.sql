alter table public.portfolio_about
  add column title text not null default 'About'
  check (char_length(btrim(title)) between 1 and 60);

grant update (title) on public.portfolio_about to authenticated;
