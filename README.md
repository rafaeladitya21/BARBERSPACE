# Barber Spes

Aplikasi kasir dan form booking online untuk Barber Spes.

## Pasang di laptop

1. Install [XAMPP](https://www.apachefriends.org/), buka **XAMPP Control Panel**, lalu klik **Start** pada **Apache**.
2. Di GitHub klik **Code → Download ZIP**, lalu extract.
3. Ganti nama folder hasil extract (`BARBERSPACE-main`) menjadi **`barberspes`**, lalu pindahkan ke `C:\xampp\htdocs\`.
4. Buka di browser:
   - Aplikasi kasir: http://localhost/barberspes/
   - Form booking customer: http://localhost/barberspes/booking.html

Begitu dibuka, aplikasi langsung berisi:

- Barber **Haircut By Bintang** (Rp 50.000) dan **Haircut by Rio** (Rp 40.000), lengkap dengan foto.
- Semua layanan Haircut dan Treatment beserta harganya.

Data booking customer tidak ikut di-download. Data itu dibuat baru di setiap laptop.

## Coba dengan data contoh

Buka http://localhost/barberspes/demo/ lalu klik **Isi data contoh**. Aplikasi akan berisi 6 bulan transaksi & customer palsu untuk mencoba dashboard dan grafik (versi 3 bulan: http://localhost/barberspes/demo/?bulan=3). Data kasir yang sudah ada di browser akan diganti, jadi Backup dulu kalau perlu.

## Pindah data dari laptop lama

- **Kasir** (transaksi, customer): di laptop lama buka **Pengaturan → Backup (.json)**. Di laptop baru buka **Pengaturan → Pulihkan Backup**.
- **Booking**: salin file `data\booking.json.php` dari laptop lama ke folder yang sama di laptop baru.

Panduan lengkap ada di `CARA-PAKAI.txt`.
