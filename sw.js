/* Barber Spes — service worker: menampilkan push notification booking baru
   (dikirim Edge Function notifikasi-booking) dan membuka menu Booking saat diketuk. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// judul berisi nama customer supaya tetap terbaca di panel notifikasi yang ringkas
function format(d) {
  if (d.name) {
    return { title: `Booking baru: ${d.name}`, body: [d.barber && d.when ? `${d.barber} · ${d.when}` : d.barber || d.when, d.code ? `Kode ${d.code}` : ''].filter(Boolean).join('\n') };
  }
  // format lama dari server: judul "Booking baru · KODE", isi "Nama · Barber\nTanggal, jam"
  const m = /^Booking baru · (.+)$/.exec(d.title || '');
  if (m && d.body) {
    const [first, ...rest] = String(d.body).split('\n');
    const [name, ...barber] = first.split(' · ');
    return { title: `Booking baru: ${name}`, body: [barber.join(' · '), ...rest, `Kode ${m[1]}`].filter(Boolean).join('\n') };
  }
  return { title: d.title || 'Booking baru', body: d.body || '' };
}

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Booking baru', body: e.data ? e.data.text() : '' }; }
  const { title, body } = format(d);
  e.waitUntil(self.registration.showNotification(title, {
    body,
    tag: d.tag || 'booking',
    renotify: true,              // bunyi lagi walau tag sama
    requireInteraction: true,    // tetap tampil sampai diketuk
    silent: false,
    vibrate: [300, 120, 300, 120, 300],
    icon: 'assets/icons/icon-192.png',
    badge: 'assets/icons/icon-192.png',
    data: { url: d.url || 'app.html#booking' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || 'app.html#booking', self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && /app\.html/.test(c.url)) { await c.focus(); return c.navigate(url).catch(() => {}); }
    }
    return self.clients.openWindow(url);
  })());
});
