# Barber Spes

Aplikasi kasir dan form booking online untuk Barber Spes.

## Pasang di laptop

1. Install [XAMPP](https://www.apachefriends.org/), buka **XAMPP Control Panel**, lalu klik **Start** pada **Apache**.
2. Di GitHub klik **Code → Download ZIP**, lalu extract.
3. Ganti nama folder hasil extract (`BARBERSPACE-main`) menjadi **`barberspes`**, lalu pindahkan ke `C:\xampp\htdocs\`.
4. Buka di browser:
   - Halaman login staf: http://localhost/barberspes/
   - Aplikasi kasir (staf): http://localhost/barberspes/app.html
   - Form booking customer: http://localhost/barberspes/booking.html

Begitu dibuka, aplikasi langsung berisi:

- Barber **Haircut By Bintang** (Rp 50.000) dan **Haircut by Rio** (Rp 40.000), lengkap dengan foto.
- Semua layanan Haircut dan Treatment beserta harganya.

Data booking customer tidak ikut di-download. Data itu dibuat baru di setiap laptop.

## Login staf (Gmail)

Ada 3 role: **Super Admin**, **Developer**, dan **Admin (Kasir)**. Staf masuk lewat tombol **Masuk dengan Google** di halaman login. Cara mengaktifkannya ada di [SETUP-LOGIN.md](SETUP-LOGIN.md). Sebelum diaktifkan, aplikasi kasir bisa dibuka tanpa login, tapi hanya di `localhost`.

## Foto slide halaman login

1. Taruh foto (JPG/PNG) di folder `assets\foto barber`. Foto asli dari kamera boleh langsung dimasukkan.
2. Double-click **`PERBARUI-FOTO-LOGIN.bat`**. Script ini membuat versi kecil tiap foto di `assets\foto-login`, supaya halaman login tetap ringan.
3. Refresh halaman login. Foto akan berganti otomatis setiap ±5 detik.

Untuk menghapus foto dari slide, hapus file aslinya di `assets\foto barber`, lalu jalankan lagi file .bat tadi.

## Coba dengan data contoh

Buka http://localhost/barberspes/demo/ lalu klik **Isi data contoh**. Aplikasi akan berisi 6 bulan transaksi & customer palsu untuk mencoba dashboard dan grafik (versi 3 bulan: http://localhost/barberspes/demo/?bulan=3). Data kasir yang sudah ada di browser akan diganti, jadi Backup dulu kalau perlu.

## Pindah data dari laptop lama

- **Kasir** (transaksi, customer): di laptop lama buka **Pengaturan → Backup (.json)**. Di laptop baru buka **Pengaturan → Pulihkan Backup**.
- **Booking**: salin file `data\booking.json.php` dari laptop lama ke folder yang sama di laptop baru.

Panduan lengkap ada di `CARA-PAKAI.txt`.
