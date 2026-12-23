// Targeta de setmana per compartir: centrada en el procés (dies, equilibri, fites), mai en hores ni comparatives.
import * as S from './store.js';
import { LOGO_PATH } from './icons.js';

const W = 1080, H = 1350;
const PAPER = '#F4F2F0', INK = '#111111', MUTED = '#5C5C5C', LINE = '#DEDAD5';

export function weekFacts(period) {
  const mon = period.start;
  const days = period.days.map((day) => {
    const segs = S.segmentsBetween(day, S.addDays(day, 1));
    return segs.reduce((a, g) => a + S.secs(g), 0) >= 300; // 5 min o més compta com a dia d'estudi
  });
  const segs = S.segmentsBetween(period.start, period.end);
  const by = S.totalsBy(segs, (g) => g.blockId);
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  const blocks = S.get().blocks.map((b) => ({ name: b.name, color: b.color, share: total ? (by.get(b.id) || 0) / total : 0 }));
  const top = [...blocks].sort((a, b) => b.share - a.share)[0];
  const w = S.get().weeks[period.key];
  const achieved = w ? w.goals.filter((g) => S.goalProgress(g, period) >= 100).map((g) => g.text || (g.itemId && S.findItem(g.itemId) ? S.findItem(g.itemId).item.name : '')).filter(Boolean) : [];
  const reflection = w && w.reflection ? w.reflection.split(/(?<=[.!?])\s/)[0].slice(0, 140) : '';
  return { days, nDays: days.filter(Boolean).length, blocks, top: total ? top : null, achieved, reflection, total };
}

function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export async function drawCard(canvas, period, opts) {
  const f = weekFacts(period);
  await Promise.all([document.fonts.load('80px "Instrument Serif"'), document.fonts.load('italic 60px "Instrument Serif"'), document.fonts.load('600 30px Inter'), document.fonts.load('400 30px Inter')]).catch(() => {});
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = PAPER; c.fillRect(0, 0, W, H);
  const X = 96; let y = 130;

  c.fillStyle = MUTED; c.font = '500 28px Inter'; c.letterSpacing = '4px';
  c.fillText(S.fmtRange(period).toUpperCase(), X, y);
  c.letterSpacing = '0px';
  y += 100;
  c.fillStyle = INK; c.font = '96px "Instrument Serif"';
  c.fillText('La meva setmana', X, y); y += 96;
  c.font = 'italic 96px "Instrument Serif"';
  c.fillText('d’estudi', X, y);
  y += 110;

  // Dies
  const gap = (W - 2 * X) / period.days.length;
  const r = Math.min(34, gap / 2 - 8);
  period.days.map((day) => S.DAYS_SHORT[(day.getDay() + 6) % 7]).forEach((d, i) => {
    const cx = X + gap * i + gap / 2, cy = y + 40;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
    if (f.days[i]) { c.fillStyle = INK; c.fill(); } else { c.strokeStyle = LINE; c.lineWidth = 3; c.stroke(); }
    c.fillStyle = MUTED; c.font = '500 26px Inter'; c.textAlign = 'center';
    c.fillText(d, cx, cy + 82);
  });
  c.textAlign = 'left';
  y += 215;
  c.fillStyle = INK; c.font = '64px "Instrument Serif"';
  c.fillText(`${f.nDays} ${f.nDays === 1 ? 'dia d’estudi' : 'dies d’estudi'}`, X, y);
  y += 70;

  // Equilibri
  if (opts.balance && f.total) {
    y += 20;
    const bw = W - 2 * X; let x = X;
    const parts = f.blocks.filter((b) => b.share > 0);
    parts.forEach((b, i) => {
      const w = b.share * bw - (i < parts.length - 1 ? 6 : 0);
      c.fillStyle = b.color;
      c.beginPath(); c.roundRect(x, y, Math.max(w, 6), 22, 11); c.fill();
      x += b.share * bw;
    });
    y += 66;
    c.font = '400 28px Inter';
    let lx = X;
    for (const b of f.blocks) {
      const label = `${b.name} ${Math.round(b.share * 100)} %`;
      const lw = c.measureText(label).width + 34;
      if (lx + lw > W - X) { lx = X; y += 44; }
      c.fillStyle = b.color; c.beginPath(); c.roundRect(lx, y - 18, 18, 18, 4); c.fill();
      c.fillStyle = INK; c.fillText(label, lx + 28, y);
      lx += lw + 26;
    }
    y += 30;
  }

  // Objectius assolits
  if (opts.goals && f.achieved.length) {
    y += 50;
    c.fillStyle = MUTED; c.font = '500 26px Inter'; c.letterSpacing = '3px';
    c.fillText('FITES DE LA SETMANA', X, y); c.letterSpacing = '0px';
    y += 20;
    c.font = '400 32px Inter';
    for (const g of f.achieved.slice(0, 3)) {
      const lines = wrap(c, g, W - 2 * X - 50).slice(0, 2);
      y += 50;
      c.strokeStyle = INK; c.lineWidth = 3.5; c.beginPath(); c.moveTo(X + 2, y - 12); c.lineTo(X + 12, y - 2); c.lineTo(X + 30, y - 24); c.stroke();
      c.fillStyle = INK;
      lines.forEach((l, k) => { c.fillText(l, X + 50, y + k * 42); });
      y += (lines.length - 1) * 42;
    }
  }

  // Frase pròpia
  const phrase = (opts.phrase || '').trim();
  if (phrase) {
    c.font = 'italic 50px "Instrument Serif"';
    const lines = wrap(c, `«${phrase.replace(/'/g, '’')}»`, W - 2 * X).slice(0, 4);
    const top = Math.max(y + 110, H - 190 - lines.length * 60);
    c.fillStyle = INK;
    lines.forEach((l, k) => c.fillText(l, X, top + k * 60));
  }

  // Peu
  c.strokeStyle = LINE; c.lineWidth = 2; c.beginPath(); c.moveTo(X, H - 110); c.lineTo(W - X, H - 110); c.stroke();
  c.fillStyle = MUTED; c.font = '500 26px Inter';
  c.fillText('Assistent d’estudi', X, H - 62);
  // logotip
  c.save(); c.translate(W - X - 26, H - 70); c.scale(0.26, 0.26);
  c.rotate(-Math.PI / 2);
  c.fillStyle = INK; c.fill(new Path2D(LOGO_PATH));
  c.fillStyle = '#6ECEDA'; c.beginPath(); c.arc(-23.09, 18.61, 29.06, 0, Math.PI * 2); c.fill();
  c.restore();
  return f;
}
