alter table public.portfolio_cases
  add column if not exists sort_order integer not null default 1 check (sort_order between 1 and 999999),
  add column if not exists blocks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 24);

drop policy if exists "Read media for published portfolio cases" on storage.objects;
create policy "Read media for published portfolio cases" on storage.objects
for select to anon, authenticated using (
  bucket_id = 'case-media' and exists (
    select 1 from public.portfolio_cases
    where published and (
      cover_path = storage.objects.name or video_path = storage.objects.name
      or blocks @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
    )
  )
);

drop policy if exists "Administrators delete detached portfolio media" on storage.objects;
create policy "Administrators delete detached portfolio media" on storage.objects
for delete to authenticated
using (
  bucket_id = 'case-media' and (select public.is_portfolio_admin()) and not exists (
    select 1 from public.portfolio_cases
    where cover_path = storage.objects.name or video_path = storage.objects.name
      or blocks @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
  )
);
