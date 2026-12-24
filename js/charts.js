// Gràfics SVG lleugers, sense dependències. Cada marca porta data-tip per al tooltip.

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function niceMax(v) {
  if (v <= 0) return 60;
  const steps = [15, 30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800, 2400, 3000, 3600];
  for (const s of steps) if (v <= s) return s;
  return Math.ceil(v / 600) * 600;
}
const fmtMinAxis = (m) => (m >= 60 ? `${+(m / 60).toFixed(1)} h`.replace('.', ',') : `${m} min`);

// columns: [{label, sub, segments:[{color, value(min), tip}], total, highlight}]
export function stackedBars(columns, { height = 180, width = 340, axisRight = false, target = 0 } = {}) {
  const W = width, H = height, padL = axisRight ? 0 : 34, padR = axisRight ? 34 : 0, padB = 26, padT = 10, gap = 2;
  const max = niceMax(Math.max(target, ...columns.map((c) => c.total)));
  const innerH = H - padB - padT;
  const bw = Math.min(28, ((W - padL - padR) / columns.length) * 0.58);
  const step = (W - padL - padR) / columns.length;
  const y = (v) => padT + innerH - (v / max) * innerH;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">`;
  for (const t of [0, max / 2, max]) {
    s += `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="grid"/>`;
    s += `<text x="${axisRight ? W - padR + 6 : padL - 6}" y="${y(t) + 3}" class="axis" text-anchor="${axisRight ? 'start' : 'end'}">${fmtMinAxis(Math.round(t))}</text>`;
  }
  if (target) {
    s += `<line x1="${padL}" x2="${W}" y1="${y(target)}" y2="${y(target)}" class="target"/>`;
  }
  columns.forEach((c, i) => {
    const cx = padL + step * i + step / 2;
    let acc = 0;
    const segs = c.segments.filter((g) => g.value > 0);
    segs.forEach((g, j) => {
      const y0 = y(acc), y1 = y(acc + g.value);
      const h = Math.max(0, y0 - y1 - (j < segs.length - 1 ? gap : 0));
      const top = j === segs.length - 1;
      const r = top ? Math.min(4, h, bw / 2) : 0;
      const x = cx - bw / 2, yy = y1 + (j < segs.length - 1 ? 0 : 0);
      if (r) {
        s += `<path d="M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${yy + h} Z" fill="${g.color}" data-tip="${esc(g.tip)}"/>`;
      } else {
        s += `<rect x="${x}" y="${yy + (j < segs.length - 1 ? gap : 0)}" width="${bw}" height="${h}" fill="${g.color}" data-tip="${esc(g.tip)}"/>`;
      }
      acc += g.value;
    });
    // zona de toc més gran que la marca
    s += `<rect x="${cx - step / 2}" y="${padT}" width="${step}" height="${innerH}" fill="transparent" data-tip="${esc(c.tip || '')}" class="hit"/>`;
    s += `<text x="${cx}" y="${H - 9}" class="axis ${c.highlight ? 'hl' : ''}" text-anchor="middle">${esc(c.label)}</text>`;
  });
  s += '</svg>';
  return s;
}

// Barra horitzontal 100 % amb llegenda i valors
// parts: [{label, color, value(sec)}]
export function distribution(parts, total) {
  if (!total) return '<p class="muted small">Encara no hi ha temps registrat.</p>';
  let bar = '<div class="dist-bar">';
  for (const p of parts) if (p.value > 0) {
    const pct = (p.value / total) * 100;
    bar += `<span style="flex:${p.value};background:${p.color}" data-tip="${esc(p.label)} · ${Math.round(pct)} %"></span>`;
  }
  bar += '</div>';
  let leg = '<ul class="dist-legend">';
  for (const p of parts) {
    const pct = total ? Math.round((p.value / total) * 100) : 0;
    leg += `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${pct} %</b><em>${esc(p.time)}</em></li>`;
  }
  leg += '</ul>';
  return bar + leg;
}

// Línia de % acumulat dia a dia (0–100)
export function progressLine(points, { labels }) {
  const W = 340, H = 140, padL = 34, padB = 24, padT = 12;
  const innerW = W - padL - 12, innerH = H - padT - padB;
  const x = (i) => padL + (innerW / (labels.length - 1)) * i;
  const y = (v) => padT + innerH - (v / 100) * innerH;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">`;
  for (const t of [0, 50, 100]) {
    s += `<line x1="${padL}" x2="${W - 12}" y1="${y(t)}" y2="${y(t)}" class="grid"/>`;
    s += `<text x="${padL - 6}" y="${y(t) + 3}" class="axis" text-anchor="end">${t} %</text>`;
  }
  labels.forEach((l, i) => { s += `<text x="${x(i)}" y="${H - 8}" class="axis" text-anchor="middle">${esc(l)}</text>`; });
  for (const serie of points) {
    const pts = serie.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
    if (!pts.length) continue;
    s += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${serie.color}" stroke-width="${serie.main ? 2.5 : 2}" ${serie.main ? '' : 'stroke-dasharray="1 0"'} stroke-linejoin="round" stroke-linecap="round" opacity="${serie.main ? 1 : 0.85}"/>`;
    serie.values.forEach((v, i) => {
      if (v == null) return;
      s += `<circle cx="${x(i)}" cy="${y(v)}" r="${serie.main ? 4 : 3}" fill="${serie.color}" stroke="var(--surface)" stroke-width="2" data-tip="${esc(serie.label)} · ${esc(labels[i])}: ${v} %"/>`;
    });
  }
  s += '</svg>';
  return s;
}

// Anell de percentatge
export function ring(pct, { size = 64, color = 'var(--ink)', stroke = 6, label = true } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(100, pct) / 100);
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="ring">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    ${label ? `<text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" class="ring-t">${Math.round(pct)}<tspan class="ring-p">%</tspan></text>` : ''}
  </svg>`;
}

// Tooltip compartit (toc o ratolí)
export function installTooltips(root) {
  const tip = document.createElement('div');
  tip.className = 'tooltip'; tip.hidden = true;
  document.body.appendChild(tip);
  let hideT;
  const show = (el, ev) => {
    const t = el.getAttribute('data-tip');
    if (!t) return;
    tip.textContent = t; tip.hidden = false;
    const x = ev.clientX, y = ev.clientY;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x - r.width / 2)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 14) + 'px';
    clearTimeout(hideT);
  };
  root.addEventListener('pointerover', (ev) => { const el = ev.target.closest('[data-tip]'); if (el) show(el, ev); });
  root.addEventListener('pointermove', (ev) => { const el = ev.target.closest('[data-tip]'); if (el) show(el, ev); });
  root.addEventListener('pointerout', () => { hideT = setTimeout(() => { tip.hidden = true; }, ev_delay()); });
  root.addEventListener('pointerdown', (ev) => { const el = ev.target.closest('[data-tip]'); if (el) { show(el, ev); hideT = setTimeout(() => { tip.hidden = true; }, 2200); } });
  function ev_delay() { return matchMedia('(hover: hover)').matches ? 60 : 1800; }
}
