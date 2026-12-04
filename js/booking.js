'use strict';
/* =========================================================
   Barber Spes — form booking untuk customer
   Data lewat Supabase (js/booking-api.js) bila login sudah diaktifkan,
   atau lewat api.php di XAMPP bila belum.
   ========================================================= */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rp = (n) => 'Rp ' + Math.round(Math.abs(+n || 0)).toLocaleString('id-ID');
  /* ikon Lucide: check & badge-check (centang biru terverifikasi) */
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const VERIFIED = '<svg class="bc-verified" viewBox="0 0 24 24" role="img" aria-label="Terverifikasi"><path class="vb" d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76"/><path class="vc" d="m16 9-5.5 5.5L8 12"/></svg>';
  const ME_KEY = 'spes_booking_me'; // nama & nomor terakhir, supaya customer tidak mengetik ulang

  const isOn = (b) => b.online !== false; // sakelar "booking online" per barber
  const app = $('#bk-app');
  const state = { info: null, step: 1, barberId: null, date: '', time: null, sending: false, done: null, name: '', phone: '', errField: '' };

  /* ---------- jadwal (1 customer = 1 slot per barber; slot 45 menit, jam "HH:MM") ---------- */
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const pad = (n) => String(n).padStart(2, '0');
  const tl = (t) => String(t || '').replace(':', '.');                       // "09:45" -> "09.45"
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  const addMin = (t, n) => { const m = toMin(t) + n; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
  const step = () => (state.info && state.info.slots.step) || 45;
  const range = (t, end) => `${tl(t)}–${tl(end || addMin(t, step()))}`;
  const ymd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  function dayLabel(s, short) {
    const sl = state.info && state.info.slots;
    const d = ymd(s), idx = sl ? sl.days.indexOf(s) : -1;
    const rel = idx === 0 ? 'Hari ini' : idx === 1 ? 'Besok' : '';
    if (short) return { top: rel || HARI[d.getUTCDay()].slice(0, 3), bottom: `${d.getUTCDate()} ${BLN[d.getUTCMonth()]}` };
    return `${rel ? rel + ', ' : HARI[d.getUTCDay()] + ', '}${d.getUTCDate()} ${BLN[d.getUTCMonth()]}`;
  }
  const slotText = (date, time, end) => `${dayLabel(date)} · ${range(time, end)}`;
  function slotFree(barberId, date, time) {
    const sl = state.info.slots;
    if (date === sl.today && time <= sl.now) return false; // sudah lewat / sedang berjalan
    return !sl.taken.some((t) => t[0] === barberId && t[1] === date && t[2] === time);
  }
  const freeCount = (barberId, date) => state.info.slots.times.filter((t) => slotFree(barberId, date, t)).length;

  $('#bk-year').textContent = new Date().getFullYear();

  // nomor WA -> format internasional untuk wa.me (0812… / 812… -> 62812…)
  function waNumber(p) {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d.length >= 9 ? d : '';
  }
  const initials = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join('').toUpperCase() || '?';

  function readMe() { try { return JSON.parse(localStorage.getItem(ME_KEY)) || {}; } catch (e) { return {}; } }
  function saveMe(me) { try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch (e) { /* mode privat: abaikan */ } }

  // html: teks yang sudah aman (dibuat di file ini, data dari luar selalu lewat esc)
  function message(title, html, extra = '') {
    app.innerHTML = `<div class="bk-card bk-msg"><h2>${esc(title)}</h2><p>${html}</p>${extra}</div>`;
  }
  const scrollToApp = () => app.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /* ---------- ambil info toko & barber ---------- */
  // { ok, status, data } — sama untuk Supabase maupun api.php
  const SUPA = !!(window.SpesBooking && SpesBooking.enabled);
  async function request(route, method = 'GET', json) {
    if (SUPA) {
      try { return { ok: true, status: 200, data: await SpesBooking.call(route, { method, json }) }; }
      catch (e) { if (e.status === 0) throw e; return { ok: false, status: e.status, data: { error: e.message } }; }
    }
    const r = await fetch('api.php?r=' + route, json === undefined ? { cache: 'no-store' }
      : { method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  }

  async function fetchInfo() {
    const r = await request('public/info');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const info = r.data || {};
    info.shop = info.shop || {};
    info.barbers = Array.isArray(info.barbers) ? info.barbers : [];
    const sl = info.slots || {};
    info.slots = {
      // server lama (api.php) mengirim jam bulat: open/close/nowHour -> diubah ke slot "HH:00"
      step: +sl.step || (Array.isArray(sl.times) ? 45 : 60),
      times: Array.isArray(sl.times) ? sl.times
        : Array.from({ length: Math.max(0, (+sl.close || 21) - (+sl.open || 9)) }, (_, i) => pad((+sl.open || 9) + i) + ':00'),
      today: sl.today || '', now: sl.now || (sl.nowHour != null ? pad(+sl.nowHour) + ':59' : '00:00'),
      days: Array.isArray(sl.days) ? sl.days : [], taken: Array.isArray(sl.taken) ? sl.taken : [],
    };
    state.info = info;
    if (!info.slots.days.includes(state.date)) state.date = info.slots.days[0] || '';
    const name = info.shop.name || 'Barber Spes';
    document.title = 'Booking — ' + name;
    $('#bk-shop').textContent = name;
    const note = $('#bk-note');
    note.textContent = info.shop.note || '';
    note.hidden = !info.shop.note;
    // barber yang booking online-nya dimatikan tetap tampil (abu-abu), tapi tidak bisa dipilih
    const avail = info.barbers.filter(isOn);
    if (!avail.some((b) => b.id === state.barberId)) state.barberId = null;
    if (avail.length === 1) state.barberId = avail[0].id; // hanya satu barber tersedia: langsung terpilih
  }

  async function start() {
    app.innerHTML = '<div class="bk-card"><p class="muted">Memuat…</p></div>';
    try { await fetchInfo(); }
    catch (e) {
      message('Tidak bisa terhubung', 'Server booking sedang tidak aktif atau koneksi terputus. Coba lagi sebentar lagi ya.',
        '<button class="btn primary" type="button" data-act="retry">Coba lagi</button>');
      return;
    }
    render();
  }

  /* ---------- tampilan ---------- */
  // Langkah 1: data + barber -> tombol "Lanjut". Langkah 2: jadwal -> tombol "Kirim Booking".
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
  const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const currentBarber = () => state.info.barbers.find((x) => x.id === state.barberId);
  const stepper = (n) => `<ol class="bk-stepper" aria-label="Langkah ${n} dari 2">
      <li class="${n === 1 ? 'on' : 'done'}"><span>${n > 1 ? CHECK : '1'}</span>Data &amp; barber</li>
      <li class="${n === 2 ? 'on' : ''}"><span>2</span>Jadwal</li>
    </ol>`;

  function render() {
    if (state.done) return renderDone();
    const { shop, barbers } = state.info;
    const wa = waNumber(shop.phone);
    if (shop.open === false) {
      return message('Booking online sedang ditutup',
        'Maaf, saat ini kami belum menerima booking online. ' + (wa ? 'Silakan hubungi kami lewat WhatsApp.' : 'Silakan datang langsung ke barbershop ya.'),
        wa ? `<a class="btn primary" href="https://wa.me/${wa}" target="_blank" rel="noopener">Chat WhatsApp</a>` : '');
    }
    if (!barbers.length) return message('Belum ada barber', 'Daftar barber sedang disiapkan. Coba lagi nanti ya.');
    if (state.step === 2 && currentBarber()) return renderSchedule();
    state.step = 1;

    app.innerHTML = `
      <form class="bk-card" id="bk-form" novalidate>
        ${stepper(1)}
        <div class="bk-step"><span class="num">1</span><h2>Data kamu</h2></div>
        <div class="bk-fields">
          <label>Nama<input id="f-name" autocomplete="name" autocapitalize="words" maxlength="60" placeholder="Nama kamu" value="${esc(state.name)}"></label>
          <label>Nomor WhatsApp<input id="f-phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="08xx xxxx xxxx" value="${esc(state.phone)}"></label>
        </div>
        <div class="bk-step"><span class="num">2</span><h2>Mau dipotong siapa?</h2></div>
        <div class="barber-grid" role="radiogroup" aria-label="Pilih barber">${barbers.map(barberCard).join('')}</div>
        <div class="bk-submit">
          <p class="bk-err" id="bk-err" role="alert" hidden></p>
          <div class="bk-sum" id="bk-sum"></div>
          <button class="btn primary big bk-next" type="submit" id="bk-next">Lanjut pilih jadwal ${ARROW}</button>
        </div>
      </form>`;
    updateSel();
  }

  // kata terakhir + centang biru dibungkus supaya tidak terpisah baris
  function nameWithBadge(name) {
    const s = String(name || '').trim(), i = s.lastIndexOf(' ');
    return i < 0 ? `<span class="nw">${esc(s)}${VERIFIED}</span>` : `${esc(s.slice(0, i))} <span class="nw">${esc(s.slice(i + 1))}${VERIFIED}</span>`;
  }

  // 081234567890 -> 0812-3456-7890 (hanya tampilan)
  function fmtPhone(p) {
    const raw = String(p || '').trim();
    let d = raw.replace(/\D/g, '');
    if (d.startsWith('62')) d = '0' + d.slice(2);
    else if (d.startsWith('8')) d = '0' + d;
    if (!/^0\d{8,13}$/.test(d)) return raw;
    return [d.slice(0, 4), d.slice(4, 8), d.slice(8)].filter(Boolean).join('-');
  }

  function barberCard(b) {
    const ex = Array.isArray(b.examples) ? b.examples : [];
    const off = !isOn(b);
    return `<div class="barber-card${off ? ' off' : ''}" role="radio" aria-checked="false" ${off ? 'aria-disabled="true" tabindex="-1"' : 'tabindex="0"'} data-id="${esc(b.id)}">
      <div class="bc-photo">${b.photo ? `<img src="${esc(b.photo)}" alt="Foto ${esc(b.name)}" loading="lazy">` : `<span class="ph" aria-hidden="true">${esc(initials(b.name))}</span>`}<span class="bc-check">${CHECK}</span></div>
      <div class="bc-body"><b class="bc-name">${nameWithBadge(b.name)}</b>${b.desc ? `<span class="bc-desc">${esc(b.desc)}</span>` : ''}${off ? '<span class="bc-off-note">Sedang tidak menerima booking online</span>' : ''}<span class="bc-price">${rp(b.price)}</span></div>
      ${ex.length ? `<div class="bc-ex-label">Contoh potongan</div>
      <div class="bc-ex">${ex.map((u, i) => `<button type="button" class="bc-thumb" data-i="${i}" aria-label="Lihat contoh potongan ${i + 1} dari ${esc(b.name)}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>`;
  }

  // langkah 1: tandai barber terpilih + ringkasan (tanpa menggambar ulang form, isian tidak hilang)
  function updateSel() {
    const b = currentBarber();
    app.querySelectorAll('.barber-card').forEach((c) => {
      const on = c.dataset.id === state.barberId;
      c.classList.toggle('on', on);
      c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const sum = $('#bk-sum');
    if (sum) sum.innerHTML = b ? `<span>Barber: <strong>${esc(b.name)}</strong></span><b>${rp(b.price)}</b>` : '<span>Belum pilih barber</span><b>—</b>';
  }

  /* ---------- langkah 2: jadwal ---------- */
  function renderSchedule() {
    const b = currentBarber();
    app.innerHTML = `
      <form class="bk-card bk-sched" id="bk-form" novalidate>
        ${stepper(2)}
        <div class="bk-who">
          <div class="bk-who-ph">${b.photo ? `<img src="${esc(b.photo)}" alt="">` : `<span>${esc(initials(b.name))}</span>`}</div>
          <div class="bk-who-tx"><b>${esc(b.name)}${VERIFIED}</b><span>${esc(state.name)} · ${rp(b.price)}</span></div>
          <button type="button" class="bk-back" data-act="back">${BACK}Ubah</button>
        </div>
        <div class="bk-step"><span class="num">3</span><h2>Pilih jadwal</h2></div>
        <div class="bk-month" id="bk-month"></div>
        <div class="bk-days" id="bk-days" role="group" aria-label="Pilih tanggal"></div>
        <div id="bk-hours" class="bk-hours-wrap"></div>
        <div class="bk-submit">
          <p class="bk-err" id="bk-err" role="alert" hidden></p>
          <div class="bk-pick" id="bk-pick"></div>
          <button class="btn primary big" type="submit" id="bk-send">Kirim Booking</button>
        </div>
      </form>`;
    updateSched();
  }

  function updateSched() {
    const b = currentBarber(), sl = state.info.slots;
    if (!b || !$('#bk-days')) return;
    if (state.time !== null && !slotFree(b.id, state.date, state.time)) state.time = null;
    // hari terpilih sudah penuh (mis. sudah malam): pindah ke hari pertama yang masih ada slot
    if (!freeCount(b.id, state.date)) state.date = sl.days.find((d) => freeCount(b.id, d)) || state.date;

    const sel = ymd(state.date);
    $('#bk-month').textContent = `${BULAN[sel.getUTCMonth()]} ${sel.getUTCFullYear()}`;
    $('#bk-days').innerHTML = sl.days.map((d, i) => {
      const x = ymd(d), n = freeCount(b.id, d), on = d === state.date;
      return `<button type="button" class="bk-day${on ? ' on' : ''}${i === 0 ? ' is-today' : ''}" data-day="${esc(d)}" ${n ? '' : 'disabled'} aria-pressed="${on}"
        aria-label="${esc(dayLabel(d))}${n ? `, ${n} jam kosong` : ', penuh'}">
        <span>${HARI[x.getUTCDay()].slice(0, 3)}</span><b>${x.getUTCDate()}</b><i></i></button>`;
    }).join('');

    let hours = '';
    for (const t of sl.times) {
      const ok = slotFree(b.id, state.date, t), on = ok && t === state.time;
      hours += `<button type="button" class="bk-hour${on ? ' on' : ''}" data-time="${t}" ${ok ? '' : 'disabled'} aria-pressed="${on}">${tl(t)}</button>`;
    }
    $('#bk-hours').innerHTML = `<div class="bk-hours" role="group" aria-label="Pilih jam">${hours}</div>
      <p class="bk-slot-hint">1 sesi = 1 jam. Jam yang pudar sudah dibooking atau sudah lewat.</p>`;

    $('#bk-pick').innerHTML = state.time !== null
      ? `<div><small>Jadwal kamu</small><b>${esc(dayLabel(state.date))}</b><span>${range(state.time)} · ${esc(b.name)}</span></div><strong>${rp(b.price)}</strong>`
      : `<div><small>Jadwal kamu</small><b class="muted">Belum pilih jam</b><span>Ketuk salah satu jam di atas</span></div><strong>${rp(b.price)}</strong>`;
    $('#bk-pick').classList.toggle('ready', state.time !== null);
  }

  function select(id) {
    const b = state.info.barbers.find((x) => x.id === id);
    if (b && !isOn(b)) { setErr(`${b.name} sedang tidak menerima booking online. Silakan pilih barber lain ya.`, 'barber'); return; }
    state.barberId = id;
    updateSel();
    if (state.errField === 'barber') setErr('');
  }

  function setErr(msg, field = '') {
    const el = $('#bk-err');
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
    state.errField = msg ? field : '';
  }

  function setSending(on) {
    state.sending = on;
    const b = $('#bk-send');
    if (b) { b.disabled = on; b.textContent = on ? 'Mengirim…' : 'Kirim Booking'; }
  }

  /* ---------- langkah 1 -> 2 ---------- */
  function next() {
    const nameEl = $('#f-name'), phoneEl = $('#f-phone');
    const name = nameEl.value.trim().replace(/\s+/g, ' ');
    const phone = phoneEl.value.trim();
    const digits = phone.replace(/\D/g, '');
    state.name = name; state.phone = phone;
    nameEl.classList.remove('invalid'); phoneEl.classList.remove('invalid');

    let bad = null;
    if (name.length < 2) { bad = nameEl; setErr('Isi nama kamu dulu ya (minimal 2 huruf).', 'name'); }
    else if (digits.length < 9 || digits.length > 15) { bad = phoneEl; setErr('Nomor WhatsApp belum benar. Contoh: 0812 3456 7890', 'phone'); }
    else if (!state.barberId) { bad = $('.barber-grid'); setErr('Pilih barber dulu ya.', 'barber'); }
    if (bad) {
      if (bad.tagName === 'INPUT') { bad.classList.add('invalid'); bad.focus({ preventScroll: true }); }
      bad.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    state.step = 2;
    render();
    scrollToApp();
  }

  /* ---------- kirim ---------- */
  async function submit() {
    if (state.sending) return;
    if (state.step !== 2) return next();
    const { name, phone } = state;
    if (state.time === null) {
      setErr('Pilih jam dulu ya.', 'slot');
      $('#bk-hours').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setErr('');
    setSending(true);
    let res, data = {};
    try {
      res = await request('public/bookings', 'POST', { name, phone, barberId: state.barberId, date: state.date, time: state.time, hour: toMin(state.time) / 60 });
      data = res.data || {};
    } catch (e) {
      setSending(false);
      return setErr('Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.');
    }
    setSending(false);

    if (!res.ok) {
      const msg = data.error || 'Booking gagal dikirim. Coba lagi ya.';
      // jam baru saja diambil orang lain / sudah lewat: ambil jadwal terbaru
      if (res.status === 409) {
        try { await fetchInfo(); } catch (e) { /* tetap tampilkan pesan */ }
        state.time = null;
        render();
        setErr(msg, 'slot');
        $('#bk-hours').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      // booking baru saja ditutup / barber dinonaktifkan / data ditolak: kembali ke langkah 1
      if (res.status === 403 || res.status === 400) {
        try { await fetchInfo(); } catch (e) { /* tetap tampilkan pesan */ }
        state.step = 1;
        render();
        setErr(res.status === 400 && /barber/i.test(msg) ? 'Barber yang kamu pilih sudah tidak tersedia. Silakan pilih barber lain.' : msg, 'barber');
        return;
      }
      return setErr(msg);
    }

    saveMe({ name, phone });
    state.done = data.booking || { code: '—', name, phone, barberName: '', price: 0 };
    renderDone();
    scrollToApp();
  }

  function renderDone() {
    const d = state.done, shop = state.info.shop, wa = waNumber(shop.phone);
    if (!d.time && d.hour != null) d.time = pad(+d.hour) + ':00'; // balasan server lama (api.php)
    const hasSlot = d.date && d.time;
    const jadwal = hasSlot ? slotText(d.date, d.time, d.end) : '';
    const b = state.info.barbers.find((x) => x.id === state.barberId) || {};
    const text = `Halo ${shop.name || 'Barber Spes'}, saya ${d.name} sudah booking online.\nBarber: ${d.barberName}${jadwal ? '\nJadwal: ' + jadwal : ''}\nTerima kasih!`;
    const CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M10 16h4"/><path d="M12 14v4"/></svg>';
    const CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>';
    app.innerHTML = `
      <div class="bk-card bk-done">
        <div class="done-head">
          <div class="done-ic">${CHECK}</div>
          <h2>Booking terkirim!</h2>
          <p>Sampai ketemu di barbershop, <b>${esc(d.name)}</b>.</p>
        </div>

        <div class="ticket">
          <div class="tk-barber">
            <div class="tk-ph">${b.photo ? `<img src="${esc(b.photo)}" alt="">` : `<span>${esc(initials(d.barberName))}</span>`}</div>
            <div class="tk-bn"><small>Barber</small><b>${esc(d.barberName)}${VERIFIED}</b><span class="tk-price">${rp(d.price)}</span></div>
          </div>
          ${hasSlot ? `<div class="tk-cut" aria-hidden="true"></div>
          <div class="tk-when">
            <div><small>Tanggal</small><b>${esc(dayLabel(d.date))}</b></div>
            <div><small>Jam</small><b>${range(d.time, d.end).replace('–', ' – ')}</b></div>
          </div>` : ''}
          <div class="tk-cut" aria-hidden="true"></div>
          <div class="tk-who">
            <div><small>Nama</small><b>${esc(d.name)}</b></div>
            <div><small>WhatsApp</small><b>${esc(fmtPhone(d.phone))}</b></div>
          </div>
        </div>

        <p class="done-note">Datang 5–10 menit lebih awal ya. Kami akan mengonfirmasi booking kamu lewat WhatsApp.</p>
        <div class="done-acts">
          ${hasSlot ? `<button class="btn primary big" type="button" data-act="ics">${CAL}Simpan ke Kalender</button>` : ''}
          ${wa ? `<a class="btn big" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${CHAT}Chat via WhatsApp</a>` : ''}
          <button class="btn ghost big" type="button" data-act="again">Booking lagi</button>
        </div>
      </div>`;
  }

  // file .ics: buka di HP -> langsung masuk Kalender (dengan pengingat 1 jam sebelumnya)
  function saveCalendar() {
    const d = state.done;
    if (!d || !d.date || !d.time) return;
    const shop = (state.info.shop && state.info.shop.name) || 'Barber Spes';
    const t = (s) => String(s).replace(/[\,;]/g, '\$&').replace(/\n/g, '\n');
    const day = String(d.date).replace(/-/g, ''), start = d.time.replace(':', ''), end = (d.end || addMin(d.time, step())).replace(':', '');
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barber Spes//Booking//ID', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT', `UID:${day}${start}-${Date.now()}@barberspes`, `DTSTAMP:${now}`,
      `DTSTART:${day}T${start}00`, `DTEND:${day}T${end}00`,
      `SUMMARY:${t('Potong rambut di ' + shop)}`, `DESCRIPTION:${t('Barber: ' + d.barberName + '\nNama: ' + d.name)}`, `LOCATION:${t(shop)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${t('1 jam lagi potong rambut di ' + shop)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'booking-barber-spes.ics' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---------- event form ---------- */
  app.addEventListener('click', (e) => {
    const thumb = e.target.closest('.bc-thumb');
    if (thumb) return openLb(thumb.closest('.barber-card').dataset.id, +thumb.dataset.i);
    const card = e.target.closest('.barber-card');
    if (card) return select(card.dataset.id);
    const day = e.target.closest('.bk-day');
    if (day && !day.disabled) {
      if (day.dataset.day !== state.date) { state.date = day.dataset.day; state.time = null; }
      return updateSched();
    }
    const hr = e.target.closest('.bk-hour');
    if (hr && !hr.disabled) {
      state.time = hr.dataset.time;
      updateSched();
      if (state.errField === 'slot') setErr('');
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'retry') start();
    else if (act.dataset.act === 'again') { state.done = null; state.step = 1; state.barberId = null; state.time = null; start().then(scrollToApp); }
    else if (act.dataset.act === 'back') { state.step = 1; render(); scrollToApp(); }
    else if (act.dataset.act === 'ics') saveCalendar();
  });

  // keyboard: Enter/Spasi memilih barber, panah pindah pilihan
  app.addEventListener('keydown', (e) => {
    const card = e.target.classList && e.target.classList.contains('barber-card') ? e.target : null;
    if (!card) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(card.dataset.id); }
    else if (/^Arrow(Right|Down|Left|Up)$/.test(e.key)) {
      const cards = [...app.querySelectorAll('.barber-card:not(.off)')];
      if (!cards.includes(card)) return;
      const next = cards[(cards.indexOf(card) + (/Right|Down/.test(e.key) ? 1 : -1) + cards.length) % cards.length];
      e.preventDefault(); next.focus(); select(next.dataset.id);
    }
  });

  app.addEventListener('input', (e) => {
    if (e.target.classList.contains('invalid')) {
      e.target.classList.remove('invalid');
      if (state.errField === 'name' || state.errField === 'phone') setErr('');
    }
  });

  app.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  // nomor WA dirapikan saat kolom ditinggalkan (0812-3456-7890)
  app.addEventListener('focusout', (e) => {
    if (e.target.id !== 'f-phone') return;
    const f = fmtPhone(e.target.value);
    if (f !== e.target.value) e.target.value = f;
  });

  // gambar gagal dimuat (mis. file sudah dihapus): foto -> inisial, contoh -> disembunyikan
  app.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const thumb = img.closest('.bc-thumb');
    if (thumb) {
      thumb.hidden = true;
      const box = thumb.parentElement;
      if (![...box.children].some((x) => !x.hidden)) { box.hidden = true; if (box.previousElementSibling) box.previousElementSibling.hidden = true; }
      return;
    }
    const photo = img.closest('.bc-photo');
    if (photo) {
      const name = img.closest('.barber-card').querySelector('.bc-name').textContent;
      img.outerHTML = `<span class="ph" aria-hidden="true">${esc(initials(name))}</span>`;
    }
  }, true);

  /* ---------- lightbox contoh potongan (geser kiri/kanan di HP) ---------- */
  const lbEl = $('#lightbox'), lbImg = $('#lb-img'), lbCap = $('#lb-cap');
  const lb = { list: [], i: 0, name: '', back: null, x: 0, y: 0, swiped: false };

  function openLb(id, i) {
    const b = state.info.barbers.find((x) => x.id === id);
    if (!b || !b.examples || !b.examples.length) return;
    Object.assign(lb, { list: b.examples, i: Math.min(Math.max(0, i || 0), b.examples.length - 1), name: b.name, back: document.activeElement });
    lbEl.hidden = false;
    lbEl.toggleAttribute('data-single', lb.list.length < 2);
    document.body.classList.add('locked');
    showLb();
    $('.lb-x').focus({ preventScroll: true });
  }
  function showLb() {
    lbImg.src = lb.list[lb.i];
    lbImg.alt = 'Contoh potongan oleh ' + lb.name;
    lbCap.textContent = `${lb.name} · contoh ${lb.i + 1} dari ${lb.list.length}`;
    lbImg.style.animation = 'none'; void lbImg.offsetWidth; lbImg.style.animation = ''; // ulangi animasi muncul
  }
  function stepLb(d) {
    if (lb.list.length < 2) return;
    lb.i = (lb.i + d + lb.list.length) % lb.list.length;
    showLb();
  }
  function closeLb() {
    if (lbEl.hidden) return;
    lbEl.hidden = true;
    document.body.classList.remove('locked');
    lbImg.removeAttribute('src');
    if (lb.back && lb.back.focus) lb.back.focus({ preventScroll: true });
  }

  lbEl.addEventListener('click', (e) => {
    if (lb.swiped) { lb.swiped = false; return; } // klik sisa dari gerakan geser
    const b = e.target.closest('[data-lb]');
    if (b) {
      if (b.dataset.lb === 'close') closeLb(); else stepLb(b.dataset.lb === 'next' ? 1 : -1);
      return;
    }
    if (e.target === lbEl || e.target.tagName === 'FIGURE') closeLb();
  });
  lbEl.addEventListener('pointerdown', (e) => { lb.x = e.clientX; lb.y = e.clientY; lb.swiped = false; });
  lbEl.addEventListener('pointerup', (e) => {
    const dx = e.clientX - lb.x, dy = e.clientY - lb.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      lb.swiped = true;
      stepLb(dx < 0 ? 1 : -1);
      setTimeout(() => (lb.swiped = false), 400);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (lbEl.hidden) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowRight') stepLb(1);
    else if (e.key === 'ArrowLeft') stepLb(-1);
    else if (e.key === 'Tab') { // fokus tetap di dalam lightbox
      const f = [...lbEl.querySelectorAll('button')].filter((x) => getComputedStyle(x).display !== 'none');
      e.preventDefault();
      f[(f.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  /* ---------- mulai ---------- */
  if (!SUPA && !/^https?:$/.test(location.protocol)) {
    message('Buka lewat XAMPP', 'Halaman booking membutuhkan server. Nyalakan <b>Apache</b> di XAMPP Control Panel, lalu buka <b>http://localhost/barberspes/booking.html</b>.');
    return;
  }
  const me = readMe();
  state.name = me.name || '';
  state.phone = me.phone || '';
  start();
})();
