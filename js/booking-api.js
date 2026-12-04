'use strict';
/* =========================================================
   Booking lewat Supabase — pengganti api.php
   Alamat (route) & bentuk data sama persis dengan api.php, jadi
   app.html dan booking.html cukup memanggil SpesBooking.call(route, …).
   Aktif bila js/config.js sudah diisi; jika belum, aplikasi tetap
   memakai api.php di XAMPP.
   Tabel & aturan: supabase/booking.sql
   ========================================================= */
window.SpesBooking = (() => {
  const enabled = !!(window.SpesAuth && SpesAuth.configured);
  const sb = () => SpesAuth.client();
  const BUCKET = 'barber';
  const STATUSES = ['baru', 'konfirmasi', 'selesai', 'batal'];

  const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
  // error dari Supabase → pesan & status HTTP seperti api.php
  function check(error) {
    if (!error) return;
    const code = String(error.code || '');
    let status = /^PT\d{3}$/.test(code) ? +code.slice(2) : 500;
    if (code === '23505') status = 409;
    if (code === '42501' || code === 'PGRST301' || /permission|row-level/i.test(error.message || '')) status = 403;
    if (/fetch|network/i.test(error.message || '')) status = 0;
    let msg = error.message || 'Terjadi kesalahan di server.';
    if (status === 403 && !/^PT/.test(code)) msg = 'Akun kamu tidak punya izin untuk perubahan ini.';
    if (status === 0) msg = 'Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.';
    fail(status, msg);
  }

  const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max).trim();
  const int = (v, min, max) => { const n = Math.round(Number(String(v ?? '').replace(/[^\d.-]/g, '')) || 0); return Math.min(max, Math.max(min, n)); };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  // foto yang sah: foto bawaan di assets/ atau file di Supabase Storage project ini
  const okPhoto = (u) => typeof u === 'string' && (/^assets\/[\w\-./ ]+\.(jpe?g|png|webp)$/i.test(u)
    || u.startsWith(SPES_CONFIG.supabaseUrl + '/storage/v1/object/public/' + BUCKET + '/'));

  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const toBooking = (r) => ({
    id: r.id, code: r.code, name: r.name, phone: r.phone, phoneDigits: r.phone_digits,
    barberId: r.barber_id, barberName: r.barber_name, price: r.price,
    date: r.date, time: hhmm(r.start_min), end: hhmm(r.start_min + (r.dur_min || 45)), status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
  });
  const toBarber = (r) => ({ id: r.id, name: r.name, price: r.price, desc: r.descr, active: r.active, online: r.online !== false, photo: r.photo, examples: r.examples || [] });
  const cleanShop = (s) => {
    const out = { name: text(s && s.name, 60) || 'Barber Spes', phone: text(s && s.phone, 20), note: text(s && s.note, 300), open: !(s && s.open === false) };
    // sakelar batas booking (kolom limit_device / limit_phone, supabase/booking-batas.sql)
    if (s && (s.limitDevice !== undefined || s.limit_device !== undefined)) out.limitDevice = (s.limitDevice ?? s.limit_device) !== false;
    if (s && (s.limitPhone !== undefined || s.limit_phone !== undefined)) out.limitPhone = (s.limitPhone ?? s.limit_phone) !== false;
    return out;
  };
  const shopRow = (s) => {
    const r = { name: s.name, phone: s.phone, note: s.note, open: s.open };
    if (s.limitDevice !== undefined) r.limit_device = s.limitDevice;
    if (s.limitPhone !== undefined) r.limit_phone = s.limitPhone;
    return r;
  };

  const routes = {
    // ---------- publik (form booking customer) ----------
    'GET public/info': async () => {
      const { data, error } = await sb().rpc('public_info');
      check(error);
      return data;
    },
    'POST public/bookings': async ({ json }) => {
      const j = json || {};
      const { data, error } = await sb().rpc('create_booking', {
        p_name: String(j.name || ''), p_phone: String(j.phone || ''), p_barber_id: String(j.barberId || ''),
        p_date: /^\d{4}-\d{2}-\d{2}$/.test(j.date || '') ? j.date : null,
        p_time: /^\d{2}:\d{2}$/.test(j.time || '') ? j.time : null,
      });
      check(error);
      return data;
    },

    // ---------- admin (aplikasi kasir, wajib login staf) ----------
    'GET admin/state': async () => {
      const c = sb();
      const [shop, barbers, bookings] = await Promise.all([
        c.from('booking_shop').select('*').eq('id', 1).maybeSingle(),
        c.from('barbers').select('*').order('sort').order('name'),
        c.from('bookings').select('*').order('created_at'),
      ]);
      check(shop.error); check(barbers.error); check(bookings.error);
      return {
        shop: cleanShop(shop.data || {}), barbers: (barbers.data || []).map(toBarber),
        bookings: (bookings.data || []).map(toBooking), lan: [],
      };
    },
    'PUT admin/shop': async ({ json }) => {
      const s = cleanShop(json);
      const { error } = await sb().from('booking_shop').update(shopRow(s)).eq('id', 1);
      check(error);
      return s;
    },
    'PUT admin/barbers': async ({ json }) => {
      if (!Array.isArray(json)) fail(400, 'Data yang dikirim tidak valid.');
      const seen = new Set();
      const rows = json.filter((b) => b && typeof b === 'object').slice(0, 30).map((b, i) => {
        let id = text(b.id, 40);
        if (!/^[a-zA-Z0-9_-]{4,40}$/.test(id) || seen.has(id)) id = newId();
        seen.add(id);
        return {
          id, name: text(b.name, 40) || 'Barber', price: int(b.price, 0, 100000000), descr: text(b.desc, 120),
          active: b.active !== false, photo: okPhoto(b.photo) ? b.photo : '',
          examples: (Array.isArray(b.examples) ? b.examples : []).filter(okPhoto).slice(0, 4), sort: i,
        };
      });
      const c = sb();
      if (rows.length) { const { error } = await c.from('barbers').upsert(rows); check(error); }
      const del = rows.length ? c.from('barbers').delete().not('id', 'in', `(${rows.map((r) => r.id).join(',')})`) : c.from('barbers').delete().neq('id', '');
      const { error } = await del;
      check(error);
      return rows.map(toBarber);
    },
    // sakelar booking online per barber (semua staf; supabase/barber-online.sql)
    'PUT admin/barber-online': async ({ json }) => {
      const id = text(json && json.id, 40);
      if (!/^[a-zA-Z0-9_-]{4,40}$/.test(id)) fail(400, 'Barber tidak valid.');
      const { data, error } = await sb().rpc('set_barber_online', { p_id: id, p_online: !(json && json.online === false) });
      if (error && String(error.code) === 'PGRST202') fail(501, 'Fitur ini belum aktif di database. Jalankan supabase/barber-online.sql di Supabase.');
      check(error);
      return data;
    },
    'POST admin/upload': async ({ body, type }) => {
      if (!(body instanceof Blob)) fail(400, 'Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP.');
      if (body.size > 8 * 1048576) fail(413, 'Foto terlalu besar (maks. 8 MB).');
      const ct = type || body.type || 'image/jpeg';
      const ext = { 'image/png': 'png', 'image/webp': 'webp' }[ct] || 'jpg';
      const name = newId() + newId() + '.' + ext;
      const st = sb().storage.from(BUCKET);
      const { error } = await st.upload(name, body, { contentType: ct, cacheControl: '31536000', upsert: false });
      if (error) fail(/row-level|policy|unauthor/i.test(error.message || '') ? 403 : 500,
        /row-level|policy|unauthor/i.test(error.message || '') ? 'Akun kamu tidak punya izin mengunggah foto.' : 'Foto tidak bisa diunggah: ' + error.message);
      return { url: st.getPublicUrl(name).data.publicUrl };
    },
    'PATCH admin/bookings/:id': async ({ id, json }) => {
      const status = text(json && json.status, 20);
      if (!STATUSES.includes(status)) fail(400, 'Status tidak valid.');
      const { data, error } = await sb().from('bookings').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select().maybeSingle();
      if (error && String(error.code) === '23505') fail(409, 'Jam booking ini sudah diisi booking lain, jadi tidak bisa diaktifkan lagi.');
      check(error);
      if (!data) fail(404, 'Booking tidak ditemukan.');
      return toBooking(data);
    },
    'DELETE admin/bookings/:id': async ({ id }) => {
      const { data, error } = await sb().from('bookings').delete().eq('id', id).select('id');
      check(error);
      if (!data || !data.length) fail(404, 'Booking tidak ditemukan.');
      return { ok: true };
    },
  };

  async function call(route, { method = 'GET', json, body, type } = {}) {
    const r = String(route).replace(/^\/+|\/+$/g, '');
    const m = r.match(/^admin\/bookings\/([a-zA-Z0-9_-]{4,40})$/);
    const fn = routes[method + ' ' + (m ? 'admin/bookings/:id' : r)];
    if (!fn) fail(404, 'Alamat API tidak ditemukan.');
    try {
      return await fn({ id: m && m[1], json, body, type });
    } catch (e) {
      if (e && typeof e.status === 'number') throw e;
      fail(0, 'Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.');
    }
  }

  return { enabled, call };
})();
