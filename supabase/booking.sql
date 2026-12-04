-- =========================================================
-- Barber Spes — booking online di Supabase (pengganti api.php)
-- Jalankan SETELAH setup.sql: SQL Editor → New query → tempel → Run.
-- Aman dijalankan ulang (tidak menghapus data).
--
-- Aturan (sama seperti api.php):
--   - jadwal 09.00–21.00, slot 45 menit (09.00, 09.45, 10.30, … 20.15),
--     hari ini s/d 6 hari ke depan, 1 slot = 1 customer per barber
--   - jam buka & lama slot diatur di fungsi booking_cfg() di bawah
--   - maks. 3 booking aktif per nomor WhatsApp           (sakelar: booking_shop.limit_phone)
--   - maks. 10 booking per perangkat (IP) per jam       (sakelar: booking_shop.limit_device)
--     keduanya bisa dimatikan sementara (mis. saat testing) di aplikasi:
--     Booking → Pengaturan Booking (Super Admin / Developer)
--   - customer (tanpa login) hanya bisa: lihat info toko/barber/jam terisi & kirim booking
--   - daftar booking (nama, no. WA) hanya bisa dibaca staf yang login
-- =========================================================

-- ---------- tabel ----------
create table if not exists public.booking_shop (
  id    int primary key default 1 check (id = 1),
  name  text not null default 'Barber Spes' check (char_length(name) between 1 and 60),
  phone text not null default '' check (char_length(phone) <= 20),
  note  text not null default '' check (char_length(note) <= 300),
  open  boolean not null default true,
  limit_device boolean not null default true,  -- batas 10 booking per perangkat per jam
  limit_phone  boolean not null default true   -- batas 3 booking aktif per nomor WA
);
insert into public.booking_shop (id) values (1) on conflict (id) do nothing;

create table if not exists public.barbers (
  id       text primary key check (id ~ '^[a-zA-Z0-9_-]{4,40}$'),
  name     text not null check (char_length(name) between 1 and 40),
  price    int  not null default 0 check (price between 0 and 100000000),
  descr    text not null default '' check (char_length(descr) <= 120),
  active   boolean not null default true,
  photo    text not null default '' check (char_length(photo) <= 400),
  examples text[] not null default '{}' check (cardinality(examples) <= 4),
  sort     int  not null default 0
);
-- barber bawaan (foto ikut di folder assets/barber)
insert into public.barbers (id, name, price, photo, sort) values
  ('d6fb1c02ab49', 'Haircut By Bintang', 50000, 'assets/barber/bintang.jpg', 0),
  ('66922ad62fa8', 'Haircut by Rio',     40000, 'assets/barber/rio.jpg',     1)
on conflict (id) do nothing;

create table if not exists public.bookings (
  id           text primary key default substr(md5(random()::text || clock_timestamp()::text), 1, 12),
  code         text not null unique,
  name         text not null check (char_length(name) between 2 and 60),
  phone        text not null check (char_length(phone) <= 20),
  phone_digits text not null,
  barber_id    text not null,
  barber_name  text not null,
  price        int  not null default 0,
  date         date not null,
  start_min    int  not null check (start_min between 0 and 1439), -- menit sejak 00.00 (09.45 = 585)
  dur_min      int  not null default 45 check (dur_min between 5 and 240),
  status       text not null default 'baru' check (status in ('baru', 'konfirmasi', 'selesai', 'batal')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- satu jam per barber hanya untuk satu booking aktif (mencegah double booking)
create unique index if not exists bookings_slot_aktif on public.bookings (barber_id, date, start_min) where status in ('baru', 'konfirmasi');
create index if not exists bookings_phone_aktif on public.bookings (phone_digits) where status in ('baru', 'konfirmasi');

-- catatan anti-spam (hanya dipakai fungsi create_booking)
create table if not exists public.booking_recent (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists booking_recent_ip on public.booking_recent (ip, at);

-- ---------- hak akses ----------
alter table public.booking_shop   enable row level security;
alter table public.barbers        enable row level security;
alter table public.bookings       enable row level security;
alter table public.booking_recent enable row level security;

revoke all on public.booking_shop, public.barbers, public.bookings, public.booking_recent from anon;
revoke all on public.booking_recent from authenticated;
grant select, insert, update, delete on public.booking_shop, public.barbers, public.bookings to authenticated;

drop policy if exists "booking_shop: staf baca"   on public.booking_shop;
drop policy if exists "booking_shop: staf ubah"   on public.booking_shop;
drop policy if exists "barbers: staf baca"        on public.barbers;
drop policy if exists "barbers: admin kelola"     on public.barbers;
drop policy if exists "bookings: staf kelola"     on public.bookings;

-- pengaturan booking (buka/tutup, no. WA, catatan): semua staf
create policy "booking_shop: staf baca" on public.booking_shop for select to authenticated using (public.my_role() is not null);
create policy "booking_shop: staf ubah" on public.booking_shop for update to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- barber (nama, harga, foto): dibaca semua staf, diubah Super Admin & Developer
create policy "barbers: staf baca" on public.barbers for select to authenticated using (public.my_role() is not null);
create policy "barbers: admin kelola" on public.barbers for all to authenticated
  using (public.my_role() in ('super_admin', 'developer')) with check (public.my_role() in ('super_admin', 'developer'));

-- daftar booking: semua staf (kasir ikut mengonfirmasi / menyelesaikan booking)
create policy "bookings: staf kelola" on public.bookings for all to authenticated
  using (public.my_role() is not null) with check (public.my_role() is not null);

-- ---------- fungsi publik (form booking customer) ----------
-- jadwal: buka 09.00 (540 menit), tutup 21.00 (1260 menit), slot 45 menit
create or replace function public.booking_cfg(out open_min int, out close_min int, out step_min int)
language sql immutable
as $$ select 540, 1260, 45 $$;

create or replace function public.min_to_hhmm(m int)
returns text language sql immutable
as $$ select lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0') $$;

create or replace function public.public_info()
returns json
language plpgsql stable security definer
set search_path = public
as $$
declare
  t timestamp := now() at time zone 'Asia/Jakarta';
  d date := t::date;
  c record;
begin
  select * into c from public.booking_cfg();
  return json_build_object(
    'shop', (select json_build_object('name', s.name, 'phone', s.phone, 'note', s.note, 'open', s.open) from booking_shop s where s.id = 1),
    'barbers', coalesce((
      select json_agg(json_build_object('id', b.id, 'name', b.name, 'price', b.price, 'desc', b.descr,
                                        'photo', b.photo, 'examples', to_json(b.examples)) order by b.sort, b.name)
      from barbers b where b.active), '[]'::json),
    'slots', json_build_object(
      'open', public.min_to_hhmm(c.open_min), 'close', public.min_to_hhmm(c.close_min), 'step', c.step_min,
      'times', (select json_agg(public.min_to_hhmm(m) order by m) from generate_series(c.open_min, c.close_min - c.step_min, c.step_min) m),
      'days', (select json_agg(to_char(d + i, 'YYYY-MM-DD') order by i) from generate_series(0, 6) i),
      'today', to_char(d, 'YYYY-MM-DD'),
      'now', to_char(t, 'HH24:MI'),
      -- jam yang sudah terisi, tanpa data pribadi customer
      'taken', coalesce((
        select json_agg(json_build_array(k.barber_id, to_char(k.date, 'YYYY-MM-DD'), public.min_to_hhmm(k.start_min)))
        from bookings k where k.status in ('baru', 'konfirmasi') and k.date >= d), '[]'::json)
    )
  );
end $$;

drop function if exists public.create_booking(text, text, text, date, int);
create or replace function public.create_booking(p_name text, p_phone text, p_barber_id text, p_date date, p_time text)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare
  t timestamp := now() at time zone 'Asia/Jakarta';
  d date := t::date;
  v_name text := left(btrim(regexp_replace(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')), 60);
  v_phone text := left(btrim(regexp_replace(coalesce(p_phone, ''), '[[:cntrl:]]', ' ', 'g')), 20);
  v_raw text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_digits text;
  v_ip text := '';
  v_lim_device boolean := true;
  v_lim_phone boolean := true;

  v_code text;
  v_min int;
  c record;
  b record;
  n int;
begin
  select * into c from public.booking_cfg();
  -- kode PTxxx = status HTTP yang dikirim ke browser
  if not coalesce((select s.open from booking_shop s where s.id = 1), true) then
    raise exception using errcode = 'PT403', message = 'Maaf, booking online sedang ditutup.';
  end if;
  if char_length(v_name) < 2 then raise exception using errcode = 'PT400', message = 'Nama minimal 2 huruf.'; end if;
  if length(v_raw) < 9 or length(v_raw) > 15 then raise exception using errcode = 'PT400', message = 'Nomor WhatsApp tidak valid.'; end if;
  v_digits := case when v_raw like '0%' then '62' || substr(v_raw, 2) when v_raw like '8%' then '62' || v_raw else v_raw end;

  select * into b from barbers where id = p_barber_id and active;
  if not found then raise exception using errcode = 'PT400', message = 'Barber tidak tersedia. Muat ulang halaman lalu pilih lagi.'; end if;
  if p_date is null or p_date < d or p_date > d + 6 then raise exception using errcode = 'PT400', message = 'Pilih tanggal booking dulu ya.'; end if;
  -- jam harus salah satu slot: 09:00, 09:45, 10:30, … (tidak lewat jam tutup)
  if coalesce(p_time, '') !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception using errcode = 'PT400', message = 'Pilih jam booking dulu ya.'; end if;
  v_min := split_part(p_time, ':', 1)::int * 60 + split_part(p_time, ':', 2)::int;
  if v_min < c.open_min or v_min + c.step_min > c.close_min or (v_min - c.open_min) % c.step_min <> 0 then
    raise exception using errcode = 'PT400', message = 'Pilih jam booking dulu ya.';
  end if;
  if p_date = d and v_min <= extract(hour from t)::int * 60 + extract(minute from t)::int then
    raise exception using errcode = 'PT409', message = 'Jam itu sudah lewat. Pilih jam lain ya.';
  end if;

  select coalesce(s.limit_device, true), coalesce(s.limit_phone, true) into v_lim_device, v_lim_phone from booking_shop s where s.id = 1;

  if v_lim_phone then
    select count(*) into n from bookings where phone_digits = v_digits and status in ('baru', 'konfirmasi');
    if n >= 3 then raise exception using errcode = 'PT429', message = 'Nomor ini sudah punya 3 booking aktif. Hubungi kami lewat WhatsApp ya.'; end if;
  end if;

  -- anti-spam: maks. 10 booking per perangkat (IP) per jam
  if v_lim_device then
    begin
      v_ip := btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
    exception when others then v_ip := '';
    end;
    if v_ip <> '' then
      delete from booking_recent where at < now() - interval '1 hour';
      select count(*) into n from booking_recent where ip = v_ip;
      if n >= 10 then raise exception using errcode = 'PT429', message = 'Terlalu banyak booking dari perangkat ini. Coba lagi nanti ya.'; end if;
      insert into booking_recent (ip) values (v_ip);
    end if;
  end if;

  loop
    v_code := 'SPS-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 4));
    exit when not exists (select 1 from bookings where code = v_code);
  end loop;

  begin
    insert into bookings (code, name, phone, phone_digits, barber_id, barber_name, price, date, start_min, dur_min)
    values (v_code, v_name, v_phone, v_digits, b.id, b.name, b.price, p_date, v_min, c.step_min);
  exception when unique_violation then
    raise exception using errcode = 'PT409', message = 'Jam itu baru saja diambil orang lain. Pilih jam lain ya.';
  end;

  return json_build_object('ok', true, 'booking', json_build_object(
    'code', v_code, 'name', v_name, 'phone', v_phone, 'barberName', b.name, 'price', b.price,
    'createdAt', now(), 'date', to_char(p_date, 'YYYY-MM-DD'),
    'time', public.min_to_hhmm(v_min), 'end', public.min_to_hhmm(v_min + c.step_min)));
end $$;

revoke all on function public.public_info() from public;
revoke all on function public.create_booking(text, text, text, date, text) from public;
grant execute on function public.public_info() to anon, authenticated;
grant execute on function public.create_booking(text, text, text, date, text) to anon, authenticated;

-- ---------- foto barber (Supabase Storage, folder "barber") ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barber', 'barber', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "barber: admin upload" on storage.objects;
drop policy if exists "barber: admin hapus"  on storage.objects;
create policy "barber: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'barber' and public.my_role() in ('super_admin', 'developer'));
create policy "barber: admin hapus" on storage.objects for delete to authenticated
  using (bucket_id = 'barber' and public.my_role() in ('super_admin', 'developer'));

-- PostgREST memuat ulang daftar tabel/fungsi
notify pgrst, 'reload schema';
