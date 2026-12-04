'use strict';
/* Daftar layanan resmi Barber Spes — dipakai aplikasi kasir (app.html).
   Harga di kasir bisa diubah di Pengaturan; daftar ini hanya nilai awal. */
// daftar layanan resmi: [kategori, nama, harga, keterangan]
const SERVICE_MENU = [
  ['Haircut', 'Haircut By Bintang', 50000, ''],
  ['Haircut', 'Haircut by Rio', 40000, ''],
  ['Treatment', 'Shaving', 10000, ''],
  ['Treatment', 'Creambath', 30000, 'Pijat dengan perawatan rambut intensif'],
  ['Treatment', 'Ear Candle', 40000, 'Membersihkan telinga dan relaksasi'],
  ['Treatment', 'Peeling Dandruff', 20000, 'Mengupas dan membersihkan ketombe'],
  ['Treatment', 'Keratin', 200000, ''],
  ['Treatment', 'Perming', 300000, ''],
  ['Treatment', 'Down Perm', 100000, ''],
  ['Treatment', 'Rootlift', 100000, ''],
  ['Treatment', 'Cornrows', 300000, ''],
  ['Treatment', 'Dreadlock Short', 300000, ''],
  ['Treatment', 'Dreadlock Medium', 350000, ''],
  ['Treatment', 'Dreadlock Long', 450000, ''],
  ['Treatment', 'Dreadlock Repair', 150000, ''],
  ['Treatment', 'Colouring Non Bleach', 80000, ''],
  ['Treatment', 'Colouring Highlight', 300000, ''],
  ['Treatment', 'Colouring Full Colour', 300000, ''],
];
