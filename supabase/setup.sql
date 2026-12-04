-- =========================================================
-- Barber Spes — tabel pengguna & hak akses (login Google)
-- Jalankan SEKALI di Supabase: SQL Editor → New query → tempel → Run.
-- GANTI email di baris paling bawah dengan Gmail Super Admin (pemilik).
-- =========================================================

create table if not exists public.staff (
  email      text primary key check (email = lower(email)),
  role       text not null check (role in ('super_admin', 'developer', 'admin')),
  name       text,
  created_at timestamptz not null default now()
);

alter table public.staff enable row level security;

-- role milik user yang sedang login (dibaca dari email akun Google-nya)
create or replace function public.my_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from public.staff where email = lower(auth.jwt() ->> 'email')
$$;

revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

drop policy if exists "staff: baca data sendiri / super admin" on public.staff;
drop policy if exists "staff: super admin tambah" on public.staff;
drop policy if exists "staff: super admin ubah" on public.staff;
drop policy if exists "staff: super admin hapus" on public.staff;

-- setiap staf boleh melihat barisnya sendiri (untuk tahu role-nya); super admin melihat semua
create policy "staff: baca data sendiri / super admin" on public.staff
  for select to authenticated
  using (email = lower(auth.jwt() ->> 'email') or public.my_role() = 'super_admin');

-- hanya super admin yang bisa menambah / mengubah / menghapus pengguna
create policy "staff: super admin tambah" on public.staff
  for insert to authenticated
  with check (public.my_role() = 'super_admin');

create policy "staff: super admin ubah" on public.staff
  for update to authenticated
  using (public.my_role() = 'super_admin')
  with check (public.my_role() = 'super_admin');

-- super admin tidak bisa menghapus akunnya sendiri (supaya tidak terkunci)
create policy "staff: super admin hapus" on public.staff
  for delete to authenticated
  using (public.my_role() = 'super_admin' and email <> lower(auth.jwt() ->> 'email'));

-- tamu (belum login) tidak punya akses sama sekali
revoke all on public.staff from anon;
grant select, insert, update, delete on public.staff to authenticated;

-- ===== Super Admin pertama: GANTI dengan Gmail pemilik =====
insert into public.staff (email, role, name)
values (lower('GANTI-DENGAN-GMAIL-KAMU@gmail.com'), 'super_admin', 'Pemilik')
on conflict (email) do update set role = 'super_admin';
