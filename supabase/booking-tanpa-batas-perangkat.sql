-- =========================================================
-- Barber Spes — matikan batas "10 booking per perangkat per jam"
-- Aman dijalankan ulang. Batas 3 booking aktif per nomor WA tetap berlaku.
-- =========================================================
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

  -- (batas jumlah booking per perangkat dimatikan atas permintaan pemilik)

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

revoke all on function public.create_booking(text, text, text, date, text) from public;
grant execute on function public.create_booking(text, text, text, date, text) to anon, authenticated;
delete from public.booking_recent;
notify pgrst, 'reload schema';

select 'batas per perangkat dimatikan' as hasil;
