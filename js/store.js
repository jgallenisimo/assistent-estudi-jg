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
      assistantName: 'crono',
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

const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return migrate(JSON.parse(raw));
  } catch (e) {
    console.error(e);
    // Les dades no es poden llegir: se'n guarda una còpia abans de començar de nou
    try { localStorage.setItem(KEY + ':illegible', localStorage.getItem(KEY)); } catch (err) { /* */ }
    return defaults();
  }
}

function migrate(s) {
  const d = defaults();
  s.profile = { ...d.profile, ...(s.profile || {}) };
  s.blocks = s.blocks || d.blocks;
  s.sessions = objs(s.sessions);
  s.weeks = s.weeks || {};
  s.events = s.events || [];
  if (s.active === undefined) s.active = null;
  s.weekShift = s.weekShift || {};
  // v1.0: «Altres» passa a gris perquè el turquesa és el color de la marca
  for (const b of objs(s.blocks)) if (text(b.color).toUpperCase() === '#2A9D8F') b.color = '#A39F99';
  // Reparació (v0.3): cap segment d'una sessió desada pot quedar obert ni acabar després de la sessió
  for (const ss of s.sessions) {
    ss.segments = objs(ss.segments).filter((g) => g.start < ss.end).map((g) => ({ ...g, end: Math.min(g.end ?? ss.end, ss.end) }));
  }
  s.sessions = s.sessions.filter((ss) => ss.segments.length);
  s.version = 1;
  return clean(s);
}

// ---------- Validació ----------
// Totes les dades (les desades i les d'una còpia importada) passen per aquí abans d'arribar a la pantalla:
// només es conserven els camps coneguts, amb el tipus correcte, i els identificadors i colors amb un format segur.
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const objs = (x) => (Array.isArray(x) ? x.filter(isObj) : []);
const text = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
const idOf = (x) => text(x).replace(/[^\w-]/g, '_').slice(0, 64);
const isTime = (x) => Number.isFinite(x) && x > 0 && x < 4102444800000; // fins a l'any 2100
const dateOf = (x) => (/^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x) ? x : '');
const num = (x, min, max, def) => (Number.isFinite(x) && x >= min && x <= max ? x : def);

function cleanProfile(p, d) {
  const out = { ...d };
  for (const k of Object.keys(d)) if (typeof p[k] === typeof d[k]) out[k] = p[k];
  out.courseStart = dateOf(p.courseStart); out.courseEnd = dateOf(p.courseEnd);
  out.lastBackup = isTime(p.lastBackup) ? p.lastBackup : null;
  out.dailyTargetMin = num(p.dailyTargetMin, 0, 1440, 0);
  out.weekStartDay = Number.isInteger(p.weekStartDay) ? num(p.weekStartDay, 0, 6, 0) : 0;
  if (typeof p.focusShortcut === 'string') out.focusShortcut = p.focusShortcut;
  return out;
}

function cleanSegments(list, blockIds, openEnd) {
  return objs(list).map((g) => {
    const o = { blockId: idOf(g.blockId), itemId: idOf(g.itemId) || null, start: g.start, end: openEnd && g.end == null ? null : g.end };
    if (g.label) o.label = text(g.label);
    return o;
  }).filter((g) => blockIds.has(g.blockId) && isTime(g.start) && (g.end === null || (isTime(g.end) && g.end >= g.start)));
}

function cleanWellbeing(w) {
  if (!isObj(w)) return undefined;
  const out = {};
  for (const k of ['energy', 'focus', 'tension', 'mood']) if ([1, 2, 3].includes(w[k])) out[k] = w[k];
  out.zones = Array.isArray(w.zones) ? w.zones.filter((z) => typeof z === 'string') : [];
  return out;
}

function cleanActive(a, blockIds) {
  if (!isObj(a) || !isTime(a.start)) return null;
  const segments = cleanSegments(a.segments, blockIds, true);
  // Només el segment en curs pot estar obert
  const cur = Number.isInteger(a.current) && isObj((a.segments || [])[a.current]) ? segments.findIndex((g) => g.end === null && g.start === a.segments[a.current].start) : -1;
  const out = { id: idOf(a.id) || uid(), start: a.start, segments: segments.filter((g, i) => g.end !== null || i === cur), current: null, lastRef: null };
  if (cur >= 0) out.current = out.segments.indexOf(segments[cur]);
  if (isObj(a.lastRef) && blockIds.has(idOf(a.lastRef.blockId))) out.lastRef = { blockId: idOf(a.lastRef.blockId), itemId: idOf(a.lastRef.itemId) || null };
  if (isTime(a.finishedAt)) out.finishedAt = a.finishedAt;
  return out;
}

function cleanWeek(w, blockIds) {
  return {
    goals: objs(w.goals).filter((g) => blockIds.has(idOf(g.blockId))).map((g) => {
      const o = {
        id: idOf(g.id) || uid(), blockId: idOf(g.blockId), itemId: idOf(g.itemId) || null, text: text(g.text),
        targetMin: num(g.targetMin, 1, 10080, null),
        log: objs(g.log).filter((e) => isTime(e.t)).map((e) => ({ t: e.t, v: num(e.v, 0, 100, 0) })),
      };
      if (g.fromLesson) o.fromLesson = true;
      if (g.carriedFrom) o.carriedFrom = idOf(g.carriedFrom);
      return o;
    }),
    lessons: objs(w.lessons).map((l) => ({
      date: dateOf(l.date), notes: text(l.notes),
      tasks: objs(l.tasks).map((t) => ({ text: text(t.text), goalId: idOf(t.goalId) || null })),
    })),
    reflection: text(w.reflection), next: text(w.next),
  };
}

function clean(s) {
  const d = defaults();
  const blocks = objs(s.blocks).map((b, i) => ({
    id: idOf(b.id), name: text(b.name) || 'Bloc', voice: text(b.voice),
    color: /^#[0-9a-f]{3,8}$/i.test(b.color) ? b.color : BLOCK_COLORS[i % BLOCK_COLORS.length],
    items: objs(b.items).map((it) => {
      const o = { id: idOf(it.id) || uid(), name: text(it.name), voice: text(it.voice) };
      if (it.archived) o.archived = true;
      return o;
    }),
  })).filter((b) => b.id);
  if (!blocks.length) throw new Error('El fitxer no és una còpia de seguretat vàlida.');
  const blockIds = new Set(blocks.map((b) => b.id));
  const weeks = {}, weekShift = {};
  for (const [k, w] of Object.entries(isObj(s.weeks) ? s.weeks : {})) if (dateOf(k) && isObj(w)) weeks[k] = cleanWeek(w, blockIds);
  for (const [k, v] of Object.entries(isObj(s.weekShift) ? s.weekShift : {})) {
    // L'inici d'una setmana només es pot moure uns quants dies
    if (dateOf(k) && dateOf(v) && Math.abs(Date.parse(v) - Date.parse(k)) <= 6 * 86400000) weekShift[k] = v;
  }
  return {
    version: 1,
    profile: cleanProfile(isObj(s.profile) ? s.profile : {}, d.profile),
    blocks,
    sessions: objs(s.sessions).filter((x) => isTime(x.start) && isTime(x.end)).map((x) => {
      const o = { id: idOf(x.id) || uid(), start: x.start, end: x.end, segments: cleanSegments(x.segments, blockIds, false), wellbeing: cleanWellbeing(x.wellbeing), note: text(x.note) };
      if (x.manual) o.manual = true;
      return o;
    }).filter((x) => x.segments.length),
    active: cleanActive(s.active, blockIds),
    weeks, weekShift,
    events: objs(s.events).filter((e) => dateOf(e.date)).map((e) => ({ id: idOf(e.id) || uid(), date: e.date, type: idOf(e.type), title: text(e.title) })),
  };
}

let state = load();

export function get() { return state; }

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((f) => f(state));
}

export function update(fn) { fn(state); save(); }
export function saveQuiet() { localStorage.setItem(KEY, JSON.stringify(state)); }

export function subscribe(f) { listeners.add(f); return () => listeners.delete(f); }

// Llegeix i valida una còpia sense tocar les dades actuals
export function parseBackup(raw) {
  let data = null;
  try { data = JSON.parse(raw); } catch (e) { /* */ }
  if (!data || !Array.isArray(data.blocks) || !Array.isArray(data.sessions)) {
    throw new Error('El fitxer no és una còpia de seguretat vàlida.');
  }
  return migrate(data);
}

export function replaceAll(data) { state = data; save(); }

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
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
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
