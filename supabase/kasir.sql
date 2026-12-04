-- =========================================================
-- Barber Spes — data kasir online (transaksi, customer, layanan, pengaturan)
-- Jalankan SETELAH setup.sql. Aman dijalankan ulang (data tidak dihapus).
--
-- Setiap baris menyimpan satu data aplikasi kasir apa adanya (kolom data, JSON),
-- jadi aplikasi cukup menyinkronkan perubahan (js/kasir-sync.js).
--
-- Hak akses:
--   - semua staf yang login: lihat semua data, catat transaksi baru,
--     tambah & ubah customer
--   - Super Admin & Developer: juga ubah/hapus transaksi, hapus customer,
--     atur layanan & harga, pengaturan toko
-- =========================================================

create table if not exists public.kasir_settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  updated_at timestamptz not null default now()
);
create table if not exists public.services (
  id         text primary key check (char_length(id) between 1 and 60),
  data       jsonb not null check (pg_column_size(data) < 20000),
  sort       int not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.customers (
  id         text primary key check (char_length(id) between 1 and 60),
  data       jsonb not null check (pg_column_size(data) < 20000),
  updated_at timestamptz not null default now()
);
create table if not exists public.transactions (
  id         text primary key check (char_length(id) between 1 and 60),
  data       jsonb not null check (pg_column_size(data) < 20000),
  date       timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists transactions_date on public.transactions (date);

-- data awal: pengaturan toko & daftar layanan resmi (hanya bila belum ada)
insert into public.kasir_settings (id, data) values
  (1, '{"shopName":"Barber Spes","address":"","phone":"","openingBalance":0,"lastBackup":null,"demo":false,"migMenu1":true}'::jsonb)
on conflict (id) do nothing;
insert into public.services (id, data, sort)
select v.id, v.data, v.sort from (values
  ('svc-haircut-by-bintang', '{"id":"svc-haircut-by-bintang","name":"Haircut By Bintang","price":50000,"desc":"","category":"Haircut","active":true}'::jsonb, 0),
  ('svc-haircut-by-rio', '{"id":"svc-haircut-by-rio","name":"Haircut by Rio","price":40000,"desc":"","category":"Haircut","active":true}'::jsonb, 1),
  ('svc-shaving', '{"id":"svc-shaving","name":"Shaving","price":10000,"desc":"","category":"Treatment","active":true}'::jsonb, 2),
  ('svc-creambath', '{"id":"svc-creambath","name":"Creambath","price":30000,"desc":"Pijat dengan perawatan rambut intensif","category":"Treatment","active":true}'::jsonb, 3),
  ('svc-ear-candle', '{"id":"svc-ear-candle","name":"Ear Candle","price":40000,"desc":"Membersihkan telinga dan relaksasi","category":"Treatment","active":true}'::jsonb, 4),
  ('svc-peeling-dandruff', '{"id":"svc-peeling-dandruff","name":"Peeling Dandruff","price":20000,"desc":"Mengupas dan membersihkan ketombe","category":"Treatment","active":true}'::jsonb, 5),
  ('svc-keratin', '{"id":"svc-keratin","name":"Keratin","price":200000,"desc":"","category":"Treatment","active":true}'::jsonb, 6),
  ('svc-perming', '{"id":"svc-perming","name":"Perming","price":300000,"desc":"","category":"Treatment","active":true}'::jsonb, 7),
  ('svc-down-perm', '{"id":"svc-down-perm","name":"Down Perm","price":100000,"desc":"","category":"Treatment","active":true}'::jsonb, 8),
  ('svc-rootlift', '{"id":"svc-rootlift","name":"Rootlift","price":100000,"desc":"","category":"Treatment","active":true}'::jsonb, 9),
  ('svc-cornrows', '{"id":"svc-cornrows","name":"Cornrows","price":300000,"desc":"","category":"Treatment","active":true}'::jsonb, 10),
  ('svc-dreadlock-short', '{"id":"svc-dreadlock-short","name":"Dreadlock Short","price":300000,"desc":"","category":"Treatment","active":true}'::jsonb, 11),
  ('svc-dreadlock-medium', '{"id":"svc-dreadlock-medium","name":"Dreadlock Medium","price":350000,"desc":"","category":"Treatment","active":true}'::jsonb, 12),
  ('svc-dreadlock-long', '{"id":"svc-dreadlock-long","name":"Dreadlock Long","price":450000,"desc":"","category":"Treatment","active":true}'::jsonb, 13),
  ('svc-dreadlock-repair', '{"id":"svc-dreadlock-repair","name":"Dreadlock Repair","price":150000,"desc":"","category":"Treatment","active":true}'::jsonb, 14),
  ('svc-colouring-non-bleach', '{"id":"svc-colouring-non-bleach","name":"Colouring Non Bleach","price":80000,"desc":"","category":"Treatment","active":true}'::jsonb, 15),
  ('svc-colouring-highlight', '{"id":"svc-colouring-highlight","name":"Colouring Highlight","price":300000,"desc":"","category":"Treatment","active":true}'::jsonb, 16),
  ('svc-colouring-full-colour', '{"id":"svc-colouring-full-colour","name":"Colouring Full Colour","price":300000,"desc":"","category":"Treatment","active":true}'::jsonb, 17)
) as v(id, data, sort)
where not exists (select 1 from public.services);

-- updated_at otomatis
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['kasir_settings', 'services', 'customers', 'transactions'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ---------- hak akses ----------
alter table public.kasir_settings enable row level security;
alter table public.services       enable row level security;
alter table public.customers      enable row level security;
alter table public.transactions   enable row level security;

revoke all on public.kasir_settings, public.services, public.customers, public.transactions from anon;
grant select, insert, update, delete on public.kasir_settings, public.services, public.customers, public.transactions to authenticated;

do $$
declare t text;
begin
  foreach t in array array['kasir_settings', 'services', 'customers', 'transactions'] loop
    execute format('drop policy if exists "staf baca" on public.%I', t);
    execute format('drop policy if exists "staf tambah" on public.%I', t);
    execute format('drop policy if exists "staf ubah" on public.%I', t);
    execute format('drop policy if exists "admin tambah" on public.%I', t);
    execute format('drop policy if exists "admin ubah" on public.%I', t);
    execute format('drop policy if exists "admin hapus" on public.%I', t);
    -- semua staf boleh melihat
    execute format('create policy "staf baca" on public.%I for select to authenticated using (public.my_role() is not null)', t);
    -- Super Admin & Developer boleh semuanya
    execute format($p$create policy "admin tambah" on public.%I for insert to authenticated with check (public.my_role() in ('super_admin', 'developer'))$p$, t);
    execute format($p$create policy "admin ubah" on public.%I for update to authenticated using (public.my_role() in ('super_admin', 'developer')) with check (public.my_role() in ('super_admin', 'developer'))$p$, t);
    execute format($p$create policy "admin hapus" on public.%I for delete to authenticated using (public.my_role() in ('super_admin', 'developer'))$p$, t);
  end loop;
end $$;

-- Kasir: catat transaksi baru, tambah & ubah customer (tidak bisa menghapus)
create policy "staf tambah" on public.transactions for insert to authenticated with check (public.my_role() is not null);
create policy "staf tambah" on public.customers    for insert to authenticated with check (public.my_role() is not null);
create policy "staf ubah"   on public.customers    for update to authenticated using (public.my_role() is not null) with check (public.my_role() is not null);

-- ---------- realtime: perangkat lain langsung ikut ter-update ----------
do $$
declare t text;
begin
  foreach t in array array['kasir_settings', 'services', 'customers', 'transactions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

select (select count(*) from public.services) as layanan,
       (select count(*) from public.customers) as customer,
       (select count(*) from public.transactions) as transaksi;
