-- =========================================================
-- Barber Spes — sakelar "Booking online" per barber
--   barbers.online = false -> barber tetap tampil di form booking,
--   tapi abu-abu ("Tidak tersedia") dan tidak bisa dipilih / dibooking.
--   (barbers.active = false tetap berarti: disembunyikan dari form.)
-- Sakelar bisa diubah SEMUA staf yang login (mis. kasir) lewat
-- Booking → Pengaturan Booking, memakai fungsi set_barber_online().
-- Jalankan SETELAH booking.sql & booking-batas.sql. Aman dijalankan ulang.
-- =========================================================
alter table public.barbers add column if not exists online boolean not null default true;

-- ---------- info publik: ikut kirim status online ----------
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
      select json_agg(json_build_object('id', b.id, 'name', b.name, 'price', b.price, 'desc', b.descr, 'online', b.online,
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

-- ---------- tolak booking ke barber yang sedang off ----------
-- dijalankan sebelum create_booking menyimpan data (trigger, jadi create_booking tidak perlu ditulis ulang)
create or replace function private.check_barber_online()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  -- staf yang login boleh tetap mencatat booking manual; yang ditolak hanya booking dari form customer
  if public.my_role() is null and exists (select 1 from barbers b where b.id = new.barber_id and not b.online) then
    raise exception using errcode = 'PT400',
      message = 'Barber ini sedang tidak menerima booking online. Silakan pilih barber lain.';
  end if;
  return new;
end $$;

drop trigger if exists bookings_barber_online on public.bookings;
create trigger bookings_barber_online before insert on public.bookings
  for each row execute function private.check_barber_online();

-- ---------- sakelar untuk semua staf ----------
create or replace function public.set_barber_online(p_id text, p_online boolean)
returns json
language plpgsql volatile security definer
set search_path = public
as $$
declare r record;
begin
  if public.my_role() is null then
    raise exception using errcode = 'PT403', message = 'Akun kamu tidak punya izin untuk perubahan ini.';
  end if;
  update barbers set online = coalesce(p_online, true) where id = p_id returning id, name, online into r;
  if not found then raise exception using errcode = 'PT404', message = 'Barber tidak ditemukan.'; end if;
  return json_build_object('id', r.id, 'name', r.name, 'online', r.online);
end $$;

revoke all on function public.set_barber_online(text, boolean) from public;
grant execute on function public.set_barber_online(text, boolean) to authenticated;

notify pgrst, 'reload schema';

select name, active as tampil_di_form, online as booking_online from public.barbers order by sort, name;
