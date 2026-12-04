# Mengaktifkan Login Gmail (Supabase + Google)

Setelah login aktif:

- Halaman login (`index.html`) berisi tombol **Masuk dengan Google**.
- Aplikasi kasir (`app.html`) hanya bisa dibuka oleh email yang terdaftar, dengan 3 role:

| Role | Akses |
|---|---|
| **Super Admin** | Semua menu + kelola pengguna (Pengaturan → Pengguna & Hak Akses) |
| **Developer** | Semua menu + alat teknis (data contoh, backup/pulihkan, hapus data), tanpa kelola pengguna |
| **Admin (Kasir)** | Kasir, Booking, Customer |

Selama `js/config.js` masih kosong, aplikasi jalan di **mode lokal**: di `http://localhost/barberspes/` bisa dibuka tanpa login, dan di internet (Vercel) aplikasi kasir terkunci.

Total waktu: sekitar 20 menit. Semua gratis.

---

## 1. Buat project Supabase

1. Buka https://supabase.com, lalu klik **Start your project** dan login (bisa pakai akun GitHub).
2. Klik **New project**. Isi:
   - Name: `barberspes`
   - Database password: buat sendiri dan simpan.
   - Region: **Southeast Asia (Singapore)**
3. Tunggu sampai project selesai dibuat (±2 menit).

## 2. Buat tabel pengguna

1. Di Supabase buka **SQL Editor**, lalu klik **New query**.
2. Buka file `supabase/setup.sql` dari folder aplikasi dan salin semua isinya ke editor.
3. Di baris paling bawah, **ganti** `GANTI-DENGAN-GMAIL-KAMU@gmail.com` dengan Gmail pemilik. Email ini akan menjadi Super Admin pertama.
4. Klik **Run**. Hasilnya harus *Success*.
5. Buat query baru lagi, salin isi `supabase/booking.sql`, lalu **Run**. File ini membuat tabel booking online (slot 45 menit, buka 09.00–21.00) dan folder foto barber.
6. Buat query baru lagi, salin isi `supabase/kasir.sql`, lalu **Run**. File ini membuat tabel data kasir online (transaksi, customer, layanan & harga, pengaturan toko).

## 3. Buat kunci login Google

1. Buka https://console.cloud.google.com dan login dengan Gmail pemilik.
2. Buat project baru: klik pilihan project di kiri atas, pilih **New Project**, beri nama `Barber Spes`, lalu **Create**.
3. Buka menu **APIs & Services → OAuth consent screen** (di versi baru namanya **Google Auth Platform**):
   - App name: `Barber Spes`, isi juga User support email.
   - Audience: **External**.
   - Isi juga Contact email, lalu simpan.
   - Di bagian **Audience**, klik **Publish app**. Kalau tidak di-publish, hanya email yang dimasukkan sebagai *test user* yang bisa login.
4. Buka **Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins**:
     - `https://barberspes.vercel.app`
     - `http://localhost`
   - **Authorized redirect URIs**: `https://<ID-PROJECT>.supabase.co/auth/v1/callback`
     (alamat ini bisa disalin dari Supabase → **Authentication → Sign In / Providers → Google** → *Callback URL*)
   - Klik **Create**, lalu salin **Client ID** dan **Client secret**.

## 4. Sambungkan Google ke Supabase

1. Di Supabase buka **Authentication → Sign In / Providers → Google**.
2. Nyalakan **Enable**, tempel **Client ID** dan **Client secret**, lalu klik **Save**.
3. Buka **Authentication → URL Configuration**:
   - Site URL: `https://barberspes.vercel.app`
   - Redirect URLs (klik **Add URL** untuk masing-masing):
     - `https://barberspes.vercel.app/app.html`
     - `http://localhost/barberspes/app.html`

## 5. Isi `js/config.js`

1. Di Supabase buka **Project Settings → API** (atau **Data API / API Keys**).
2. Salin **Project URL** dan kunci **anon public**.
3. Buka `js/config.js` dan isi:

```js
window.SPES_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabaseAnonKey: 'eyJhbGciOi...',
};
```

Kunci *anon* memang aman untuk dipasang di website. Yang menjaga data adalah aturan database dari `setup.sql`. **Jangan pernah** memakai kunci `service_role` di sini.

## 6. Coba

1. Buka http://localhost/barberspes/, lalu klik **Masuk dengan Google**.
2. Pilih Gmail Super Admin. Setelah berhasil, aplikasi kasir terbuka dan nama kamu muncul di kanan atas.
3. Tambahkan staf lain lewat **Pengaturan → Pengguna & Hak Akses**: isi Gmail mereka dan pilih role.

Email yang belum didaftarkan akan ditolak dan dikembalikan ke halaman login dengan pesan "belum terdaftar".

## 7. Notifikasi booking (opsional)

Supaya staf mendapat pop-up dan push notification setiap ada booking baru:

1. **Kunci VAPID**: buat sepasang kunci, misalnya dengan `npx web-push generate-vapid-keys`. Kunci publik diisi ke `vapidPublicKey` di `js/config.js`.
2. **Edge Function**: Supabase → Edge Functions → Deploy a new function → Via Editor. Beri nama `notifikasi-booking`, tempel isi `supabase/functions/notifikasi-booking/index.ts`, lalu Deploy. Setelah itu buka **Settings** function itu, matikan **Verify JWT**, dan Save.
3. **Secrets** (Edge Functions → Secrets): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mis. `https://barberspes.vercel.app`), dan `SPES_HOOK_SECRET` (teks acak panjang). **Kunci privat & rahasia jangan pernah di-commit.**
4. **SQL**: jalankan `supabase/notifikasi.sql`, setelah mengganti `GANTI-DENGAN-RAHASIA` dengan nilai `SPES_HOOK_SECRET` yang sama. Kalau ditanya soal RLS, pilih **Run and enable RLS**.
5. Di setiap HP/laptop staf: login → menu **Booking** → **Aktifkan notifikasi**. Di iPhone, buka dulu lewat **Add to Home Screen**.

---

### Catatan keamanan

- Daftar pengguna dan role dijaga oleh database. Hanya Super Admin yang bisa mengubahnya, meskipun ada yang mencoba lewat kode browser.
- **Data kasir** (transaksi, customer, layanan, pengaturan) tersimpan online lewat `supabase/kasir.sql` dan disinkronkan oleh `js/kasir-sync.js`. Kasir hanya bisa mencatat transaksi serta menambah/mengubah customer; menghapus & mengubah transaksi, harga, dan pengaturan hanya Super Admin & Developer (dijaga database).
- **Booking online** sudah lewat Supabase (`supabase/booking.sql`), jadi jalan di Vercel maupun XAMPP. `api.php` hanya dipakai bila `js/config.js` dikosongkan.
