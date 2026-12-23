// Assistent d'estudi · dades
// Tot es desa al dispositiu (localStorage). L'estructura és la mateixa que farà servir
// la futura versió imprimible: blocs → elements, sessions → segments, setmanes → objectius.

const KEY = 'assistent-estudi:v1';

export const BLOCK_COLORS = ['#1F6FB2', '#C98416', '#B23A55', '#A39F99'];

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

function defaults() {
  return {
    version: 1,
    profile: {
      student: '',
      instrument: 'Violoncel',
      teacher: '',
      school: '',
      courseLabel: '',
      courseStart: '',
      courseEnd: '',
      assistantName: 'pep',
      requireWake: true,
      voiceEnabled: false,
      feedbackSound: true,
      lastBackup: null,
      dailyTargetMin: 0,
      voiceSensitivity: 'normal',
      weekStartDay: 0, // 0 = dilluns … 6 = diumenge (normalment, el dia de classe)
    },
    blocks: [
      { id: 'tec', name: 'Tècnica', voice: 'tècnica', color: BLOCK_COLORS[0], items: [
        { id: uid(), name: 'Escales', voice: 'escales' },
        { id: uid(), name: 'Arpegis', voice: 'arpegis' },
        { id: uid(), name: 'Dobles cordes', voice: 'dobles cordes' },
        { id: uid(), name: "Cops d'arc", voice: 'arc' },
      ] },
      { id: 'est', name: 'Estudis', voice: 'estudis', color: BLOCK_COLORS[1], items: [] },
      { id: 'obr', name: 'Obres', voice: 'obres', color: BLOCK_COLORS[2], items: [] },
      { id: 'alt', name: 'Altres', voice: 'altres', color: BLOCK_COLORS[3], items: [
        { id: uid(), name: "Passatges d'orquestra", voice: 'orquestra' },
        { id: uid(), name: 'Lectura a vista', voice: 'lectura' },
        { id: uid(), name: 'Estudi mental', voice: 'mental' },
      ] },
    ],
    sessions: [],
    active: null, // { id, start, segments:[{blockId,itemId,start,end}], current: index|null, lastRef }
    weeks: {},    // 'YYYY-MM-DD' (inici habitual de la setmana) → { goals:[], lessons:[], reflection:'' }
    weekShift: {}, // clau de setmana → data d'inici real quan la classe canvia de dia
    events: [],   // { id, date, type, title }
  };
}

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return migrate(JSON.parse(raw));
  } catch (e) {
    console.error(e);
    return defaults();
  }
}

function migrate(s) {
  const d = defaults();
  s.profile = { ...d.profile, ...(s.profile || {}) };
  s.blocks = s.blocks || d.blocks;
  s.sessions = s.sessions || [];
  s.weeks = s.weeks || {};
  s.events = s.events || [];
  if (s.active === undefined) s.active = null;
  s.weekShift = s.weekShift || {};
  // v1.0: «Altres» passa a gris perquè el turquesa és el color de la marca
  for (const b of s.blocks) if ((b.color || '').toUpperCase() === '#2A9D8F') b.color = '#A39F99';
  // Reparació (v0.3): cap segment d'una sessió desada pot quedar obert ni acabar després de la sessió
  for (const ss of s.sessions) {
    ss.segments = ss.segments.filter((g) => g.start < ss.end).map((g) => ({ ...g, end: Math.min(g.end ?? ss.end, ss.end) }));
  }
  s.sessions = s.sessions.filter((ss) => ss.segments.length);
  s.version = 1;
  return s;
}

export function get() { return state; }

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((f) => f(state));
}

export function update(fn) { fn(state); save(); }
export function saveQuiet() { localStorage.setItem(KEY, JSON.stringify(state)); }

export function subscribe(f) { listeners.add(f); return () => listeners.delete(f); }

export function replaceAll(data) {
  if (!data || !Array.isArray(data.blocks) || !Array.isArray(data.sessions)) {
    throw new Error('El fitxer no és una còpia de seguretat vàlida.');
  }
  state = migrate(data);
  save();
}

export function resetAll() { state = defaults(); save(); }

export function exportJSON() {
  return JSON.stringify({ app: 'assistent-estudi', exportedAt: new Date().toISOString(), ...state }, null, 1);
}

// ---------- Dates ----------
export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const wd = (d.getDay() + 6) % 7; // dilluns = 0
  d.setDate(d.getDate() - wd);
  return d;
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

// ---------- Setmanes d'estudi ----------
// La setmana comença el dia de classe (configurable). Una setmana concreta pot començar un altre dia
// (weekShift): llavors l'anterior s'allarga o s'escurça fins a aquest dia.
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function defaultStart(date, wsd = state.profile.weekStartDay || 0) {
  const d = midnight(date);
  const wd = (d.getDay() + 6) % 7;
  return addDays(d, -((wd - wsd + 7) % 7));
}
function startForKey(key) {
  const o = state.weekShift && state.weekShift[key];
  return o ? parseISO(o) : parseISO(key);
}
export function periodOfKey(key) {
  const start = startForKey(key);
  const end = startForKey(isoDate(addDays(parseISO(key), 7)));
  const days = [];
  for (let d = new Date(start); d < end; d = addDays(d, 1)) days.push(new Date(d));
  return { key, start, end, days };
}
export function periodOf(date) {
  const k = defaultStart(date);
  for (const kk of [addDays(k, -7), k, addDays(k, 7)]) {
    const p = periodOfKey(isoDate(kk));
    if (date >= p.start && date < p.end) return p;
  }
  return periodOfKey(isoDate(k));
}
export const shiftPeriod = (p, n) => periodOfKey(isoDate(addDays(parseISO(p.key), 7 * n)));
export const weekKey = (date) => periodOf(date).key;

// Canvi del dia d'inici: cada setmana guardada passa a la nova setmana que més s'hi solapa
export function setWeekStartDay(wsd) {
  const old = state.weeks; const out = {};
  for (const [k, w] of Object.entries(old)) {
    const nk = isoDate(defaultStart(addDays(parseISO(k), 3), wsd));
    if (!out[nk]) out[nk] = w;
    else {
      const t = out[nk];
      t.goals = [...(t.goals || []), ...(w.goals || [])];
      t.lessons = [...(t.lessons || []), ...(w.lessons || [])];
      t.reflection = [t.reflection, w.reflection].filter(Boolean).join('\n');
      t.next = [t.next, w.next].filter(Boolean).join('\n');
    }
  }
  state.weeks = out; state.weekShift = {}; state.profile.weekStartDay = wsd;
  save();
}

// ---------- Consultes ----------
export function findItem(itemId) {
  for (const b of state.blocks) for (const it of b.items) if (it.id === itemId) return { block: b, item: it };
  return null;
}
export const findBlock = (id) => state.blocks.find((b) => b.id === id);

export function labelOf(seg) {
  const b = findBlock(seg.blockId);
  if (!seg.itemId) return b ? b.name : '—';
  const f = findItem(seg.itemId);
  return f ? f.item.name : (seg.label || '—');
}

// Tots els segments (sessions tancades + sessió activa) com a {blockId,itemId,start,end}
export function allSegments(now = Date.now()) {
  const out = [];
  for (const s of state.sessions) for (const g of s.segments) out.push(g.end == null ? { ...g, end: s.end } : g);
  if (state.active) for (const g of state.active.segments) out.push({ ...g, end: g.end ?? state.active.finishedAt ?? now });
  return out;
}

// Minuts per dia/bloc/element dins un interval [from, to)
export function segmentsBetween(from, to, now = Date.now()) {
  const a = from.getTime(), b = to.getTime();
  return allSegments(now).filter((g) => g.start < b && (g.end ?? now) > a).map((g) => ({
    ...g, start: Math.max(g.start, a), end: Math.min(g.end ?? now, b),
  }));
}

export const secs = (g) => Math.max(0, (g.end - g.start) / 1000);

export function totalsBy(segs, keyFn) {
  const m = new Map();
  for (const g of segs) { const k = keyFn(g); m.set(k, (m.get(k) || 0) + secs(g)); }
  return m;
}

export function weekData(key) {
  if (!state.weeks[key]) state.weeks[key] = { goals: [], lessons: [], reflection: '', next: '' };
  return state.weeks[key];
}

// Percentatge d'un objectiu. Si té temps objectiu, es calcula sol amb els minuts registrats
// fins a `untilDate` (inclòs). Si no, es fa servir el darrer valor marcat abans d'aquella data.
export function goalProgress(goal, period, untilDate = null, now = Date.now()) {
  if (period instanceof Date) period = periodOf(period);
  const weekStart = period.start;
  const end = untilDate ? addDays(untilDate, 1) : period.end;
  if (goal.targetMin) {
    const segs = segmentsBetween(weekStart, end, now).filter((g) =>
      goal.itemId ? g.itemId === goal.itemId : g.blockId === goal.blockId);
    const min = segs.reduce((t, g) => t + secs(g), 0) / 60;
    return Math.min(100, Math.round((min / goal.targetMin) * 100));
  }
  const log = goal.log || [];
  const limit = end.getTime();
  let v = 0;
  for (const e of log) if (e.t < limit) v = e.v;
  return v;
}

export function fmtDur(sec, { short = false } = {}) {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (short) return h ? `${h} h ${pad(m)}` : `${m} min`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}

export function fmtClock(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const DAYS = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres', 'Dissabte', 'Diumenge'];
export const DAYS_SHORT = ['dl', 'dt', 'dc', 'dj', 'dv', 'ds', 'dg'];
export const MONTHS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
export const MONTHS_SHORT = ['gen.', 'febr.', 'març', 'abr.', 'maig', 'juny', 'jul.', 'ag.', 'set.', 'oct.', 'nov.', 'des.'];

// «de gener», «d'abril»
export const deMonth = (i) => (/^[aeiouàèéíòóú]/.test(MONTHS[i]) ? "d'" : 'de ') + MONTHS[i];

export function fmtDayLong(d) { return `${DAYS[(d.getDay() + 6) % 7].toLowerCase()}, ${d.getDate()} ${deMonth(d.getMonth())}`; }
export function fmtRange(mon, endExcl) {
  if (mon && mon.start) { endExcl = mon.end; mon = mon.start; }
  const sun = endExcl ? addDays(endExcl, -1) : addDays(mon, 6);
  if (mon.getMonth() === sun.getMonth()) return `${mon.getDate()}–${sun.getDate()} ${deMonth(sun.getMonth())} ${sun.getFullYear()}`;
  return `${mon.getDate()} ${MONTHS_SHORT[mon.getMonth()]} – ${sun.getDate()} ${MONTHS_SHORT[sun.getMonth()]} ${sun.getFullYear()}`;
}
