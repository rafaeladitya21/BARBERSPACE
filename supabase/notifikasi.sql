-- =========================================================
-- Barber Spes — notifikasi booking baru
-- Jalankan SETELAH booking.sql. Aman dijalankan ulang.
--   1. Realtime: aplikasi kasir yang terbuka langsung tahu ada booking baru
--   2. push_subs: daftar perangkat staf yang menyalakan notifikasi HP
--   3. Trigger: setiap booking baru memanggil Edge Function "notifikasi-booking"
--      yang mengirim push notification ke perangkat staf
-- GANTI 'GANTI-DENGAN-RAHASIA' dengan nilai SPES_HOOK_SECRET yang sama
-- seperti di Edge Function Secrets.
-- =========================================================

-- ---------- 1. realtime untuk tabel bookings ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bookings') then
    alter publication supabase_realtime add table public.bookings;
  end if;
end $$;

-- ---------- 2. perangkat penerima push ----------
create table if not exists public.push_subs (
  endpoint   text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  email      text not null default lower(auth.jwt() ->> 'email'),
  device     text not null default '' check (char_length(device) <= 200),
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon;
grant select, insert, update, delete on public.push_subs to authenticated;

drop policy if exists "push_subs: perangkat sendiri" on public.push_subs;
-- staf hanya bisa mendaftarkan / melihat / menghapus perangkatnya sendiri
create policy "push_subs: perangkat sendiri" on public.push_subs for all to authenticated
  using (email = lower(auth.jwt() ->> 'email') and public.my_role() is not null)
  with check (email = lower(auth.jwt() ->> 'email') and public.my_role() is not null);

-- ---------- 3. panggil Edge Function saat ada booking baru ----------
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.kv (k text primary key, v text not null);

insert into private.kv (k, v) values
  ('notify_url', 'https://ftkvdpbvavbkjuqkzaxz.supabase.co/functions/v1/notifikasi-booking'),
  ('hook_secret', 'GANTI-DENGAN-RAHASIA')
on conflict (k) do update set v = excluded.v;

create or replace function private.notify_new_booking()
returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  u text;
  s text;
begin
  select v into u from private.kv where k = 'notify_url';
  select v into s from private.kv where k = 'hook_secret';
  if u is not null and s is not null then
    perform net.http_post(
      url := u,
      body := jsonb_build_object(
        'code', new.code, 'name', new.name, 'barber', new.barber_name,
        'date', to_char(new.date, 'YYYY-MM-DD'),
        'time', public.min_to_hhmm(new.start_min),
        'end', public.min_to_hhmm(new.start_min + new.dur_min)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-spes-secret', s),
      timeout_milliseconds := 8000);
  end if;
  return new;
exception when others then
  return new; -- notifikasi gagal tidak boleh menggagalkan booking
end $$;

drop trigger if exists bookings_notify on public.bookings;
create trigger bookings_notify after insert on public.bookings
  for each row execute function private.notify_new_booking();

notify pgrst, 'reload schema';

select
  (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'bookings') as realtime_aktif,
  (select count(*) from pg_trigger where tgname = 'bookings_notify') as trigger_aktif;
