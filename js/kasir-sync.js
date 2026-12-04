'use strict';
/* =========================================================
   Sinkronisasi data kasir ke Supabase (supabase/kasir.sql)
   - Aplikasi tetap bekerja dengan objek db di memori + salinan di browser
     (jadi tetap jalan sebentar walau internet putus).
   - Setiap save(): perubahan dibandingkan dengan "snapshot" data server
     terakhir, lalu hanya yang berubah yang dikirim.
   - Perubahan dari perangkat lain masuk lewat Supabase Realtime.
   - Hak akses dijaga database (RLS); bila ditolak, data dikembalikan
     ke isi server.
   ========================================================= */
window.SpesSync = (() => {
  const enabled = !!(window.SpesAuth && SpesAuth.configured);
  const SNAP_KEY = 'barberspes_sync_snap_v1';
  const LISTS = ['services', 'customers', 'transactions'];
  const PAGE = 1000;
  const sb = () => SpesAuth.client();

  let snap = emptySnap();          // isi server terakhir yang diketahui: { settings: json, services: {id: json}, ... }
  let o = {};                      // { role, getDb, setDb, onRemote, onStatus }
  let timer = null, retry = null, flushing = false, again = false, started = false;
  let baseline = false;            // true bila snapshot berasal dari server (pernah berhasil mengambil data)
  let status = { state: 'idle', msg: '' };

  function emptySnap() { return { settings: null, services: {}, customers: {}, transactions: {} }; }

  // JSON dengan urutan key tetap (urutan key dari database bisa berbeda)
  function J(v) {
    if (Array.isArray(v)) return '[' + v.map(J).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + J(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }

  function setStatus(state, msg = '') {
    if (status.state === state && status.msg === msg) return;
    status = { state, msg };
    o.onStatus && o.onStatus(status);
  }
  const saveSnap = () => { try { localStorage.setItem(SNAP_KEY, JSON.stringify(snap)); } catch (e) { /* penuh: abaikan */ } };
  const loadSnap = () => { try { const s = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null'); return s && s.services ? s : null; } catch (e) { return null; } };

  const isAdmin = () => o.role === 'super_admin' || o.role === 'developer';
  // sama dengan aturan database (supabase/kasir.sql)
  function allowed(table, kind) {
    if (table === 'settings' || table === 'services') return isAdmin();
    if (table === 'customers') return kind === 'del' ? isAdmin() : true;
    if (table === 'transactions') return kind === 'ins' ? true : isAdmin();
    return false;
  }

  /* ---------- ambil semua data dari server ---------- */
  async function fetchAll(table, cols) {
    let out = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb().from(table).select(cols).order('id').range(from, from + PAGE - 1);
      if (error) throw error;
      out = out.concat(data || []);
      if (!data || data.length < PAGE) return out;
    }
  }
  const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || ''));

  async function pull() {
    const [st, sv, cu, tx] = await Promise.all([
      sb().from('kasir_settings').select('data').eq('id', 1).maybeSingle(),
      fetchAll('services', 'id, data, sort'),
      fetchAll('customers', 'id, data'),
      fetchAll('transactions', 'id, data'),
    ]);
    if (st.error) throw st.error;
    const rec = (r) => ({ ...r.data, id: r.id });
    const db = {
      version: 1,
      settings: (st.data && st.data.data) || {},
      services: sv.sort((a, b) => a.sort - b.sort).map(rec),
      customers: cu.map(rec),
      transactions: tx.map(rec).sort(byDate),
    };
    snap = emptySnap();
    baseline = true;
    snap.settings = J(db.settings);
    for (const t of LISTS) for (const r of db[t]) snap[t][r.id] = J(r);
    saveSnap();
    return db;
  }

  /* ---------- kirim perubahan ---------- */
  function diff(db) {
    const ops = [];
    if (db.settings && snap.settings !== null && J(db.settings) !== snap.settings) ops.push({ table: 'settings', kind: 'upd', data: db.settings, j: J(db.settings) });
    for (const t of LISTS) {
      const cur = new Map();
      (db[t] || []).forEach((r, i) => { if (r && r.id != null) cur.set(String(r.id), [r, i]); });
      for (const [id, [r, i]] of cur) {
        const j = J(r), s = snap[t][id];
        if (s === undefined) ops.push({ table: t, kind: 'ins', id, data: r, j, i });
        else if (s !== j) ops.push({ table: t, kind: 'upd', id, data: r, j, i });
      }
      for (const id of Object.keys(snap[t])) if (!cur.has(id)) ops.push({ table: t, kind: 'del', id });
    }
    return ops;
  }

  const row = (op) => {
    const r = { id: op.id, data: op.data };
    if (op.table === 'services') r.sort = op.i;
    if (op.table === 'transactions') r.date = op.data.date || null;
    return r;
  };
  const chunks = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };
  const denied = (e) => e && (String(e.code) === '42501' || /row-level|permission/i.test(e.message || ''));
  const network = (e) => !e || e.status === 0 || /fetch|network|Failed/i.test(e.message || '');

  async function flush() {
    if (!enabled || !started) return;
    if (flushing) { again = true; return; }
    // belum pernah mengambil data server di perangkat ini: jangan kirim apa pun, ambil dulu
    if (!baseline) { clearTimeout(retry); retry = setTimeout(refresh, 15000); return; }
    flushing = true;
    clearTimeout(retry);
    let blocked = false;
    try {
      const ops = diff(o.getDb());
      if (!ops.length) { setStatus('ok'); return; }
      setStatus('saving');
      const ok = ops.filter((op) => { if (allowed(op.table, op.kind)) return true; blocked = true; return false; });

      // pengaturan toko
      const st = ok.find((op) => op.table === 'settings');
      if (st) {
        const { error } = await sb().from('kasir_settings').update({ data: st.data }).eq('id', 1);
        if (error) { if (denied(error)) blocked = true; else throw error; } else snap.settings = st.j;
      }
      for (const t of LISTS) {
        const ins = ok.filter((op) => op.table === t && op.kind === 'ins');
        const upd = ok.filter((op) => op.table === t && op.kind === 'upd');
        const del = ok.filter((op) => op.table === t && op.kind === 'del');
        for (const part of chunks(ins, 500)) {
          const { error } = await sb().from(t).insert(part.map(row));
          if (error && String(error.code) === '23505') { // sebagian sudah ada (kirim ulang): kirim satu per satu
            for (const op of part) {
              const r = await sb().from(t).insert(row(op));
              if (!r.error || String(r.error.code) === '23505') snap[t][op.id] = op.j;
              else if (denied(r.error)) blocked = true; else throw r.error;
            }
          } else if (error) { if (denied(error)) blocked = true; else throw error; } else part.forEach((op) => { snap[t][op.id] = op.j; });
        }
        for (const part of chunks(upd, 500)) {
          const { error } = await sb().from(t).upsert(part.map(row));
          if (error) { if (denied(error)) blocked = true; else throw error; } else part.forEach((op) => { snap[t][op.id] = op.j; });
        }
        for (const part of chunks(del, 200)) {
          const { data, error } = await sb().from(t).delete().in('id', part.map((op) => op.id)).select('id');
          if (error) { if (denied(error)) blocked = true; else throw error; }
          else part.forEach((op) => { delete snap[t][op.id]; }); // yang tidak ditemukan berarti sudah terhapus di perangkat lain
        }
      }
      saveSnap();
      if (blocked) {
        setStatus('ok');
        o.onDenied && o.onDenied();
        await refresh(); // kembalikan ke isi server
      } else setStatus('ok');
    } catch (e) {
      if (network(e)) setStatus('offline', 'Tidak ada koneksi. Perubahan tersimpan di perangkat ini dan dikirim otomatis saat online.');
      else setStatus('error', 'Gagal menyimpan ke server: ' + (e.message || e));
      retry = setTimeout(flush, 15000);
    } finally {
      flushing = false;
      if (again) { again = false; queue(); }
    }
  }

  function queue(delay = 500) {
    if (!enabled || !started) return;
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  /* ---------- ambil ulang dari server (setelah perubahan lokal terkirim) ---------- */
  async function refresh() {
    clearTimeout(retry);
    try {
      const db = await pull();
      o.setDb(db);
      o.onRemote && o.onRemote();
      setStatus('ok');
    } catch (e) {
      if (network(e)) setStatus('offline', 'Tidak ada koneksi. Data yang tampil adalah salinan terakhir di perangkat ini.');
      if (!baseline) retry = setTimeout(refresh, 15000);
    }
  }

  /* ---------- perubahan dari perangkat lain ---------- */
  const TABLE_OF = { kasir_settings: 'settings', services: 'services', customers: 'customers', transactions: 'transactions' };
  function applyRemote(src, p) {
    const t = TABLE_OF[src], db = o.getDb();
    if (!t || !db) return;
    if (t === 'settings') {
      if (!p.new || !p.new.data) return;
      const j = J(p.new.data);
      if (snap.settings === j) return;
      const mine = J(db.settings) === j;
      snap.settings = j; saveSnap();
      if (!mine) { db.settings = p.new.data; o.onRemote && o.onRemote(); }
      return;
    }
    const list = db[t] || (db[t] = []);
    if (p.eventType === 'DELETE') {
      const id = p.old && p.old.id;
      if (id == null || snap[t][id] === undefined) return;
      delete snap[t][id]; saveSnap();
      const i = list.findIndex((r) => String(r.id) === String(id));
      if (i >= 0) { list.splice(i, 1); o.onRemote && o.onRemote(); }
      return;
    }
    if (!p.new || !p.new.data) return;
    const rec = { ...p.new.data, id: p.new.id }, j = J(rec);
    if (snap[t][rec.id] === j) return; // kiriman sendiri yang kembali
    snap[t][rec.id] = j; saveSnap();
    const i = list.findIndex((r) => String(r.id) === String(rec.id));
    if (i >= 0 && J(list[i]) === j) return;
    if (i >= 0) list[i] = rec;
    else if (t === 'transactions') {
      let k = list.length;
      while (k > 0 && String(list[k - 1].date || '') > String(rec.date || '')) k--;
      list.splice(k, 0, rec);
    } else if (t === 'services') {
      list.splice(Math.min(p.new.sort ?? list.length, list.length), 0, rec);
    } else list.push(rec);
    o.onRemote && o.onRemote();
  }

  let channel = null;
  function listen() {
    if (channel) return;
    channel = sb().channel('kasir-data');
    for (const t of Object.keys(TABLE_OF)) channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => applyRemote(t, p));
    channel.subscribe();
  }

  /* ---------- mulai ---------- */
  async function start(opts) {
    o = opts;
    // perubahan yang belum terkirim dari sesi sebelumnya (mis. sempat offline)
    const old = loadSnap();
    if (old) {
      snap = old;
      baseline = true;
      started = true;
      try { await flush(); } catch (e) { /* lanjut ambil data */ }
    }
    started = true;
    let db;
    try { db = await pull(); }
    catch (e) {
      setStatus('offline', 'Tidak ada koneksi. Data yang tampil adalah salinan terakhir di perangkat ini.');
      if (!old) snap = emptySnap();
      listen();
      return null; // pakai salinan di browser
    }
    listen();
    // kembali online / aplikasi dibuka lagi: kirim yang tertunda lalu ambil ulang
    let hiddenAt = 0;
    window.addEventListener('online', () => { flush().then(refresh); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60000) flush().then(refresh);
    });
    setStatus('ok');
    return db;
  }

  return { enabled, start, queue, flush, refresh, status: () => status };
})();
