'use strict';
/* =========================================================
   Notifikasi booking baru (aplikasi kasir)
   - Realtime: booking baru langsung terdeteksi (tanpa menunggu 20 detik)
   - Bunyi "ting" + notifikasi browser saat aplikasi terbuka
   - Push notification HP (tetap muncul walau aplikasi ditutup):
     perangkat didaftarkan di tabel push_subs, dikirim oleh
     Edge Function notifikasi-booking (supabase/functions/notifikasi-booking)
   ========================================================= */
window.SpesNotify = (() => {
  const cfg = window.SPES_CONFIG || {};
  const SOUND_KEY = 'barberspes_bunyi';
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!cfg.vapidPublicKey;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let reg = null;

  /* ---------- bunyi ---------- */
  let ctx = null;
  const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) { return true; } };
  const setSound = (on) => { try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch (e) { /* abaikan */ } };
  // browser hanya mengizinkan suara setelah ada sentuhan/klik pertama
  const unlock = () => {
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* tanpa suara */ }
  };
  ['pointerdown', 'touchstart', 'keydown'].forEach((ev) => document.addEventListener(ev, unlock, { passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); });
  function ting() {
    if (!soundOn()) return;
    if (!ctx) unlock();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    [[880, 0], [1318.5, 0.14]].forEach(([f, d]) => { // dua nada naik
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(t + d); o.stop(t + d + 0.65);
    });
  }

  /* ---------- service worker ---------- */
  async function register() {
    if (!('serviceWorker' in navigator) || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.href)) return null;
    try { reg = await navigator.serviceWorker.register('sw.js'); } catch (e) { reg = null; }
    return reg;
  }

  /* ---------- notifikasi saat aplikasi terbuka ---------- */
  const dot = (t) => String(t || '').replace(':', '.');
  const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'], BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const tgl = (ymd) => { const [y, m, d] = String(ymd || '').split('-').map(Number); if (!d) return ''; const dt = new Date(y, m - 1, d); return HARI[dt.getDay()] + ' ' + d + ' ' + BLN[m - 1]; };
  // dipanggil app.js saat ada booking baru: bunyi + notifikasi (jika tab tidak sedang dilihat)
  async function alertNew(list) {
    if (!list || !list.length) return;
    ting();
    if (!('Notification' in window) || Notification.permission !== 'granted') return; // tampil di panel notifikasi HP walau aplikasi sedang dibuka (tag sama dengan push server, jadi tidak dobel)
    // satu notifikasi per booking (walau masuk bersamaan); tag per kode booking = sama dengan push server, jadi tidak dobel
    let r = null;
    try { r = reg || (await navigator.serviceWorker?.getRegistration()); } catch (e) { r = null; }
    for (const b of list) {
      const title = 'Booking baru: ' + (b.name || 'Customer');
      const body = (b.barberName || '') + ' · ' + tgl(b.date) + ', ' + dot(b.time) + '–' + dot(b.end) + (b.code ? '\nKode ' + b.code : '');
      const opt = {
        body, tag: 'booking-' + (b.code || b.id), renotify: true, requireInteraction: true, silent: false,
        vibrate: [300, 120, 300, 120, 300], icon: 'assets/icons/icon-192.png', badge: 'assets/icons/icon-192.png', data: { url: 'app.html#booking' },
      };
      try { if (r) await r.showNotification(title, opt); else new Notification(title, opt); } catch (e) { /* abaikan */ }
    }
  }

  /* ---------- realtime ---------- */
  let channel = null;
  function listen(onInsert) {
    if (!(window.SpesAuth && SpesAuth.configured) || channel) return;
    try {
      channel = SpesAuth.client().channel('booking-baru')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings' }, () => onInsert())
        .subscribe();
    } catch (e) { channel = null; /* tetap ada pengecekan tiap 20 detik */ }
  }

  /* ---------- push notification HP ---------- */
  const b64ToBytes = (s) => {
    const p = '='.repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };
  const deviceName = () => {
    const u = navigator.userAgent;
    const os = /Android/.test(u) ? 'Android' : isIOS ? 'iPhone/iPad' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Perangkat';
    const br = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
    return (os + ' ' + br).trim();
  };

  async function pushState() {
    if (!pushSupported) return isIOS && !standalone ? 'ios-install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    const r = reg || (await register());
    const sub = r && (await r.pushManager.getSubscription());
    return sub ? 'on' : 'off';
  }

  async function enablePush() {
    if (!pushSupported) throw new Error(isIOS && !standalone
      ? 'Di iPhone/iPad: ketuk Share → "Add to Home Screen", buka aplikasi dari ikon itu, lalu aktifkan notifikasi.'
      : 'Browser ini belum mendukung push notification. Coba Chrome terbaru.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Izin notifikasi ditolak. Izinkan lewat pengaturan situs di browser (ikon gembok di address bar).');
    const r = reg || (await register());
    if (!r) throw new Error('Notifikasi hanya bisa di alamat https (atau localhost).');
    await navigator.serviceWorker.ready;
    let sub = await r.pushManager.getSubscription();
    if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(cfg.vapidPublicKey) });
    const j = sub.toJSON();
    const { error } = await SpesAuth.client().from('push_subs').upsert({
      endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName(),
    });
    if (error) throw new Error('Perangkat gagal didaftarkan: ' + error.message);
  }

  async function disablePush() {
    const r = reg || (await register());
    const sub = r && (await r.pushManager.getSubscription());
    if (!sub) return;
    try { await SpesAuth.client().from('push_subs').delete().eq('endpoint', sub.endpoint); } catch (e) { /* abaikan */ }
    await sub.unsubscribe();
  }

  // perangkat yang sudah berlangganan: pastikan tetap tercatat (mis. setelah login ulang)
  async function refreshPush() {
    try {
      if (!pushSupported || Notification.permission !== 'granted') return;
      const r = reg || (await register());
      const sub = r && (await r.pushManager.getSubscription());
      if (!sub) return;
      const j = sub.toJSON();
      await SpesAuth.client().from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: deviceName() });
    } catch (e) { /* abaikan */ }
  }

  async function init(onInsert) {
    await register();
    listen(onInsert);
    refreshPush();
  }

  return { init, alertNew, ting, soundOn, setSound, pushState, enablePush, disablePush, isIOS, standalone };
})();
