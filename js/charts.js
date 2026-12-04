'use strict';
/* Grafik SVG ringan tanpa library eksternal (bisa jalan offline). */
const Charts = (() => {
  const W = 800, H = 260, P = { t: 16, r: 14, b: 30, l: 62 };
  const IW = W - P.l - P.r, IH = H - P.t - P.b;

  function short(v) {
    const a = Math.abs(v), f = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
    if (a >= 1e9) return f(v / 1e9) + ' M';
    if (a >= 1e6) return f(v / 1e6) + ' jt';
    if (a >= 1e3) return f(v / 1e3) + ' rb';
    return f(v);
  }

  function niceStep(range, ticks = 4) {
    if (range <= 0) return 1;
    const raw = range / ticks, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  function scale(min, max) {
    if (min === max) { max = min + 1; }
    const step = niceStep(max - min);
    const lo = Math.floor(min / step) * step;
    let hi = Math.ceil(max / step) * step;
    if (hi === lo) hi = lo + step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
    return { lo, hi, ticks, y: (v) => P.t + IH - ((v - lo) / (hi - lo)) * IH };
  }

  function axes(sc, labels) {
    const n = labels.length, bw = IW / n, every = Math.ceil(n / 12);
    let s = '';
    for (const t of sc.ticks) {
      const y = sc.y(t).toFixed(1);
      s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}" class="${t === 0 ? 'zero' : 'grid'}"/>`;
      s += `<text x="${P.l - 8}" y="${y}" class="ylab" dy="4">${short(t)}</text>`;
    }
    labels.forEach((l, i) => {
      if (i % every) return;
      s += `<text x="${(P.l + bw * i + bw / 2).toFixed(1)}" y="${H - 8}" class="xlab">${l}</text>`;
    });
    return s;
  }

  function empty(msg) {
    return `<text x="${W / 2}" y="${P.t + IH / 2}" class="empty">${msg}</text>`;
  }

  /* Tooltip: mouse = ikut kursor; sentuh (tablet) = ketuk batang/titik, ketuk di luar untuk menutup */
  const tipEl = () => document.getElementById('tooltip');
  function hideTip() {
    const t = tipEl();
    if (t) t.classList.remove('show');
    document.querySelectorAll('.chart-svg .hit.on').forEach((h) => h.classList.remove('on'));
  }
  document.addEventListener('pointerdown', (e) => { if (!(e.target.closest && e.target.closest('.hit'))) hideTip(); });
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('resize', hideTip);

  function attachTooltip(el, titles, rowsFn) {
    const show = (r, e) => {
      const t = tipEl(), i = +r.dataset.i;
      t.innerHTML = `<b>${titles[i]}</b>${rowsFn(i)}`;
      t.classList.add('show');
      const w = t.offsetWidth, h = t.offsetHeight, touch = e.pointerType !== 'mouse';
      let x = e.clientX + 14, y = touch ? e.clientY - h - 18 : e.clientY + 14;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 14;
      if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
      t.style.left = Math.max(8, x) + 'px';
      t.style.top = Math.max(8, y) + 'px';
      el.querySelectorAll('.hit').forEach((x2) => x2.classList.toggle('on', x2 === r));
    };
    el.querySelectorAll('.hit').forEach((r) => {
      r.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') show(r, e); });
      r.addEventListener('pointerdown', (e) => show(r, e));
      r.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
    });
  }

  /* series: [{name, color, values[]}] ; fmt: formatter tooltip */
  function bar(el, { labels, titles, series, fmt, emptyMsg }) {
    const n = labels.length;
    const all = series.flatMap((s) => s.values);
    const sc = scale(0, Math.max(0, ...all));
    const bw = IW / n, gw = bw * 0.74, sw = gw / series.length;
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">` + axes(sc, labels);
    for (let i = 0; i < n; i++) {
      const x0 = P.l + bw * i + (bw - gw) / 2;
      series.forEach((ser, k) => {
        const v = ser.values[i] || 0;
        if (!v) return;
        const y = sc.y(v), h = sc.y(0) - y;
        s += `<rect x="${(x0 + sw * k + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, sw - 1).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="2" fill="${ser.color}"/>`;
      });
      s += `<rect class="hit" data-i="${i}" x="${(P.l + bw * i).toFixed(1)}" y="${P.t}" width="${bw.toFixed(1)}" height="${IH}"/>`;
    }
    if (!all.some((v) => v)) s += empty(emptyMsg || 'Belum ada transaksi di periode ini');
    el.innerHTML = s + '</svg>';
    attachTooltip(el, titles || labels, (i) =>
      series.map((ser) => `<div><i style="background:${ser.color}"></i>${ser.name}<span>${fmt(ser.values[i] || 0)}</span></div>`).join(''));
  }

  /* values boleh berisi null (titik tidak digambar, mis. jam yang belum lewat) */
  function line(el, { labels, titles, values, color, name, fmt }) {
    const n = labels.length;
    const vals = values.filter((v) => v != null);
    if (!vals.length) { el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">${empty('Tidak ada data')}</svg>`; return; }
    const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
    const sc = scale(mn, mx === mn ? mn + 1 : mx);
    const bw = IW / n, X = (i) => P.l + bw * i + bw / 2;
    const pts = values.map((v, i) => (v == null ? null : [X(i), sc.y(v)]));
    const real = pts.filter(Boolean);
    const path = real.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const base = sc.y(Math.max(sc.lo, 0)).toFixed(1);
    const area = path + ` L${real[real.length - 1][0].toFixed(1)} ${base} L${real[0][0].toFixed(1)} ${base} Z`;
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">
      <defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".16"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`
      + axes(sc, labels)
      + `<path d="${area}" fill="url(#lg)"/><path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
    if (n <= 40) pts.forEach((p) => { if (p) s += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#fff" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/>`; });
    for (let i = 0; i < n; i++) s += `<rect class="hit" data-i="${i}" x="${(P.l + bw * i).toFixed(1)}" y="${P.t}" width="${bw.toFixed(1)}" height="${IH}"/>`;
    el.innerHTML = s + '</svg>';
    attachTooltip(el, titles || labels, (i) =>
      `<div><i style="background:${color}"></i>${name}<span>${values[i] == null ? '—' : fmt(values[i])}</span></div>`);
  }

  return { bar, line, short, hideTip };
})();
