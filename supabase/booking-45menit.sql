-- =========================================================
-- Barber Spes — ubah slot booking: 45 menit, buka 09.00–21.00
-- Untuk database yang sudah menjalankan booking.sql versi lama (slot 1 jam).
-- Aman dijalankan ulang.
-- =========================================================
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bookings' and column_name = 'hour') then
    alter table public.bookings add column if not exists start_min int;
    alter table public.bookings add column if not exists dur_min int not null default 45;
    update public.bookings set start_min = hour * 60, dur_min = 60 where start_min is null; -- booking lama: 1 jam
    drop index if exists public.bookings_slot_aktif;
    alter table public.bookings drop column hour;
    alter table public.bookings alter column start_min set not null;
    alter table public.bookings add constraint bookings_start_min_check check (start_min between 0 and 1439);
    alter table public.bookings add constraint bookings_dur_min_check check (dur_min between 5 and 240);
  end if;
end $$;
create unique index if not exists bookings_slot_aktif on public.bookings (barber_id, date, start_min) where status in ('baru', 'konfirmasi');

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

  select count(*) into n from bookings where phone_digits = v_digits and status in ('baru', 'konfirmasi');
  if n >= 3 then raise exception using errcode = 'PT429', message = 'Nomor ini sudah punya 3 booking aktif. Hubungi kami lewat WhatsApp ya.'; end if;

  -- anti-spam: maks. 10 booking per perangkat (IP) per jam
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

notify pgrst, 'reload schema';

select public.public_info() -> 'slots' -> 'times' as jam_booking;
