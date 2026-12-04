'use strict';
/* Halaman login Barber Spes (index.html) — hanya tombol Google (js/auth.js) */
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const btn = $('#g-login'), label = btn.querySelector('span'), msg = $('#lg-msg'), note = $('#lg-note');
  const showMsg = (html) => { msg.innerHTML = html; msg.hidden = !html; };
  const showNote = (t) => { note.textContent = t; note.hidden = !t; };

  document.querySelectorAll('.lg-year').forEach((el) => { el.textContent = new Date().getFullYear(); });
  startSlides(); // tidak ditunggu: login tetap bisa dipakai selama foto dimuat

  // pesan dari app.html saat akses ditolak
  const q = new URLSearchParams(location.search);
  const reason = q.get('auth');
  if (reason === 'unregistered') showMsg(`Email <b>${esc(q.get('email') || '')}</b> belum terdaftar sebagai staf. Minta Super Admin menambahkan email kamu.`);
  else if (reason === 'locked') showMsg('Login staf belum diaktifkan di alamat ini.');
  else if (reason === 'error') showMsg(`Gagal memeriksa akun: ${esc(q.get('msg') || 'tidak diketahui')}. Coba lagi.`);
  if (reason) history.replaceState(null, '', location.pathname);

  // login belum dikonfigurasi (js/config.js kosong)
  if (!SpesAuth.configured) {
    if (SpesAuth.isLocal) {
      showNote('Mode lokal: login Google belum diaktifkan, aplikasi dibuka tanpa login.');
      btn.onclick = () => location.assign('app.html');
    } else {
      btn.disabled = true;
      showNote('Login belum diaktifkan.');
    }
    return;
  }

  // sudah login & terdaftar → langsung ke aplikasi
  if (!reason) {
    btn.disabled = true; label.textContent = 'Memeriksa…';
    const me = await SpesAuth.current();
    if (me.status === 'ok') return location.replace('app.html');
    if (me.status === 'unregistered') showMsg(`Email <b>${esc(me.email)}</b> belum terdaftar sebagai staf. Minta Super Admin menambahkan email kamu.`);
    if (me.status === 'error') showMsg(`Gagal memeriksa akun: ${esc(me.message)}`);
    btn.disabled = false; label.textContent = 'Masuk dengan Google';
  }

  btn.onclick = async () => {
    btn.disabled = true; label.textContent = 'Mengalihkan ke Google…';
    try { await SpesAuth.signIn(); }
    catch (e) { showMsg(esc(e.message)); btn.disabled = false; label.textContent = 'Masuk dengan Google'; }
  };
})();

/* ---------- slide foto (assets/foto-login/daftar.json, dibuat oleh PERBARUI-FOTO-LOGIN.bat) ---------- */
async function startSlides() {
  const box = document.getElementById('lg-slides'), dotsEl = document.getElementById('lg-dots');
  const DIR = 'assets/foto-login/', EVERY = 5500;
  let list = [];
  try {
    const d = await (await fetch(DIR + 'daftar.json', { cache: 'no-store' })).json();
    list = (Array.isArray(d.photos) ? d.photos : []).map((n) => DIR + encodeURIComponent(n));
  } catch (e) { /* belum ada daftar: pakai foto bawaan */ }
  if (!list.length) list = ['assets/barber/bintang.jpg', 'assets/barber/rio.jpg'];

  const imgs = list.map((src, i) => {
    const im = document.createElement('img');
    im.className = 'lg-bg'; im.alt = ''; im.decoding = 'async';
    if (i === 0) im.src = src; else im.dataset.src = src; // foto berikutnya dimuat menjelang tampil
    return im;
  });
  const load = (im) => new Promise((ok) => {
    if (im.dataset.src) { im.src = im.dataset.src; delete im.dataset.src; }
    if (im.complete && im.naturalWidth) return ok();
    im.onload = im.onerror = () => ok();
  });

  await load(imgs[0]);
  box.replaceChildren(...imgs);
  requestAnimationFrame(() => imgs[0].classList.add('on'));
  if (imgs.length < 2) return;

  dotsEl.innerHTML = imgs.map((_, i) => `<button type="button" tabindex="-1" data-i="${i}"></button>`).join('');
  const dots = [...dotsEl.children];
  let cur = 0, timer = null;
  dots[0].classList.add('on');

  async function show(n) {
    n = (n + imgs.length) % imgs.length;
    if (n === cur) return;
    await load(imgs[n]);
    imgs[cur].classList.remove('on'); dots[cur].classList.remove('on');
    cur = n;
    imgs[cur].classList.add('on'); dots[cur].classList.add('on');
    load(imgs[(cur + 1) % imgs.length]); // siapkan foto berikutnya
  }
  const play = () => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden) show(cur + 1); }, EVERY); };
  dotsEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { show(+b.dataset.i); play(); } });
  load(imgs[1]);
  play();
}
