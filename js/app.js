'use strict';
/* =========================================================
   Barber Spes — Kasir, Arus Kas & Customer (Fase 1)
   Data disimpan di localStorage browser. Gunakan Backup!
   ========================================================= */

// data online (Supabase): salinan di browser memakai kunci sendiri; data lama di browser (barberspes_db_v1) tidak disentuh
const ONLINE = !!(window.SpesSync && SpesSync.enabled);
const KEY = ONLINE ? 'barberspes_db_online_v1' : 'barberspes_db_v1';
const INCOME_CATS = ['Layanan', 'Penjualan Produk', 'Setoran Modal', 'Lainnya'];
const EXPENSE_CATS = ['Sewa Tempat', 'Gaji & Komisi', 'Listrik & Air', 'Produk & Bahan', 'Peralatan', 'Marketing', 'Perawatan & Perbaikan', 'Lainnya'];
const NON_OPERATING = ['Setoran Modal']; // menambah saldo, tapi bukan pendapatan usaha
const PAYMENTS = ['Tunai', 'QRIS'];
const C_IN = '#111111', C_OUT = '#a8a8a8', C_BAL = '#111111'; // monokrom
const DAY = 864e5;

/* ikon: Lucide (js/vendor/lucide.min.js, lisensi ISC) */
const ICONS = {
  plus: 'Plus', left: 'ChevronLeft', right: 'ChevronRight', trash: 'Trash2', edit: 'Pencil',
  receipt: 'Receipt', download: 'Download', upload: 'Upload', search: 'Search', print: 'Printer',
  x: 'X', check: 'Check', refresh: 'RefreshCw', external: 'ExternalLink', copy: 'Copy',
  chat: 'MessageCircle', camera: 'Camera', calendar: 'Calendar',
};
const pascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
function lucideSvg(name, cls = '') {
  const node = window.lucide && window.lucide.icons[name];
  if (!node) return '';
  const inner = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}
const ic = (n) => lucideSvg(ICONS[n] || pascal(n), 'ic');
// ikon statis di HTML: <i data-lucide="nama-ikon"></i>
document.querySelectorAll('i[data-lucide]').forEach((el) => { el.outerHTML = lucideSvg(pascal(el.dataset.lucide)); });

/* ---------- util ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => (n < 0 ? '-' : '') + 'Rp ' + Math.round(Math.abs(n)).toLocaleString('id-ID');
const num = (v) => { const n = parseFloat(String(v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0; };
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtDate = (d, o) => new Date(d).toLocaleDateString('id-ID', o || { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (d) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const fmtDT = (d) => fmtDate(d) + ' ' + fmtTime(d);
const toLocalInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
// isian uang: tampil "Rp 100.000", nilai yang dipakai cukup angkanya
const moneyDigits = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
const moneyFmt = (v) => { const d = moneyDigits(v); return d ? 'Rp ' + Number(d).toLocaleString('id-ID') : ''; };
const opts = (arr, sel) => arr.map((v) => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

function toast(msg, kind = 'ok') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = 'toast'), 2800);
}

/* Dialog konfirmasi bergaya aplikasi (pengganti confirm/prompt bawaan browser).
   typeToConfirm: pengguna harus mengetik kata ini dulu sebelum tombol OK aktif. */
function ask({ title, message = '', ok = 'Ya, lanjutkan', cancel = 'Batal', typeToConfirm = null }) {
  if (ask._cancel) ask._cancel(); // hanya satu dialog dalam satu waktu
  return new Promise((resolve) => {
    const d = $('#dialog');
    d.innerHTML = `<div class="dialog-box" role="alertdialog" aria-modal="true">
      <h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}
      ${typeToConfirm ? `<input id="dlg-input" autocomplete="off" autocapitalize="characters" placeholder="Ketik ${typeToConfirm}">` : ''}
      <div class="modal-actions">${cancel ? `<button class="btn" data-dlg="0">${esc(cancel)}</button>` : ''}<button class="btn primary" data-dlg="1" ${typeToConfirm ? 'disabled' : ''}>${esc(ok)}</button></div></div>`;
    d.classList.add('open');
    lockScroll();
    const okBtn = d.querySelector('[data-dlg="1"]'), inp = d.querySelector('#dlg-input');
    const done = (v) => {
      ask._cancel = null;
      d.classList.remove('open'); d.innerHTML = ''; d.onclick = null;
      document.removeEventListener('keydown', onKey, true);
      lockScroll();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(false); }
      else if (e.key === 'Enter' && e.target === inp) { e.preventDefault(); if (!okBtn.disabled) done(true); }
    };
    document.addEventListener('keydown', onKey, true);
    ask._cancel = () => done(false);
    d.onclick = (e) => {
      const b = e.target.closest('[data-dlg]');
      if (b && !b.disabled) done(b.dataset.dlg === '1');
      else if (e.target === d && cancel) done(false);
    };
    if (inp) inp.addEventListener('input', () => (okBtn.disabled = inp.value.trim().toUpperCase() !== typeToConfirm));
    setTimeout(() => (inp || okBtn).focus(), 40);
  });
}

function lockScroll() {
  document.body.classList.toggle('locked', $('#modal').classList.contains('open') || $('#dialog').classList.contains('open'));
}

/* ---------- penyimpanan ---------- */
// SERVICE_MENU (daftar layanan resmi) ada di js/menu.js
const SERVICE_CATS = ['Haircut', 'Treatment'];
const menuService = ([category, name, price, desc]) => ({ id: uid(), name, price, desc, category, active: true });

function defaultDB() {
  return {
    version: 1,
    settings: { shopName: 'Barber Spes', address: '', phone: '', openingBalance: 0, lastBackup: null, demo: false },
    services: SERVICE_MENU.map(menuService),
    customers: [],
    transactions: [],
  };
}

// migrasi sekali: masukkan menu Haircut & Treatment ke data lama.
// Layanan dengan nama sama diperbarui (harga, kategori, keterangan); layanan lain tidak disentuh.
function migrateServices(out) {
  if (out.settings.migMenu1 || !Array.isArray(out.services)) return;
  const added = [];
  for (const m of SERVICE_MENU) {
    const [category, name, price, desc] = m;
    const s = out.services.find((x) => String(x.name).trim().toLowerCase() === name.toLowerCase());
    if (s) Object.assign(s, { category, price, desc: desc || s.desc || '', active: true });
    else added.push(menuService(m));
  }
  // urutkan: haircut di depan, treatment sesuai menu, lalu layanan lain
  const order = (s) => { const i = SERVICE_MENU.findIndex((m) => m[1].toLowerCase() === String(s.name).toLowerCase()); return i < 0 ? 999 : i; };
  out.services = [...out.services, ...added].sort((a, b) => order(a) - order(b));
  out.settings.migMenu1 = true;
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return defaultDB();
  try {
    const d = JSON.parse(raw), def = defaultDB();
    const out = { ...def, ...d, settings: { ...def.settings, ...(d.settings || {}) } };
    if (!out.settings.migMenu1) {
      migrateServices(out);
      try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* disimpan lagi saat ada perubahan */ }
    }
    return out;
  } catch (e) {
    // simpan salinan data rusak supaya tidak hilang tertimpa
    localStorage.setItem(KEY + '_rusak_' + Date.now(), raw);
    bootMsg = 'Data tersimpan tidak bisa dibaca. Salinannya sudah diamankan; aplikasi mulai dengan data kosong. Pulihkan dari file backup di menu Pengaturan.';
    return defaultDB();
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { if (!ONLINE) toast('Gagal menyimpan data! Penyimpanan browser mungkin penuh.', 'err'); }
  if (ONLINE && syncReady) SpesSync.queue();
}
let syncReady = false;
const sync = { state: 'idle', msg: '' };

let bootMsg = null;
let db = load();

/* ---------- perhitungan keuangan ---------- */
const isOp = (t) => !(t.type === 'in' && NON_OPERATING.includes(t.category));

function txBetween(s, e) {
  return db.transactions.filter((t) => { const d = new Date(t.date); return d >= s && d < e; });
}

function summarize(list) {
  const r = { inc: 0, out: 0, modal: 0, count: 0, net: 0 };
  for (const t of list) {
    if (t.type === 'out') r.out += t.amount;
    else if (!isOp(t)) r.modal += t.amount;
    else { r.inc += t.amount; if (t.category === 'Layanan') r.count++; }
  }
  r.net = r.inc - r.out;
  return r;
}

function balanceAt(when) {
  let b = num(db.settings.openingBalance);
  for (const t of db.transactions) if (new Date(t.date) < when) b += t.type === 'in' ? t.amount : -t.amount;
  return b;
}

/* Runway = saldo kas ÷ burn bersih per bulan (rata-rata maks. 90 hari terakhir) */
function runway() {
  const now = new Date(), bal = balanceAt(new Date(+now + 1));
  if (!db.transactions.length) return { bal, empty: true };
  const first = Math.min(...db.transactions.map((t) => +new Date(t.date)));
  const days = Math.max(1, Math.min(90, Math.ceil((now - first) / DAY)));
  const sm = summarize(txBetween(new Date(+now - days * DAY), new Date(+now + 1)));
  const mIn = (sm.inc / days) * 30, mOut = (sm.out / days) * 30, burn = mOut - mIn;
  return {
    bal, days, mIn, mOut, burn,
    months: burn > 0 ? Math.max(0, bal) / burn : Infinity,
    monthsNoIncome: mOut > 0 ? Math.max(0, bal) / mOut : Infinity,
  };
}

/* ---------- periode grafik ---------- */
const PERIODS = { day: 'Hari', week: 'Minggu', month: '1 Bulan', quarter: '3 Bulan' };

function getRange(period, offset) {
  const today = startOfDay(new Date()), buckets = [];
  let start, end;
  if (period === 'day') {
    start = addDays(today, -offset); end = addDays(start, 1);
    for (let h = 0; h < 24; h++) {
      const s = new Date(start); s.setHours(h);
      const e = new Date(start); e.setHours(h + 1);
      const l = String(h).padStart(2, '0');
      buckets.push({ start: s, end: e, label: l, title: `${l}:00 – ${String(h + 1).padStart(2, '0')}:00` });
    }
    return { start, end, buckets, label: fmtDate(start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };
  }
  const len = period === 'week' ? 7 : period === 'month' ? 30 : 91;
  end = addDays(today, 1 - offset * len); start = addDays(end, -len);
  if (period === 'quarter') {
    for (let i = 0; i < 13; i++) {
      const s = addDays(start, i * 7), e = addDays(s, 7);
      buckets.push({ start: s, end: e, label: fmtDate(s, { day: 'numeric', month: 'short' }), title: `${fmtDate(s, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(e, -1))}` });
    }
  } else {
    for (let i = 0; i < len; i++) {
      const s = addDays(start, i);
      buckets.push({
        start: s, end: addDays(s, 1),
        label: period === 'week' ? fmtDate(s, { weekday: 'short', day: 'numeric' }) : String(s.getDate()),
        title: fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      });
    }
  }
  return { start, end, buckets, label: `${fmtDate(start, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(end, -1))}` };
}

/* ---------- login & hak akses (js/auth.js) ---------- */
let ME = { role: 'admin' }; // diisi saat boot(); default paling terbatas
const roleInfo = () => SpesAuth.ROLES[ME.role] || SpesAuth.ROLES.admin;
const canView = (v) => roleInfo().views.includes(v);
const canTools = () => roleInfo().tools;
// aksi berbahaya: hanya Super Admin & Developer
const TOOL_ACTIONS = new Set(['reset-all', 'demo', 'import-json', 'del-tx', 'del-customer', 'del-service', 'bk-del']);

/* ---------- navigasi ---------- */
let view = 'dashboard';
const VIEWS = {
  dashboard: () => renderDashboard(), kasir: () => renderKasir(),
  booking: () => { renderBooking(); loadBookingState(false); }, // tampilkan dulu, lalu ambil booking terbaru
  arus: () => renderArus(), customer: () => renderCustomers(), settings: () => renderSettings(),
};

function go(v) {
  if (!VIEWS[v] || !canView(v)) v = roleInfo().views[0];
  view = v;
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  $$('.nav button, .gear-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('.view').forEach((s) => (s.hidden = s.id !== 'view-' + v));
  render();
  window.scrollTo(0, 0);
}

function renderToday() {
  const n = new Date();
  $('#today').textContent = fmtDate(n, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + fmtTime(n);
}

function render() {
  $('#shop-name').textContent = db.settings.shopName || 'Barbershop';
  document.title = (db.settings.shopName || 'Barbershop') + ' — Kasir & Customer';
  renderBanner();
  Charts.hideTip();
  VIEWS[view]();
}

function renderBanner() {
  const b = $('#banner');
  const lb = db.settings.lastBackup ? new Date(db.settings.lastBackup) : null;
  if (db.settings.demo) {
    b.innerHTML = `<div class="banner warn"><span>Sedang memakai <b>data contoh</b>. Hapus sebelum mulai mencatat transaksi asli.</span>${canTools() ? ' <button class="btn sm" data-action="reset-all">Hapus data contoh</button>' : ''}</div>`;
  } else if (ONLINE && (sync.state === 'offline' || sync.state === 'error')) {
    b.innerHTML = `<div class="banner warn"><span>${esc(sync.msg)}</span> <button class="btn sm" data-action="sync-retry">${ic('refresh')}Coba lagi</button></div>`;
  } else if (!ONLINE && db.transactions.length && (!lb || Date.now() - lb > 7 * DAY)) {
    b.innerHTML = `<div class="banner"><span>${lb ? 'Backup terakhir ' + fmtDate(lb) + '.' : 'Data belum pernah di-backup.'} Data hanya tersimpan di browser ini.</span> <button class="btn sm" data-action="export-json">${ic('download')}Backup sekarang</button></div>`;
  } else b.innerHTML = '';
  syncBannerH();
}

// tinggi banner dipakai CSS agar Total + tombol bayar di kasir tetap muat di layar
function syncBannerH() {
  document.documentElement.style.setProperty('--banner-h', $('#banner').offsetHeight + 'px');
}

/* ---------- modal ---------- */
function openModal(html, wide) {
  $('#modal-body').innerHTML = html;
  $('#modal .modal-box').classList.toggle('wide', !!wide);
  $('#modal').classList.add('open');
  $('#modal').setAttribute('aria-hidden', 'false');
  lockScroll();
  $('#modal-body').scrollTop = 0;
  // di tablet, fokus otomatis memunculkan keyboard — hanya lakukan di perangkat dengan mouse
  const f = $('#modal-body input:not([type=hidden]), #modal-body select, #modal-body textarea');
  if (f && matchMedia('(pointer: fine)').matches) setTimeout(() => f.focus(), 40);
}
function closeModal() {
  $('#modal').classList.remove('open');
  $('#modal').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('print-receipt');
  lockScroll();
}

/* =========================================================
   DASHBOARD
   ========================================================= */
const dash = { period: 'week', offset: 0 };

// panah naik/turun + persentase dibanding periode sebelumnya.
// invert: untuk pengeluaran (naik = buruk -> merah, turun = baik -> hijau)
function delta(cur, prev, invert) {
  let dir = 'flat', txt = '0%';
  if (!prev && cur > 0) { dir = 'up'; txt = 'Baru'; }            // periode lalu kosong
  else if (prev) {
    const p = ((cur - prev) / Math.abs(prev)) * 100;
    if (isFinite(p) && Math.abs(p) >= 0.5) {
      dir = p > 0 ? 'up' : 'down';
      txt = Math.abs(p).toLocaleString('id-ID', { maximumFractionDigits: Math.abs(p) < 10 ? 1 : 0 }) + '%';
    }
  }
  const tone = dir === 'flat' ? 'flat' : (dir === 'up') !== !!invert ? 'good' : 'bad';
  const icon = dir === 'up' ? 'trending-up' : dir === 'down' ? 'trending-down' : 'minus';
  const tip = dir === 'flat' ? 'Sama dengan periode sebelumnya' : `${dir === 'up' ? 'Naik' : 'Turun'} dibanding periode sebelumnya (${rp(prev)})`;
  return `<span class="delta ${tone}" title="${esc(tip)}">${ic(icon)}${txt}</span>`;
}

function breakdown(entries, color, fmt = rp) {
  if (!entries.length) return `<p class="muted">Belum ada data.</p>`;
  const max = Math.max(...entries.map((e) => e[1]));
  return `<ul class="bars">${entries.map(([k, v, extra]) => `
    <li><div class="bars-top"><span>${esc(k)}</span><b>${fmt(v)}${extra ? ` <small>${extra}</small>` : ''}</b></div>
    <div class="bars-track"><div style="width:${((v / max) * 100).toFixed(1)}%;background:${color}"></div></div></li>`).join('')}</ul>`;
}

function renderDashboard() {
  const r = getRange(dash.period, dash.offset), now = new Date();
  const list = txBetween(r.start, r.end);
  const cur = summarize(list);
  const pr = getRange(dash.period, dash.offset + 1), prev = summarize(txBetween(pr.start, pr.end));
  const rw = runway();

  const bIn = r.buckets.map(() => 0), bOut = r.buckets.map(() => 0);
  for (const t of list) {
    const d = new Date(t.date), i = r.buckets.findIndex((b) => d >= b.start && d < b.end);
    if (i < 0) continue;
    if (t.type === 'out') bOut[i] += t.amount; else if (isOp(t)) bIn[i] += t.amount;
  }
  const bal = r.buckets.map((b) => (b.start > now ? null : balanceAt(b.end < now ? b.end : new Date(+now + 1))));

  // rincian
  const expCat = {}, svc = {}, pay = {};
  for (const t of list) {
    if (t.type === 'out') expCat[t.category] = (expCat[t.category] || 0) + t.amount;
    else if (isOp(t)) {
      pay[t.payment || 'Tunai'] = (pay[t.payment || 'Tunai'] || 0) + t.amount;
      (t.items || []).forEach((it) => {
        const s = (svc[it.name] ||= { qty: 0, total: 0 });
        s.qty += it.qty; s.total += it.qty * it.price;
      });
    }
  }
  const sortE = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);

  let rwVal, rwSub, rwCls;
  if (rw.empty) { rwVal = '—'; rwSub = 'Belum ada transaksi'; rwCls = ''; }
  else if (rw.burn <= 0) { rwVal = '∞'; rwSub = `Surplus ${rp(-rw.burn)}/bln`; rwCls = 'good'; }
  else if (rw.bal <= 0) { rwVal = 'Kas habis'; rwSub = `Burn ${rp(rw.burn)}/bln`; rwCls = 'bad'; }
  else {
    rwVal = rw.months.toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' bulan';
    rwSub = `Burn ${rp(rw.burn)}/bln`;
    rwCls = rw.months < 3 ? 'bad' : rw.months < 6 ? 'warn' : 'good';
  }
  const rwBadge = { good: 'AMAN', warn: 'WASPADA', bad: 'KRITIS' }[rwCls];

  $('#view-dashboard').innerHTML = `
    <div class="toolbar">
      <div class="seg">${Object.entries(PERIODS).map(([k, v]) => `<button data-action="period" data-p="${k}" class="${dash.period === k ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="pnav">
        <button class="btn sm icon" data-action="shift" data-d="1" title="Periode sebelumnya" aria-label="Periode sebelumnya">${ic('left')}</button>
        <span class="label">${r.label}</span>
        <button class="btn sm icon" data-action="shift" data-d="-1" ${dash.offset === 0 ? 'disabled' : ''} title="Periode berikutnya" aria-label="Periode berikutnya">${ic('right')}</button>
        ${dash.offset ? `<button class="btn sm" data-action="shift" data-d="0">Sekarang</button>` : ''}
      </div>
    </div>

    <div class="kpis">
      <div class="kpi runway ${rwCls}"><label>Runway Kas${rwBadge ? `<em class="badge">${rwBadge}</em>` : ''}</label><b>${rwVal}</b><span class="muted">${rwSub}</span></div>
      <div class="kpi"><label>Saldo Kas</label><b class="${rw.bal < 0 ? 'neg' : ''}">${rp(rw.bal)}</b><span class="muted">per saat ini</span></div>
      <div class="kpi"><label>Pemasukan</label><div class="kpi-val"><b class="pos">${rp(cur.inc)}</b>${delta(cur.inc, prev.inc)}</div><span class="muted">vs periode lalu ${rp(prev.inc)}</span>${cur.modal ? `<span class="muted">+ setoran modal ${rp(cur.modal)}</span>` : ''}</div>
      <div class="kpi"><label>Pengeluaran</label><div class="kpi-val"><b class="neg">${rp(cur.out)}</b>${delta(cur.out, prev.out, true)}</div><span class="muted">vs periode lalu ${rp(prev.out)}</span></div>
    </div>

    <div class="card">
      <div class="card-h"><h3>Pemasukan vs Pengeluaran</h3>
        <div class="legend"><span><i style="background:${C_IN}"></i>Pemasukan</span><span><i style="background:${C_OUT}"></i>Pengeluaran</span></div></div>
      <div id="ch-flow" class="chart"></div>
    </div>
    <div class="card">
      <div class="card-h"><h3>Saldo Kas</h3><div class="legend"><span><i style="background:${C_BAL}"></i>Saldo di akhir ${dash.period === 'day' ? 'jam' : dash.period === 'quarter' ? 'minggu' : 'hari'}</span></div></div>
      <div id="ch-bal" class="chart"></div>
    </div>

    <div class="grid2">
      <div class="card"><h3>Pengeluaran per Kategori</h3>${breakdown(sortE(expCat), C_OUT)}</div>
      <div class="card"><h3>Metode Pembayaran</h3>${breakdown(sortE(pay), C_IN)}</div>
    </div>`;

  const labels = r.buckets.map((b) => b.label), titles = r.buckets.map((b) => b.title);
  Charts.bar($('#ch-flow'), { labels, titles, fmt: rp, series: [{ name: 'Pemasukan', color: C_IN, values: bIn }, { name: 'Pengeluaran', color: C_OUT, values: bOut }] });
  Charts.line($('#ch-bal'), { labels, titles, values: bal, color: C_BAL, name: 'Saldo', fmt: rp });
}

/* =========================================================
   KASIR
   ========================================================= */
const kasir = { cart: [], customerId: '', payment: 'Tunai', discount: 0, cash: '', note: '', search: '', bookingId: '', bookingCode: '', barber: '' };
const KASIR_RESET = { cart: [], customerId: '', discount: 0, cash: '', note: '', search: '', bookingId: '', bookingCode: '', barber: '' };

function cartTotals() {
  const sub = kasir.cart.reduce((a, it) => a + it.price * it.qty, 0);
  const disc = Math.min(Math.max(0, num(kasir.discount)), sub);
  return { sub, disc, total: sub - disc };
}

/* Pemilih customer: customer terpilih tampil sebagai kartu; jika belum ada, kolom cari + hasil yang bisa diketuk.
   (Customer yang dipilih selalu terlihat, jadi tidak ada risiko transaksi tercatat ke customer yang salah.) */
function renderCustBox() {
  const box = $('#cust-box');
  if (!box) return;
  const c = db.customers.find((x) => x.id === kasir.customerId);
  if (kasir.customerId && !c) kasir.customerId = '';
  if (c) {
    box.innerHTML = `<div class="cust-chip${c.member ? ' is-member' : ''}"><span class="av">${esc(c.name.trim().charAt(0).toUpperCase() || '?')}</span>
      <div><b>${esc(c.name)}</b><small>${c.member ? 'Member · ' : ''}${c.phone ? esc(fmtPhone(c.phone)) : 'Tanpa no. HP'}</small></div>
      <button class="btn sm" data-action="clear-cust">${ic('x')}Ganti</button></div><div id="mem-box"></div>`;
    renderMemberStrip();
  } else {
    box.innerHTML = `<div class="row">
        <label class="search">${ic('search')}<input id="cust-search" placeholder="Cari nama / no. HP…" value="${esc(kasir.search)}" autocomplete="off"></label>
        <button class="btn sm" data-action="new-customer" data-from="kasir">${ic('plus')}Baru</button>
      </div><div id="cust-results" class="cust-results"></div>`;
    renderCustResults();
  }
}

/* kartu stempel mini di bawah customer terpilih (kasir) */
function renderMemberStrip() {
  const el = $('#mem-box');
  if (!el) return;
  const c = db.customers.find((x) => x.id === kasir.customerId);
  if (!c) { el.innerHTML = ''; return; }
  if (!c.member) {
    el.innerHTML = `<button class="mem-join" data-action="make-member" data-id="${c.id}"><span class="mj-tx"><b>Belum member</b><small>Kumpulkan ${MEMBER_GOAL}× potong, gratis 1×</small></span><span class="mj-cta">Jadikan member</span></button>`;
    return;
  }
  const card = memberCard(c), claimed = kasir.cart.some((i) => i.free);
  el.innerHTML = `<div class="mem-strip">
      ${stampsHtml(card, 'mini')}
      <span class="mem-count">${card.stamps}<small>/${MEMBER_GOAL}</small></span>
    </div>
    ${card.ready ? `<div class="reward${claimed ? ' claimed' : ''}">${ic('gift')}<span>${claimed ? 'Potong gratis dipakai di transaksi ini' : '<b>Potong gratis</b> siap diklaim'}</span>
      <button class="btn sm" data-action="${claimed ? 'unclaim-reward' : 'claim-reward'}">${claimed ? 'Batal' : 'Klaim'}</button></div>` : ''}`;
}

function renderCustResults() {
  const el = $('#cust-results');
  if (!el) return;
  const q = kasir.search.trim().toLowerCase();
  if (!q) { el.innerHTML = `<p class="hint">Kosongkan untuk <b>walk-in</b> (tanpa nama), atau ketik untuk mencari customer.</p>`; return; }
  const found = db.customers
    .filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000'))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 6);
  el.innerHTML = found.length
    ? found.map((c) => `<button class="cust-opt" data-action="pick-cust" data-id="${c.id}"><b>${esc(c.name)}${c.member ? ' <span class="tag mem">Member</span>' : ''}</b><small>${esc(fmtPhone(c.phone))}</small></button>`).join('')
    : `<p class="hint">Tidak ditemukan. <a href="#" data-action="new-customer" data-from="kasir">Tambah “${esc(kasir.search.trim())}” sebagai customer baru</a></p>`;
}

// kelompokkan layanan per kategori: Haircut, Treatment, kategori lain, lalu tanpa kategori ("Lainnya")
function serviceGroups(list) {
  const map = new Map();
  for (const s of list) {
    const c = String(s.category || '').trim() || 'Lainnya';
    if (!map.has(c)) map.set(c, []);
    map.get(c).push(s);
  }
  const rank = (c) => { const i = SERVICE_CATS.indexOf(c); return i >= 0 ? i : c === 'Lainnya' ? 99 : 50; };
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
}

// foto + centang biru untuk layanan yang namanya sama dengan barber (mis. "Haircut By Bintang")
const VERIFIED = '<svg class="bc-verified" viewBox="0 0 24 24" role="img" aria-label="Terverifikasi"><path class="vb" d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76"/><path class="vc" d="m16 9-5.5 5.5L8 12"/></svg>';
const BARBER_CACHE = 'barberspes_barbers_cache'; // supaya foto tetap tampil sebelum/ tanpa server
const normName = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
function barberList() {
  if (typeof bk !== 'undefined' && bk.barbers.length) return bk.barbers;
  try { return JSON.parse(localStorage.getItem(BARBER_CACHE)) || []; } catch { return []; }
}
const svcBarber = (s) => barberList().find((b) => normName(b.name) === normName(s.name));
const svcInitials = (n) => String(n).replace(/^haircut\s+by\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// kata terakhir + centang biru dibungkus supaya tidak terpisah baris
function nameWithBadge(name) {
  const s = String(name || '').trim(), i = s.lastIndexOf(' ');
  return i < 0 ? `<span class="nw">${esc(s)}${VERIFIED}</span>` : `${esc(s.slice(0, i))} <span class="nw">${esc(s.slice(i + 1))}${VERIFIED}</span>`;
}

function svcListHtml(active) {
  return serviceGroups(active).map(([cat, list]) => `
    <div class="svc-cat">${esc(cat)}<small>${list.length}</small></div>
    <div class="svc-grid${list.some(svcBarber) ? ' has-barber' : ''}">
      ${list.map((s) => {
        const b = svcBarber(s);
        if (!b) return `<button class="svc" data-action="add-item" data-id="${s.id}"><span>${esc(s.name)}</span>${s.desc ? `<em>${esc(s.desc)}</em>` : ''}<b>${rp(s.price)}</b></button>`;
        return `<button class="svc svc-barber" data-action="add-item" data-id="${s.id}">
          <span class="svc-ph">${b.photo ? `<img src="${esc(b.photo)}" alt="" loading="lazy">` : esc(svcInitials(s.name))}</span>
          <span class="svc-bt"><span class="svc-bn">${nameWithBadge(s.name)}</span>${s.desc ? `<em>${esc(s.desc)}</em>` : ''}<b>${rp(s.price)}</b></span>
        </button>`;
      }).join('')}
    </div>`).join('')
    || `<p class="muted">Belum ada layanan aktif. Tambahkan di <a href="#settings">Pengaturan</a>.</p>`;
}
function refreshSvcList() {
  const el = $('#svc-list');
  if (!el) return;
  el.innerHTML = svcListHtml(db.services.filter((s) => s.active));
  renderCart();
}

function renderKasir() {
  const active = db.services.filter((s) => s.active);
  const today = txBetween(startOfDay(new Date()), addDays(startOfDay(new Date()), 1))
    .filter((t) => t.type === 'in' && t.category === 'Layanan')
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const custName = (id) => (db.customers.find((c) => c.id === id) || {}).name;

  $('#view-kasir').innerHTML = `
    <div class="kasir">
      <div class="card">
        <div class="card-h"><h3>Layanan</h3></div>
        <div id="svc-list">${svcListHtml(active)}</div>
      </div>

      <div class="card cart">
        <div class="cart-body">
          <div class="card-h"><h3>Transaksi Baru</h3>${kasir.cart.length ? `<button class="btn sm ghost" data-action="clear-cart">${ic('trash')}Kosongkan</button>` : ''}</div>
          ${kasir.bookingId ? `<div class="bk-tagline">${ic('calendar')}<span>Booking <b>${esc(kasir.bookingCode)}</b> · ${esc(kasir.barber)}</span><button class="btn sm" data-action="bk-detach" title="Transaksi ini tidak lagi dihubungkan ke booking">Lepas</button></div>` : ''}
          <span class="lbl">Customer</span>
          <div id="cust-box"></div>

          <div id="cart-lines" class="cart-lines"></div>

          <div class="totals">
            <div><span>Subtotal</span><b id="t-sub"></b></div>
          </div>

          <span class="lbl">Metode Pembayaran</span>
          <div class="seg full">${PAYMENTS.map((p) => `<button data-action="pay" data-p="${p}" class="${kasir.payment === p ? 'on' : ''}">${p}</button>`).join('')}</div>

          <div id="cash-row" class="cash-box" ${kasir.payment !== 'Tunai' ? 'hidden' : ''}>
            <div class="totals">
              <div><span>Uang Diterima</span><input id="k-cash" class="money" type="text" inputmode="numeric" autocomplete="off" value="${moneyFmt(kasir.cash)}" placeholder="opsional"></div>
            </div>
            <div id="cash-chips" class="chips"></div>
          </div>

        </div>
        <div class="cart-foot">
          <div class="grand"><span>Total</span><b id="t-total"></b></div>
          <div class="change-row" id="change-row" hidden><span>Kembalian</span><b id="t-change">—</b></div>
          <button class="btn primary big" data-action="checkout">${ic('check')}Simpan &amp; Bayar</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>Transaksi Hari Ini</h3><b>${today.length} transaksi · ${rp(today.reduce((a, t) => a + t.amount, 0))}</b></div>
      ${today.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Jam</th><th>Customer</th><th>Layanan</th><th>Bayar</th><th class="r">Total</th><th></th></tr></thead><tbody>
        ${today.map((t) => `<tr><td>${fmtTime(t.date)}</td><td>${esc(custName(t.customerId) || (t.customerId ? '(terhapus)' : 'Walk-in'))}</td>
          <td>${esc((t.items || []).map((i) => (i.qty > 1 ? i.qty + '× ' : '') + i.name).join(', '))}</td><td>${esc(t.payment)}</td>
          <td class="r nowrap strong">${rp(t.amount)}</td><td class="r"><button class="btn sm ghost" data-action="receipt" data-id="${t.id}">${ic('receipt')}Struk</button></td></tr>`).join('')}
        </tbody></table></div>` : `<p class="muted">Belum ada transaksi hari ini.</p>`}
    </div>`;
  renderCustBox();
  renderCart();
}

function renderCart() {
  const el = $('#cart-lines');
  if (!el) return;
  el.innerHTML = kasir.cart.length ? kasir.cart.map((it, i) => it.free ? `
    <div class="line free">
      <div class="line-name">${esc(it.name)}<small>${ic('gift')}Gratis member · <s>${rp(it.origPrice)}</s></small></div>
      <b>Gratis</b>
    </div>` : `
    <div class="line">
      <div class="line-name">${esc(it.name)}<small>${rp(it.price)}</small></div>
      <div class="qty"><button data-action="qty" data-i="${i}" data-d="-1" aria-label="Kurangi">−</button><span>${it.qty}</span><button data-action="qty" data-i="${i}" data-d="1" aria-label="Tambah">+</button></div>
      <b>${rp(it.price * it.qty)}</b>
    </div>`).join('') : `<p class="muted center">Ketuk layanan untuk menambahkan.</p>`;
  // tanda jumlah di tombol layanan
  $$('.svc').forEach((b) => {
    const n = kasir.cart.filter((i) => i.serviceId === b.dataset.id).reduce((a, i) => a + i.qty, 0);
    b.classList.toggle('in-cart', n > 0);
    let cnt = b.querySelector('.cnt');
    if (n && !cnt) { cnt = document.createElement('i'); cnt.className = 'cnt'; b.append(cnt); }
    if (cnt) { if (n) cnt.textContent = n; else cnt.remove(); }
  });
  const head = $('.cart .card-h');
  if (head) {
    const btn = head.querySelector('[data-action=clear-cart]');
    if (kasir.cart.length && !btn) head.insertAdjacentHTML('beforeend', `<button class="btn sm ghost" data-action="clear-cart">${ic('trash')}Kosongkan</button>`);
    if (!kasir.cart.length && btn) btn.remove();
  }
  renderMemberStrip();
  updateTotals();
}

function updateTotals() {
  const { sub, total } = cartTotals();
  $('#t-sub').textContent = rp(sub);
  $('#t-total').textContent = rp(total);
  const cash = num(kasir.cash), ch = $('#t-change');
  if (ch) {
    const showChange = kasir.payment === 'Tunai' && kasir.cash !== '';
    $('#change-row').hidden = !showChange;
    ch.textContent = cash < total ? 'Kurang ' + rp(total - cash) : rp(cash - total);
    $('#change-row').classList.toggle('short', cash < total);
  }
  const chips = $('#cash-chips');
  if (chips) {
    const sug = total > 0 ? [...new Set([total, ...[10000, 50000, 100000].map((m) => Math.ceil(total / m) * m)])] : [];
    chips.innerHTML = sug.map((v, i) => `<button type="button" class="chip ${kasir.cash !== '' && cash === v ? 'on' : ''}" data-action="cash-quick" data-v="${v}">${i === 0 ? 'Uang pas' : rp(v)}</button>`).join('');
  }
}

function checkout() {
  if (!kasir.cart.length) return toast('Keranjang masih kosong.', 'err');
  const { disc, total } = cartTotals();
  if (kasir.payment === 'Tunai' && kasir.cash !== '' && num(kasir.cash) < total) return toast('Uang diterima kurang dari total.', 'err');
  const reward = kasir.cart.some((i) => i.free);
  const member = db.customers.find((x) => x.id === kasir.customerId);
  if (reward && !(memberCard(member) || {}).ready) {
    unclaimReward(); renderCart();
    return toast('Stempel member belum cukup untuk potong gratis.', 'err');
  }
  const t = {
    id: uid(), type: 'in', category: 'Layanan', date: new Date().toISOString(),
    amount: total, discount: disc, items: kasir.cart.map((i) => ({ ...i })),
    customerId: kasir.customerId || null, payment: kasir.payment,
    cash: kasir.payment === 'Tunai' && kasir.cash !== '' ? num(kasir.cash) : null,
    note: kasir.note.trim(),
  };
  if (kasir.bookingId) Object.assign(t, { bookingId: kasir.bookingId, bookingCode: kasir.bookingCode, barber: kasir.barber });
  if (reward) t.reward = true;
  db.transactions.push(t);
  save();
  Object.assign(kasir, KASIR_RESET);
  renderKasir();
  const card = memberCard(member);
  toast('Transaksi tersimpan: ' + rp(total) + (!card ? '' : reward ? ' · Potong gratis diklaim'
    : card.ready ? ` · ${member.name} dapat potong gratis berikutnya!` : ` · Stempel ${card.stamps}/${MEMBER_GOAL}`));
  showReceipt(t.id);
  if (t.bookingId && SERVER) setBookingStatus(t.bookingId, 'selesai', true); // booking otomatis jadi "Selesai"
}

function showReceipt(id) {
  const t = db.transactions.find((x) => x.id === id);
  if (!t) return;
  const c = db.customers.find((x) => x.id === t.customerId);
  const s = db.settings;
  const sub = (t.items || []).reduce((a, i) => a + i.price * i.qty, 0);
  // stempel per saat transaksi ini (transaksi sebelum jadi member tidak menampilkan kartu)
  const rcCard = c && c.member && new Date(t.date) >= new Date(c.memberSince || 0) ? memberCard(c, new Date(t.date)) : null;
  openModal(`
    <div class="receipt">
      <img class="rc-logo" src="assets/logo-wordmark-black.png" alt="" onerror="this.remove()">
      <h2>${esc(s.shopName)}</h2>
      ${s.address ? `<p>${esc(s.address)}</p>` : ''}${s.phone ? `<p>${esc(s.phone)}</p>` : ''}
      <hr><p>${fmtDT(t.date)}<br>No: ${t.id.toUpperCase()}${c ? '<br>Customer: ' + esc(c.name) : ''}${t.barber ? '<br>Barber: ' + esc(t.barber) : ''}${t.bookingCode ? '<br>Booking: ' + esc(t.bookingCode) : ''}</p><hr>
      ${(t.items || []).map((i) => i.free
        ? `<div class="rl"><span>${esc(i.name)}<br><small>Gratis member (${rp(i.origPrice)})</small></span><span>${rp(0)}</span></div>`
        : `<div class="rl"><span>${esc(i.name)}<br><small>${i.qty} × ${rp(i.price)}</small></span><span>${rp(i.qty * i.price)}</span></div>`).join('')}
      <hr>
      <div class="rl"><span>Subtotal</span><span>${rp(sub)}</span></div>
      ${t.discount ? `<div class="rl"><span>Diskon</span><span>-${rp(t.discount)}</span></div>` : ''}
      <div class="rl big"><span>TOTAL</span><span>${rp(t.amount)}</span></div>
      <div class="rl"><span>${esc(t.payment)}</span><span>${t.cash != null ? rp(t.cash) : ''}</span></div>
      ${t.cash != null ? `<div class="rl"><span>Kembalian</span><span>${rp(t.cash - t.amount)}</span></div>` : ''}
      ${rcCard ? `<hr><div class="rc-member"><b>Kartu Member</b><span class="rc-dots">${'●'.repeat(rcCard.stamps)}${'○'.repeat(MEMBER_GOAL - rcCard.stamps)}</span>
        <small>${rcCard.stamps}/${MEMBER_GOAL} stempel · ${t.reward ? 'potong gratis sudah diklaim' : rcCard.ready ? 'potong gratis untuk kunjungan berikutnya!' : rcCard.left + ' potong lagi gratis 1×'}</small></div>` : ''}
      <hr><p class="center">Terima kasih atas kunjungan Anda</p>
    </div>
    <div class="modal-actions"><button class="btn" data-action="close-modal">Tutup</button><button class="btn primary" data-action="print-receipt">${ic('print')}Cetak Struk</button></div>`);
}

/* =========================================================
   BOOKING — lewat Supabase (js/booking-api.js) bila login aktif,
   atau lewat api.php di XAMPP (http://localhost/barberspes/) bila belum
   Data booking & barber disimpan api.php di folder data/,
   terpisah dari data kasir (localStorage).
   ========================================================= */
const SUPA = SpesBooking.enabled; // booking di Supabase (online) — bila tidak, lewat api.php di XAMPP
const SERVER = SUPA || /^https?:$/.test(location.protocol);
const CONN_HINT = SUPA ? 'Periksa koneksi internet perangkat ini' : 'Pastikan <b>Apache</b> di XAMPP masih menyala';
const BK_STATUS = { baru: 'Baru', konfirmasi: 'Dikonfirmasi', selesai: 'Selesai', batal: 'Batal' };
const BK_FILTERS = [['aktif', 'Aktif'], ['selesai', 'Selesai'], ['batal', 'Batal'], ['semua', 'Semua']];
const bk = {
  status: 'idle', // idle | ok | down
  shop: null, barbers: [], bookings: [], filter: 'aktif', known: null,
  dirty: false, saving: false, again: false, shopDirty: false, upload: null,
};

// nomor HP → format WhatsApp internasional (0812… → 62812…)
/* tampilan no. HP: 0812-3456-7890 (data asli tidak diubah) */
function fmtPhone(p) {
  const raw = String(p || '').trim();
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  if (!/^0\d{8,13}$/.test(d)) return raw;
  return [d.slice(0, 4), d.slice(4, 8), d.slice(8)].filter(Boolean).join('-');
}

function waNumber(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d.length >= 9 ? d : '';
}
const initials = (s) => String(s || '').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join('').toUpperCase() || '?';

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (!isFinite(s)) return '';
  if (s < 60) return 'baru saja';
  if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
  if (s < 6 * 3600) return Math.floor(s / 3600) + ' jam lalu';
  return fmtDT(iso);
}

// semua data booking lewat api.php (alamat relatif: ikut folder aplikasi di htdocs).
// Menu admin hanya dilayani untuk komputer ini dan wajib membawa header X-Spes-Admin.
const API = 'api.php?r=';
const ADMIN_HEADERS = { 'X-Spes-Admin': '1' };

async function api(route, { method = 'GET', json, body, type } = {}) {
  if (SUPA) return SpesBooking.call(route, { method, json, body, type });
  const opt = { method, cache: 'no-store', headers: { ...ADMIN_HEADERS } };
  if (json !== undefined) { opt.body = JSON.stringify(json); opt.headers['Content-Type'] = 'application/json'; }
  else if (body !== undefined) { opt.body = body; if (type) opt.headers['Content-Type'] = type; }
  let r;
  try { r = await fetch(API + route, opt); }
  catch (e) { throw Object.assign(new Error('Server tidak terhubung. Pastikan Apache di XAMPP masih menyala.'), { status: 0 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Server error (${r.status}).`), { status: r.status });
  return data;
}

/* Ambil data dari server. full = ganti juga data barber & toko (saat pertama dibuka / tombol muat ulang).
   Pengecekan berkala hanya memperbarui daftar booking supaya isian yang sedang diketik tidak tertimpa. */
let _bkLoading = null;
function loadBookingState(full) {
  if (!SERVER) return Promise.resolve();
  if (bk.status === 'forbidden' && !full) return Promise.resolve(); // dibuka dari perangkat lain: tidak perlu dicek berkala
  if (_bkLoading) return _bkLoading;
  _bkLoading = (async () => {
    const was = bk.status;
    try {
      const d = await api('admin/state');
      const list = Array.isArray(d.bookings) ? d.bookings : [];
      bk.lan = Array.isArray(d.lan) ? d.lan : [];
      if (bk.known) {
        const fresh = list.filter((b) => !bk.known.has(b.id) && b.status === 'baru');
        if (fresh.length) SpesNotify.alertNew(fresh); // bunyi + notifikasi
        if (fresh.length) showBookingPopup(fresh);
        bk.fresh = new Set(fresh.map((b) => b.id)); // dianimasikan sekali saat muncul
      }
      const firstLoad = !bk.known;
      bk.known = new Set(list.map((b) => b.id));
      bk.bookings = list;
      const first = !bk.shop;
      if (full || first) {
        if (!bk.dirty && !bk.saving) bk.barbers = Array.isArray(d.barbers) ? d.barbers : [];
        try { localStorage.setItem(BARBER_CACHE, JSON.stringify(bk.barbers.map((b) => ({ name: b.name, photo: b.photo || '' })))); } catch {}
        if (view === 'kasir') refreshSvcList();
        if (!bk.shopDirty) bk.shop = d.shop || {};
      }
      bk.status = 'ok';
      // baru membuka aplikasi & ada booking yang belum dikonfirmasi: ingatkan sekali
      if (firstLoad) { const waiting = list.filter((b) => b.status === 'baru'); if (waiting.length) showWaitingPopup(waiting.length); }
      // nama barbershop di form booking mengikuti nama di Pengaturan
      if (first && db.settings.shopName && bk.shop.name !== db.settings.shopName) { bk.shop.name = db.settings.shopName; saveShop(); }
      // simpanan yang tadi gagal (server mati) dikirim ulang
      if (was === 'down') { if (bk.dirty) saveBarbers(); if (bk.shopDirty) saveShop(); }
      if (view === 'booking') { if (full || first || !$('#bk-list')) renderBooking(); else { renderConn(); renderBookingList(); } }
      if (view === 'settings') refreshBarberSection(full || first);
    } catch (e) {
      bk.status = e.status === 403 ? 'forbidden' : 'down';
      if (view === 'booking') { if (!bk.shop || !$('#bk-list') || bk.status === 'forbidden') renderBooking(); else renderConn(); }
      if (view === 'settings') refreshBarberSection(false);
    }
    updateBookingBadge();
  })().finally(() => (_bkLoading = null));
  return _bkLoading;
}

function updateBookingBadge() {
  const n = bk.bookings.filter((b) => b.status === 'baru').length;
  const el = $('#nav-badge');
  if (!el) return;
  el.textContent = n > 99 ? '99+' : String(n);
  el.hidden = !n;
  el.title = n + ' booking baru';
}

function renderBooking() {
  const el = $('#view-booking');
  if (!SERVER) {
    el.innerHTML = `<div class="card notice">
      <h3>Booking membutuhkan XAMPP</h3>
      <p>Aplikasi ini sedang dibuka langsung dari file. Untuk memakai fitur booking, nyalakan <b>Apache</b> di XAMPP Control Panel, lalu buka <b>http://localhost/barberspes/</b> di browser.</p>
      <p class="muted small">Data kasir tersimpan per alamat browser. Jika sudah ada transaksi di versi file ini, pindahkan dulu: <b>Pengaturan → Backup</b> di sini, lalu <b>Pulihkan Backup</b> di versi localhost.</p>
    </div>`;
    return;
  }
  if (bk.status === 'forbidden' && SUPA) {
    el.innerHTML = `<div class="card notice"><h3>Tidak ada akses</h3><p>Akun kamu belum punya izin membuka data booking. Hubungi Super Admin.</p></div>`;
    return;
  }
  if (bk.status === 'forbidden') {
    el.innerHTML = `<div class="card notice">
      <h3>Booking hanya bisa dikelola di komputer kasir</h3>
      <p>Demi keamanan data customer, menu Booking hanya bisa dibuka di komputer tempat XAMPP berjalan, lewat alamat <b>http://localhost${esc(location.pathname.replace(/[^/]*$/, ''))}</b>.</p>
      <p class="muted small">Supaya bisa dikelola dari tablet atau HP, perlu ditambahkan login/PIN terlebih dahulu.</p>
    </div>`;
    return;
  }
  if (!bk.shop) {
    el.innerHTML = bk.status === 'down'
      ? `<div class="card notice"><h3>Server tidak terhubung</h3><p>${CONN_HINT}, lalu coba lagi.</p><button class="btn primary" data-action="bk-refresh">${ic('refresh')}Coba lagi</button></div>`
      : `<div class="card"><p class="muted">Memuat data booking…</p></div>`;
    return;
  }
  el.innerHTML = `
    <div id="bk-conn"></div>
    <div class="toolbar">
      <div class="seg" id="bk-filter" role="group" aria-label="Filter booking"></div>
      <div class="row">
        <a class="btn sm" href="booking.html" target="_blank" rel="noopener">${ic('external')}Buka form booking</a>
        <button class="btn sm icon" data-action="bk-refresh" title="Muat ulang" aria-label="Muat ulang">${ic('refresh')}</button>
      </div>
    </div>
    <div class="bk-admin">
      <div class="card">
        <div class="card-h"><h3>Daftar Booking</h3><span class="muted small bk-hint">Belum dikonfirmasi & paling lama menunggu di atas, lalu jadwal terdekat</span></div>
        <div id="bk-list" class="bk-items"></div>
      </div>
      <div class="bk-side">
        <div class="card" id="bk-shop">${shopEditor()}</div>
        <div class="card" id="bk-notif">${notifCard()}</div>
      </div>
    </div>`;
  renderConn();
  renderBookingList(true);
  refreshNotifCard();
}

/* ---------- pop-up booking baru (muncul di menu mana pun) ---------- */
function popupHost() {
  let el = $('#bk-pops');
  if (!el) { el = document.createElement('div'); el.id = 'bk-pops'; el.className = 'bk-pops'; document.body.append(el); }
  return el;
}
function addPopup(html, key) {
  const host = popupHost();
  if (key) host.querySelector(`[data-key="${key}"]`)?.remove();
  const box = document.createElement('div');
  box.className = 'bk-pop';
  box.setAttribute('role', 'alertdialog');
  if (key) box.dataset.key = key;
  box.innerHTML = html;
  host.prepend(box);
  [...host.children].slice(3).forEach((x) => x.remove()); // maks. 3 pop-up
}
function showBookingPopup(list) {
  if (!canView('booking')) return;
  const b = list[0], more = list.length - 1, wa = bookingWaLink(b), id = esc(b.id);
  const confirm = wa
    ? `<a class="btn primary sm" href="${wa}" target="_blank" rel="noopener" data-action="bp-confirm" data-id="${id}">${ic('chat')}Konfirmasi via WA</a>`
    : `<button class="btn primary sm" data-action="bp-confirm" data-id="${id}">${ic('check')}Konfirmasi</button>`;
  addPopup(`
    <div class="bp-head"><span class="bp-bell">${ic('bell-ring')}</span>
      <div><b>Booking baru!</b><small>${esc(b.code || '')} · baru saja</small></div>
      <button class="bp-x" data-action="bp-close" aria-label="Tutup">${ic('x')}</button></div>
    <div class="bp-body">${bookingTile(b)}
      <div class="bp-info"><b>${esc(b.name)}</b><span>${esc(b.barberName)} · ${rp(b.price)}</span><span>${esc(bookingSlot(b))}</span>${b.phone ? `<span class="muted">${esc(fmtPhone(b.phone))}</span>` : ''}</div></div>
    <div class="bp-acts">${confirm}<button class="btn sm" data-action="bp-view">Lihat booking</button></div>
    ${more > 0 ? `<p class="bp-more">+${more} booking baru lainnya</p>` : ''}`, 'b-' + b.id);
}
function showWaitingPopup(n) {
  if (!canView('booking')) return;
  addPopup(`
    <div class="bp-head"><span class="bp-bell">${ic('calendar')}</span>
      <div><b>${n} booking menunggu konfirmasi</b><small>Customer menunggu balasan dari kamu</small></div>
      <button class="bp-x" data-action="bp-close" aria-label="Tutup">${ic('x')}</button></div>
    <div class="bp-acts"><button class="btn primary sm" data-action="bp-view">Lihat booking</button></div>`, 'waiting');
}
const closePopup = (el) => { const p = el.closest('.bk-pop'); if (p) { p.classList.add('out'); setTimeout(() => p.remove(), 200); } };

/* ---------- notifikasi booking (js/notify.js) ---------- */
const notifUI = { state: '', busy: false };
function notifCard() {
  const st = notifUI.state;
  const push = !SUPA ? '<p class="muted small">Notifikasi HP butuh login online (Supabase) aktif.</p>'
    : st === 'on' ? `<p class="nf-state on">${ic('bell-ring')}<span><b>Aktif di perangkat ini</b><small>Booking baru muncul sebagai notifikasi, walau aplikasi ditutup.</small></span></p>
        <div class="row"><button class="btn sm" data-action="notif-test">${ic('bell')}Tes bunyi &amp; notifikasi</button><button class="btn sm ghost" data-action="notif-off" ${notifUI.busy ? 'disabled' : ''}>Matikan</button></div>`
    : st === 'denied' ? `<p class="nf-state">${ic('bell-off')}<span><b>Diblokir oleh browser</b><small>Izinkan notifikasi lewat ikon gembok di address bar, lalu muat ulang halaman.</small></span></p>`
    : st === 'ios-install' ? `<p class="nf-state">${ic('smartphone')}<span><b>Di iPhone/iPad</b><small>Ketuk <b>Share</b> → <b>Add to Home Screen</b>, buka aplikasi dari ikon itu, lalu aktifkan notifikasi di sini.</small></span></p>`
    : st === 'unsupported' ? '<p class="muted small">Browser ini belum mendukung notifikasi HP. Gunakan Chrome terbaru.</p>'
    : st === 'off' ? `<p class="nf-state">${ic('bell-off')}<span><b>Belum aktif di perangkat ini</b><small>Aktifkan supaya booking baru muncul di layar HP/laptop, walau aplikasi ditutup.</small></span></p>
        <button class="btn primary sm" data-action="notif-on" ${notifUI.busy ? 'disabled' : ''}>${ic('bell')}${notifUI.busy ? 'Mengaktifkan…' : 'Aktifkan notifikasi'}</button>`
    : '<p class="muted small">Memeriksa…</p>';
  return `<h3>Notifikasi Booking</h3>${push}
    <label class="sw-wrap"><input type="checkbox" class="switch" data-notif-sound ${SpesNotify.soundOn() ? 'checked' : ''}><span>Bunyi saat booking baru masuk<small>Berbunyi selama aplikasi ini terbuka.</small></span></label>`;
}
async function refreshNotifCard() {
  notifUI.state = SUPA ? await SpesNotify.pushState() : '';
  const el = $('#bk-notif');
  if (el) el.innerHTML = notifCard();
}

function renderConn() {
  const el = $('#bk-conn');
  if (el) el.innerHTML = bk.status === 'down'
    ? `<div class="banner warn bk-banner"><span>Koneksi ke server terputus. ${CONN_HINT}.</span><button class="btn sm" data-action="bk-refresh">${ic('refresh')}Coba lagi</button></div>` : '';
}

const bookingMatches = (b, f) => f === 'semua' || (f === 'aktif' ? b.status === 'baru' || b.status === 'konfirmasi' : b.status === f);

function renderBookingList(force) {
  const seg = $('#bk-filter'), list = $('#bk-list');
  if (!seg || !list) return;
  // tidak ada perubahan data: cukup perbarui "x mnt lalu" (tombol tidak berkedip saat dicek otomatis)
  const sig = bk.filter + '|' + bk.bookings.map((b) => b.id + b.status + b.updatedAt).join(',');
  if (!force && sig === bk.listSig) {
    $$('.when', list).forEach((w) => (w.textContent = timeAgo(w.dataset.t)));
    return;
  }
  bk.listSig = sig;
  seg.innerHTML = BK_FILTERS.map(([k, l]) => `<button data-action="bk-filter" data-f="${k}" class="${bk.filter === k ? 'on' : ''}" aria-pressed="${bk.filter === k}">${l}<small>${bk.bookings.filter((b) => bookingMatches(b, k)).length}</small></button>`).join('');
  const aktif = bk.filter === 'aktif';
  // aktif: belum dikonfirmasi di atas (paling lama menunggu dulu), lalu yang dikonfirmasi (jadwal terdekat dulu)
  // tab lain: terbaru di atas
  const slotKey = (b) => (b.date && bkTime(b) ? `${b.date} ${bkTime(b)}` : '9999') + '|' + b.createdAt;
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const byActive = (a, b) => {
    const wa = a.status === 'baru', wb = b.status === 'baru';
    if (wa !== wb) return wa ? -1 : 1;
    return wa ? cmp(String(a.createdAt), String(b.createdAt)) : cmp(slotKey(a), slotKey(b));
  };
  const items = bk.bookings.filter((b) => bookingMatches(b, bk.filter))
    .sort(aktif ? byActive : (a, b) => cmp(slotKey(b), slotKey(a)));
  const hint = $('.bk-hint');
  if (hint) hint.textContent = aktif ? 'Belum dikonfirmasi & paling lama menunggu di atas, lalu jadwal terdekat' : 'Jadwal terbaru di atas';
  const shown = items.slice(0, 200);
  list.innerHTML = shown.length
    ? shown.map(bookingItem).join('') + (items.length > shown.length ? `<p class="muted small">Menampilkan 200 dari ${items.length} booking.</p>` : '')
    : `<p class="muted">${aktif ? 'Belum ada booking aktif. Booking dari customer akan muncul di sini (dicek otomatis tiap 20 detik).' : 'Tidak ada booking.'}</p>`;
  bk.fresh = null;
}

// jam booking "HH:MM" (data lama dari api.php: jam bulat b.hour, 1 jam)
const bkTime = (b) => b.time || (b.hour != null ? String(b.hour).padStart(2, '0') + ':00' : '');
const bkEnd = (b) => b.end || (b.hour != null ? String(+b.hour + 1).padStart(2, '0') + ':00' : '');
const dotTime = (t) => String(t).replace(':', '.');

// jadwal booking: "Hari ini, 4 Des · 09.45–10.30"
function bookingSlot(b) {
  if (!b.date || !bkTime(b)) return '';
  const [y, m, d] = String(b.date).split('-').map(Number);
  const day = new Date(y, m - 1, d), today = startOfDay(new Date());
  const diff = Math.round((day - today) / DAY);
  const rel = diff === 0 ? 'Hari ini' : diff === 1 ? 'Besok' : diff === -1 ? 'Kemarin' : day.toLocaleDateString('id-ID', { weekday: 'long' });
  return `${rel}, ${day.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} · ${dotTime(bkTime(b))}–${dotTime(bkEnd(b))}`;
}

// kotak jadwal di kiri kartu: jam besar + hari
function bookingTile(b) {
  if (!b.date || !bkTime(b)) return `<div class="bk-tile none"><b>—</b><span>Tanpa jam</span></div>`;
  const [y, m, d] = String(b.date).split('-').map(Number);
  const day = new Date(y, m - 1, d), diff = Math.round((day - startOfDay(new Date())) / DAY);
  const rel = diff === 0 ? 'Hari ini' : diff === 1 ? 'Besok' : day.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
  return `<div class="bk-tile${diff === 0 ? ' is-today' : ''}"><b>${dotTime(bkTime(b))}</b><span>${esc(rel)}</span></div>`;
}

const BK_LABEL = { baru: 'Menunggu konfirmasi', konfirmasi: 'Dikonfirmasi', selesai: 'Selesai', batal: 'Dibatalkan' };

// link WhatsApp konfirmasi ke customer (dipakai daftar booking & pop-up)
function bookingWaLink(b) {
  const wa = waNumber(b.phone);
  if (!wa) return '';
  const shop = (bk.shop && bk.shop.name) || db.settings.shopName || 'Barber Spes';
  const slot = bookingSlot(b);
  const msg = `Halo ${b.name}, terima kasih sudah booking di ${shop}.\nBarber: ${b.barberName} (${rp(b.price)})\n`
    + (slot ? `Jadwal: ${slot}\nBooking kamu sudah kami konfirmasi, ditunggu ya!` : 'Kapan kamu mau datang? Kami cek jadwalnya ya.');
  return `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
}

function bookingItem(b) {
  const id = esc(b.id), wa = waNumber(b.phone), aktif = b.status === 'baru' || b.status === 'konfirmasi';
  const waLink = bookingWaLink(b), slot = bookingSlot(b);

  // tombol utama = langkah berikutnya; sisanya ikon kecil
  let main = '', side = '';
  if (b.status === 'baru' && wa) {
    main = `<a class="bk-cta" href="${waLink}" target="_blank" rel="noopener" data-action="bk-wa" data-id="${id}">${ic('chat')}Konfirmasi</a>`;
    side = `<button class="bk-ib" data-action="bk-kasir" data-id="${id}" data-tip="Proses di Kasir" aria-label="Proses di Kasir">${ic('receipt')}</button>`;
  } else if (aktif) {
    main = `<button class="bk-cta" data-action="bk-kasir" data-id="${id}">${ic('receipt')}Proses</button>`;
    side = wa ? `<a class="bk-ib" href="${waLink}" target="_blank" rel="noopener" data-action="bk-wa" data-id="${id}" data-tip="Chat WhatsApp" aria-label="Chat WhatsApp">${ic('chat')}</a>` : '';
  }
  if (aktif) side += `<button class="bk-ib" data-action="bk-cancel" data-id="${id}" data-tip="Batalkan" aria-label="Batalkan booking">${ic('x')}</button>`;
  if (b.status === 'batal') main = `<button class="bk-cta ghost" data-action="bk-reopen" data-id="${id}">${ic('refresh')}Aktifkan</button>`;
  if (!aktif) side += `<button class="bk-ib" data-action="bk-del" data-id="${id}" data-tip="Hapus" aria-label="Hapus booking">${ic('trash')}</button>`;

  return `<div class="bk-item st-${esc(b.status)}${bk.fresh && bk.fresh.has(b.id) ? ' fresh' : ''}" title="${esc(b.code)}${slot ? ' · ' + esc(slot) : ''}">
    ${bookingTile(b)}
    <div class="bk-main">
      <div class="bk-name">${esc(b.name)}</div>
      <div class="bk-sub">${esc(b.barberName)} <i>·</i> ${rp(num(b.price))}</div>
      <div class="bk-meta"><span class="bk-dot"></span>${esc(BK_LABEL[b.status] || b.status)}<i>·</i><span class="when" data-t="${esc(b.createdAt)}" title="Masuk ${esc(fmtDT(b.createdAt))}">${esc(timeAgo(b.createdAt))}</span></div>
    </div>
    <div class="bk-acts">${main}${side ? `<div class="bk-side">${side}</div>` : ''}</div>
  </div>`;
}

async function setBookingStatus(id, status, quiet) {
  try {
    const res = await api('admin/bookings/' + encodeURIComponent(id), { method: 'PATCH', json: { status } });
    const b = bk.bookings.find((x) => x.id === id);
    if (b) Object.assign(b, res);
    if (!quiet) toast({ batal: 'Booking dibatalkan.', baru: 'Booking aktif lagi.', konfirmasi: 'Booking dikonfirmasi.', selesai: 'Booking selesai.' }[status]);
    return true;
  } catch (e) {
    toast(e.message, 'err');
    return false;
  } finally {
    updateBookingBadge();
    if (view === 'booking') renderBookingList();
  }
}

/* Booking → kasir: customer dicari dari nomor WA (dibuat baru jika belum ada),
   keranjang diisi layanan barber tsb (1 baris) dengan harga booking. */
async function processBookingInKasir(id) {
  const b = bk.bookings.find((x) => x.id === id);
  if (!b) return;
  if (kasir.cart.length && kasir.bookingId !== b.id &&
    !(await ask({ title: 'Ganti isi keranjang?', message: 'Keranjang kasir masih berisi transaksi lain yang belum dibayar. Ganti dengan booking ini?', ok: 'Ganti' }))) return;
  const wa = waNumber(b.phone);
  let c = wa ? db.customers.find((x) => waNumber(x.phone) === wa) : null;
  if (!c) {
    c = { id: uid(), name: b.name, phone: b.phone, notes: '', createdAt: new Date().toISOString() };
    db.customers.push(c);
    save();
  }
  // pakai layanan Kasir yang namanya sama dengan barber (mis. "Haircut By Bintang"),
  // jadi tidak muncul 2 baris kalau layanan itu diketuk lagi
  const key = String(b.barberName || '').trim().toLowerCase();
  const svc = db.services.find((s) => String(s.name).trim().toLowerCase() === key);
  Object.assign(kasir, KASIR_RESET, {
    cart: [{ serviceId: svc ? svc.id : null, name: svc ? svc.name : b.barberName, price: num(b.price), qty: 1, cat: 'Haircut' }],
    customerId: c.id, note: 'Booking ' + b.code, bookingId: b.id, bookingCode: b.code, barber: b.barberName,
  });
  go('kasir');
  toast(`Booking ${b.code} siap dibayar.`);
}

/* ---------- pengaturan booking (toko) ---------- */
function shopEditor() {
  const s = bk.shop;
  return `<h3>Pengaturan Booking</h3>
    <label class="sw-wrap big"><input type="checkbox" class="switch" data-sf="open" ${s.open !== false ? 'checked' : ''}><span>Terima booking online<small>Jika dimatikan, form booking menampilkan pesan “sedang ditutup”.</small></span></label>
    ${barberOnlineList()}
    ${canTools() && s.limitDevice !== undefined ? `<div class="bk-limits">
      <p class="muted small">Batas anti-spam — matikan sementara saat testing, lalu nyalakan lagi.</p>
      <label class="sw-wrap"><input type="checkbox" class="switch" data-sf="limitDevice" ${s.limitDevice !== false ? 'checked' : ''}><span>Batasi 10 booking per perangkat per jam<small>${s.limitDevice !== false ? 'Aktif' : 'MATI — perangkat bisa booking tanpa batas'}</small></span></label>
      <label class="sw-wrap"><input type="checkbox" class="switch" data-sf="limitPhone" ${s.limitPhone !== false ? 'checked' : ''}><span>Batasi 3 booking aktif per nomor WhatsApp<small>${s.limitPhone !== false ? 'Aktif' : 'MATI — satu nomor bisa booking tanpa batas'}</small></span></label>
    </div>` : ''}
    <div class="form one">
      <label>No. WhatsApp barbershop<input data-sf="phone" type="tel" inputmode="tel" maxlength="20" value="${esc(s.phone)}" placeholder="08xxxxxxxxxx"></label>
      <label>Catatan di form booking<textarea data-sf="note" rows="3" maxlength="300" placeholder="mis. Buka setiap hari 10.00–21.00">${esc(s.note)}</textarea></label>
    </div>`;
}

/* sakelar booking online per barber: barber yang off tetap tampil di form, tapi abu-abu & tidak bisa dipilih */
const barberOnlineNote = (b) => b.online !== false ? 'Menerima booking online' : 'OFF — tampil abu-abu di form booking';
function barberOnlineList() {
  const list = bk.barbers.filter((b) => b.active !== false);
  if (!list.length) return '';
  return `<div class="bk-barber-online">
      <p class="muted small">Booking online per barber — matikan saat barber libur / penuh. Barber lain tetap bisa dibooking.</p>
      ${list.map((b) => `<label class="sw-wrap${b.online === false ? ' is-off' : ''}"><input type="checkbox" class="switch" data-bo="${esc(b.id)}" ${b.online !== false ? 'checked' : ''}><span>${esc(b.name)}<small>${barberOnlineNote(b)}</small></span></label>`).join('')}
    </div>`;
}
async function setBarberOnline(el) {
  const b = bk.barbers.find((x) => x.id === el.dataset.bo);
  if (!b) return;
  const on = el.checked, lbl = el.closest('label');
  const paint = (v) => {
    el.checked = v;
    lbl.classList.toggle('is-off', !v);
    lbl.querySelector('small').textContent = barberOnlineNote({ online: v });
  };
  paint(on);
  el.disabled = true;
  try {
    await api('admin/barber-online', { method: 'PUT', json: { id: b.id, online: on } });
    b.online = on;
    toast(on ? `${b.name} kembali menerima booking online.` : `Booking online ${b.name} dimatikan. Di form tampil abu-abu.`);
  } catch (e) {
    paint(b.online !== false);
    toast(e.message, 'err');
  } finally { el.disabled = false; }
}

const shopPayload = () => {
  const p = {
    name: db.settings.shopName || bk.shop.name || 'Barber Spes',
    phone: String(bk.shop.phone || '').trim(), note: String(bk.shop.note || '').trim(), open: bk.shop.open !== false,
  };
  if (bk.shop.limitDevice !== undefined) p.limitDevice = bk.shop.limitDevice !== false;
  if (bk.shop.limitPhone !== undefined) p.limitPhone = bk.shop.limitPhone !== false;
  return p;
};

function queueSaveShop(delay = 700) {
  bk.shopDirty = true;
  clearTimeout(queueSaveShop._t);
  queueSaveShop._t = setTimeout(saveShop, delay);
}
async function saveShop() {
  clearTimeout(queueSaveShop._t);
  if (!bk.shop) return;
  bk.shopDirty = false;
  try { await api('admin/shop', { method: 'PUT', json: shopPayload() }); }
  catch (e) { bk.shopDirty = true; toast(e.message, 'err'); }
}


/* ---------- editor barber ---------- */
function renderBarberEditors() {
  const el = $('#bk-barbers');
  if (!el) return;
  el.innerHTML = bk.barbers.length ? bk.barbers.map(barberEditor).join('')
    : `<p class="muted">Belum ada barber. Tambahkan supaya customer bisa memilih.</p>`;
}

function barberEditor(b) {
  const id = esc(b.id), ex = Array.isArray(b.examples) ? b.examples : [];
  return `<div class="barber-ed${b.active === false ? ' off' : ''}" data-bid="${id}">
    <div class="be-photo">
      <button type="button" class="ph-btn" data-action="bf-photo" data-id="${id}" title="Pilih foto barber">
        ${b.photo ? `<img src="${esc(b.photo)}" alt="Foto ${esc(b.name)}">` : `<span class="ph">${esc(initials(b.name))}</span>`}
        <span class="cam">${ic('camera')}${b.photo ? 'Ganti' : 'Foto'}</span>
      </button>
      ${b.photo ? `<button type="button" class="btn sm ghost" data-action="bf-photo-del" data-id="${id}">Hapus foto</button>` : ''}
    </div>
    <div class="be-fields">
      <label class="field">Nama barber<input data-bf="name" data-id="${id}" value="${esc(b.name)}" maxlength="40" placeholder="mis. Bang Riko"></label>
      <label class="field">Harga potong (Rp)<input data-bf="price" data-id="${id}" type="number" inputmode="numeric" min="0" step="1000" value="${num(b.price)}"></label>
      <label class="field span2">Keterangan singkat<input data-bf="desc" data-id="${id}" value="${esc(b.desc)}" maxlength="120" placeholder="mis. Spesialis fade &amp; taper"></label>
    </div>
    <div class="be-ex">
      <span class="lbl">Contoh potongan (${ex.length}/4)</span>
      <div class="thumbs">
        ${ex.map((u, i) => `<div class="thumb"><img src="${esc(u)}" alt="Contoh potongan ${i + 1}"><button type="button" class="thumb-x" data-action="bf-ex-del" data-id="${id}" data-i="${i}" title="Hapus contoh" aria-label="Hapus contoh ${i + 1}">×</button></div>`).join('')}
        ${ex.length < 4 ? `<button type="button" class="thumb add" data-action="bf-ex-add" data-id="${id}">${ic('plus')}<span>Tambah</span></button>` : ''}
      </div>
    </div>
    <div class="be-foot">
      <label class="sw-wrap"><input type="checkbox" class="switch" data-bf="active" data-id="${id}" ${b.active !== false ? 'checked' : ''}>Tampil di form booking</label>
      <button type="button" class="btn sm ghost" data-action="bf-del" data-id="${id}">${ic('trash')}Hapus barber</button>
    </div>
  </div>`;
}

const barberPayload = () => bk.barbers.map((b) => ({
  id: b.id, name: String(b.name || '').trim() || 'Barber', price: Math.max(0, num(b.price)), desc: String(b.desc || '').trim(),
  active: b.active !== false, photo: b.photo || '', examples: Array.isArray(b.examples) ? b.examples : [],
}));

function setSaveState(text, kind = '') {
  const el = $('#bf-state');
  if (!el) return;
  el.className = 'save-state ' + kind;
  el.innerHTML = kind === 'err' ? `${esc(text)} <button class="btn sm" data-action="bf-retry">Coba lagi</button>` : esc(text);
  clearTimeout(setSaveState._t);
  if (kind === 'ok') setSaveState._t = setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 2500);
}

function queueSaveBarbers(delay = 700) {
  bk.dirty = true;
  setSaveState('Menyimpan…');
  clearTimeout(queueSaveBarbers._t);
  queueSaveBarbers._t = setTimeout(saveBarbers, delay);
}
// satu permintaan dalam satu waktu; perubahan selama menyimpan dikirim setelahnya
async function saveBarbers() {
  clearTimeout(queueSaveBarbers._t);
  if (bk.saving) { bk.again = true; return; }
  bk.saving = true; bk.dirty = false;
  setSaveState('Menyimpan…');
  try {
    await api('admin/barbers', { method: 'PUT', json: barberPayload() });
    if (!bk.dirty) setSaveState('Tersimpan ✓', 'ok');
  } catch (e) {
    bk.dirty = true;
    setSaveState('Belum tersimpan.', 'err');
    toast(e.message, 'err');
  } finally {
    bk.saving = false;
    if (bk.again) { bk.again = false; saveBarbers(); }
  }
}

// foto dari kamera/galeri diperkecil dulu (maks. ~1200px, JPEG) supaya ringan dibuka di HP
function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      c.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Gagal memproses gambar.'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`“${file.name}” bukan gambar yang bisa dibaca. Gunakan JPG atau PNG.`)); };
    img.src = url;
  });
}

function pickBarberImage(id, kind) {
  bk.upload = { id, kind };
  const inp = $('#bf-file');
  inp.multiple = kind === 'ex';
  inp.click();
}

async function uploadBarberImages(files) {
  const tgt = bk.upload;
  bk.upload = null;
  const b = tgt && bk.barbers.find((x) => x.id === tgt.id);
  if (!b) return;
  let list = [...files];
  if (tgt.kind === 'ex') {
    b.examples = Array.isArray(b.examples) ? b.examples : [];
    const room = 4 - b.examples.length;
    if (room <= 0) return toast('Maksimal 4 contoh potongan per barber.', 'err');
    if (list.length > room) { toast(`Hanya ${room} gambar pertama yang dipakai (maks. 4).`); list = list.slice(0, room); }
  } else list = list.slice(0, 1);
  setSaveState('Mengunggah foto…');
  let ok = 0;
  for (const f of list) {
    try {
      const blob = await resizeImage(f, tgt.kind === 'photo' ? 900 : 1200);
      const { url } = await api('admin/upload', { method: 'POST', body: blob, type: 'image/jpeg' });
      if (tgt.kind === 'photo') b.photo = url; else b.examples.push(url);
      ok++;
    } catch (e) { toast(e.message, 'err'); }
  }
  renderBarberEditors();
  if (ok) await saveBarbers(); else setSaveState('');
}

// kirim perubahan yang belum tersimpan saat halaman ditutup / dimuat ulang
function flushBookingSaves() {
  if (!SERVER || bk.status === 'forbidden') return;
  const send = (route, data) => {
    if (SUPA) { SpesBooking.call(route, { method: 'PUT', json: data }).catch(() => { /* halaman sudah ditutup: abaikan */ }); return; }
    try {
      fetch(API + route, { method: 'PUT', keepalive: true, headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .catch(() => { /* halaman sudah ditutup: abaikan */ });
    } catch (e) { /* abaikan */ }
  };
  if (bk.dirty) { clearTimeout(queueSaveBarbers._t); send('admin/barbers', barberPayload()); }
  if (bk.shopDirty && bk.shop) { clearTimeout(queueSaveShop._t); send('admin/shop', shopPayload()); }
}

/* =========================================================
   ARUS KAS (keluar / masuk)
   ========================================================= */
const arus = { formType: 'out', range: '30', type: 'all', q: '' };

function arusList() {
  let list = db.transactions;
  if (arus.range !== 'all') {
    const days = +arus.range, end = addDays(startOfDay(new Date()), 1);
    list = txBetween(addDays(end, -days), end);
  }
  if (arus.type !== 'all') list = list.filter((t) => t.type === arus.type);
  const q = arus.q.trim().toLowerCase();
  if (q) {
    list = list.filter((t) => {
      const c = db.customers.find((x) => x.id === t.customerId);
      return [t.category, t.note, t.payment, c && c.name, ...(t.items || []).map((i) => i.name)].join(' ').toLowerCase().includes(q);
    });
  }
  return list.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
}

function txDesc(t) {
  const c = db.customers.find((x) => x.id === t.customerId);
  const parts = [];
  if (t.items && t.items.length) parts.push(t.items.map((i) => (i.qty > 1 ? i.qty + '× ' : '') + i.name).join(', '));
  if (c) parts.push(c.name);
  if (t.note) parts.push(t.note);
  return parts.join(' · ');
}

/* pemilih tanggal & jam (Arus Kas): Hari ini / Kemarin / tanggal lain + jam */
const ymdLocal = (d) => toLocalInput(d).slice(0, 10);
function dtFieldHtml() {
  const now = new Date(), today = ymdLocal(now);
  return `<div class="span2 dt-field" id="dt-field">
    <span class="dt-lbl">Tanggal &amp; jam</span>
    <div class="dt-row">
      <div class="dt-days" role="group" aria-label="Pilih tanggal">
        <button type="button" data-action="dt-day" data-d="0" class="on">Hari ini</button>
        <button type="button" data-action="dt-day" data-d="-1">Kemarin</button>
        <button type="button" data-action="dt-pick" class="dt-other">${ic('calendar')}<span>Lainnya</span></button>
        <input type="date" name="dday" id="dt-date" value="${today}" max="${today}" required tabindex="-1" aria-hidden="true">
      </div>
      <label class="dt-time" title="Jam">${lucideSvg('Clock', 'ic')}<input type="time" name="dtime" id="dt-time" value="${toLocalInput(now).slice(11, 16)}" required></label>
    </div>
  </div>`;
}
function syncDtField() {
  const inp = $('#dt-date');
  if (!inp) return;
  const today = new Date(), v = inp.value;
  const rel = v === ymdLocal(today) ? '0' : v === ymdLocal(addDays(today, -1)) ? '-1' : '';
  $$('#dt-field [data-action=dt-day]').forEach((b) => b.classList.toggle('on', b.dataset.d === rel));
  const other = $('#dt-field .dt-other');
  other.classList.toggle('on', !rel && !!v);
  other.querySelector('span').textContent = !rel && v ? fmtDate(v + 'T00:00', { day: 'numeric', month: 'short' }) : 'Lainnya';
}

function renderArus() {
  const cats = arus.formType === 'out' ? EXPENSE_CATS : INCOME_CATS.filter((c) => c !== 'Layanan');
  const list = arusList(), sm = summarize(list);
  const shown = list.slice(0, 300);

  $('#view-arus').innerHTML = `
    <div class="arus">
      <div class="card">
        <h3>Catat Transaksi</h3>
        <div class="seg full">
          <button data-action="arus-form" data-t="out" class="${arus.formType === 'out' ? 'on' : ''}">Pengeluaran</button>
          <button data-action="arus-form" data-t="in" class="${arus.formType === 'in' ? 'on' : ''}">Pemasukan Lain</button>
        </div>
        <form data-form="tx" class="form">
          ${dtFieldHtml()}
          <label>Jumlah (Rp)<input class="money" type="text" inputmode="numeric" autocomplete="off" name="amount" required placeholder="mis. Rp 150.000"></label>
          <label>Kategori<select name="category">${opts(cats)}</select></label>
          <label>Metode<select name="payment">${opts(PAYMENTS)}</select></label>
          <label>Keterangan<input name="note" placeholder="${arus.formType === 'out' ? 'mis. Beli pomade 2 lusin' : 'mis. Jual pomade'}"></label>
          <button class="btn primary span2">${arus.formType === 'out' ? 'Simpan Pengeluaran' : 'Simpan Pemasukan'}</button>
        </form>
        <p class="muted small">Pemasukan dari potong rambut otomatis tercatat lewat menu <a href="#kasir">Kasir</a>. Kategori <b>Setoran Modal</b> menambah saldo kas tapi tidak dihitung sebagai pendapatan.</p>
      </div>

      <div class="card">
        <h3>Ringkasan Filter</h3>
        <div class="sumgrid">
          <div><label>Masuk</label><b class="pos">${rp(sm.inc + sm.modal)}</b></div>
          <div><label>Keluar</label><b class="neg">${rp(sm.out)}</b></div>
          <div><label>Selisih</label><b class="${sm.inc + sm.modal - sm.out < 0 ? 'neg' : ''}">${rp(sm.inc + sm.modal - sm.out)}</b></div>
          <div><label>Saldo kas sekarang</label><b>${rp(balanceAt(new Date(Date.now() + 1)))}</b></div>
        </div>
        <p class="muted small">Saldo awal (modal kas pertama) diatur di <a href="#settings">Pengaturan</a>: ${rp(num(db.settings.openingBalance))}.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-h wrap">
        <h3>Riwayat Keluar / Masuk</h3>
        <div class="row">
          <select id="f-range">${[['1', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['90', '90 hari'], ['all', 'Semua']].map(([v, l]) => `<option value="${v}" ${arus.range === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select id="f-type">${[['all', 'Semua'], ['in', 'Masuk'], ['out', 'Keluar']].map(([v, l]) => `<option value="${v}" ${arus.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <label class="search">${ic('search')}<input id="f-q" placeholder="Cari…" value="${esc(arus.q)}" autocomplete="off"></label>
          <button class="btn" data-action="export-csv">${ic('download')}Ekspor CSV</button>
        </div>
      </div>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tanggal</th><th>Kategori</th><th>Keterangan</th><th>Metode</th><th class="r">Jumlah</th><th></th></tr></thead><tbody>
        ${shown.map((t) => `<tr>
          <td class="nowrap">${fmtDT(t.date)}</td>
          <td><span class="tag ${t.type}">${esc(t.category)}</span></td>
          <td>${esc(txDesc(t))}</td><td>${esc(t.payment || '')}</td>
          <td class="r ${t.type === 'in' ? 'pos strong' : 'neg'} nowrap">${t.type === 'in' ? '+' : '−'}${rp(t.amount)}</td>
          <td><div class="acts">${t.category === 'Layanan' ? `<button class="btn sm ghost icon" data-action="receipt" data-id="${t.id}" title="Lihat struk" aria-label="Lihat struk">${ic('receipt')}</button>` : ''}<button class="btn sm ghost icon" data-action="del-tx" data-id="${t.id}" title="Hapus" aria-label="Hapus">${ic('trash')}</button></div></td></tr>`).join('')}
      </tbody></table></div>${list.length > shown.length ? `<p class="muted small">Menampilkan 300 dari ${list.length} transaksi. Persempit filter atau ekspor CSV untuk melihat semua.</p>` : ''}`
      : `<p class="muted">Tidak ada transaksi untuk filter ini.</p>`}
    </div>`;
}

function exportCSV() {
  const rows = [['Tanggal', 'Jenis', 'Kategori', 'Keterangan', 'Metode', 'Jumlah']];
  for (const t of arusList()) rows.push([fmtDT(t.date), t.type === 'in' ? 'Masuk' : 'Keluar', t.category, txDesc(t), t.payment || '', t.type === 'in' ? t.amount : -t.amount]);
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(csv, `arus-kas-${toLocalInput(new Date()).slice(0, 10)}.csv`, 'text/csv');
}

function download(content, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* =========================================================
   CUSTOMER
   ========================================================= */
const cust = { q: '', sort: 'last', view: 'all' };

/* ---------- MEMBER: kartu stempel, 10× potong = 1× potong gratis ----------
   Stempel tidak disimpan terpisah, tapi dihitung dari riwayat transaksi sejak jadi member:
   1 transaksi berbayar yang berisi haircut = 1 stempel, 1 klaim gratis = memakai 10 stempel.
   Jadi transaksi yang dihapus/dipulihkan dari backup otomatis ikut terhitung benar. */
const MEMBER_GOAL = 10;

function isHaircutItem(it) {
  if (it.cat) return normName(it.cat) === 'haircut';
  const s = it.serviceId && db.services.find((x) => x.id === it.serviceId);
  if (s) return normName(s.category) === 'haircut';
  return /haircut|potong|cukur/i.test(it.name || '');
}

function memberCard(c, until) {
  if (!c || !c.member) return null;
  const since = new Date(c.memberSince || 0);
  let earned = 0, redeemed = 0;
  for (const t of db.transactions) {
    if (t.customerId !== c.id || t.type !== 'in') continue;
    const d = new Date(t.date);
    if (d < since || (until && d > until)) continue;
    if (t.reward) redeemed++;
    else if ((t.items || []).some((i) => !i.free && isHaircutItem(i))) earned++;
  }
  const balance = Math.max(0, earned - redeemed * MEMBER_GOAL);
  const stamps = Math.min(balance, MEMBER_GOAL);
  return { earned, redeemed, stamps, ready: balance >= MEMBER_GOAL, left: MEMBER_GOAL - stamps };
}

// 10 lingkaran stempel; lingkaran terakhir bergambar hadiah
function stampsHtml(card, cls = '') {
  return `<div class="stamps ${cls}" role="img" aria-label="${card.stamps} dari ${MEMBER_GOAL} stempel">${Array.from({ length: MEMBER_GOAL }, (_, i) => {
    const on = i < card.stamps, last = i === MEMBER_GOAL - 1;
    return `<i class="${on ? 'on' : ''}${last ? ' goal' : ''}">${on || last ? lucideSvg(last ? 'Gift' : 'Scissors') : ''}</i>`;
  }).join('')}</div>`;
}

function memberCaption(card) {
  if (card.ready) return 'Potong gratis siap diklaim';
  return `${card.left} potong lagi menuju potong gratis`;
}

// kartu member hitam (detail customer)
function memberCardHtml(c, card) {
  return `<div class="mcard${card.ready ? ' ready' : ''}">
    <div class="mcard-top"><span class="mcard-lbl">${ic('crown')}Member</span><span class="mcard-shop">${esc(db.settings.shopName || 'Barbershop')}</span></div>
    <div class="mcard-name">${esc(c.name)}</div>
    <div class="mcard-since">Sejak ${fmtDate(c.memberSince || c.createdAt)}</div>
    ${stampsHtml(card, 'dark')}
    <div class="mcard-foot"><b>${card.stamps}<small>/${MEMBER_GOAL}</small></b><span>${memberCaption(card)}${card.redeemed ? ` · ${card.redeemed}× gratis diklaim` : ''}</span></div>
  </div>`;
}

function makeMember(c) {
  c.member = true;
  if (!c.memberSince) c.memberSince = new Date().toISOString();
  save();
}

// item gratis di keranjang -> kembalikan ke harga normal
function unclaimReward() {
  for (const it of kasir.cart.filter((i) => i.free)) {
    const twin = kasir.cart.find((i) => i !== it && !i.free && i.serviceId === it.serviceId && i.name === it.name && i.price === it.origPrice);
    if (twin) { twin.qty += it.qty; kasir.cart.splice(kasir.cart.indexOf(it), 1); continue; }
    it.price = it.origPrice; delete it.free; delete it.origPrice;
  }
}

function customerStats() {
  const m = {};
  for (const t of db.transactions) {
    if (t.type !== 'in' || !t.customerId) continue;
    const s = (m[t.customerId] ||= { visits: 0, total: 0, last: null });
    s.visits++; s.total += t.amount;
    if (!s.last || new Date(t.date) > new Date(s.last)) s.last = t.date;
  }
  return m;
}

function renderCustomers() {
  const st = customerStats(), q = cust.q.trim().toLowerCase();
  const list = db.customers
    .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q) || (c.notes || '').toLowerCase().includes(q))
    .map((c) => ({ ...c, ...(st[c.id] || { visits: 0, total: 0, last: null }), card: memberCard(c) }))
    .filter((c) => cust.view === 'all' || (cust.view === 'member' ? c.member : !c.member));
  const sorters = {
    last: (a, b) => new Date(b.last || 0) - new Date(a.last || 0),
    name: (a, b) => a.name.localeCompare(b.name),
    visits: (a, b) => b.visits - a.visits,
    total: (a, b) => b.total - a.total,
    member: (a, b) => (b.member ? 1 : 0) - (a.member ? 1 : 0) || ((b.card || {}).stamps || 0) - ((a.card || {}).stamps || 0) || a.name.localeCompare(b.name),
  };
  list.sort(sorters[cust.sort]);
  const now = Date.now();
  const lapsed = db.customers.filter((c) => st[c.id] && now - new Date(st[c.id].last) > 30 * DAY).length;

  $('#view-customer').innerHTML = `
    <div class="kpis small">
      <div class="kpi"><label>Total Customer</label><b>${db.customers.length}</b><span class="muted">${db.customers.filter((c) => c.member).length} member</span></div>
      <div class="kpi"><label>Customer Baru (30 hari)</label><b>${db.customers.filter((c) => now - new Date(c.createdAt) <= 30 * DAY).length}</b></div>
      <div class="kpi"><label>Pelanggan Kembali (≥2×)</label><b>${Object.values(st).filter((s) => s.visits >= 2).length}</b></div>
      <div class="kpi"><label>Belum Kembali 30+ Hari</label><b class="${lapsed ? 'warn-t' : ''}">${lapsed}</b></div>
    </div>
    <div class="card">
      <div class="card-h wrap">
        <h3>Daftar Customer</h3>
        <div class="seg" role="group" aria-label="Filter member">${[['all', 'Semua', db.customers.length], ['member', 'Member', db.customers.filter((c) => c.member).length], ['non', 'Non-member', db.customers.filter((c) => !c.member).length]].map(([v, l, n]) => `<button data-action="cust-view" data-v="${v}" class="${cust.view === v ? 'on' : ''}" aria-pressed="${cust.view === v}">${l}<small>${n}</small></button>`).join('')}</div>
        <div class="row">
          <label class="search">${ic('search')}<input id="c-q" placeholder="Cari nama / HP / catatan…" value="${esc(cust.q)}" autocomplete="off"></label>
          <select id="c-sort">${[['last', 'Terakhir datang'], ['name', 'Nama A–Z'], ['visits', 'Paling sering'], ['total', 'Belanja terbanyak'], ['member', 'Member dulu']].map(([v, l]) => `<option value="${v}" ${cust.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <button class="btn primary" data-action="new-customer">${ic('plus')}Customer</button>
        </div>
      </div>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl cust-tbl"><thead><tr><th>Customer</th><th>Kartu Member</th><th class="r">Kunjungan</th><th class="r">Total Belanja</th><th>Terakhir Datang</th><th></th></tr></thead><tbody>
        ${list.map((c) => {
          const gone = c.last && now - new Date(c.last) > 30 * DAY;
          const wa = waNumber(c.phone);
          const ini = esc((c.name.trim().charAt(0) || '?').toUpperCase());
          return `<tr class="${c.member ? 'is-member' : ''}${c.card && c.card.ready ? ' is-ready' : ''}">
            <td><div class="cu">
              <span class="cu-av">${ini}${c.member ? `<i>${ic('crown')}</i>` : ''}</span>
              <div class="cu-tx"><a href="#" class="name" data-action="cust-detail" data-id="${c.id}">${esc(c.name)}</a>
                <span class="cu-ph">${c.phone ? `<span class="phone">${esc(fmtPhone(c.phone))}</span>${wa ? `<a class="wa" href="https://wa.me/${wa}" target="_blank" rel="noopener" title="Chat WhatsApp" aria-label="Chat WhatsApp">${ic('chat')}</a>` : ''}` : '<span class="muted">Tanpa no. HP</span>'}</span>
                ${c.notes ? `<small class="muted cu-note">${esc(c.notes)}</small>` : ''}</div>
            </div></td>
            <td class="cu-mem">${c.card
              ? `<div class="mprog">${stampsHtml(c.card, 'micro')}<b>${c.card.stamps}<small>/${MEMBER_GOAL}</small></b></div>
                 <small class="mcap">${c.card.ready ? `${ic('gift')}Potong gratis siap` : `${c.card.left} lagi menuju gratis`}${c.card.redeemed ? `<span class="mcap-done">· ${c.card.redeemed}× gratis diklaim</span>` : ''}</small>`
              : `<div class="mprog ghost">${stampsHtml({ stamps: 0 }, 'micro')}</div><button class="mem-add" data-action="make-member" data-id="${c.id}">Jadikan member<span aria-hidden="true">→</span></button>`}</td>
            <td class="r cu-num" data-l="Kunjungan">${c.visits}×</td><td class="r nowrap cu-num" data-l="Belanja">${rp(c.total)}</td>
            <td class="nowrap cu-last" data-l="Terakhir">${c.last ? fmtDate(c.last) + (gone ? ' <span class="tag warn">30+ hari</span>' : '') : '<span class="muted">Belum pernah</span>'}</td>
            <td class="cu-acts"><div class="acts"><button class="btn sm ghost icon" data-action="edit-customer" data-id="${c.id}" title="Ubah" aria-label="Ubah">${ic('edit')}</button><button class="btn sm ghost icon" data-action="del-customer" data-id="${c.id}" title="Hapus" aria-label="Hapus">${ic('trash')}</button></div></td>
          </tr>`;
        }).join('')}
      </tbody></table></div>` : `<p class="muted">${db.customers.length ? (cust.view === 'member' && !q ? 'Belum ada member. Jadikan customer member dari daftar ini atau dari Kasir.' : 'Tidak ada yang cocok dengan pencarian.') : 'Belum ada customer. Tambahkan di sini atau langsung dari Kasir.'}</p>`}
    </div>`;
}

function customerForm(c = {}, from = '') {
  openModal(`
    <h3>${c.id ? 'Ubah Customer' : 'Customer Baru'}</h3>
    <form data-form="customer" class="form one">
      <input type="hidden" name="id" value="${c.id || ''}"><input type="hidden" name="from" value="${from}">
      <label>Nama *<input name="name" required value="${esc(c.name)}" placeholder="Nama customer"></label>
      <label>No. HP / WhatsApp<input name="phone" inputmode="tel" value="${esc(c.phone)}" placeholder="08xxxxxxxxxx"></label>
      <label>Catatan<textarea name="notes" rows="3" placeholder="mis. Suka fade pendek, alergi pomade tertentu">${esc(c.notes)}</textarea></label>
      <label class="sw-wrap big mem-sw"><input type="checkbox" class="switch" name="member" ${c.member ? 'checked' : ''}>
        <span>Member<small>Kumpulkan ${MEMBER_GOAL}× potong rambut, dapat 1× potong gratis.</small></span></label>
      <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Batal</button><button class="btn primary">Simpan</button></div>
    </form>`);
}

function customerDetail(id) {
  const c = db.customers.find((x) => x.id === id);
  if (!c) return;
  const txs = db.transactions.filter((t) => t.customerId === id).sort((a, b) => new Date(b.date) - new Date(a.date));
  const total = txs.reduce((a, t) => a + t.amount, 0);
  const svc = {};
  txs.forEach((t) => (t.items || []).forEach((i) => (svc[i.name] = (svc[i.name] || 0) + i.qty)));
  const fav = Object.entries(svc).sort((a, b) => b[1] - a[1])[0];
  const card = memberCard(c);
  openModal(`
    <h3>${esc(c.name)}</h3>
    <p class="muted">${c.phone ? esc(fmtPhone(c.phone)) + ' · ' : ''}Terdaftar ${fmtDate(c.createdAt)}</p>
    ${card ? memberCardHtml(c, card) : `<button class="mem-join" data-action="make-member" data-id="${c.id}"><span class="mj-tx"><b>Belum member</b><small>Kumpulkan ${MEMBER_GOAL}× potong, gratis 1×</small></span><span class="mj-cta">Jadikan member</span></button>`}
    ${c.notes ? `<p class="note">${esc(c.notes)}</p>` : ''}
    <div class="sumgrid">
      <div><label>Kunjungan</label><b>${txs.length}</b></div>
      <div><label>Total Belanja</label><b>${rp(total)}</b></div>
      <div><label>Rata-rata</label><b>${txs.length ? rp(total / txs.length) : '—'}</b></div>
      <div><label>Favorit</label><b>${fav ? esc(fav[0]) : '—'}</b></div>
    </div>
    <h4>Riwayat Kunjungan</h4>
    ${txs.length ? `<div class="tbl-wrap"><table class="tbl"><tbody>${txs.map((t) => `<tr><td class="nowrap">${fmtDT(t.date)}</td><td>${esc((t.items || []).map((i) => (i.qty > 1 ? i.qty + '× ' : '') + i.name).join(', ') || t.category)}${t.reward ? ' <span class="tag mem">Gratis member</span>' : ''}</td><td class="r nowrap">${rp(t.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Belum ada kunjungan.</p>'}
    <div class="modal-actions"><button class="btn" data-action="edit-customer" data-id="${c.id}">${ic('edit')}Ubah</button><button class="btn primary" data-action="close-modal">Tutup</button></div>`, true);
}

/* =========================================================
   PENGATURAN
   ========================================================= */
// kategori layanan yang sedang dibuka di Pengaturan (default: semua tertutup)
const svcOpen = new Set();
document.addEventListener('toggle', (e) => {
  const g = e.target;
  if (!(g instanceof HTMLDetailsElement) || !g.classList.contains('svc-group')) return;
  if (g.open) svcOpen.add(g.dataset.cat); else svcOpen.delete(g.dataset.cat);
}, true);

function renderSettings() {
  const s = db.settings;
  $('#view-settings').innerHTML = `
    <div class="grid2">
      <div class="card">
        <h3>Profil Barbershop</h3>
        <form data-form="settings" class="form one">
          <label>Nama barbershop<input name="shopName" value="${esc(s.shopName)}" required></label>
          <label>Alamat (tampil di struk)<input name="address" value="${esc(s.address)}"></label>
          <label>No. telepon (tampil di struk)<input name="phone" value="${esc(s.phone)}"></label>
          <label>Saldo kas awal / modal awal (Rp)<input name="openingBalance" type="number" inputmode="numeric" step="any" value="${num(s.openingBalance)}"></label>
          <p class="muted small">Saldo awal adalah uang kas yang tersedia saat mulai memakai aplikasi. Dipakai untuk menghitung saldo kas dan runway.</p>
          <button class="btn primary">Simpan Profil</button>
        </form>
      </div>
      <div class="card">
        <h3>Data &amp; Backup</h3>
        <p class="muted small">${ONLINE ? 'Data kasir tersimpan <b>online</b> dan sama di semua perangkat staf. Backup (.json) tetap berguna sebagai arsip.' : 'Semua data tersimpan di browser perangkat ini. Lakukan backup rutin dan simpan filenya di tempat aman (Google Drive, flashdisk, dll.).'}</p>
        <p>Backup terakhir: <b>${s.lastBackup ? fmtDT(s.lastBackup) : 'belum pernah'}</b></p>
        <div class="row">
          <button class="btn primary" data-action="export-json">${ic('download')}Backup (.json)</button>
          <button class="btn" data-action="import-json">${ic('upload')}Pulihkan Backup</button>
        </div>
        <hr>
        <p class="muted small">Ingin mencoba grafik dulu? Isi 90 hari data contoh, lalu hapus sebelum dipakai sungguhan.</p>
        <div class="row">
          <button class="btn" data-action="demo" ${db.transactions.length ? 'disabled title="Hanya bisa saat data kosong"' : ''}>Isi Data Contoh</button>
          <button class="btn danger" data-action="reset-all">${ic('trash')}Hapus Semua Data</button>
        </div>
        <p class="muted small">${db.customers.length} customer · ${db.transactions.length} transaksi</p>
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>Daftar Layanan &amp; Harga</h3><button class="btn sm primary" data-action="add-service">${ic('plus')}Layanan</button></div>
      <datalist id="svc-cats">${SERVICE_CATS.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="svc-groups">
      ${serviceGroups(db.services).map(([cat, list]) => {
        const hidden = list.filter((v) => !v.active).length;
        return `<details class="svc-group" data-cat="${esc(cat)}" ${svcOpen.has(cat) ? 'open' : ''}>
        <summary>
          <span class="sg-name">${esc(cat)}</span>
          <span class="sg-meta">${list.length} layanan${hidden ? ` · ${hidden} disembunyikan` : ''}</span>
          <button type="button" class="btn sm sg-all${hidden === list.length ? ' off' : ''}" data-action="svc-cat-toggle" data-cat="${esc(cat)}"
            title="${hidden === list.length ? 'Tampilkan semua layanan kategori ini di Kasir' : 'Sembunyikan semua layanan kategori ini dari Kasir'}">${ic(hidden === list.length ? 'eye' : 'eye-off')}${hidden === list.length ? 'Tampilkan semua' : 'Sembunyikan semua'}</button>
          <span class="sg-chev" aria-hidden="true">${ic('chevron-down')}</span>
        </summary>
        <div class="tbl-wrap"><table class="tbl svc-tbl"><thead><tr><th>Kategori</th><th>Nama Layanan</th><th>Keterangan</th><th>Harga (Rp)</th><th>Tampil di Kasir</th><th></th></tr></thead><tbody>
        ${list.map((v) => `<tr class="${v.active ? '' : 'is-hidden'}">
          <td><input data-svc="${v.id}" data-f="category" list="svc-cats" value="${esc(v.category || '')}" placeholder="Lainnya" aria-label="Kategori" style="min-width:110px"></td>
          <td><input data-svc="${v.id}" data-f="name" value="${esc(v.name)}" aria-label="Nama layanan"></td>
          <td><input data-svc="${v.id}" data-f="desc" value="${esc(v.desc || '')}" placeholder="(opsional)" aria-label="Keterangan"></td>
          <td><input data-svc="${v.id}" data-f="price" type="number" inputmode="numeric" min="0" step="1000" value="${v.price}" aria-label="Harga"></td>
          <td><button class="btn sm svc-eye${v.active ? '' : ' off'}" data-action="svc-toggle" data-id="${v.id}" aria-pressed="${!v.active}" title="${v.active ? 'Sembunyikan dari Kasir' : 'Tampilkan lagi di Kasir'}">${ic(v.active ? 'eye' : 'eye-off')}${v.active ? 'Tampil' : 'Disembunyikan'}</button></td>
          <td><div class="acts"><button class="btn sm ghost icon" data-action="del-service" data-id="${v.id}" title="Hapus" aria-label="Hapus">${ic('trash')}</button></div></td></tr>`).join('')}
        </tbody></table></div>
        </details>`;
      }).join('') || '<p class="muted">Belum ada layanan.</p>'}
      </div>
      <p class="muted small">Perubahan tersimpan otomatis. Layanan yang disembunyikan tidak muncul di Kasir, tapi tidak dihapus — bisa ditampilkan lagi kapan saja. Mengubah harga tidak mengubah transaksi yang sudah tercatat.</p>
    </div>

    <div id="set-staff">${staffSection()}</div>
    <div id="set-barbers">${barberSection()}</div>`;
  renderBarberEditors();
  if (roleInfo().manageUsers && SpesAuth.configured && !staffUI.list && !staffUI.loading) loadStaff();
}

/* =========================================================
   PENGGUNA & HAK AKSES (Pengaturan, khusus Super Admin)
   Daftar email ada di tabel staff (Supabase); database menolak
   perubahan dari selain Super Admin (RLS di supabase/setup.sql).
   ========================================================= */
const staffUI = { list: null, loading: false, error: '' };
const roleOptions = (sel) => Object.entries(SpesAuth.ROLES).map(([k, r]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(r.label)}</option>`).join('');

function staffSection() {
  if (!roleInfo().manageUsers) return '';
  const head = '<div class="card-h"><h3>Pengguna &amp; Hak Akses</h3></div>';
  const legend = `<ul class="role-legend muted small">
      <li><b>Super Admin</b>: semua menu + kelola pengguna</li>
      <li><b>Developer</b>: semua menu + alat teknis (data contoh, backup, reset), tanpa kelola pengguna</li>
      <li><b>Admin (Kasir)</b>: Kasir, Booking, Customer</li></ul>`;
  if (!SpesAuth.configured) {
    return `<div class="card">${head}<p class="muted">Login Google belum diaktifkan, jadi aplikasi berjalan di <b>mode lokal</b> tanpa login (hanya bisa di komputer ini). Isi <code>js/config.js</code> sesuai panduan <b>SETUP-LOGIN.md</b>, lalu tambahkan email Gmail staf di sini.</p>${legend}</div>`;
  }
  let body;
  if (staffUI.error) body = `<p class="muted">Gagal memuat pengguna: ${esc(staffUI.error)}</p><button class="btn sm" data-action="staff-reload">${ic('refresh')}Coba lagi</button>`;
  else if (!staffUI.list) body = '<p class="muted">Memuat pengguna…</p>';
  else {
    body = `<div class="tbl-wrap"><table class="tbl staff-tbl"><thead><tr><th>Email Gmail</th><th>Nama</th><th>Role</th><th></th></tr></thead><tbody>
      ${staffUI.list.map((u) => {
        const me = u.email === ME.email;
        return `<tr><td class="nowrap">${esc(u.email)}${me ? ' <span class="tag">Anda</span>' : ''}</td><td>${esc(u.name || '')}</td>
          <td><select data-staff-role="${esc(u.email)}" ${me ? 'disabled title="Role akun sendiri tidak bisa diubah"' : ''} aria-label="Role">${roleOptions(u.role)}</select></td>
          <td><div class="acts">${me ? '' : `<button class="btn sm ghost icon" data-action="staff-del" data-email="${esc(u.email)}" title="Hapus akses" aria-label="Hapus akses">${ic('trash')}</button>`}</div></td></tr>`;
      }).join('')}
    </tbody></table></div>`;
  }
  return `<div class="card">${head}
    <p class="muted small">Hanya email di daftar ini yang bisa masuk lewat tombol <b>Masuk dengan Google</b> di halaman login.</p>
    ${body}
    <form data-form="staff-add" class="form staff-add">
      <label>Email Gmail<input name="email" type="email" required placeholder="nama@gmail.com" autocomplete="off"></label>
      <label>Nama<input name="name" placeholder="(opsional)"></label>
      <label>Role<select name="role">${roleOptions('admin')}</select></label>
      <button class="btn primary">${ic('plus')}Tambah</button>
    </form>
    ${legend}</div>`;
}
function rerenderStaff() { const el = $('#set-staff'); if (el) el.innerHTML = staffSection(); }
async function loadStaff() {
  staffUI.loading = true;
  try { staffUI.list = await SpesAuth.listStaff(); staffUI.error = ''; }
  catch (e) { staffUI.error = e.message || String(e); }
  staffUI.loading = false;
  rerenderStaff();
}

// profil yang sedang login (pojok kanan atas)
function renderUserChip() {
  const el = $('#user-chip');
  if (!el) return;
  const r = roleInfo();
  el.innerHTML = ME.local
    ? `<span class="uc-txt"><b>Mode lokal</b><small>Login belum aktif</small></span>`
    : `${ME.avatar ? `<img class="uc-av" src="${esc(ME.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span class="uc-av">${esc(initials(ME.name))}</span>`}
       <span class="uc-txt"><b>${esc(ME.name)}</b><small>${esc(r.label)}</small></span>
       <button class="uc-out" data-action="logout" title="Keluar" aria-label="Keluar">${ic('log-out')}</button>`;
  el.title = ME.local ? 'Login Google belum diaktifkan (js/config.js)' : ME.email;
  el.hidden = false;
}

/* Barber, Foto & Harga (di Pengaturan). Data barber ada di server (XAMPP), jadi butuh koneksi. */
function barberSection() {
  const head = '<div class="card-h"><h3>Barber, Foto &amp; Harga</h3></div>';
  if (!SERVER) return `<div class="card">${head}<p class="muted">Butuh XAMPP: buka aplikasi lewat <b>http://localhost/barberspes/</b> untuk mengatur barber.</p></div>`;
  if (bk.status === 'forbidden' && SUPA) return `<div class="card">${head}<p class="muted">Akun kamu belum punya izin mengatur barber.</p></div>`;
  if (bk.status === 'forbidden') return `<div class="card">${head}<p class="muted">Barber hanya bisa diatur di komputer kasir, lewat <b>http://localhost${esc(location.pathname.replace(/[^/]*$/, ''))}</b>.</p></div>`;
  if (!bk.shop) {
    return `<div class="card">${head}${bk.status === 'down'
      ? `<p class="muted">Server tidak terhubung. ${CONN_HINT}.</p><button class="btn sm" data-action="bk-refresh">${ic('refresh')}Coba lagi</button>`
      : '<p class="muted">Memuat data barber…</p>'}</div>`;
  }
  return `<div class="card">
      <div class="card-h wrap"><h3>Barber, Foto &amp; Harga</h3>
        <div class="row"><span class="save-state" id="bf-state"></span><button class="btn sm primary" data-action="bf-add">${ic('plus')}Barber</button></div>
      </div>
      <p class="muted small">Ditampilkan di form booking: foto barber, harga potong, dan sampai 4 foto contoh hasil potongan. Perubahan tersimpan otomatis.</p>
      <div class="barber-eds" id="bk-barbers"></div>
    </div>`;
}

// data barber baru selesai dimuat saat Pengaturan sedang dibuka
function refreshBarberSection(force) {
  const el = $('#set-barbers');
  if (!el || (bk.dirty && $('#bk-barbers'))) return; // jangan timpa isian yang sedang diketik
  if (!force && $('#bk-barbers')) return;
  el.innerHTML = barberSection();
  renderBarberEditors();
}

function exportJSON() {
  db.settings.lastBackup = new Date().toISOString();
  save();
  download(JSON.stringify(db, null, 1), `backup-barber-${toLocalInput(new Date()).slice(0, 10)}.json`, 'application/json');
  toast('Backup diunduh.');
  render();
}

function importJSON(file) {
  const rd = new FileReader();
  rd.onload = async () => {
    let d;
    try {
      d = JSON.parse(rd.result);
      if (!Array.isArray(d.transactions) || !Array.isArray(d.customers) || !Array.isArray(d.services)) throw new Error('format');
    } catch (e) { return toast('File backup tidak valid.', 'err'); }
    const ok = await ask({
      title: 'Pulihkan backup?',
      message: `Backup berisi ${d.customers.length} customer dan ${d.transactions.length} transaksi.\nData yang ada sekarang akan DIGANTI.`,
      ok: 'Pulihkan',
    });
    if (!ok) return;
    const def = defaultDB();
    db = { ...def, ...d, settings: { ...def.settings, ...(d.settings || {}) } };
    save(); toast('Backup berhasil dipulihkan.'); render();
  };
  rd.readAsText(file);
}

function seedDemo() {
  const first = ['Andi', 'Budi', 'Rizky', 'Dimas', 'Fajar', 'Agus', 'Yoga', 'Bayu', 'Hendra', 'Eko', 'Galih', 'Ilham', 'Joko', 'Kevin', 'Reza', 'Arif', 'Doni', 'Fikri', 'Gilang', 'Hafiz'];
  const last = ['Pratama', 'Saputra', 'Wijaya', 'Nugroho', 'Santoso', 'Hidayat', 'Kurniawan', 'Setiawan'];
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const today = startOfDay(new Date()), start = addDays(today, -90);
  const svcs = db.services.filter((s) => s.active);
  db.settings.openingBalance = 25000000;
  db.settings.demo = true;
  const T = (date, o) => db.transactions.push({ id: uid(), date: date.toISOString(), payment: 'Tunai', note: '', ...o });

  for (let d = 0; d <= 90; d++) {
    const day = addDays(start, d), ramp = 0.45 + 0.55 * (d / 90); // usaha baru: ramai bertahap
    const wk = [0, 6].includes(day.getDay()) ? 1.5 : 1;
    if (d % 30 === 0) {
      T(addDays(day, 0), { type: 'out', category: 'Sewa Tempat', amount: 3500000, note: 'Sewa ruko bulanan' });
      T(addDays(day, 0), { type: 'out', category: 'Listrik & Air', amount: rnd(6, 9) * 100000, note: 'Tagihan bulanan' });
    }
    if (d % 7 === 6) T(day, { type: 'out', category: 'Gaji & Komisi', amount: rnd(15, 20) * 100000, note: 'Gaji barber mingguan' });
    if (d % 10 === 3) T(day, { type: 'out', category: 'Produk & Bahan', amount: rnd(3, 8) * 100000, note: 'Pomade, shampo, pisau cukur', payment: 'Tunai' });
    if (d === 2) T(day, { type: 'out', category: 'Peralatan', amount: 2750000, note: 'Clipper & kursi tambahan' });
    if (d % 15 === 5) T(day, { type: 'out', category: 'Marketing', amount: 250000, note: 'Iklan Instagram' });
    if (day > new Date()) continue;
    const n = Math.round(rnd(7, 16) * ramp * wk);
    for (let k = 0; k < n; k++) {
      const when = new Date(day); when.setHours(rnd(10, 20), rnd(0, 59));
      if (when > new Date()) continue;
      let cid = null;
      if (Math.random() < 0.7) {
        if (db.customers.length < 15 || Math.random() < 0.3) {
          const c = { id: uid(), name: pick(first) + ' ' + pick(last), phone: '08' + rnd(11, 99) + rnd(1000000, 9999999), notes: '', createdAt: when.toISOString() };
          if (db.customers.length < 15 && Math.random() < 0.5) Object.assign(c, { member: true, memberSince: new Date(+when - 6e4).toISOString() }); // pelanggan awal jadi member
          db.customers.push(c); cid = c.id;
        } else cid = pick(db.customers).id;
      }
      const s = Math.random() < 0.65 ? svcs[0] : pick(svcs);
      const items = [{ serviceId: s.id, name: s.name, price: s.price, qty: 1 }];
      if (Math.random() < 0.2) { const s2 = pick(svcs); if (s2 !== s) items.push({ serviceId: s2.id, name: s2.name, price: s2.price, qty: 1 }); }
      const amount = items.reduce((a, i) => a + i.price, 0);
      T(when, { type: 'in', category: 'Layanan', amount, discount: 0, items, customerId: cid, payment: pick(['Tunai', 'Tunai', 'QRIS', 'QRIS']), cash: null });
    }
    if (d % 6 === 4) T(addDays(day, 0), { type: 'in', category: 'Penjualan Produk', amount: rnd(1, 4) * 65000, note: 'Jual pomade', payment: 'Tunai' });
  }
  save(); toast('Data contoh dibuat.'); go('dashboard');
}

/* =========================================================
   EVENT
   ========================================================= */
const actions = {
  'close-modal': closeModal,
  'sync-retry': () => { SpesSync.flush().then(() => SpesSync.refresh()); },
  'bp-close': (b) => closePopup(b),
  'bp-view': (b) => { closePopup(b); bk.filter = 'aktif'; go('booking'); },
  'bp-confirm': (b) => {
    const x = bk.bookings.find((y) => y.id === b.dataset.id);
    if (x && x.status === 'baru') setBookingStatus(x.id, 'konfirmasi', b.tagName === 'A'); // via WA: link tetap terbuka
    closePopup(b);
  },
  'notif-on': async () => {
    notifUI.busy = true; refreshNotifCard();
    try { await SpesNotify.enablePush(); toast('Notifikasi aktif di perangkat ini.'); }
    catch (e) { toast(e.message, 'err'); }
    notifUI.busy = false; refreshNotifCard();
  },
  'notif-off': async () => {
    notifUI.busy = true; refreshNotifCard();
    try { await SpesNotify.disablePush(); toast('Notifikasi dimatikan di perangkat ini.'); } catch (e) { toast(e.message, 'err'); }
    notifUI.busy = false; refreshNotifCard();
  },
  'notif-test': () => {
    SpesNotify.ting();
    navigator.serviceWorker?.getRegistration().then((r) => r && r.showNotification('Booking baru: Contoh Customer', {
      body: 'Haircut By Bintang · Sab 6 Des, 09.45–10.30\nIni hanya tes notifikasi', tag: 'tes', renotify: true, silent: false,
      vibrate: [300, 120, 300, 120, 300], icon: 'assets/icons/icon-192.png', badge: 'assets/icons/icon-192.png', data: { url: 'app.html#booking' },
    }));
  },
  logout: async () => {
    if (await ask({ title: 'Keluar dari akun?', message: 'Data kasir tetap tersimpan di browser ini.', ok: 'Keluar' })) SpesAuth.signOut();
  },
  'staff-reload': () => { staffUI.error = ''; staffUI.list = null; rerenderStaff(); loadStaff(); },
  'staff-del': async (b) => {
    const email = b.dataset.email;
    if (!roleInfo().manageUsers || email === ME.email) return;
    if (!(await ask({ title: 'Hapus akses?', message: email + ' tidak akan bisa masuk lagi.', ok: 'Hapus' }))) return;
    try { await SpesAuth.removeStaff(email); toast('Akses dihapus.'); } catch (e) { toast('Gagal: ' + e.message, 'err'); }
    loadStaff();
  },
  period: (b) => { dash.period = b.dataset.p; dash.offset = 0; renderDashboard(); },
  shift: (b) => { const d = +b.dataset.d; dash.offset = d === 0 ? 0 : Math.max(0, dash.offset + d); renderDashboard(); },

  'add-item': (b) => {
    const s = db.services.find((x) => x.id === b.dataset.id);
    const ex = kasir.cart.find((i) => i.serviceId === s.id);
    // haircut: 1 customer = 1 potong, jadi tidak bertambah jadi 2 kalau diketuk lagi
    if (ex && String(s.category || '').trim().toLowerCase() === 'haircut') return toast(`${s.name} sudah ada di keranjang.`);
    if (ex) ex.qty++; else kasir.cart.push({ serviceId: s.id, name: s.name, price: num(s.price), qty: 1, cat: String(s.category || '').trim() });
    renderCart();
  },
  'custom-item': () => openModal(`
    <h3>Item Manual</h3>
    <form data-form="custom-item" class="form one">
      <label>Nama item<input name="name" required placeholder="mis. Pomade, Tips, Desain rambut"></label>
      <label>Harga (Rp)<input name="price" type="number" min="0" step="any" required></label>
      <div class="modal-actions"><button type="button" class="btn" data-action="close-modal">Batal</button><button class="btn primary">Tambah</button></div>
    </form>`),
  qty: (b) => {
    const it = kasir.cart[+b.dataset.i];
    it.qty += +b.dataset.d;
    if (it.qty <= 0) kasir.cart.splice(+b.dataset.i, 1);
    renderCart();
  },
  pay: (b) => {
    kasir.payment = b.dataset.p;
    $$('[data-action=pay]').forEach((x) => x.classList.toggle('on', x === b));
    $('#cash-row').hidden = kasir.payment !== 'Tunai';
    updateTotals();
  },
  'cash-quick': (b) => {
    kasir.cash = b.dataset.v;
    $('#k-cash').value = moneyFmt(kasir.cash);
    updateTotals();
  },
  'pick-cust': (b) => { kasir.customerId = b.dataset.id; kasir.search = ''; unclaimReward(); renderCustBox(); renderCart(); },
  'clear-cust': () => { kasir.customerId = ''; kasir.search = ''; unclaimReward(); renderCustBox(); renderCart(); },
  // member: klaim 1× potong gratis -> 1 haircut di keranjang jadi Rp 0
  'claim-reward': () => {
    const c = db.customers.find((x) => x.id === kasir.customerId);
    if (!(memberCard(c) || {}).ready) return toast('Stempel member belum cukup.', 'err');
    if (kasir.cart.some((i) => i.free)) return;
    const it = kasir.cart.find((i) => isHaircutItem(i) && i.price > 0);
    if (!it) return toast('Pilih layanan haircut dulu, lalu klaim gratisnya.', 'err');
    let free = it;
    if (it.qty > 1) { it.qty--; free = { ...it, qty: 1 }; kasir.cart.splice(kasir.cart.indexOf(it) + 1, 0, free); }
    Object.assign(free, { free: true, origPrice: free.price, price: 0 });
    renderCart();
    toast(`Potong gratis diklaim untuk ${c.name}.`);
  },
  'unclaim-reward': () => { unclaimReward(); renderCart(); },
  'dt-day': (b) => { $('#dt-date').value = ymdLocal(addDays(new Date(), +b.dataset.d)); syncDtField(); },
  'dt-pick': () => { const i = $('#dt-date'); try { i.showPicker(); } catch (e) { i.focus(); i.click(); } },
  'cust-view': (b) => { cust.view = b.dataset.v; renderCustomers(); },
  'make-member': async (b) => {
    const c = db.customers.find((x) => x.id === b.dataset.id);
    if (!c) return;
    if (!(await ask({ title: `Jadikan “${c.name}” member?`, message: `Setiap potong rambut dapat 1 stempel. Setelah ${MEMBER_GOAL} stempel, customer bisa klaim 1× potong gratis.`, ok: 'Jadikan member' }))) return;
    makeMember(c);
    toast(`${c.name} sekarang member.`);
    if ($('#modal').classList.contains('open')) customerDetail(c.id);
    render();
  },
  'clear-cart': async () => {
    if (!kasir.cart.length) return;
    if (!(await ask({ title: 'Kosongkan keranjang?', message: 'Semua item di transaksi ini akan dihapus.', ok: 'Kosongkan' }))) return;
    if (kasir.bookingId) { // keranjang dari booking: lepaskan juga hubungan ke booking
      Object.assign(kasir, { cart: [], discount: 0, cash: '', note: '', bookingId: '', bookingCode: '', barber: '' });
      return renderKasir();
    }
    Object.assign(kasir, { cart: [], discount: 0, cash: '' });
    $('#k-cash').value = '';
    renderCart();
  },
  checkout,
  receipt: (b) => showReceipt(b.dataset.id),
  'print-receipt': () => {
    // kelas dilepas setelah dialog cetak selesai (afterprint) atau saat struk ditutup
    document.body.classList.add('print-receipt');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-receipt'), { once: true });
    window.print();
  },

  'arus-form': (b) => { arus.formType = b.dataset.t; renderArus(); },
  'del-tx': async (b) => {
    const t = db.transactions.find((x) => x.id === b.dataset.id);
    if (!t) return;
    const ok = await ask({ title: 'Hapus transaksi?', message: `${t.category} · ${rp(t.amount)}\n${fmtDT(t.date)}`, ok: 'Hapus' });
    if (!ok) return;
    db.transactions = db.transactions.filter((x) => x.id !== t.id);
    save(); toast('Transaksi dihapus.'); render();
  },
  'export-csv': exportCSV,

  'new-customer': (b, e) => {
    e.preventDefault();
    const q = b.dataset.from === 'kasir' ? kasir.search.trim() : '';
    customerForm(/^[\d+\s-]+$/.test(q) ? { phone: q } : { name: q }, b.dataset.from || '');
  },
  'edit-customer': (b) => customerForm(db.customers.find((c) => c.id === b.dataset.id)),
  'cust-detail': (b, e) => { e.preventDefault(); customerDetail(b.dataset.id); },
  'del-customer': async (b) => {
    const c = db.customers.find((x) => x.id === b.dataset.id);
    if (!c) return;
    const ok = await ask({ title: `Hapus customer “${c.name}”?`, message: 'Riwayat transaksinya tetap tersimpan di arus kas.', ok: 'Hapus' });
    if (!ok) return;
    db.customers = db.customers.filter((x) => x.id !== c.id);
    if (kasir.customerId === c.id) kasir.customerId = '';
    save(); toast('Customer dihapus.'); render();
  },

  'add-service': () => {
    const s = { id: uid(), name: 'Layanan baru', price: 0, desc: '', category: 'Treatment', active: true };
    db.services.push(s);
    svcOpen.add(s.category); // buka kategorinya supaya kolom nama langsung terlihat
    save(); renderSettings();
    const inp = $(`[data-svc="${s.id}"][data-f=name]`);
    if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); inp.select(); }
  },
  // sembunyikan / tampilkan semua layanan dalam satu kategori (tombol di judul kategori)
  'svc-cat-toggle': (b, e) => {
    if (e) e.preventDefault(); // jangan ikut membuka/menutup dropdown
    const cat = b.dataset.cat;
    const list = db.services.filter((s) => (String(s.category || '').trim() || 'Lainnya') === cat);
    if (!list.length) return;
    const show = list.every((s) => !s.active); // semua tersembunyi -> tampilkan semua
    list.forEach((s) => { s.active = show; });
    save(); renderSettings();
    toast(show ? `Semua layanan ${cat} tampil lagi di Kasir.` : `Semua layanan ${cat} disembunyikan dari Kasir.`);
  },
  'svc-toggle': (b) => {
    const s = db.services.find((x) => x.id === b.dataset.id);
    if (!s) return;
    s.active = !s.active;
    save(); renderSettings();
    toast(s.active ? `“${s.name}” tampil lagi di Kasir.` : `“${s.name}” disembunyikan dari Kasir.`);
  },
  'del-service': async (b) => {
    const s = db.services.find((x) => x.id === b.dataset.id);
    if (!s) return;
    if (!(await ask({ title: `Hapus layanan “${s.name}”?`, message: 'Transaksi lama yang memakai layanan ini tidak berubah.', ok: 'Hapus' }))) return;
    db.services = db.services.filter((x) => x.id !== s.id);
    save(); renderSettings();
  },
  'export-json': exportJSON,
  'import-json': () => $('#import-file').click(),
  demo: async () => {
    if (db.transactions.length) return;
    if (await ask({ title: 'Isi data contoh?', message: 'Aplikasi akan diisi 90 hari transaksi & customer palsu untuk mencoba grafik.', ok: 'Isi data contoh' })) seedDemo();
  },
  'reset-all': async () => {
    const ok = await ask({
      title: 'Hapus semua data?',
      message: 'Semua customer, transaksi, layanan, dan pengaturan akan dihapus permanen. Ketik HAPUS untuk melanjutkan.',
      ok: 'Hapus semua', typeToConfirm: 'HAPUS',
    });
    if (!ok) return;
    db = defaultDB(); save(); closeModal();
    Object.assign(kasir, KASIR_RESET);
    toast('Semua data dihapus.'); render();
  },

  // ---------- booking
  'bk-filter': (b) => { bk.filter = b.dataset.f; renderBookingList(); },
  'bk-refresh': async () => {
    if (bk.dirty) await saveBarbers();
    if (bk.shopDirty) await saveShop();
    await loadBookingState(true);
    if (bk.status === 'ok') toast('Data booking diperbarui.');
  },
  'bk-wa': (b) => { // link WA tetap terbuka; status ikut jadi "Dikonfirmasi"
    const x = bk.bookings.find((y) => y.id === b.dataset.id);
    if (x && x.status === 'baru') setBookingStatus(x.id, 'konfirmasi', true);
  },
  'bk-kasir': (b) => processBookingInKasir(b.dataset.id),
  'bk-cancel': async (b) => {
    const x = bk.bookings.find((y) => y.id === b.dataset.id);
    if (!x) return;
    if (await ask({ title: `Batalkan booking ${x.code}?`, message: `${x.name} · ${x.barberName}`, ok: 'Batalkan booking', cancel: 'Kembali' })) setBookingStatus(x.id, 'batal');
  },
  'bk-reopen': (b) => setBookingStatus(b.dataset.id, 'baru'),
  'bk-del': async (b) => {
    const x = bk.bookings.find((y) => y.id === b.dataset.id);
    if (!x) return;
    if (!(await ask({ title: `Hapus booking ${x.code}?`, message: `${x.name} · ${x.barberName}\nBooking dihapus permanen dari daftar.`, ok: 'Hapus' }))) return;
    try {
      await api('admin/bookings/' + encodeURIComponent(x.id), { method: 'DELETE' });
      bk.bookings = bk.bookings.filter((y) => y.id !== x.id);
      toast('Booking dihapus.');
    } catch (e) { toast(e.message, 'err'); }
    updateBookingBadge(); renderBookingList();
  },
  'bk-detach': () => {
    Object.assign(kasir, { bookingId: '', bookingCode: '', barber: '' });
    if (/^Booking SPS-/.test(kasir.note)) kasir.note = '';
    renderKasir();
  },
  'bf-add': () => {
    bk.barbers.push({ id: uid(), name: 'Barber ' + (bk.barbers.length + 1), price: 35000, desc: '', active: true, photo: '', examples: [] });
    renderBarberEditors();
    saveBarbers();
    const inp = $$('#bk-barbers [data-bf=name]').pop();
    if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true }); inp.select(); }
  },
  'bf-del': async (b) => {
    const x = bk.barbers.find((y) => y.id === b.dataset.id);
    if (!x) return;
    if (!(await ask({ title: `Hapus barber “${x.name}”?`, message: 'Barber tidak tampil lagi di form booking. Booking yang sudah masuk tetap tersimpan.\nTips: matikan “Tampil di form booking” jika barber hanya libur sementara.', ok: 'Hapus' }))) return;
    bk.barbers = bk.barbers.filter((y) => y !== x);
    renderBarberEditors();
    saveBarbers();
  },
  'bf-photo': (b) => pickBarberImage(b.dataset.id, 'photo'),
  'bf-ex-add': (b) => pickBarberImage(b.dataset.id, 'ex'),
  'bf-photo-del': (b) => {
    const x = bk.barbers.find((y) => y.id === b.dataset.id);
    if (!x) return;
    x.photo = '';
    renderBarberEditors(); saveBarbers();
  },
  'bf-ex-del': (b) => {
    const x = bk.barbers.find((y) => y.id === b.dataset.id);
    if (!x || !Array.isArray(x.examples)) return;
    x.examples.splice(+b.dataset.i, 1);
    renderBarberEditors(); saveBarbers();
  },
  'bf-retry': () => saveBarbers(),
};

const forms = {
  'staff-add': async (f, d) => {
    if (!roleInfo().manageUsers) return;
    const email = String(d.get('email') || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Email tidak valid.', 'err');
    if (staffUI.list && staffUI.list.some((u) => u.email === email)) return toast('Email itu sudah terdaftar. Ubah role-nya di tabel.', 'err');
    try { await SpesAuth.saveStaff(email, d.get('role'), d.get('name')); toast('Pengguna ditambahkan: ' + email); f.reset(); }
    catch (e) { return toast('Gagal: ' + e.message, 'err'); }
    loadStaff();
  },
  tx: (f, d) => {
    if (!d.get('dday')) return toast('Pilih tanggal dulu.', 'err');
    const amount = Number(moneyDigits(d.get('amount')));
    if (amount <= 0) return toast('Jumlah harus lebih dari 0.', 'err');
    db.transactions.push({
      id: uid(), type: arus.formType, category: d.get('category'), amount,
      date: new Date(`${d.get('dday')}T${d.get('dtime') || '00:00'}`).toISOString(), payment: d.get('payment'), note: d.get('note').trim(),
    });
    save(); toast((arus.formType === 'out' ? 'Pengeluaran' : 'Pemasukan') + ' tersimpan: ' + rp(amount)); renderArus();
  },
  customer: async (f, d) => {
    const id = d.get('id'), name = d.get('name').trim(), phone = d.get('phone').trim();
    if (!name) return toast('Nama wajib diisi.', 'err');
    const digits = phone.replace(/\D/g, '');
    const dup = digits && db.customers.find((c) => c.id !== id && (c.phone || '').replace(/\D/g, '') === digits);
    if (dup && !(await ask({ title: 'No. HP sudah terdaftar', message: `Nomor ini sudah dipakai oleh “${dup.name}”. Tetap simpan sebagai customer terpisah?`, ok: 'Tetap simpan' }))) return;
    let c;
    if (id) { c = db.customers.find((x) => x.id === id); Object.assign(c, { name, phone, notes: d.get('notes').trim() }); }
    else { c = { id: uid(), name, phone, notes: d.get('notes').trim(), createdAt: new Date().toISOString() }; db.customers.push(c); }
    // member: stempel dihitung sejak pertama jadi member (tanggal tetap disimpan bila dimatikan lalu dinyalakan lagi)
    if (d.get('member')) makeMember(c); else c.member = false;
    save(); closeModal(); toast('Customer tersimpan.');
    if (d.get('from') === 'kasir') { kasir.customerId = c.id; kasir.search = ''; }
    render();
  },
  'custom-item': (f, d) => {
    kasir.cart.push({ serviceId: null, name: d.get('name').trim(), price: num(d.get('price')), qty: 1 });
    closeModal(); renderCart();
  },
  settings: (f, d) => {
    Object.assign(db.settings, { shopName: d.get('shopName').trim(), address: d.get('address').trim(), phone: d.get('phone').trim(), openingBalance: num(d.get('openingBalance')) });
    save(); toast('Profil disimpan.'); render();
    if (SERVER && bk.shop && bk.shop.name !== db.settings.shopName) { bk.shop.name = db.settings.shopName; saveShop(); } // nama di form booking ikut berubah
  },
};

document.addEventListener('click', (e) => {
  const nav = e.target.closest('.nav button, .gear-btn');
  if (nav) return go(nav.dataset.view);
  const a = e.target.closest('[data-action]');
  if (a && actions[a.dataset.action] && !a.disabled) {
    if (TOOL_ACTIONS.has(a.dataset.action) && !canTools()) return toast(/del/.test(a.dataset.action) ? 'Kasir tidak bisa menghapus data. Minta Super Admin atau Developer.' : 'Hanya Super Admin atau Developer yang bisa melakukan ini.', 'err');
    if (a.dataset.action === 'demo' && ONLINE) return toast('Data contoh tidak bisa diisi ke data online, supaya tidak tercampur dengan data asli. Coba di http://localhost/barberspes/demo/ (mode lokal).', 'err');
    actions[a.dataset.action](a, e);
  }
});

document.addEventListener('submit', (e) => {
  const h = forms[e.target.dataset.form];
  if (h) { e.preventDefault(); h(e.target, new FormData(e.target)); }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.classList || !el.classList.contains('money')) return;
  const f = moneyFmt(el.value);
  if (el.value !== f) { el.value = f; el.setSelectionRange(f.length, f.length); }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  switch (el.id) {
    case 'k-disc': kasir.discount = el.value; return updateTotals();
    case 'k-cash': kasir.cash = moneyDigits(el.value); return updateTotals();
    case 'k-note': kasir.note = el.value; return;
    case 'cust-search': kasir.search = el.value; return renderCustResults();
    case 'f-q': arus.q = el.value; return debounce(renderArusKeepFocus);
    case 'c-q': cust.q = el.value; return debounce(renderCustKeepFocus);
  }
  // editor barber & pengaturan booking: simpan otomatis setelah berhenti mengetik
  if (el.dataset.bf && el.type !== 'checkbox') {
    const b = bk.barbers.find((x) => x.id === el.dataset.id);
    if (!b) return;
    b[el.dataset.bf] = el.dataset.bf === 'price' ? Math.max(0, num(el.value)) : el.value;
    if (el.dataset.bf === 'name') { const ph = el.closest('.barber-ed').querySelector('.ph'); if (ph) ph.textContent = initials(el.value); }
    queueSaveBarbers();
  } else if (el.dataset.sf && el.type !== 'checkbox' && bk.shop) {
    bk.shop[el.dataset.sf] = el.value;
    queueSaveShop();
  }
});

/* =========================================================
   DROPDOWN KUSTOM (pengganti <select> bawaan browser yang
   menyorot pilihan dengan warna biru).
   <select> asli tetap ada (tersembunyi) untuk form & event "change",
   jadi kode lain tidak perlu diubah.
   ========================================================= */
const CSel = (() => {
  let open = null; // { sel, btn, menu, items, i }
  const CHEV = '<svg class="csel-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function label(sel) {
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : '';
  }
  function sync(sel) {
    const btn = sel._cselBtn;
    if (btn) btn.querySelector('.csel-tx').textContent = label(sel);
  }

  function enhance(sel) {
    if (sel._cselBtn || sel.multiple) return;
    const wrap = document.createElement('span');
    wrap.className = 'csel';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'csel-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
    btn.innerHTML = `<span class="csel-tx"></span>${CHEV}`;
    sel.parentNode.insertBefore(wrap, sel);
    wrap.append(btn, sel); // tombol dulu: klik pada teks <label> membuka dropdown
    sel.classList.add('csel-native');
    sel.tabIndex = -1;
    sel._cselBtn = btn;
    btn._csel = sel;
    sync(sel);
    sel.addEventListener('change', () => sync(sel));
  }

  function place() {
    if (!open) return;
    const r = open.btn.getBoundingClientRect(), m = open.menu;
    m.style.minWidth = r.width + 'px';
    const h = m.offsetHeight, below = innerHeight - r.bottom, up = below < h + 12 && r.top > below;
    m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px';
    m.style.top = (up ? r.top - h - 6 : r.bottom + 6) + 'px';
    m.classList.toggle('up', up);
  }

  function show(sel) {
    close();
    const btn = sel._cselBtn;
    const menu = document.createElement('div');
    menu.className = 'csel-menu';
    menu.setAttribute('role', 'listbox');
    menu.innerHTML = [...sel.options].map((o, i) =>
      `<button type="button" role="option" class="csel-opt${i === sel.selectedIndex ? ' on' : ''}" data-i="${i}" aria-selected="${i === sel.selectedIndex}" ${o.disabled ? 'disabled' : ''}>
        <span>${esc(o.textContent)}</span>${TICK}</button>`).join('');
    document.body.append(menu);
    open = { sel, btn, menu, items: [...menu.querySelectorAll('.csel-opt')], i: Math.max(0, sel.selectedIndex) };
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('open');
    place();
    focusItem(open.i);
  }

  function focusItem(i) {
    if (!open) return;
    const n = open.items.length;
    open.i = (i + n) % n;
    open.items.forEach((x, k) => x.classList.toggle('hl', k === open.i));
    open.items[open.i].focus({ preventScroll: true });
    open.items[open.i].scrollIntoView({ block: 'nearest' });
  }

  function choose(i) {
    if (!open) return;
    const { sel, btn } = open;
    close();
    btn.focus({ preventScroll: true });
    if (sel.selectedIndex === i) return;
    sel.selectedIndex = i;
    sync(sel);
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function close() {
    if (!open) return;
    open.menu.remove();
    open.btn.setAttribute('aria-expanded', 'false');
    open.btn.classList.remove('open');
    open = null;
  }

  // klik tombol / pilihan / di luar
  document.addEventListener('click', (e) => {
    const opt = e.target.closest('.csel-opt');
    if (opt && open) { e.stopPropagation(); return choose(+opt.dataset.i); }
    const btn = e.target.closest('.csel-btn');
    if (btn) { e.stopPropagation(); return open && open.btn === btn ? close() : show(btn._csel); }
    if (open && !e.target.closest('.csel-menu')) close();
  }, true);

  // keyboard
  document.addEventListener('keydown', (e) => {
    const btn = e.target.closest && e.target.closest('.csel-btn');
    if (!open) {
      if (btn && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(btn._csel); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); const b = open.btn; close(); b.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(open.i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(open.i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
    else if (e.key === 'End') { e.preventDefault(); focusItem(open.items.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(open.i); }
    else if (e.key === 'Tab') close();
  }, true);

  addEventListener('resize', close);
  document.addEventListener('scroll', (e) => { if (open && !open.menu.contains(e.target)) close(); }, true);

  // semua <select> yang muncul (setiap halaman digambar ulang) otomatis diganti
  const scan = (root) => root.querySelectorAll && root.querySelectorAll('select:not(.csel-native)').forEach(enhance);
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.tagName === 'SELECT') enhance(n); else scan(n); }
    if (open && !document.body.contains(open.btn)) close();
  }).observe(document.body, { childList: true, subtree: true });
  scan(document);

  return { sync, close };
})();

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'dt-date') { syncDtField(); return; }
  if (el.id === 'f-range') { arus.range = el.value; renderArus(); }
  else if (el.id === 'f-type') { arus.type = el.value; renderArus(); }
  else if (el.id === 'c-sort') { cust.sort = el.value; renderCustomers(); }
  else if (el.id === 'import-file' && el.files[0]) { importJSON(el.files[0]); el.value = ''; }
  else if (el.id === 'bf-file') { if (el.files.length) uploadBarberImages(el.files); else bk.upload = null; el.value = ''; }
  else if (el.dataset.bf) {
    const b = bk.barbers.find((x) => x.id === el.dataset.id);
    if (!b) return;
    if (el.dataset.bf === 'active') {
      b.active = el.checked;
      el.closest('.barber-ed').classList.toggle('off', !el.checked);
      saveBarbers();
      toast(el.checked ? `${b.name} tampil di form booking.` : `${b.name} disembunyikan dari form booking.`);
    } else if (el.dataset.bf === 'name' && !el.value.trim()) { b.name = 'Barber'; el.value = b.name; queueSaveBarbers(0); }
    else if (el.dataset.bf === 'price') el.value = Math.max(0, num(el.value));
  } else if ((el.dataset.sf === 'limitDevice' || el.dataset.sf === 'limitPhone') && bk.shop) {
    bk.shop[el.dataset.sf] = el.checked;
    saveShop();
    const what = el.dataset.sf === 'limitDevice' ? 'Batas 10 booking per perangkat' : 'Batas 3 booking per nomor WA';
    toast(`${what} ${el.checked ? 'dinyalakan' : 'dimatikan'}.`);
    const sm = el.closest('label').querySelector('small');
    if (sm) sm.textContent = el.checked ? 'Aktif' : (el.dataset.sf === 'limitDevice' ? 'MATI — perangkat bisa booking tanpa batas' : 'MATI — satu nomor bisa booking tanpa batas');
  } else if (el.dataset.bo) {
    setBarberOnline(el);
  } else if (el.dataset.sf === 'open' && bk.shop) {
    bk.shop.open = el.checked;
    saveShop();
    toast(el.checked ? 'Booking online dibuka.' : 'Booking online ditutup.');
  }
  else if (el.dataset.svc) {
    const s = db.services.find((x) => x.id === el.dataset.svc), f = el.dataset.f;
    if (!s) return;
    if (f === 'name' && !el.value.trim()) { el.value = s.name; return toast('Nama layanan tidak boleh kosong.', 'err'); }
    s[f] = f === 'active' ? el.checked : f === 'price' ? Math.max(0, num(el.value)) : el.value.trim();
    if (f === 'price') el.value = s[f];
    save(); toast('Layanan diperbarui.');
    // pindah kategori: kelompokkan ulang, buka kategori tujuan
    if (f === 'category') { svcOpen.add(s.category || 'Lainnya'); renderSettings(); }
  }
});

// cegah angka berubah tanpa sengaja saat menggulir mouse di atas kolom angka yang sedang aktif
document.addEventListener('wheel', (e) => {
  if (e.target === document.activeElement && e.target.type === 'number') e.target.blur();
}, { passive: true });

// tombol Enter di kolom pencarian customer kasir: pilih hasil pertama
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'cust-search') {
    const first = $('#cust-results .cust-opt');
    if (first) { e.preventDefault(); first.click(); }
  }
});

let _deb;
function debounce(fn) { clearTimeout(_deb); _deb = setTimeout(fn, 200); }
function keepFocus(id, fn) { const pos = $('#' + id)?.selectionStart; fn(); const el = $('#' + id); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }
const renderArusKeepFocus = () => keepFocus('f-q', renderArus);
const renderCustKeepFocus = () => keepFocus('c-q', renderCustomers);

$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modal').classList.contains('open')) closeModal(); });
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-notif-sound]')) { SpesNotify.setSound(e.target.checked); if (e.target.checked) SpesNotify.ting(); }
});
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-staff-role]');
  if (!sel || !roleInfo().manageUsers) return;
  const u = (staffUI.list || []).find((x) => x.email === sel.dataset.staffRole);
  if (!u) return;
  try { await SpesAuth.saveStaff(u.email, sel.value, u.name); toast(`Role ${u.email} → ${SpesAuth.ROLES[sel.value].label}`); }
  catch (err) { toast('Gagal: ' + err.message, 'err'); }
  loadStaff();
});
window.addEventListener('hashchange', () => go(location.hash.slice(1)));
window.addEventListener('storage', (e) => { if (e.key === KEY && !ONLINE) { db = load(); render(); } }); // sinkron antar-tab (mode online: lewat realtime)

window.addEventListener('resize', syncBannerH);
window.addEventListener('pagehide', flushBookingSaves);
/* ---------- mulai: cek login dulu, baru tampilkan aplikasi ---------- */
async function boot() {
  const me = await SpesAuth.current();
  if (me.status !== 'ok') {
    const p = new URLSearchParams();
    if (me.status !== 'anon') p.set('auth', me.status);
    if (me.email) p.set('email', me.email);
    if (me.message) p.set('msg', me.message);
    location.replace('index.html' + (p.toString() ? '?' + p : ''));
    return;
  }
  ME = me;
  if (ONLINE) await startSync();
  $$('.nav button, .gear-btn').forEach((b) => { b.hidden = !canView(b.dataset.view); });
  renderUserChip();
  document.body.classList.remove('auth-wait');
  $('#auth-gate')?.remove();
  startApp();
}

/* ---------- data kasir online (js/kasir-sync.js) ---------- */
let pendingRender = false;
const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('main, .modal'); };
// perubahan dari perangkat lain: tampilkan ulang (tunggu bila sedang mengetik)
function remoteRender() {
  if (!syncReady) return;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* abaikan */ }
  if (typing()) { pendingRender = true; return; }
  render();
}
document.addEventListener('focusout', () => { if (pendingRender) setTimeout(() => { if (pendingRender && !typing()) { pendingRender = false; render(); } }, 150); });

async function startSync() {
  const gate = $('#auth-gate p');
  if (gate) gate.textContent = 'Memuat data kasir…';
  const fresh = await SpesSync.start({
    role: ME.role,
    getDb: () => db,
    setDb: (d) => { const def = defaultDB(); db = { ...def, ...d, settings: { ...def.settings, ...(d.settings || {}) } }; },
    onRemote: remoteRender,
    onDenied: () => toast('Sebagian perubahan ditolak server karena hak akses akun ini. Data dikembalikan.', 'err'),
    onStatus: (s) => { Object.assign(sync, s); if (syncReady) renderBanner(); },
  });
  if (fresh) {
    const def = defaultDB();
    db = { ...def, ...fresh, settings: { ...def.settings, ...(fresh.settings || {}) } };
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* abaikan */ }
  }
  syncReady = true;
}

function startApp() {
renderToday();
setInterval(renderToday, 30000);
go(location.hash.slice(1) || roleInfo().views[0]);
// booking baru langsung terdeteksi (Supabase Realtime) + daftar perangkat push
if (SUPA && canView('booking')) SpesNotify.init(() => loadBookingState(false));
if (SERVER) {
  // cek booking baru tiap 20 detik (badge merah-putih di menu Booking + notifikasi)
  loadBookingState(true);
  setInterval(() => { if (!document.hidden) loadBookingState(false); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadBookingState(false); });
}
if (bootMsg) ask({ title: 'Perhatian', message: bootMsg, ok: 'Mengerti', cancel: null });
}
boot();
