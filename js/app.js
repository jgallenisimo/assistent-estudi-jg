import * as S from './store.js';
import { icon, logoMark } from './icons.js';
import { isNative, nativeKeepAwake, nativeShareFile } from './native.js';
import { stackedBars, distribution, progressLine, ring, installTooltips } from './charts.js';
import { drawCard, weekFacts } from './share.js';
import { checkUpdate, updateVersion, INSTALL_URL } from './update.js';
import { VoiceControl, normalize, loadVocabulary, unknownWords } from './voice.js';

const APP_VERSION = '1.2';
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(navigator.userAgent);

const ui = {
  tab: 'avui',
  weekOffset: 0,
  weekTab: 'pla',   // pla · temps · revisio
  setPage: null,    // secció oberta dins d'Ajustos (null = la llista)
  voiceStatus: 'off',
  voiceMsg: '',
  heard: '',
  heardOk: false,
  focusOn: false,
  vocabReady: false,
};

// ---------------------------------------------------------------- utilitats
const now = () => Date.now();
const st = () => S.get();
const P = () => st().profile;
const wakeName = () => (P().assistantName || 'crono').trim();
const Wake = () => { const w = wakeName(); return w.charAt(0).toUpperCase() + w.slice(1); };

function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), 2200);
  setTimeout(() => t.remove(), 2700);
}

// Avís amb «Desfés» després d'esborrar alguna cosa
function undoToast(msg, undo) {
  document.querySelectorAll('.toast.undo').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast undo';
  t.innerHTML = `<span>${esc(msg)}</span><button type="button">Desfés</button>`;
  t.querySelector('button').onclick = () => { t.remove(); undo(); render(); };
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 7000);
}

let beepCtx;
function feedback(ok = true) {
  if (navigator.vibrate) navigator.vibrate(ok ? 35 : [20, 60, 20]);
  if (!P().feedbackSound) return;
  try {
    beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = beepCtx.createOscillator(), g = beepCtx.createGain();
    o.frequency.value = ok ? 880 : 330; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, beepCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.18, beepCtx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, beepCtx.currentTime + 0.18);
    o.connect(g); g.connect(beepCtx.destination); o.start(); o.stop(beepCtx.currentTime + 0.2);
  } catch (e) { /* */ }
}

// Manté la pantalla encesa durant la sessió (necessari perquè el micròfon continuï actiu)
let wakeLock = null;
async function keepAwake(on) {
  if (await nativeKeepAwake(on)) return;
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (st().active) keepAwake(true);
    voice.revive();
    render();
  }
});

// ---------------------------------------------------------------- veu
const voice = new VoiceControl({
  onCommand: (action, phrase) => {
    // Cap ordre de veu mentre hi ha un full obert (resum de sessió, formularis…)
    if (!sheet.hidden || (st().active && st().active.finishedAt)) return;
    // Prova des d'Ajustos (o sense sessió en marxa): només es confirma que s'ha entès, no es cronometra res
    if (ui.voiceTest || !st().active) {
      ui.heard = `${wakeName()} ${phrase}`; ui.heardOk = true;
      feedback(true); renderVoicePill(); return;
    }
    ui.heard = `${wakeName()} ${phrase}`; ui.heardOk = true;
    if (action.type === 'stop') {
      // Mai no s'acaba la sessió directament per veu: cal confirmar-ho (tocant o repetint l'ordre)
      if (ui.banner && ui.banner.kind === 'stop') { ui.banner = null; finishSession(); }
      else showBanner({ kind: 'stop', text: 'Vols acabar la sessió?', secs: 12 });
      feedback(true); render(); return;
    }
    const before = st().active ? JSON.stringify(st().active) : null;
    if (action.type === 'item' || action.type === 'block') {
      switchTo(action.blockId, action.itemId || null);
    } else if (action.type === 'pause') pauseSeg();
    else if (action.type === 'resume') resumeSeg();
    const cur = st().active && st().active.current != null ? st().active.segments[st().active.current] : null;
    const what = action.type === 'pause' ? 'Pausa' : cur ? S.labelOf(cur) : '';
    if (before && what) showBanner({ kind: 'undo', text: `${what} · per veu`, secs: 8, undo: before });
    feedback(true);
    render();
  },
  onStatus: (s, msg) => { ui.voiceStatus = s; ui.voiceMsg = msg; renderVoicePill(); },
  onHeard: (text, partial) => {
    if (partial) return;
    ui.heard = text; ui.heardOk = false; renderVoicePill();
  },
});

// Avís temporal a la pantalla de pràctica: «Desfés» un canvi per veu o confirmar el final
let bannerT;
function showBanner(b) {
  ui.banner = { ...b, until: now() + b.secs * 1000 };
  clearTimeout(bannerT);
  bannerT = setTimeout(() => { ui.banner = null; renderBanner(); }, b.secs * 1000);
  renderBanner();
}
function renderBanner() {
  const el = $('#voice-banner'); if (!el) return;
  const b = ui.banner;
  if (!b) { el.innerHTML = ''; return; }
  if (b.kind === 'stop') {
    el.innerHTML = `<div class="vbanner"><span>${esc(b.text)} <small>Digues «${esc(Wake())} fi» un altre cop o toca Acaba.</small></span>
      <button class="btn-tiny" data-act="banner-no">No</button><button class="btn-tiny solid" data-act="banner-stop">Acaba</button></div>`;
  } else {
    el.innerHTML = `<div class="vbanner"><span>${esc(b.text)}</span><button class="btn-tiny solid" data-act="banner-undo">Desfés</button></div>`;
  }
}
function undoVoice() {
  const b = ui.banner; if (!b || !b.undo) return;
  // Es recupera l'estat anterior: el segment que s'estava fent continua comptant sense interrupció
  S.update((s) => { s.active = JSON.parse(b.undo); });
  ui.banner = null; ui.heardOk = false;
  feedback(false); render();
}

function voiceTargets() {
  const t = [];
  for (const b of st().blocks) {
    if (b.voice) t.push({ phrase: b.voice, action: { type: 'block', blockId: b.id } });
    for (const it of b.items) if (!it.archived && it.voice) t.push({ phrase: it.voice, action: { type: 'item', blockId: b.id, itemId: it.id } });
  }
  return t;
}
function configureVoice() {
  voice.configure({ wake: wakeName(), requireWake: P().requireWake, targets: voiceTargets(), sensitivity: P().voiceSensitivity });
}

async function startVoice() {
  configureVoice();
  try {
    ui.voiceStatus = 'loading'; ui.voiceMsg = voice.ready ? 'Activant el micròfon…' : isNative ? 'Preparant el reconeixement de veu…' : 'Preparant el reconeixement de veu (el primer cop baixa uns 43 MB)…';
    renderVoicePill();
    await voice.start();
  } catch (e) {
    console.error(e);
    ui.voiceStatus = 'error';
    ui.voiceMsg = e && e.name === 'NotAllowedError' ? 'Cal donar permís al micròfon' : 'No s\'ha pogut activar la veu';
    renderVoicePill();
  }
}

// ---------------------------------------------------------------- sessió
function startSession(withVoice = true) {
  if (st().active) return;
  ui.voiceTest = false;
  S.update((s) => { s.active = { id: S.uid(), start: now(), segments: [], current: null, lastRef: null }; });
  keepAwake(true);
  if (withVoice && P().voiceEnabled) startVoice();
}

function closeCurrent(s) {
  const a = s.active;
  if (!a || a.current == null) return;
  const seg = a.segments[a.current];
  seg.end = now();
  if (seg.end - seg.start < 4000) a.segments.splice(a.current, 1); // descarta tocs accidentals
  a.current = null;
}

function switchTo(blockId, itemId) {
  S.update((s) => {
    const a = s.active; if (!a) return;
    if (a.current != null) {
      const c = a.segments[a.current];
      if (c.blockId === blockId && (c.itemId || null) === (itemId || null)) return;
    }
    closeCurrent(s);
    a.segments.push({ blockId, itemId: itemId || null, start: now(), end: null });
    a.current = a.segments.length - 1;
    a.lastRef = { blockId, itemId: itemId || null };
  });
}
function pauseSeg() { S.update((s) => closeCurrent(s)); }
function resumeSeg() { const r = st().active && st().active.lastRef; if (r) switchTo(r.blockId, r.itemId); }

function finishSession() {
  if (!st().active) return;
  // Es fixa l'hora final ara: res del que passi mentre el resum és obert (ni l'app en segon pla) no suma temps
  S.update((s) => { closeCurrent(s); s.active.finishedAt = now(); });
  voice.stop(); keepAwake(false);
  openFinishSheet();
}
function reopenSession() {
  S.update((s) => { if (s.active) delete s.active.finishedAt; });
  keepAwake(true);
  if (P().voiceEnabled) startVoice();
}

function commitSession(wellbeing, note) {
  S.update((s) => {
    const a = s.active; if (!a) return;
    const end = a.finishedAt || now();
    const segs = a.segments.filter((g) => g.start < end).map((g) => ({ blockId: g.blockId, itemId: g.itemId, start: g.start, end: Math.min(g.end ?? end, end) }));
    if (segs.length) s.sessions.push({ id: a.id, start: a.start, end, segments: segs, wellbeing, note });
    s.active = null;
  });
  voice.stop(); keepAwake(false);
  if (ui.focusOn) { ui.focusOn = false; setTimeout(() => focusOffReminder(), 300); }
}

function discardSession() {
  S.update((s) => { s.active = null; });
  voice.stop(); keepAwake(false);
  ui.focusOn = false;
}

// ---------------------------------------------------------------- vistes
function render() {
  document.body.dataset.tab = ui.tab;
  document.body.classList.toggle('practising', !!st().active && ui.tab === 'avui');
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const scroll = window.scrollY;
  if (ui.tab === 'avui') view.innerHTML = st().active ? viewSession() : viewToday();
  else if (ui.tab === 'setmana') view.innerHTML = viewWeek();
  else if (ui.tab === 'curs') view.innerHTML = viewCourse();
  else view.innerHTML = viewSettings();
  window.scrollTo(0, scroll);
  renderVoicePill();
  renderBanner();
  renderRunBar();
  const hs = $('#course-chart'); if (hs) hs.scrollLeft = hs.scrollWidth; // el curs s'obre per la setmana actual
  tick();
}

// Sessió en marxa: barra fixa a la resta de pestanyes
function renderRunBar() {
  const el = $('#runbar');
  const a = st().active;
  const show = !!a && !a.finishedAt && ui.tab !== 'avui';
  document.body.classList.toggle('has-run', show);
  el.hidden = !show;
  if (!show) { el.innerHTML = ''; return; }
  const cur = a.current != null ? a.segments[a.current] : null;
  const b = cur ? S.findBlock(cur.blockId) : null;
  el.style.setProperty('--c', b ? b.color : '#A39F99');
  el.innerHTML = `<span class="dot"></span><span class="rb-name">${cur ? esc(S.labelOf(cur)) : a.segments.length ? 'En pausa' : 'Sessió a punt'}</span><span class="rb-time" id="rb-time"></span><span class="rb-go">Torna-hi</span>`;
}

function blockTotalsToday() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const segs = S.segmentsBetween(d0, S.addDays(d0, 1));
  const byBlock = S.totalsBy(segs, (g) => g.blockId);
  const total = [...byBlock.values()].reduce((a, b) => a + b, 0);
  return { byBlock, total, segs };
}

function weekSummary(offset = 0) {
  const period = S.shiftPeriod(S.periodOf(new Date()), offset);
  const mon = period.start;
  const key = period.key;
  const wd = st().weeks[key] || { goals: [], lessons: [], reflection: '', next: '' };
  const goals = wd.goals || [];
  const prog = goals.map((g) => S.goalProgress(g, period));
  const overall = goals.length ? Math.round(prog.reduce((a, b) => a + b, 0) / goals.length) : null;
  const perBlock = st().blocks.map((b) => {
    const gs = goals.map((g, i) => [g, prog[i]]).filter(([g]) => g.blockId === b.id);
    return { block: b, n: gs.length, pct: gs.length ? Math.round(gs.reduce((a, [, p]) => a + p, 0) / gs.length) : null };
  });
  return { period, mon, key, wd, goals, prog, overall, perBlock };
}

// ---- AVUI (sense sessió)
function viewToday() {
  const today = new Date();
  const newVersion = isNative && updateVersion(APP_VERSION);
  const { byBlock, total } = blockTotalsToday();
  const ws = weekSummary(0);
  const parts = st().blocks.filter((b) => byBlock.get(b.id)).map((b) => ({ label: b.name, color: b.color, value: byBlock.get(b.id), time: S.fmtDur(byBlock.get(b.id)) }));
  const target = P().dailyTargetMin;
  const todaySessions = st().sessions.filter((s) => S.isoDate(new Date(s.start)) === S.isoDate(today)).reverse();
  const next = upcomingEvent();
  const backupDays = P().lastBackup ? Math.floor((now() - P().lastBackup) / 86400000) : null;
  const needBackup = st().sessions.length >= 3 && (backupDays == null || backupDays >= 7);

  return `
  <header class="page-h">
    <div class="brand">${logoMark()}<span>Assistent d'estudi</span></div>
    <p class="eyebrow">${esc(S.fmtDayLong(today))}</p>
    <h1>Avui</h1>
  </header>

  <div class="cta-stack">
    <button class="btn-primary big" data-act="start">${icon('play', 22)}<span>Començar sessió</span></button>
    <div class="cta-row wide-l">
      <button class="btn-focus" data-act="focus">${icon('bellOff', 20)}<span>Mode concentració</span></button>
      <button class="btn-ghost" data-act="manual">${icon('clock', 20)}<span>Afegir temps</span></button>
    </div>
  </div>

  ${newVersion ? `<section class="card note-card update-card"><p><b>Hi ha una versió nova</b> (${esc(newVersion)}). S'instal·la a sobre i no perds cap dada.</p><a class="btn-small" href="${INSTALL_URL}" target="_blank" rel="noopener">${icon('download', 16)} Baixa-la</a></section>` : ''}

  <section class="card hero-card">
    <div class="hero-row">
      <div>
        <p class="label">Temps d'estudi</p>
        <p class="hero-num">${heroDur(total)}</p>
        ${target ? `<p class="muted small">Objectiu diari: ${S.fmtDur(target * 60)}</p>` : ''}
      </div>
      ${target ? ring(Math.min(100, (total / 60 / target) * 100), { size: 72, color: 'var(--accent)' }) : ''}
    </div>
    ${total ? distribution(parts, total) : '<p class="muted small">Encara no has començat. Quan comencis una sessió, el temps es reparteix sol entre els blocs.</p>'}
  </section>

  ${needBackup ? `<section class="card note-card"><p><b>Fa ${backupDays == null ? 'temps' : backupDays + ' dies'} que no fas còpia de seguretat.</b> Les dades només són en aquest dispositiu.</p><button class="btn-small" data-act="export">${icon('download', 16)} Fer còpia ara</button></section>` : ''}

  <section class="card" data-act="go" data-tab="setmana" data-week-tab="pla">
    <p class="label">${S.fmtRange(ws.period)}</p><h2>Objectius de la setmana</h2>
    ${ws.goals.length ? `
      <div class="block-rings">
        <div class="br total">${ring(ws.overall, { size: 50, color: 'var(--accent)', stroke: 5 })}<span>Total</span></div>
        ${ws.perBlock.filter((x) => x.n).map((x) => `<div class="br">${ring(x.pct, { size: 50, color: x.block.color, stroke: 5 })}<span>${esc(x.block.name)}</span></div>`).join('')}
      </div>` : `<p class="muted small">Encara no has definit objectius per a aquesta setmana. Toca aquí per planificar-la.</p>`}
  </section>

  ${next ? `<section class="card event-next">${icon('flag', 20)}<div><p class="label">${esc(next.typeLabel)} · ${esc(next.when)}</p><p class="ev-title">${esc(next.title)}</p></div></section>` : ''}

  ${todaySessions.length ? `<section><h2 class="sec-title">Sessions d'avui</h2>${todaySessions.map(sessionRow).join('')}</section>` : ''}
  `;
}

const heroDur = (sec) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}<small> h </small>${S.pad(m)}<small> min</small>` : `${m}<small> min</small>`;
};

const WB = {
  energy: { label: 'Energia', icons: ['bat1', 'bat2', 'bat3'], names: ['Baixa', 'Normal', 'Alta'] },
  focus: { label: 'Concentració', icons: ['focus1', 'focus2', 'focus3'], names: ['Dispersa', 'Irregular', 'Bona'] },
  tension: { label: 'Tensió física', icons: ['ten1', 'ten2', 'ten3'], names: ['Cap', 'Lleu', 'Alta'] },
  mood: { label: 'Estat d\'ànim', icons: ['mood1', 'mood2', 'mood3'], names: ['Baix', 'Neutre', 'Bo'] },
};
const ZONES = ['Coll', 'Espatlles', 'Braç esquerre', 'Braç dret', 'Mans', 'Esquena'];

function wbIcons(w) {
  if (!w) return '';
  return Object.entries(WB).map(([k, d]) => (w[k] ? `<span class="wb-mini ${k === 'tension' && w[k] === 3 ? 'warn' : ''}" title="${d.label}: ${d.names[w[k] - 1]}">${icon(d.icons[w[k] - 1], 18)}</span>` : '')).join('');
}

function sessionRow(s) {
  const dur = s.segments.reduce((a, g) => a + S.secs(g), 0);
  const by = S.totalsBy(s.segments, (g) => g.blockId);
  const t = new Date(s.start);
  return `<div class="session-row" data-act="edit-session" data-id="${s.id}">
    <div class="sr-time">${S.pad(t.getHours())}:${S.pad(t.getMinutes())}${s.manual ? '<span class="tag">a mà</span>' : ''}</div>
    <div class="sr-main">
      <div class="mini-bar">${st().blocks.map((b) => (by.get(b.id) ? `<span style="flex:${by.get(b.id)};background:${b.color}"></span>` : '')).join('')}</div>
      <div class="sr-items">${[...new Set(s.segments.map((g) => S.labelOf(g)))].map(esc).join(' · ')}</div>
    </div>
    <div class="sr-dur">${S.fmtDur(dur)}<div class="sr-wb">${wbIcons(s.wellbeing)}</div></div>
  </div>`;
}

// ---- SESSIÓ EN MARXA
function viewSession() {
  const a = st().active;
  const cur = a.current != null ? a.segments[a.current] : null;
  const curBlock = cur ? S.findBlock(cur.blockId) : null;
  const bySel = S.totalsBy(a.segments.map((g) => ({ ...g, end: g.end ?? now() })), (g) => g.itemId || 'b:' + g.blockId);
  return `
  <div class="practice">
    <div class="pr-top">
      <div><p class="label">Sessió</p><p class="pr-total" id="pr-total">00:00</p></div>
      <button class="pill-focus ${ui.focusOn ? 'on' : ''}" data-act="focus">${icon('bellOff', 18)}<span>${ui.focusOn ? 'Concentració activa' : 'Mode concentració'}</span></button>
    </div>
    <div id="voice-pill"></div>
    <div id="voice-banner"></div>

    <div class="pr-current" style="--c:${curBlock ? curBlock.color : 'var(--muted)'}">
      ${cur ? `<p class="pr-block">${esc(curBlock.name)}</p><p class="pr-name">${esc(S.labelOf(cur))}</p>`
        : `<p class="pr-block">${a.segments.length ? 'En pausa' : 'A punt'}</p><p class="pr-name pr-idle">${a.segments.length ? 'Tria què estudies' : 'Què estudiaràs primer?'}</p>`}
      <p class="pr-clock" id="pr-clock">${cur ? '00:00' : '—'}</p>
    </div>

    <div class="pr-controls">
      ${cur ? `<button class="btn-round" data-act="pause">${icon('pause', 26)}<span>Pausa</span></button>`
        : `<button class="btn-round" data-act="resume" ${a.lastRef ? '' : 'disabled'}>${icon('play', 26)}<span>Continua</span></button>`}
      <button class="btn-round stop" data-act="finish">${icon('stop', 24)}<span>Acabar</span></button>
    </div>

    <div class="pr-picker">
      ${st().blocks.map((b) => `
        <div class="pk-block" style="--c:${b.color}">
          <button class="pk-head ${cur && cur.blockId === b.id && !cur.itemId ? 'on' : ''}" data-act="switch" data-block="${b.id}">
            <span class="dot"></span>${esc(b.name)}${bySel.get('b:' + b.id) >= 60 ? `<em>${S.fmtDur(bySel.get('b:' + b.id))}</em>` : ''}
          </button>
          <div class="chips">
            ${b.items.filter((i) => !i.archived).map((it) => `
              <button class="chip ${cur && cur.itemId === it.id ? 'on' : ''}" data-act="switch" data-block="${b.id}" data-item="${it.id}">
                ${esc(it.name)}${bySel.get(it.id) >= 60 ? `<em>${S.fmtDur(bySel.get(it.id))}</em>` : ''}
              </button>`).join('')}
            <button class="chip add" data-act="quick-item" data-block="${b.id}">${icon('plus', 16)}</button>
          </div>
        </div>`).join('')}
    </div>
    <button class="link-btn" data-act="discard">Descartar la sessió</button>
  </div>`;
}

function renderVoicePill() {
  const el = $('#voice-pill'); if (!el) return;
  if (!P().voiceEnabled) {
    el.innerHTML = `<button class="voice-pill off" data-act="voice-on">${icon('micOff', 18)}<span>Veu desactivada · toca per activar-la</span></button>`;
    return;
  }
  const s = ui.voiceStatus;
  const heard = ui.heard ? `<span class="heard ${ui.heardOk ? 'ok' : ''}">«${esc(ui.heard)}»${ui.heardOk ? ' ✓' : ''}</span>` : '';
  if (s === 'listening') {
    el.innerHTML = `<div class="voice-pill on"><span class="pulse"></span>${icon('mic', 18)}<span class="vp-t">Digues «${esc(Wake())} escales», «${esc(Wake())} pausa»…</span>${heard}<button class="vp-x" data-act="voice-stop" aria-label="Atura la veu">${icon('x', 16)}</button></div>`;
  } else if (s === 'loading') {
    el.innerHTML = `<div class="voice-pill">${icon('mic', 18)}<span>${esc(ui.voiceMsg)}</span></div>`;
  } else if (s === 'error') {
    el.innerHTML = `<button class="voice-pill err" data-act="voice-start">${icon('micOff', 18)}<span>${esc(ui.voiceMsg)} · torna-ho a provar</span></button>`;
  } else {
    el.innerHTML = `<button class="voice-pill off" data-act="voice-start">${icon('mic', 18)}<span>Toca per escoltar ordres de veu</span></button>`;
  }
}

function tick() {
  const a = st().active;
  if (!a || a.finishedAt) return;
  const total = a.segments.reduce((t, g) => t + ((g.end ?? now()) - g.start), 0) / 1000;
  const e1 = $('#pr-total'); if (e1) e1.textContent = S.fmtClock(total);
  const cur = a.current != null ? a.segments[a.current] : null;
  const e2 = $('#pr-clock'); if (e2 && cur) e2.textContent = S.fmtClock((now() - cur.start) / 1000);
  const e3 = $('#rb-time'); if (e3) e3.textContent = S.fmtClock(cur ? (now() - cur.start) / 1000 : total);
}
setInterval(tick, 1000);

// ---- SETMANA
function viewWeek() {
  const ws = weekSummary(ui.weekOffset);
  const { period, mon, key, wd, goals, prog, overall, perBlock } = ws;
  const sun7 = period.end;
  const segs = S.segmentsBetween(mon, sun7);
  const dayName = (d) => S.DAYS[(d.getDay() + 6) % 7];
  const dayShort = (d) => S.DAYS_SHORT[(d.getDay() + 6) % 7];
  const todayISO = S.isoDate(new Date());
  const total = segs.reduce((a, g) => a + S.secs(g), 0);
  const byBlock = S.totalsBy(segs, (g) => g.blockId);
  const todayIdx = period.days.findIndex((d) => S.isoDate(d) === todayISO);
  const target = P().dailyTargetMin;

  const columns = period.days.map((day, i) => {
    const d = dayShort(day);
    const d0 = day, d1 = S.addDays(day, 1);
    const ds = S.segmentsBetween(d0, d1);
    const by = S.totalsBy(ds, (g) => g.blockId);
    const tot = [...by.values()].reduce((a, b) => a + b, 0);
    return {
      label: `${d} ${day.getDate()}`, highlight: i === todayIdx, total: tot / 60,
      tip: `${dayName(day)} ${day.getDate()}: ${S.fmtDur(tot)}`,
      segments: st().blocks.map((b) => ({ color: b.color, value: (by.get(b.id) || 0) / 60, tip: `${dayName(day)} ${day.getDate()} · ${b.name}: ${S.fmtDur(by.get(b.id) || 0)}` })),
    };
  });
  const parts = st().blocks.map((b) => ({ label: b.name, color: b.color, value: byBlock.get(b.id) || 0, time: S.fmtDur(byBlock.get(b.id) || 0) }));

  // % dia a dia
  const lastDay = todayIdx >= 0 ? todayIdx : period.end <= new Date() ? period.days.length - 1 : -1;
  const dayLabels = period.days.map(dayShort);
  const series = [];
  if (goals.length) {
    const vals = (filter) => dayLabels.map((_, i) => {
      if (i > lastDay) return null;
      const gs = goals.filter(filter);
      if (!gs.length) return null;
      return Math.round(gs.reduce((a, g) => a + S.goalProgress(g, period, period.days[i]), 0) / gs.length);
    });
    for (const x of perBlock) if (x.n) series.push({ label: x.block.name, color: x.block.color, values: vals((g) => g.blockId === x.block.id) });
    series.push({ label: 'Total', color: 'var(--ink)', main: true, values: vals(() => true) });
  }

  const planned = goals.reduce((a, g) => a + (g.targetMin || 0), 0);

  // graella elements × dies
  const itemRows = [];
  for (const b of st().blocks) {
    const keys = new Set(segs.filter((g) => g.blockId === b.id).map((g) => g.itemId || ''));
    for (const k of keys) {
      const cells = period.days.map((day) => S.segmentsBetween(day, S.addDays(day, 1)).filter((g) => g.blockId === b.id && (g.itemId || '') === k).reduce((a, g) => a + S.secs(g), 0));
      itemRows.push({ b, name: k ? S.labelOf({ blockId: b.id, itemId: k }) : `${b.name} (general)`, cells, tot: cells.reduce((a, c) => a + c, 0) });
    }
  }

  const tabs = {
    pla: ['Pla', 'Què vols aconseguir aquesta setmana.'],
    temps: ['Temps', 'Què has estudiat i quant.'],
    revisio: ['Revisió', 'Com ha anat i què ve ara.'],
  };
  const body = {
    pla: () => `
  <section class="card">
    <div class="sec-h"><h2>Objectius</h2>${goals.length ? `<span class="muted small">${goals.filter((g, i) => prog[i] >= 100).length} de ${goals.length} assolits</span>` : ''}</div>
    ${goals.length ? '' : `<p class="muted small intro">Fixa'n pocs i concrets. Si hi poses un temps, el percentatge es calcula sol amb el que registres.</p>`}
    ${st().blocks.map((b) => {
      const gs = goals.map((g, i) => [g, prog[i]]).filter(([g]) => g.blockId === b.id);
      const pb = perBlock.find((x) => x.block.id === b.id);
      return `<div class="goal-block" style="--c:${b.color}">
        <div class="gb-h"><span class="dot"></span><h3>${esc(b.name)}</h3>${pb.n ? `<b class="gb-pct">${pb.pct} %</b>` : ''}<button class="icon-btn sm" data-act="add-goal" data-block="${b.id}" data-week="${key}" aria-label="Afegeix objectiu">${icon('plus', 18)}</button></div>
        ${gs.map(([g, p]) => goalRow(g, p, key, period)).join('') || `<button class="empty-goal" data-act="add-goal" data-block="${b.id}" data-week="${key}">+ Afegeix un objectiu ${/^h?[aeiouàèéíòóú]/i.test(b.name) ? "d'" : 'de '}${esc(b.name.toLowerCase())}</button>`}
      </div>`;
    }).join('')}
    ${ui.weekOffset >= 0 && prevPendingCount(period) ? `<button class="btn-small" data-act="carry" data-week="${key}">${icon('right', 16)} Porta ${prevPendingCount(period)} objectius pendents de la setmana anterior</button>` : ''}
  </section>

  <section class="card">
    <div class="sec-h"><h2>Classes</h2><button class="icon-btn sm" data-act="add-lesson" data-week="${key}" aria-label="Afegeix classe">${icon('plus', 18)}</button></div>
    ${(wd.lessons || []).map((l, i) => lessonCard(l, i, key)).join('') || `<p class="muted small">Anota què heu treballat a classe i les tasques que et queden. Cada tasca es pot convertir en un objectiu de la setmana.</p>`}
  </section>
`,
    temps: () => `
  <section class="card">
    <div class="hero-row">
      <div><p class="label">Total de la setmana</p><p class="hero-num">${heroDur(total)}</p>
      ${planned ? `<p class="muted small">Planificat: ${S.fmtDur(planned * 60)} · Real: ${S.fmtDur(total)}</p>` : ''}</div>
      ${overall != null ? `<div class="ring-lab">${ring(overall, { size: 76, color: 'var(--accent)' })}<span>objectius</span></div>` : ''}
    </div>
    ${stackedBars(columns, { target })}
    <div class="legend">${st().blocks.map((b) => `<span><i style="background:${b.color}"></i>${esc(b.name)}</span>`).join('')}${target ? '<span><i class="tline"></i>Objectiu diari</span>' : ''}</div>
  </section>

  <section class="card">
    <h2>Distribució del temps</h2>
    ${distribution(parts, total)}
    ${balanceNote(parts, total)}
  </section>

  ${series.length ? `<section class="card">
    <h2>Progrés dia a dia</h2>
    ${progressLine(series, { labels: dayLabels })}
    <div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>
  </section>` : ''}

  ${itemRows.length ? `<section class="card">
    <h2>Detall per dies</h2>
    <div class="grid-wrap"><table class="day-grid" style="min-width:${100 + period.days.length * 21}px">
      <thead><tr><th></th>${dayLabels.map((d, i) => `<th class="${i === todayIdx ? 'hl' : ''}">${d}</th>`).join('')}<th>Total</th></tr></thead>
      <tbody>${itemRows.map((r) => `<tr style="--c:${r.b.color}"><td class="gn"><span class="dot"></span>${esc(r.name)}</td>${r.cells.map((c) => `<td>${c >= 60 ? Math.round(c / 60) : ''}</td>`).join('')}<td class="gt">${S.fmtDur(r.tot, { short: true }).replace(' min', '')}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="muted small">Minuts per dia. El total, en hores i minuts.</p>
  </section>` : ''}
`,
    revisio: () => `
  <section class="card">
    <h2>Revisió de la setmana</h2>
    <label class="fld"><span>Com ha anat? Què ha funcionat i què no?</span>
      <textarea data-bind="reflection" data-week="${key}" rows="4" placeholder="Una reflexió breu, sincera i concreta.">${esc(wd.reflection)}</textarea></label>
    <label class="fld"><span>Prioritats per a la setmana següent</span>
      <textarea data-bind="next" data-week="${key}" rows="3" placeholder="Què vols posar al davant?">${esc(wd.next)}</textarea></label>
    <button class="btn-small" data-act="share-week" data-week="${key}">${icon('share', 16)} Comparteix la setmana</button>
  </section>
`,
  };

  return `
  <header class="page-h">
    <div class="week-nav">
      <button class="icon-btn" data-act="week" data-d="-1" aria-label="Setmana anterior">${icon('left')}</button>
      <div><p class="eyebrow">${ui.weekOffset === 0 ? 'Aquesta setmana' : ui.weekOffset === -1 ? 'Setmana passada' : ui.weekOffset === 1 ? 'Setmana vinent' : 'Setmana'}</p><h1 class="h-range">${esc(S.fmtRange(period))}</h1><button class="link-btn sm" data-act="shift-week" data-week="${key}">${st().weekShift[key] || period.days.length !== 7 ? `${period.days.length} dies · ` : ''}Canvia el dia d'inici</button></div>
      <button class="icon-btn" data-act="week" data-d="1" aria-label="Setmana següent">${icon('right')}</button>
    </div>
  </header>

  <div class="seg" role="tablist">${Object.entries(tabs).map(([k, [n]]) => `<button role="tab" aria-selected="${k === ui.weekTab}" class="${k === ui.weekTab ? 'on' : ''}" data-act="week-tab" data-k="${k}">${n}</button>`).join('')}</div>
  <p class="seg-d">${tabs[ui.weekTab][1]}</p>
  ${body[ui.weekTab]()}
  `;
}

function balanceNote(parts, total) {
  if (total < 1800) return '';
  const tec = parts[0];
  const share = (p) => p.value / total;
  const notes = [];
  if (tec && share(tec) < 0.12) notes.push(`La ${esc(tec.label.toLowerCase())} ocupa només un ${Math.round(share(tec) * 100)} % del temps.`);
  const top = [...parts].sort((a, b) => b.value - a.value)[0];
  if (share(top) > 0.7) notes.push(`${esc(top.label)} s'emporta el ${Math.round(share(top) * 100)} % del temps.`);
  if (!notes.length) return '';
  return `<p class="balance">${notes.join(' ')} És el repartiment que volies?</p>`;
}

function goalRow(g, p, key, period) {
  let meta = '';
  if (g.targetMin) {
    const segs = S.segmentsBetween(period.start, period.end).filter((x) => (g.itemId ? x.itemId === g.itemId : x.blockId === g.blockId));
    const min = Math.round(segs.reduce((t, x) => t + S.secs(x), 0) / 60);
    meta = `${min} de ${g.targetMin} min`;
  }
  const item = g.itemId ? S.findItem(g.itemId) : null;
  return `<div class="goal ${p >= 100 ? 'done' : ''}">
    <button class="g-ring" ${g.targetMin ? 'disabled' : `data-act="goal-step" data-week="${key}" data-id="${g.id}"`} aria-label="Progrés">${ring(p, { size: 44, color: 'var(--c)', stroke: 4 })}</button>
    <div class="g-txt" data-act="edit-goal" data-week="${key}" data-id="${g.id}">
      <p>${esc(g.text || (item ? item.item.name : ''))}</p>
      <p class="muted small">${[item && g.text ? esc(item.item.name) : '', meta, !g.targetMin && p === 0 ? 'Toca el cercle per marcar l\'avenç' : '', g.fromLesson ? 'de classe' : ''].filter(Boolean).join(' · ')}</p>
    </div>
  </div>`;
}

function prevPendingCount(period) {
  const prev = S.shiftPeriod(period, -1);
  const pw = st().weeks[prev.key]; if (!pw) return 0;
  const cur = st().weeks[period.key];
  const carried = new Set(((cur && cur.goals) || []).map((g) => g.carriedFrom).filter(Boolean));
  return pw.goals.filter((g) => S.goalProgress(g, prev) < 100 && !carried.has(g.id)).length;
}

function lessonCard(l, i, key) {
  const d = l.date ? S.parseISO(l.date) : null;
  return `<div class="lesson">
    <div class="ls-h"><b>${d ? esc(S.fmtDayLong(d)) : 'Classe'}</b><button class="icon-btn sm" data-act="edit-lesson" data-week="${key}" data-i="${i}" aria-label="Edita">${icon('edit', 16)}</button></div>
    ${l.notes ? `<p class="ls-notes">${esc(l.notes)}</p>` : ''}
    ${(l.tasks || []).length ? `<ul class="ls-tasks">${l.tasks.map((t, j) => `<li><span>${esc(t.text)}</span>${t.goalId ? `<em class="linked">${icon('check', 14)} objectiu</em>` : `<button class="btn-tiny" data-act="task-goal" data-week="${key}" data-i="${i}" data-j="${j}">→ objectiu</button>`}</li>`).join('')}</ul>` : ''}
  </div>`;
}

// ---- CURS
function courseRange() {
  const p = P();
  let start = p.courseStart ? S.parseISO(p.courseStart) : null;
  const first = st().sessions.length ? new Date(Math.min(...st().sessions.map((s) => s.start))) : new Date();
  if (!start) start = first;
  let end = p.courseEnd ? S.parseISO(p.courseEnd) : null;
  return { start, end };
}

function viewCourse() {
  const { start, end } = courseRange();
  const today = new Date();
  const lastP = S.periodOf(end && end < today ? end : today);
  const periods = [];
  for (let p = S.periodOf(start); p.start <= lastP.start && periods.length < 80; p = S.shiftPeriod(p, 1)) periods.push(p);
  const weeks = periods.map((p) => p.start);
  const segsAll = S.segmentsBetween(periods[0].start, lastP.end);
  const total = segsAll.reduce((a, g) => a + S.secs(g), 0);
  const byBlock = S.totalsBy(segsAll, (g) => g.blockId);
  const days = new Set(segsAll.map((g) => S.isoDate(new Date(g.start))));
  const streak = streaks();

  const columns = weeks.map((m, i) => {
    const ss = S.segmentsBetween(periods[i].start, periods[i].end);
    const by = S.totalsBy(ss, (g) => g.blockId);
    const tot = [...by.values()].reduce((a, b) => a + b, 0);
    return {
      label: weeks.length > 12 ? ((weeks.length - 1 - i) % 4 === 0 ? `${m.getDate()} ${S.MONTHS_SHORT[m.getMonth()]}` : '') : `${m.getDate()}/${m.getMonth() + 1}`,
      highlight: i === weeks.length - 1, total: tot / 60, tip: `Setmana del ${m.getDate()} ${S.deMonth(m.getMonth())}: ${S.fmtDur(tot)}`,
      segments: st().blocks.map((b) => ({ color: b.color, value: (by.get(b.id) || 0) / 60, tip: `${m.getDate()}/${m.getMonth() + 1} · ${b.name}: ${S.fmtDur(by.get(b.id) || 0)}` })),
    };
  });
  const parts = st().blocks.map((b) => ({ label: b.name, color: b.color, value: byBlock.get(b.id) || 0, time: S.fmtDur(byBlock.get(b.id) || 0) }));

  // benestar: darreres 4 setmanes
  const recent = st().sessions.filter((s) => s.start > now() - 28 * 86400000 && s.wellbeing);
  const highT = recent.filter((s) => s.wellbeing.tension === 3).length;
  const zones = {};
  recent.forEach((s) => (s.wellbeing.zones || []).forEach((z) => { zones[z] = (zones[z] || 0) + 1; }));
  const topZones = Object.entries(zones).sort((a, b) => b[1] - a[1]).slice(0, 3);

  // assoliment d'objectius setmana a setmana
  const goalHist = periods.map((p) => {
    const w = st().weeks[p.key];
    if (!w || !w.goals.length) return null;
    return Math.round(w.goals.reduce((a, g) => a + S.goalProgress(g, p), 0) / w.goals.length);
  });
  const withGoals = goalHist.filter((v) => v != null);

  const events = [...st().events].sort((a, b) => a.date.localeCompare(b.date));
  const wide = weeks.length > 14; // curs llarg: el gràfic es desplaça, amb l'escala a la dreta
  const chartW = wide ? weeks.length * 23 + 34 : 340;

  return `
  <header class="page-h"><p class="eyebrow">${esc(P().courseLabel || 'Curs')}${end ? ` · fins al ${end.getDate()} ${S.deMonth(end.getMonth())}` : ''}</p><h1>El curs</h1></header>

  <section class="stats">
    <div><p class="label">Temps total</p><p class="stat">${S.fmtDur(total, { short: true })}</p></div>
    <div><p class="label">Dies d'estudi</p><p class="stat">${streak.current} <small>seguits</small></p><p class="muted small">${days.size} en total · rècord: ${streak.best} ${streak.best === 1 ? 'dia' : 'dies'} seguits</p></div>
    <div><p class="label">Mitjana per dia d'estudi</p><p class="stat">${days.size ? S.fmtDur(total / days.size) : '—'}</p></div>
    <div><p class="label">Objectius (mitjana)</p><p class="stat">${withGoals.length ? Math.round(withGoals.reduce((a, b) => a + b, 0) / withGoals.length) + ' %' : '—'}</p></div>
  </section>

  <section class="card">
    <h2>Evolució setmanal</h2>
    <div class="h-scroll" id="course-chart"><div${wide ? ` style="width:${chartW}px"` : ''}>${stackedBars(columns, { height: 200, width: chartW, axisRight: wide })}</div></div>
    <div class="legend">${st().blocks.map((b) => `<span><i style="background:${b.color}"></i>${esc(b.name)}</span>`).join('')}</div>
  </section>

  <section class="card">
    <h2>Equilibri del curs</h2>
    ${distribution(parts, total)}
  </section>

  <section class="card">
    <div class="sec-h"><h2>Dates clau</h2><button class="icon-btn sm" data-act="add-event" aria-label="Afegeix data">${icon('plus', 18)}</button></div>
    ${events.length ? `<ul class="events">${events.map(eventRow).join('')}</ul>` : '<p class="muted small">Exàmens, audicions, concerts… Afegeix-hi les 5 o 6 dates importants del curs i veuràs quant en falta.</p>'}
  </section>

  <section class="card">
    <h2>Benestar <span class="muted small">· darreres 4 setmanes</span></h2>
    ${recent.length ? `<p>${highT ? `<b>${highT}</b> de ${recent.length} sessions amb tensió física alta.` : `Cap sessió amb tensió alta en ${recent.length} sessions registrades.`}
      ${topZones.length ? `Zones que més apareixen: ${topZones.map(([z, n]) => `${esc(z.toLowerCase())} (${n})`).join(', ')}.` : ''}</p>
      ${highT >= 3 ? '<p class="balance">Si la tensió es repeteix, prova sessions més curtes amb pauses, revisa la postura i comenta-ho a classe.</p>' : ''}`
      : '<p class="muted small">Quan acabis una sessió pots marcar l\'energia, la concentració, la tensió i l\'estat d\'ànim. Aquí en veuràs la tendència.</p>'}
  </section>
  `;
}

// Dies seguits amb estudi: la ratxa actual (avui encara compta si ahir es va estudiar) i el rècord històric
function streaks() {
  const set = new Set(S.allSegments().filter((g) => (g.end ?? now()) - g.start >= 60000).map((g) => S.isoDate(new Date(g.start))));
  const sorted = [...set].sort();
  let best = 0, run = 0, prev = null;
  for (const d of sorted) {
    run = prev && S.isoDate(S.addDays(S.parseISO(prev), 1)) === d ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  let cur = 0; let d = new Date();
  if (!set.has(S.isoDate(d))) d = S.addDays(d, -1);
  while (set.has(S.isoDate(d))) { cur++; d = S.addDays(d, -1); }
  return { current: cur, best };
}

const EV_TYPES = { examen: 'Examen', audicio: 'Audició', concert: 'Concert', prova: 'Prova', classe: 'Classe magistral', altre: 'Altres' };
function daysTo(dateStr) {
  const d = S.parseISO(dateStr); const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((d - t) / 86400000);
}
function whenText(n) { return n === 0 ? 'avui' : n === 1 ? 'demà' : n > 1 ? `d'aquí a ${n} dies` : n === -1 ? 'ahir' : `fa ${-n} dies`; }
function eventRow(e) {
  const n = daysTo(e.date); const d = S.parseISO(e.date);
  return `<li class="${n < 0 ? 'past' : ''}" data-act="edit-event" data-id="${e.id}">
    <div class="ev-date"><b>${d.getDate()}</b><span>${S.MONTHS_SHORT[d.getMonth()]}</span></div>
    <div><p class="ev-title">${esc(e.title || EV_TYPES[e.type])}</p><p class="muted small">${EV_TYPES[e.type] || ''} · ${whenText(n)}</p></div>
  </li>`;
}
function upcomingEvent() {
  const e = [...st().events].filter((x) => daysTo(x.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!e) return null;
  return { title: e.title || EV_TYPES[e.type], typeLabel: EV_TYPES[e.type], when: whenText(daysTo(e.date)) };
}

// ---- AJUSTOS
const SET_PAGES = {
  blocs: 'Blocs i apartats', veu: 'Ordres de veu', curs: 'Curs i dia de classe', focus: 'Mode concentració', copia: 'Còpia de seguretat',
  sugg: 'Suggeriments', sobre: "Sobre l'app i privacitat",
};
const SET_MAIN = ['blocs', 'veu', 'curs', 'focus', 'copia'];

function viewSettings() {
  const row = (k) => `<button class="nav-row" data-act="set-page" data-k="${k}"><span>${SET_PAGES[k]}</span>${icon('right', 18)}</button>`;
  if (!ui.setPage) {
    return `
  <header class="page-h"><h1>Ajustos</h1></header>
  <nav class="card nav-list">${SET_MAIN.map(row).join('')}</nav>
  <nav class="nav-more">${row('sugg')}${row('sobre')}</nav>`;
  }
  return `
  <header class="page-h sub-h"><button class="back" data-act="set-back">${icon('left', 20)}<span>Ajustos</span></button><h1>${SET_PAGES[ui.setPage]}</h1></header>
  ${settingsPage[ui.setPage]()}`;
}

const badVoice = (v) => (ui.vocabReady && v ? unknownWords(v) : []);

const settingsPage = {
  // Només els noms: el nom, la paraula de veu i l'arxiu surten en tocar cada apartat
  blocs: () => `
  <p class="muted small intro-p">Toca un bloc o un apartat per canviar-ne el nom o la paraula de veu.</p>
  ${st().blocks.map((b) => {
    const row = (it) => `<button class="nav-row it ${it.archived ? 'arch' : ''}" data-act="edit-item" data-id="${it.id}"><span>${esc(it.name)}${it.archived ? '<small>Arxivat</small>' : badVoice(it.voice).length ? '<small class="bad">Cal canviar la paraula de veu</small>' : ''}</span>${icon('right', 16)}</button>`;
    return `<section class="card nav-list" style="--c:${b.color}">
    <button class="nav-row blk" data-act="edit-block" data-id="${b.id}"><span class="dot"></span><span>${esc(b.name)}</span>${icon('right', 16)}</button>
    ${b.items.filter((i) => !i.archived).map(row).join('')}${b.items.filter((i) => i.archived).map(row).join('')}
    <button class="nav-row add" data-act="quick-item" data-block="${b.id}">${icon('plus', 16)}<span>Afegeix un apartat</span></button>
  </section>`;
  }).join('')}`,

  veu: () => {
    const p = P();
    const wakeBad = badVoice(p.assistantName);
    return `
  <section class="card">
    <label class="switch"><input type="checkbox" data-prof="voiceEnabled" ${p.voiceEnabled ? 'checked' : ''}><span>Ordres de veu</span></label>
    <label class="fld"><span>Nom de l'assistent (la paraula que activa les ordres)</span>
      <input data-prof="assistantName" value="${esc(p.assistantName)}" autocomplete="off" autocapitalize="off"></label>
    ${wakeBad.length ? `<p class="warn-txt">El reconeixedor no coneix «${esc(wakeBad.join(' '))}». Tria una paraula comuna en català (Crono, Batuta, Mariona, Lluna…).</p>` : ''}
    <p class="muted small">Un nom de dues o tres síl·labes (Crono, Batuta, Mariona, Amadeu…) es confon molt menys amb la música que un de més curt. També pots fer servir dues paraules (p. ex. «hola crono»). Exemple: «${esc(Wake())} escales», «${esc(Wake())} pausa», «${esc(Wake())} continua», «${esc(Wake())} fi».</p>
    <p class="muted small">El reconeixement funciona dins el dispositiu, sense connexió i sense enviar l'àudio enlloc. ${isNative ? '' : 'El primer cop cal baixar el model de català (uns 43 MB, millor amb wifi). '}Durant la sessió la pantalla es mantindrà encesa.</p>
    <label class="switch"><input type="checkbox" data-prof="requireWake" ${p.requireWake ? 'checked' : ''}><span>Exigir el nom abans de cada ordre</span></label>
    <label class="fld"><span>Sensibilitat</span><select data-prof="voiceSensitivity">
      <option value="relaxed" ${p.voiceSensitivity === 'relaxed' ? 'selected' : ''}>Permissiva: entén més fàcilment, però s'equivoca més</option>
      <option value="normal" ${p.voiceSensitivity === 'normal' ? 'selected' : ''}>Normal</option>
      <option value="strict" ${p.voiceSensitivity === 'strict' ? 'selected' : ''}>Estricta: només ordres molt clares</option></select></label>
    <p class="muted small">Si mentre toques canvia d'apartat sol, tria «Estricta» o un nom més llarg. Els canvis per veu sempre es poden desfer durant uns segons, i la sessió només s'acaba si ho confirmes.</p>
    <label class="switch"><input type="checkbox" data-prof="feedbackSound" ${p.feedbackSound ? 'checked' : ''}><span>So de confirmació</span></label>
    ${p.voiceEnabled ? `<button class="btn-small" data-act="voice-test">${icon('mic', 16)} ${ui.voiceTest && voice.listening ? 'Atura la prova' : 'Prova la veu'}</button><div id="voice-pill" class="vp-settings"></div>` : ''}
    ${voice.log.length ? `<details class="vlog"><summary>Darreres ordres detectades (${voice.log.length})</summary><ul>${voice.log.map((l) => `<li class="${l.accepted ? '' : 'rej'}"><span>${new Date(l.t).toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span> «${esc(l.text)}» <em>${l.accepted ? 'acceptada' : 'ignorada: ' + esc(l.why)}${l.gap != null ? ` · pausa ${String(l.gap).replace('.', ',')} s` : ''}</em></li>`).join('')}</ul></details>` : ''}
  </section>`;
  },

  curs: () => {
    const p = P();
    return `
  <section class="card">
    <h2>Curs</h2>
    <label class="fld"><span>Curs acadèmic</span><input data-prof="courseLabel" value="${esc(p.courseLabel)}" placeholder="p. ex. 2026-2027 · 2n curs"></label>
    <label class="fld"><span>Inici del curs</span><input type="date" data-prof="courseStart" value="${esc(p.courseStart)}"></label>
    <label class="fld"><span>Final del curs</span><input type="date" data-prof="courseEnd" value="${esc(p.courseEnd)}"></label>
    <label class="fld"><span>Dia de classe (la setmana comença aquest dia)</span><select data-prof="weekStartDay">
      ${S.DAYS.map((d, i) => `<option value="${i}" ${(p.weekStartDay || 0) === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
    <p class="muted small">Si una setmana la classe canvia de dia, ho pots ajustar només per a aquella setmana des de la pestanya Setmana.</p>
    <label class="fld"><span>Objectiu diari orientatiu (minuts, opcional)</span><input type="number" inputmode="numeric" min="0" step="15" data-prof="dailyTargetMin" value="${p.dailyTargetMin || ''}" placeholder="—"></label>
    <p class="muted small">L'objectiu diari és una referència per organitzar-te, no una competició. La qualitat de l'estudi compta més que les hores.</p>
  </section>
  <section class="card">
    <h2>Perfil</h2>
    <label class="fld"><span>Nom</span><input data-prof="student" value="${esc(p.student)}"></label>
    <div class="two"><label class="fld"><span>Instrument</span><input data-prof="instrument" value="${esc(p.instrument)}"></label>
    <label class="fld"><span>Professor/a</span><input data-prof="teacher" value="${esc(p.teacher)}"></label></div>
    <label class="fld"><span>Centre</span><input data-prof="school" value="${esc(p.school)}"></label>
  </section>`;
  },

  focus: () => `
  <section class="card">
    ${focusHelp()}
  </section>`,

  copia: () => {
    const p = P();
    return `
  <section class="card">
    <p class="muted small">Les dades només es guarden en aquest dispositiu. Fes-ne còpia sovint i guarda-la al núvol o envia-te-la per correu. També serveix per passar les dades a un altre dispositiu.</p>
    <p class="small">Darrera còpia: <b>${p.lastBackup ? new Date(p.lastBackup).toLocaleDateString('ca') : 'mai'}</b></p>
    <div class="cta-row">
      <button class="btn-small" data-act="export">${icon('download', 16)} Exporta</button>
      <label class="btn-small file">${icon('upload', 16)} Recupera<input type="file" accept="application/json,.json" data-act="import" hidden></label>
    </div>
  </section>
    <button class="link-btn danger" data-act="wipe">Esborra totes les dades</button>
`;
  },

  sugg: () => `
  <section class="card">
    <p class="small">Per a suggeriments, errors o qualsevol consulta:</p>
    <ul class="contact small">
      <li><a href="mailto:jordigallensimo@gmail.com?subject=Assistent%20d'estudi">jordigallensimo@gmail.com</a></li>
      <li><a href="https://www.instagram.com/jordigallensimo/" target="_blank" rel="noopener">Instagram @jordigallensimo</a></li>
    </ul>
  </section>`,

  sobre: () => `
  <section class="card about">
    <div class="brand">${logoMark()}<span>Assistent d'estudi · versió ${APP_VERSION}</span></div>
    <p class="small">Eina gratuïta per planificar i registrar l'estudi instrumental. Sense anuncis i sense comptes.</p>
    <p class="small"><b>Privacitat:</b> l'app no recull ni envia cap dada teva. Les sessions, els objectius i els ajustos es guarden només en aquest dispositiu, i el reconeixement de veu també funciona dins el dispositiu: l'àudio no surt del mòbil. Només tu pots fer-ne còpia o esborrar-les.${isNative ? ' Quan hi ha connexió, l\'app consulta a GitHub si n\'hi ha una versió nova; no hi envia res del que hi tens.' : ''}</p>
    <p class="small">Desenvolupada per <b>Jordi Gallén</b>.</p>
    <p class="small muted">Reconeixement de veu: Vosk (model català, llicència Apache 2.0).</p>
  </section>`,
};

function openSetPage(k) {
  ui.setPage = k;
  history.pushState({ set: k }, ''); // el botó «enrere» del mòbil torna a la llista
  window.scrollTo(0, 0); render();
}
function leaveSetPage() {
  if (ui.voiceTest) { ui.voiceTest = false; if (!st().active) voice.stop(); }
  ui.setPage = null;
}
window.addEventListener('popstate', () => {
  if (!ui.setPage) return;
  if (!sheet.hidden) { history.pushState({ set: ui.setPage }, ''); dismissSheet(); return; }
  leaveSetPage(); window.scrollTo(0, 0); render();
});

function focusHelp() {
  const sc = P().focusShortcut || '';
  if (isIOS) {
    return `<p class="small">Una web no pot apagar les notificacions de l'iPhone per si sola, però sí que pot obrir una drecera que activi el mode Concentració. Configura-la una vegada:</p>
    <ol class="small steps">
      <li>Obre l'app <b>Dreceres</b> i crea una drecera nova.</li>
      <li>Afegeix l'acció <b>«Definir Concentració»</b> → <b>No molestar</b> → <b>Activar</b> (o «Alternar» perquè serveixi també per apagar-lo).</li>
      <li>Anomena-la exactament com aquí sota.</li>
    </ol>
    <label class="fld"><span>Nom de la drecera</span><input data-prof="focusShortcut" value="${esc(sc)}" placeholder="Estudi"></label>
    <p class="muted small">Amb el nom posat, el botó «Mode concentració» executarà la drecera. iOS et demanarà confirmació la primera vegada.</p>`;
  }
  return `<p class="small">${isNative ? "L'app" : 'Una web'} no pot canviar els ajustos del mòbil per si sola. El botó «Mode concentració» manté la pantalla encesa, amaga la resta d'aplicacions${isAndroid ? ' (pantalla completa)' : ''} i et recorda activar <b>No molestis</b>:</p>
  <ol class="small steps">
    <li>Llisca dues vegades cap avall des de dalt de la pantalla.</li>
    <li>Toca <b>No molestis</b>. Si no hi és, toca el llapis i afegeix-lo al tauler.</li>
    <li>Recomanat: a Ajustos → Notificacions → No molestis, deixa passar només les trucades dels contactes favorits.</li>
  </ol>`;
}

// ---------------------------------------------------------------- fulls (modals)
const sheet = $('#sheet');
let sheetDirty = false; // hi ha canvis escrits i encara no desats
function openSheet(html, onMount, { guard = true } = {}) {
  sheetDirty = false; sheet.dataset.guard = guard ? '1' : '';
  sheet.innerHTML = `<div class="sh-backdrop" data-close></div><div class="sh-panel" role="dialog" aria-modal="true"><div class="sh-grip"></div>${html}</div>`;
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
  onMount && onMount(sheet);
}
function closeSheet() {
  sheet.classList.remove('open');
  setTimeout(() => { sheet.hidden = true; sheet.innerHTML = ''; }, 200);
}
const markDirty = () => { sheetDirty = true; };
sheet.addEventListener('input', markDirty);
sheet.addEventListener('change', markDirty);

// Tocar fora del full: si hi ha canvis sense desar, primer es pregunta
function dismissSheet() {
  if (sheet.hidden) return;
  const a = st().active;
  if (a && a.finishedAt) {
    // Final de sessió: es torna a la sessió i es conserva el que ja s'havia marcat
    if (sheet.keepDraft) sheet.keepDraft();
    closeSheet(); reopenSession(); render(); return;
  }
  const save = sheet.querySelector('.sh-actions .btn-primary');
  if (!sheetDirty || !sheet.dataset.guard || !save) { closeSheet(); return; }
  if (sheet.querySelector('.sh-warn')) return;
  const w = document.createElement('div');
  w.className = 'sh-warn';
  w.innerHTML = '<p>Tens canvis sense desar.</p><button type="button" class="btn-ghost">Descarta</button><button type="button" class="btn-primary">Desa</button>';
  const [no, yes] = w.querySelectorAll('button');
  no.onclick = () => closeSheet();
  yes.onclick = () => { w.remove(); save.click(); };
  sheet.querySelector('.sh-panel').appendChild(w);
}
sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-min]')) markDirty();
  if (e.target.matches('[data-close]')) dismissSheet();
  else if (e.target.closest('[data-close-btn]')) closeSheet();
});

function itemOptions(blockId, selected) {
  const b = S.findBlock(blockId);
  return `<option value="">${esc(b.name)} (general)</option>` + b.items.filter((i) => !i.archived).map((it) => `<option value="${it.id}" ${it.id === selected ? 'selected' : ''}>${esc(it.name)}</option>`).join('');
}
function blockOptions(sel) { return st().blocks.map((b) => `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${esc(b.name)}</option>`).join(''); }

// Final de sessió: resum + benestar
function openFinishSheet(existing) {
  const sess = existing || st().active;
  const segs = sess.segments.map((g) => ({ ...g, end: g.end ?? sess.finishedAt ?? now() }));
  const by = S.totalsBy(segs, (g) => (g.itemId ? g.itemId : 'b:' + g.blockId));
  const total = segs.reduce((a, g) => a + S.secs(g), 0);
  const wb = { ...(sess.wellbeing || {}) }; wb.zones = [...(wb.zones || [])];
  const rows = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => {
    const g = segs.find((x) => (x.itemId ? x.itemId : 'b:' + x.blockId) === k);
    const b = S.findBlock(g.blockId);
    return `<li style="--c:${b.color}"><span class="dot"></span>${esc(S.labelOf(g))}<b>${S.fmtDur(v)}</b></li>`;
  }).join('');

  const wbRow = (k) => `<div class="wb-row"><span>${WB[k].label}</span><div class="wb-opts">${WB[k].icons.map((ic, i) =>
    `<button type="button" class="wb-opt ${wb[k] === i + 1 ? 'on' : ''}" data-wb="${k}" data-v="${i + 1}" aria-label="${WB[k].names[i]}">${icon(ic, 26)}<small>${WB[k].names[i]}</small></button>`).join('')}</div></div>`;

  openSheet(`
    <h2>${existing ? 'Sessió' : 'Sessió acabada'}</h2>
    <p class="hero-num sm">${heroDur(total)}</p>
    <ul class="sum-list">${rows || '<li class="muted">No s\'ha registrat cap temps.</li>'}</ul>
    <h3>Com t'has trobat?</h3>
    <div class="wb">${Object.keys(WB).map(wbRow).join('')}</div>
    <div class="zones ${wb.tension >= 2 ? '' : 'hidden'}"><p class="small">On has notat tensió?</p>${ZONES.map((z) => `<button type="button" class="chip sm ${wb.zones.includes(z) ? 'on' : ''}" data-zone="${esc(z)}">${esc(z)}</button>`).join('')}</div>
    <label class="fld"><span>Nota (opcional)</span><textarea id="f-note" rows="2" placeholder="Què has après? Què has de repetir demà?">${esc(sess.note || '')}</textarea></label>
    <div class="sh-actions">
      ${existing ? '<button class="btn-ghost danger" id="f-del">Esborra</button>' : (segs.length ? '<button class="btn-ghost" id="f-back">Continua estudiant</button>' : '<button class="btn-ghost" id="f-discard">Descarta</button>')}
      <button class="btn-primary" id="f-save">${existing ? 'Desa' : 'Desa la sessió'}</button>
    </div>
    ${existing ? `<details class="seg-edit"><summary>Corregeix els temps</summary>${sess.segments.map((g, i) => `<div class="seg-line"><span>${esc(S.labelOf(g))}</span><input type="number" min="0" inputmode="numeric" data-seg="${i}" value="${Math.round(S.secs(g) / 60)}"> min</div>`).join('')}</details>` : ''}
  `, (el) => {
    el.querySelector('.sh-panel').addEventListener('click', (e) => {
      if (e.target.closest('[data-wb], [data-zone]')) markDirty();
      const o = e.target.closest('[data-wb]');
      if (o) {
        const k = o.dataset.wb, v = +o.dataset.v;
        wb[k] = wb[k] === v ? 0 : v;
        o.parentElement.querySelectorAll('.wb-opt').forEach((b) => b.classList.toggle('on', +b.dataset.v === wb[k]));
        if (k === 'tension') el.querySelector('.zones').classList.toggle('hidden', !(wb.tension >= 2));
      }
      const z = e.target.closest('[data-zone]');
      if (z) { const n = z.dataset.zone; wb.zones = wb.zones.includes(n) ? wb.zones.filter((x) => x !== n) : [...wb.zones, n]; z.classList.toggle('on'); }
    });
    const note = () => el.querySelector('#f-note').value.trim();
    el.keepDraft = existing ? null : () => S.update((s) => { if (s.active) { s.active.wellbeing = wb; s.active.note = note(); } });
    el.querySelector('#f-save').onclick = () => {
      if (existing) {
        S.update((s) => {
          const ss = s.sessions.find((x) => x.id === existing.id);
          ss.wellbeing = wb; ss.note = note();
          el.querySelectorAll('[data-seg]').forEach((inp) => {
            const g = ss.segments[+inp.dataset.seg];
            g.end = g.start + Math.max(0, +inp.value || 0) * 60000;
          });
          ss.segments = ss.segments.filter((g) => g.end > g.start);
          if (!ss.segments.length) s.sessions = s.sessions.filter((x) => x.id !== existing.id);
        });
      } else {
        commitSession(wb, note());
        toast('Sessió desada');
      }
      closeSheet(); render();
    };
    const back = el.querySelector('#f-back'); if (back) back.onclick = () => { el.keepDraft(); closeSheet(); reopenSession(); resumeSeg(); render(); };
    const dis = el.querySelector('#f-discard'); if (dis) dis.onclick = () => { discardSession(); closeSheet(); render(); };
    const del = el.querySelector('#f-del'); if (del) del.onclick = () => {
      if (!confirm('Vols esborrar aquesta sessió?')) return;
      S.update((s) => { s.sessions = s.sessions.filter((x) => x.id !== existing.id); }); closeSheet(); render();
    };
  });
}

// Compartir la setmana: imatge sòbria, sense hores ni comparatives. Res no surt del mòbil si l'alumne no ho envia.
function openShareSheet(mon) {
  const f = weekFacts(mon);
  const opts = { balance: true, goals: f.achieved.length > 0, phrase: f.reflection };
  openSheet(`
    <h2>Comparteix la setmana</h2>
    <p class="muted small">Una imatge per compartir el procés amb qui vulguis. No hi surten hores ni comparacions.</p>
    <canvas id="sh-canvas" class="share-canvas"></canvas>
    <label class="fld"><span>Una frase teva (opcional)</span><textarea id="sh-phrase" rows="2" maxlength="140" placeholder="p. ex. Aquesta setmana he après a estudiar més lent.">${esc(opts.phrase)}</textarea></label>
    <label class="switch"><input type="checkbox" id="sh-bal" checked><span>Equilibri entre blocs</span></label>
    <label class="switch"><input type="checkbox" id="sh-goals" ${opts.goals ? 'checked' : ''} ${f.achieved.length ? '' : 'disabled'}><span>Fites assolides${f.achieved.length ? ` (${f.achieved.length})` : ' (encara cap)'}</span></label>
    <div class="sh-actions"><button class="btn-ghost" id="sh-save">${icon('download', 18)} Desa</button><button class="btn-primary" id="sh-share">${icon('share', 18)} Comparteix</button></div>
  `, (el) => {
    const cv = el.querySelector('#sh-canvas');
    const redraw = () => drawCard(cv, mon, opts);
    redraw();
    let t;
    el.querySelector('#sh-phrase').addEventListener('input', (e) => { opts.phrase = e.target.value; clearTimeout(t); t = setTimeout(redraw, 250); });
    el.querySelector('#sh-bal').onchange = (e) => { opts.balance = e.target.checked; redraw(); };
    el.querySelector('#sh-goals').onchange = (e) => { opts.goals = e.target.checked; redraw(); };
    const blob = () => new Promise((r) => cv.toBlob(r, 'image/png'));
    const name = `setmana-${S.isoDate(mon.start)}.png`;
    el.querySelector('#sh-save').onclick = async () => {
      if (isNative) { await nativeShareFile(await blob(), name, 'Targeta de la setmana'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(await blob()); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    el.querySelector('#sh-share').onclick = async () => {
      if (isNative) { await nativeShareFile(await blob(), name, 'Targeta de la setmana'); return; }
      const file = new File([await blob()], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); } catch (e) { /* cancel·lat */ }
      } else { el.querySelector('#sh-save').click(); toast('Imatge desada'); }
    };
  }, { guard: false });
}

// Una setmana concreta pot començar un altre dia (la classe s'ha mogut). L'anterior s'allarga o s'escurça.
function openShiftSheet(key) {
  const base = S.parseISO(key);
  const cur = st().weekShift[key] || key;
  const min = S.isoDate(S.addDays(base, -4)), max = S.isoDate(S.addDays(base, 4));
  openSheet(`
    <h2>Inici d'aquesta setmana</h2>
    <p class="muted small">Normalment la setmana comença ${S.DAYS[P().weekStartDay || 0].toLowerCase()}, el dia de classe. Si aquesta setmana la classe és un altre dia, tria'l aquí: la setmana anterior s'allargarà o s'escurçarà fins aquest dia.</p>
    <label class="fld"><span>Primer dia de la setmana</span><input type="date" id="sw-date" value="${cur}" min="${min}" max="${max}"></label>
    <div class="sh-actions">
      ${st().weekShift[key] ? '<button class="btn-ghost" id="sw-reset">Torna al dia habitual</button>' : '<button class="btn-ghost" data-close-btn>Cancel·la</button>'}
      <button class="btn-primary" id="sw-save">Desa</button>
    </div>`, (el) => {
    el.querySelector('#sw-save').onclick = () => {
      const v = el.querySelector('#sw-date').value;
      if (!v || v < min || v > max) { toast('Tria un dia proper a l\'inici habitual'); return; }
      S.update((s) => { if (v === key) delete s.weekShift[key]; else s.weekShift[key] = v; });
      closeSheet(); render();
    };
    const r = el.querySelector('#sw-reset'); if (r) r.onclick = () => { S.update((s) => { delete s.weekShift[key]; }); closeSheet(); render(); };
  });
}

function openManualSheet() {
  const today = S.isoDate(new Date());
  const t = new Date();
  openSheet(`
    <h2>Afegir temps</h2>
    <p class="muted small">Per a l'estudi que no has cronometrat.</p>
    <div class="two"><label class="fld"><span>Dia</span><input type="date" id="m-date" value="${today}" max="${today}"></label>
    <label class="fld"><span>Hora d'inici</span><input type="time" id="m-time" value="${S.pad(Math.max(0, t.getHours() - 1))}:00"></label></div>
    <label class="fld"><span>Bloc</span><select id="m-block">${blockOptions(st().blocks[0].id)}</select></label>
    <label class="fld"><span>Què</span><select id="m-item">${itemOptions(st().blocks[0].id)}</select></label>
    <div class="fld"><span>Durada</span>
      <div class="quick">${[10, 15, 20, 30, 45, 60, 90].map((m) => `<button type="button" class="chip sm" data-min="${m}">${m}</button>`).join('')}</div>
      <div class="dur-in"><input type="number" id="m-min" inputmode="numeric" min="1" value="30"> min</div>
    </div>
    <div class="sh-actions">
      <button class="btn-ghost" id="m-more">Desa i afegeix-ne un altre</button>
      <button class="btn-primary" id="m-save">Desa</button>
    </div>
  `, (el) => {
    const blk = el.querySelector('#m-block'), itm = el.querySelector('#m-item'), min = el.querySelector('#m-min');
    blk.onchange = () => { itm.innerHTML = itemOptions(blk.value); };
    el.querySelectorAll('[data-min]').forEach((b) => { b.onclick = () => { min.value = b.dataset.min; el.querySelectorAll('[data-min]').forEach((x) => x.classList.toggle('on', x === b)); }; });
    const saveIt = () => {
      const m = +min.value; if (!m) { toast('Indica els minuts'); return false; }
      const [hh, mm] = (el.querySelector('#m-time').value || '12:00').split(':').map(Number);
      const d = S.parseISO(el.querySelector('#m-date').value || today); d.setHours(hh, mm, 0, 0);
      const start = d.getTime();
      S.update((s) => s.sessions.push({ id: S.uid(), start, end: start + m * 60000, manual: true, segments: [{ blockId: blk.value, itemId: itm.value || null, start, end: start + m * 60000 }] }));
      toast(`Afegits ${m} min`);
      return true;
    };
    el.querySelector('#m-save').onclick = () => { if (saveIt()) { closeSheet(); render(); } };
    el.querySelector('#m-more').onclick = () => { if (saveIt()) { sheetDirty = false; render(); } };
  });
}

function openGoalSheet(weekKey, blockId, goal) {
  const g = goal || { blockId, itemId: null, text: '', targetMin: null };
  openSheet(`
    <h2>${goal ? 'Objectiu' : 'Nou objectiu'}</h2>
    <label class="fld"><span>Bloc</span><select id="g-block">${blockOptions(g.blockId)}</select></label>
    <label class="fld"><span>Apartat (opcional)</span><select id="g-item">${itemOptions(g.blockId, g.itemId)}</select></label>
    <label class="fld"><span>Objectiu</span><textarea id="g-text" rows="2" placeholder="p. ex. Re major en tres octaves a ♩=80 amb afinació estable">${esc(g.text)}</textarea></label>
    <label class="fld"><span>Temps per a la setmana (opcional)</span>
      <div class="quick">${[30, 60, 90, 120, 180, 240].map((m) => `<button type="button" class="chip sm ${g.targetMin === m ? 'on' : ''}" data-min="${m}">${m >= 60 ? (m / 60).toString().replace('.', ',') + ' h' : m + ' min'}</button>`).join('')}</div>
      <div class="dur-in"><input type="number" id="g-min" inputmode="numeric" min="0" value="${g.targetMin || ''}" placeholder="—"> min</div></label>
    <p class="muted small">Amb temps: el % es calcula sol. Sense temps: marques tu l'avenç tocant el cercle (25 %, 50 %…).</p>
    <div class="sh-actions">
      ${goal ? '<button class="btn-ghost danger" id="g-del">Esborra</button>' : '<button class="btn-ghost" data-close-btn>Cancel·la</button>'}
      <button class="btn-primary" id="g-save">Desa</button>
    </div>
  `, (el) => {
    const blk = el.querySelector('#g-block'), itm = el.querySelector('#g-item'), min = el.querySelector('#g-min');
    blk.onchange = () => { itm.innerHTML = itemOptions(blk.value); };
    el.querySelectorAll('[data-min]').forEach((b) => { b.onclick = () => { min.value = b.dataset.min; el.querySelectorAll('[data-min]').forEach((x) => x.classList.toggle('on', x === b)); }; });
    el.querySelector('#g-save').onclick = () => {
      const text = el.querySelector('#g-text').value.trim();
      if (!text && !itm.value) { toast('Escriu l\'objectiu'); return; }
      S.update((s) => {
        const w = S.weekData(weekKey);
        const data = { blockId: blk.value, itemId: itm.value || null, text, targetMin: +min.value || null };
        if (goal) Object.assign(w.goals.find((x) => x.id === goal.id), data);
        else w.goals.push({ id: S.uid(), ...data, log: [] });
      });
      closeSheet(); render();
    };
    const del = el.querySelector('#g-del'); if (del) del.onclick = () => {
      const i = S.weekData(weekKey).goals.findIndex((x) => x.id === goal.id);
      S.update(() => { S.weekData(weekKey).goals.splice(i, 1); });
      closeSheet(); render();
      undoToast('Objectiu esborrat', () => S.update(() => { S.weekData(weekKey).goals.splice(i, 0, goal); }));
    };
  });
}

function openLessonSheet(weekKey, idx) {
  const w = S.weekData(weekKey);
  const l = idx != null ? w.lessons[idx] : { date: S.isoDate(new Date()), notes: '', tasks: [] };
  openSheet(`
    <h2>Classe</h2>
    <label class="fld"><span>Dia</span><input type="date" id="l-date" value="${esc(l.date)}"></label>
    <label class="fld"><span>Què hem treballat</span><textarea id="l-notes" rows="3" placeholder="Obres, passatges, indicacions…">${esc(l.notes)}</textarea></label>
    <label class="fld"><span>Tasques per a la setmana (una per línia)</span><textarea id="l-tasks" rows="4" placeholder="Estudiar lent els compassos 34–52\nPreparar la cadència de memòria">${esc((l.tasks || []).map((t) => t.text).join('\n'))}</textarea></label>
    <label class="switch"><input type="checkbox" id="l-auto" ${idx == null ? 'checked' : ''}><span>Converteix les tasques noves en objectius</span></label>
    <div class="sh-actions">
      ${idx != null ? '<button class="btn-ghost danger" id="l-del">Esborra</button>' : '<button class="btn-ghost" data-close-btn>Cancel·la</button>'}
      <button class="btn-primary" id="l-save">Desa</button>
    </div>`, (el) => {
    el.querySelector('#l-save').onclick = () => {
      const lines = el.querySelector('#l-tasks').value.split('\n').map((x) => x.trim()).filter(Boolean);
      const auto = el.querySelector('#l-auto').checked;
      S.update(() => {
        const old = new Map((l.tasks || []).map((t) => [t.text, t]));
        const tasks = lines.map((text) => old.get(text) || { text, goalId: null });
        const nl = { date: el.querySelector('#l-date').value, notes: el.querySelector('#l-notes').value.trim(), tasks };
        if (auto) for (const t of tasks) if (!t.goalId) {
          const gid = S.uid();
          w.goals.push({ id: gid, blockId: guessBlock(t.text), itemId: null, text: t.text, targetMin: null, log: [], fromLesson: true });
          t.goalId = gid;
        }
        if (idx != null) w.lessons[idx] = nl; else w.lessons.push(nl);
      });
      closeSheet(); render();
    };
    const del = el.querySelector('#l-del'); if (del) del.onclick = () => { S.update(() => { S.weekData(weekKey).lessons.splice(idx, 1); }); closeSheet(); render(); undoToast('Classe esborrada', () => S.update(() => { S.weekData(weekKey).lessons.splice(idx, 0, l); })); };
  });
}

// Endevina el bloc d'una tasca de classe segons les paraules (es pot canviar després)
function guessBlock(text) {
  const t = normalize(text);
  for (const b of st().blocks) {
    if (t.includes(normalize(b.name))) return b.id;
    for (const it of b.items) if (it.name && t.includes(normalize(it.name))) return b.id;
  }
  if (/escal|arpeg|doble|arc|afinaci|vibrat|canvi/.test(t)) return st().blocks[0].id;
  if (/estudi|popper|duport|piatti|franchomme/.test(t)) return st().blocks[1].id;
  return st().blocks[2] ? st().blocks[2].id : st().blocks[0].id;
}

function openEventSheet(ev) {
  const e = ev || { date: '', type: 'audicio', title: '' };
  openSheet(`
    <h2>${ev ? 'Data clau' : 'Nova data clau'}</h2>
    <label class="fld"><span>Tipus</span><select id="e-type">${Object.entries(EV_TYPES).map(([k, v]) => `<option value="${k}" ${k === e.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="fld"><span>Data</span><input type="date" id="e-date" value="${esc(e.date)}"></label>
    <label class="fld"><span>Descripció</span><input id="e-title" value="${esc(e.title)}" placeholder="p. ex. Examen de tècnica · Audició de Bach"></label>
    <div class="sh-actions">
      ${ev ? '<button class="btn-ghost danger" id="e-del">Esborra</button>' : '<button class="btn-ghost" data-close-btn>Cancel·la</button>'}
      <button class="btn-primary" id="e-save">Desa</button>
    </div>`, (el) => {
    el.querySelector('#e-save').onclick = () => {
      const date = el.querySelector('#e-date').value; if (!date) { toast('Tria una data'); return; }
      const data = { date, type: el.querySelector('#e-type').value, title: el.querySelector('#e-title').value.trim() };
      S.update((s) => { if (ev) Object.assign(s.events.find((x) => x.id === ev.id), data); else s.events.push({ id: S.uid(), ...data }); });
      closeSheet(); render();
    };
    const del = el.querySelector('#e-del'); if (del) del.onclick = () => { S.update((s) => { s.events = s.events.filter((x) => x.id !== ev.id); }); closeSheet(); render(); undoToast('Data esborrada', () => S.update((s) => { s.events.push(ev); })); };
  });
}

function openQuickItem(blockId) {
  const b = S.findBlock(blockId);
  openSheet(`
    <h2>Nou a ${esc(b.name.toLowerCase())}</h2>
    <label class="fld"><span>Nom</span><input id="q-name" placeholder="${blockId === 'obr' ? 'p. ex. Haydn, Concert en Do M — I' : blockId === 'est' ? 'p. ex. Popper 13' : 'Nom'}"></label>
    <label class="fld"><span>Paraula de veu</span><input id="q-voice" placeholder="p. ex. haydn" autocapitalize="off"></label>
    <p class="muted small">Ho diràs així: «${esc(Wake())} <i>paraula</i>». Si ho deixes en blanc, es farà servir la primera paraula del nom.</p>
    <div class="sh-actions"><button class="btn-ghost" data-close-btn>Cancel·la</button><button class="btn-primary" id="q-save">Afegeix</button></div>`, (el) => {
    const n = el.querySelector('#q-name'); setTimeout(() => n.focus(), 250);
    el.querySelector('#q-save').onclick = () => {
      const name = n.value.trim(); if (!name) return;
      const v = el.querySelector('#q-voice').value.trim() || defaultVoice(name);
      const id = S.uid();
      S.update(() => { b.items.push({ id, name, voice: v }); });
      configureVoice();
      closeSheet();
      if (st().active && ui.tab === 'avui') switchTo(blockId, id);
      render();
    };
  });
}
// Canviar un bloc o un apartat
function openNameSheet({ title, name, voiceWord, extra = '', onSave, onMount }) {
  openSheet(`
    <h2>${title}</h2>
    <label class="fld"><span>Nom</span><input id="n-name" value="${esc(name)}" autocomplete="off"></label>
    <label class="fld"><span>Paraula de veu</span><input id="n-voice" value="${esc(voiceWord)}" autocapitalize="off" autocomplete="off"></label>
    <p class="warn-txt" id="n-warn" hidden></p>
    <p class="muted small">És el que diràs després de «${esc(Wake())}».</p>
    <div class="sh-actions">${extra || '<button class="btn-ghost" data-close-btn>Cancel·la</button>'}<button class="btn-primary" id="n-save">Desa</button></div>`, (el) => {
    const v = el.querySelector('#n-voice'), warn = el.querySelector('#n-warn');
    const check = () => {
      const bad = badVoice(normalize(v.value));
      warn.hidden = !bad.length;
      warn.textContent = bad.length ? `No es reconeixerà «${bad.join(' ')}». Prova una paraula més comuna, com el compositor o un número («obra u»).` : '';
    };
    v.addEventListener('input', check); check();
    el.querySelector('#n-save').onclick = () => {
      const n = el.querySelector('#n-name').value.trim();
      if (!n) { toast('Escriu un nom'); return; }
      S.update(() => onSave(n, normalize(v.value)));
      configureVoice(); closeSheet(); render();
    };
    onMount && onMount(el);
  });
}
function openBlockSheet(id) {
  const b = S.findBlock(id);
  openNameSheet({ title: 'Bloc', name: b.name, voiceWord: b.voice || '', onSave: (n, v) => { b.name = n; b.voice = v; } });
}
function openItemSheet(id) {
  const { block, item } = S.findItem(id);
  // Un apartat amb temps registrat s'arxiva (l'historial es conserva); si no s'ha fet servir mai, s'esborra
  const used = allUses(id);
  openNameSheet({
    title: 'Apartat', name: item.name, voiceWord: item.voice || '',
    extra: `<button class="btn-ghost ${used || item.archived ? '' : 'danger'}" id="n-arch">${item.archived ? 'Recupera' : used ? 'Arxiva' : 'Esborra'}</button>`,
    onSave: (n, v) => { item.name = n; item.voice = v || defaultVoice(n); },
    onMount: (el) => {
      el.querySelector('#n-arch').onclick = () => {
        const i = block.items.indexOf(item);
        const was = !!item.archived;
        const del = !used && !was;
        S.update(() => { if (del) block.items.splice(i, 1); else item.archived = !was; });
        configureVoice(); closeSheet(); render();
        if (!was) undoToast(del ? 'Apartat esborrat' : 'Apartat arxivat', () => { S.update(() => { if (del) block.items.splice(i, 0, item); else item.archived = false; }); configureVoice(); });
      };
    },
  });
}
function allUses(id) {
  return S.allSegments().some((g) => g.itemId === id) || Object.values(st().weeks).some((w) => (w.goals || []).some((g) => g.itemId === id));
}
function defaultVoice(name) {
  const w = normalize(name).split(' ').filter((x) => x.length > 2);
  return w[0] || normalize(name);
}

// ---------------------------------------------------------------- mode concentració
async function focusMode() {
  keepAwake(true);
  if (isAndroid && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { /* */ }
  }
  if (isIOS && P().focusShortcut) {
    ui.focusOn = !ui.focusOn;
    location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(P().focusShortcut);
    render();
    return;
  }
  if (ui.focusOn) { ui.focusOn = false; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); render(); return; }
  openSheet(`
    <h2>Mode concentració</h2>
    ${isIOS ? `<p>Activa <b>No molestar</b>: llisca cap avall des de la cantonada superior dreta i toca <b>Concentració</b>.</p>
      <p class="muted small">Pots fer que aquest botó ho faci sol amb una drecera. Ho trobaràs a Ajustos → Mode concentració.</p>`
    : `<p>Activa <b>No molestis</b> perquè res no t'interrompi: llisca dues vegades cap avall des de dalt i toca <b>No molestis</b>.</p>
      <p class="muted small">La pantalla es mantindrà encesa mentre estudies.</p>`}
    <div class="sh-actions"><button class="btn-ghost" data-close-btn>Ara no</button><button class="btn-primary" id="fo-ok">${icon('check', 18)} Fet</button></div>`, (el) => {
    el.querySelector('#fo-ok').onclick = () => { ui.focusOn = true; closeSheet(); if (!st().active) startSession(); render(); };
  });
}
function focusOffReminder() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  openSheet(`<h2>Has acabat</h2><p>Recorda desactivar <b>${isIOS ? 'No molestar' : 'No molestis'}</b> per tornar a rebre notificacions.</p>
    <div class="sh-actions">${isIOS && P().focusShortcut ? '<button class="btn-ghost" id="fo-sc">Executa la drecera</button>' : ''}<button class="btn-primary" data-close-btn>D'acord</button></div>`, (el) => {
    const b = el.querySelector('#fo-sc'); if (b) b.onclick = () => { location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(P().focusShortcut); closeSheet(); };
  });
}

// ---------------------------------------------------------------- còpia de seguretat
async function exportBackup() {
  const data = S.exportJSON();
  const name = `assistent-estudi-${S.isoDate(new Date())}.json`;
  const file = new File([data], name, { type: 'application/json' });
  try {
    if (isNative) {
      await nativeShareFile(file, name, 'Còpia de l\'Assistent d\'estudi');
    } else if (navigator.canShare && navigator.canShare({ files: [file] }) && (isIOS || isAndroid)) {
      await navigator.share({ files: [file], title: 'Còpia de l\'Assistent d\'estudi' });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    S.update((s) => { s.profile.lastBackup = now(); });
    toast('Còpia preparada');
    render();
  } catch (e) { if (e.name !== 'AbortError') toast('No s\'ha pogut exportar'); }
}
async function importBackup(file) {
  try {
    const data = S.parseBackup(await file.text());
    const n = data.sessions.length;
    if (!confirm(`Aquesta còpia té ${n} sessions. Substituirà totes les dades actuals. Continuar?`)) return;
    S.replaceAll(data); configureVoice(); toast('Dades recuperades'); render();
  } catch (e) { alert(e.message || 'Fitxer no vàlid'); }
}

// ---------------------------------------------------------------- esdeveniments
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const act = el.dataset.act;
  if (el.tagName === 'A') e.preventDefault();
  switch (act) {
    case 'go': ui.tab = el.dataset.tab; if (el.dataset.weekTab) { ui.weekTab = el.dataset.weekTab; ui.weekOffset = 0; } window.scrollTo(0, 0); render(); break;
    case 'start': startSession(); render(); break;
    case 'manual': openManualSheet(); break;
    case 'focus': focusMode(); break;
    case 'switch': switchTo(el.dataset.block, el.dataset.item || null); render(); break;
    case 'pause': pauseSeg(); render(); break;
    case 'resume': resumeSeg(); render(); break;
    case 'finish': finishSession(); render(); break;
    case 'discard': if (confirm('Vols descartar aquesta sessió? No es desarà res.')) { discardSession(); render(); } break;
    case 'quick-item': openQuickItem(el.dataset.block); break;
    case 'voice-on': S.update((s) => { s.profile.voiceEnabled = true; }); startVoice(); render(); break;
    case 'voice-start': startVoice(); break;
    case 'voice-stop': voice.stop(); break;
    case 'banner-undo': undoVoice(); break;
    case 'banner-no': ui.banner = null; renderBanner(); break;
    case 'banner-stop': ui.banner = null; finishSession(); render(); break;
    case 'voice-test': if (voice.listening) { voice.stop(); ui.voiceTest = false; render(); } else { ui.heard = ''; ui.voiceTest = true; startVoice().then(render); } break;
    case 'edit-session': { const s = st().sessions.find((x) => x.id === el.dataset.id); if (s) openFinishSheet(s); break; }
    case 'week-tab': ui.weekTab = el.dataset.k; window.scrollTo(0, 0); render(); break;
    case 'set-page': openSetPage(el.dataset.k); break;
    case 'set-back': history.back(); break;
    case 'edit-block': openBlockSheet(el.dataset.id); break;
    case 'edit-item': openItemSheet(el.dataset.id); break;
    case 'week': ui.weekOffset += +el.dataset.d; render(); break;
    case 'add-goal': openGoalSheet(el.dataset.week, el.dataset.block); break;
    case 'edit-goal': { const g = S.weekData(el.dataset.week).goals.find((x) => x.id === el.dataset.id); openGoalSheet(el.dataset.week, g.blockId, g); break; }
    case 'goal-step': {
      S.update(() => {
        const w = S.weekData(el.dataset.week); const g = w.goals.find((x) => x.id === el.dataset.id);
        const per = S.periodOfKey(el.dataset.week); const mon = per.start;
        const cur = S.goalProgress(g, per);
        const nextV = cur >= 100 ? 0 : Math.min(100, Math.floor(cur / 25) * 25 + 25);
        // l'avenç es data avui (o dins la setmana si se n'està revisant una d'anterior)
        const t = Math.min(now(), per.end.getTime() - 1000);
        g.log = [...(g.log || []), { t: Math.max(t, mon.getTime()), v: nextV }];
      });
      feedback(true); render(); break;
    }
    case 'carry': {
      const key = el.dataset.week; const prev = S.shiftPeriod(S.periodOfKey(key), -1); const pk = prev.key;
      S.update((s) => {
        const w = S.weekData(key); const carried = new Set(w.goals.map((g) => g.carriedFrom));
        for (const g of s.weeks[pk].goals) if (S.goalProgress(g, prev) < 100 && !carried.has(g.id)) {
          w.goals.push({ ...g, id: S.uid(), log: [], carriedFrom: g.id });
        }
      });
      render(); break;
    }
    case 'shift-week': openShiftSheet(el.dataset.week); break;
    case 'share-week': openShareSheet(S.periodOfKey(el.dataset.week)); break;
    case 'add-lesson': openLessonSheet(el.dataset.week); break;
    case 'edit-lesson': openLessonSheet(el.dataset.week, +el.dataset.i); break;
    case 'task-goal': {
      S.update(() => {
        const w = S.weekData(el.dataset.week); const t = w.lessons[+el.dataset.i].tasks[+el.dataset.j];
        const gid = S.uid();
        w.goals.push({ id: gid, blockId: guessBlock(t.text), itemId: null, text: t.text, targetMin: null, log: [], fromLesson: true });
        t.goalId = gid;
      });
      toast('Afegit als objectius'); render(); break;
    }
    case 'add-event': openEventSheet(); break;
    case 'edit-event': openEventSheet(st().events.find((x) => x.id === el.dataset.id)); break;
    case 'export': exportBackup(); break;
    case 'wipe':
      if (confirm('S\'esborraran totes les sessions, objectius i ajustos d\'aquest dispositiu. Segur?') && confirm('Últim avís: no es pot desfer. Has fet còpia de seguretat?')) { S.resetAll(); render(); }
      break;
    default: break;
  }
});

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (ui.voiceTest && b.dataset.tab !== 'ajustos') { ui.voiceTest = false; if (!st().active) voice.stop(); }
  if (ui.setPage) { leaveSetPage(); history.back(); }
  ui.tab = b.dataset.tab; if (ui.tab === 'setmana' && b.classList.contains('on')) ui.weekOffset = 0;
  window.scrollTo(0, 0); render();
});

// Camps editables: es desen en sortir del camp (change), sense redibuixar mentre s'escriu
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.act === 'import' && t.files[0]) { importBackup(t.files[0]); t.value = ''; return; }
  if (t.dataset.prof) {
    const k = t.dataset.prof;
    let v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (+t.value || 0) : t.value.trim();
    if (k === 'assistantName') v = normalize(v).split(' ').slice(0, 2).join(' ') || 'crono';
    if (k === 'weekStartDay') { S.setWeekStartDay(+t.value); ui.weekOffset = 0; toast(`La setmana comença ${S.DAYS[+t.value].toLowerCase()}`); render(); return; }
    S.update((s) => { s.profile[k] = v; });
    if (k === 'voiceEnabled' && v) { ensureVocab(); }
    if (k === 'voiceEnabled' && !v) voice.stop();
    configureVoice(); render(); return;
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.bind) { const w = S.weekData(t.dataset.week); w[t.dataset.bind] = t.value; S.saveQuiet(); }
});

async function ensureVocab() {
  if (ui.vocabReady) return;
  try { await loadVocabulary(); ui.vocabReady = true; if (ui.tab === 'ajustos') render(); } catch (e) { /* sense connexió: s'intentarà més tard */ }
}

// ---------------------------------------------------------------- inici
installTooltips(document.body);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (!isNative && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
if (P().voiceEnabled) ensureVocab();
if (st().active && st().active.finishedAt) {
  setTimeout(() => openFinishSheet(), 300);
} else if (st().active) {
  // Sessió recuperada després de tancar l'app: el segment obert continua comptant des de l'hora d'inici
  keepAwake(true);
}
configureVoice();
render();

// Avís de versió nova (només a l'APK; la web s'actualitza sola). Mai durant una sessió.
if (isNative) {
  const askUpdate = async () => {
    if (st().active || document.visibilityState !== 'visible') return;
    if (await checkUpdate(APP_VERSION) && ui.tab === 'avui' && !st().active) render();
  };
  setTimeout(askUpdate, 3000);
  document.addEventListener('visibilitychange', askUpdate);
}

// Per a proves
window.__app = { S, ui, voice, render };
