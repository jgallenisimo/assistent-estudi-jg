// Assistent d'estudi · ordres de veu
// Reconeixement local (Vosk, model català petit) que funciona dins el dispositiu i sense connexió.
// Només s'escolten frases tancades («crono escales», «crono pausa»...), de manera que la música
// i les converses es descarten com a so desconegut.

// A l'app Android els fitxers .gz es descomprimirien en empaquetar-los; s'hi copien amb el nom acabat en .bin.
const NATIVE = !!(globalThis.Capacitor && globalThis.Capacitor.isNativePlatform && globalThis.Capacitor.isNativePlatform());
const SUFFIX = NATIVE || globalThis.__forceBin ? '.bin' : '';
const MODEL_URL = new URL('../models/ca.tar.gz' + SUFFIX, import.meta.url).href;
const WORDS_URL = new URL('../models/ca-words.txt.gz' + SUFFIX, import.meta.url).href;
const VOSK_URL = new URL('../vendor/vosk.js', import.meta.url).href;

export const COMMANDS = {
  pause: ['pausa', 'descans', 'para'],
  resume: ['continua', 'segueix'],
  stop: ['fi', 'acaba', 'prou'],
};

// Llindars de confiança: com més alts, menys falsos positius (però cal parlar més clar)
// Filtres contra falsos positius (la música es pot confondre amb una ordre):
// - gap: silenci mínim (s) entre el so anterior i el nom de l'assistent (quan parlem, primer parem de tocar)
// - clean: l'ordre ha de ser tota la frase, sense cap so reconegut abans
// - durades plausibles per a paraules parlades
export const THRESHOLDS = {
  relaxed: { wake: 0.6, avg: 0.55, gap: 0, clean: false, maxWord: 2.5 },
  normal: { wake: 0.85, avg: 0.8, gap: 0.3, clean: false, maxWord: 1.3 },
  strict: { wake: 0.95, avg: 0.9, gap: 0.6, clean: true, maxWord: 1.1 },
};

export function normalize(s) {
  return (s || '').toLowerCase()
    .replace(/[’'`´]/g, ' ')
    .replace(/l·l/g, 'l·l')
    .replace(/[^a-zàáèéíïòóúüçñ·0-9 ]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

let vocab = null;
export async function loadVocabulary() {
  if (vocab) return vocab;
  const res = await fetch(WORDS_URL);
  if (!res.ok) throw new Error('No s\'ha pogut carregar el vocabulari');
  let text;
  if ('DecompressionStream' in window) {
    const stream = res.body.pipeThrough(new DecompressionStream('gzip'));
    text = await new Response(stream).text();
  } else {
    throw new Error('Aquest navegador no pot llegir el vocabulari');
  }
  vocab = new Set(text.split('\n'));
  return vocab;
}

// Retorna les paraules que el reconeixedor no coneix (si el vocabulari està carregat)
export function unknownWords(phrase) {
  if (!vocab) return [];
  return normalize(phrase).split(' ').filter((w) => w && !vocab.has(w));
}

let VoskLib = null;
function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.Vosk) return res(window.Vosk);
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(window.Vosk); s.onerror = () => rej(new Error('No s\'ha pogut carregar el motor de veu'));
    document.head.appendChild(s);
  });
}

export class VoiceControl {
  constructor({ onCommand, onStatus, onHeard }) {
    this.onCommand = onCommand;
    this.onStatus = onStatus || (() => {});
    this.onHeard = onHeard || (() => {});
    this.model = null; this.rec = null; this.ctx = null; this.stream = null; this.node = null;
    this.targets = []; // [{phrase, action}]
    this.wake = 'crono'; this.requireWake = true; this.th = THRESHOLDS.normal;
    this.log = [];
    this.listening = false;
    this.lastFire = { key: '', t: 0 };
  }

  get ready() { return !!this.model; }

  async loadModel() {
    if (this.model) return;
    this.onStatus('loading', 'Carregant el motor de veu…');
    VoskLib = VoskLib || await loadScript(VOSK_URL);
    this.model = await VoskLib.createModel(MODEL_URL, -1);
    this.model.on('error', (m) => this.onStatus('error', m.error));
  }

  // targets: [{phrase:'escales', action:{type:'item', blockId, itemId}}]
  configure({ wake, requireWake, targets, sensitivity }) {
    this.wake = normalize(wake) || 'crono';
    this.th = THRESHOLDS[sensitivity] || THRESHOLDS.normal;
    this.requireWake = requireWake !== false;
    const cmd = [];
    for (const [type, words] of Object.entries(COMMANDS)) for (const w of words) cmd.push({ phrase: w, action: { type } });
    this.targets = [...targets.map((t) => ({ ...t, phrase: normalize(t.phrase) })).filter((t) => t.phrase), ...cmd];
    if (this.listening) this.buildRecognizer();
  }

  grammar() {
    const g = new Set();
    for (const t of this.targets) {
      g.add(`${this.wake} ${t.phrase}`);
      if (!this.requireWake) g.add(t.phrase);
    }
    g.add('[unk]');
    return JSON.stringify([...g]);
  }

  buildRecognizer() {
    if (!this.model || !this.ctx) return;
    if (this.rec) { try { this.rec.remove(); } catch (e) { /* */ } }
    const rec = new this.model.KaldiRecognizer(this.ctx.sampleRate, this.grammar());
    rec.setWords(true);
    rec.on('result', (m) => this.handle(m.result));
    rec.on('partialresult', (m) => { if (m.result.partial) this.onHeard(m.result.partial, true); });
    this.rec = rec;
  }

  async start() {
    await this.loadModel();
    if (this.listening) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: false,
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.buildRecognizer();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    this.node.onaudioprocess = (ev) => {
      try { this.rec && this.rec.acceptWaveform(ev.inputBuffer); } catch (e) { /* */ }
    };
    src.connect(this.node);
    // Cal connectar a la sortida perquè alguns navegadors processin l'àudio; el guany a zero evita retorn.
    const mute = this.ctx.createGain(); mute.gain.value = 0;
    this.node.connect(mute); mute.connect(this.ctx.destination);
    this.listening = true;
    this.onStatus('listening', 'Escoltant');
  }

  async stop() {
    this.listening = false;
    try { this.node && this.node.disconnect(); } catch (e) { /* */ }
    try { this.stream && this.stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* */ }
    try { this.ctx && await this.ctx.close(); } catch (e) { /* */ }
    try { this.rec && this.rec.remove(); } catch (e) { /* */ }
    this.node = this.stream = this.ctx = this.rec = null;
    this.onStatus('off', 'Veu desactivada');
  }

  // iOS i alguns Android suspenen l'àudio quan la pantalla s'apaga; el reprenem en tornar.
  async revive() {
    if (this.listening && this.ctx && this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch (e) { /* */ }
    }
  }

  handle(result) {
    const raw = (result.text || '').replace(/\[unk\]/g, ' ');
    const text = normalize(raw);
    if (!text) return;
    const words = (result.result || []).filter((w) => w.word !== '[unk]');
    this.onHeard(text, false);
    // L'ordre és el que ve després de la darrera aparició del nom («… crono escales»). El nom pot tenir dues paraules.
    const toks = text.split(' ');
    const wt = this.wake.split(' ');
    let wi = -1;
    for (let i = toks.length - wt.length; i >= 0; i--) if (wt.every((w, j) => toks[i + j] === w)) { wi = i; break; }
    let rest = null, used = words, wakeConf = 1;
    if (wi >= 0 && wi + wt.length < toks.length) {
      rest = toks.slice(wi + wt.length).join(' ');
      used = words.slice(-(toks.length - wi));
      const ww = used.slice(0, wt.length);
      wakeConf = ww.length ? Math.min(...ww.map((w) => w.conf ?? 1)) : 1;
    } else if (!this.requireWake) rest = text;
    if (!rest) return;
    const avg = used.length ? used.reduce((a, w) => a + (w.conf ?? 1), 0) / used.length : 1;
    const known = this.targets.some((x) => x.phrase === rest);
    // Temps (en segons) dins la frase reconeguda, amb els [unk] inclosos
    const all = result.result || [];
    const firstCmd = all.length - used.length;
    const prev = firstCmd > 0 ? all[firstCmd - 1] : null;
    const gap = prev && used[0] && used[0].start != null ? used[0].start - prev.end : 99;
    const longest = used.reduce((m, w) => Math.max(m, (w.end ?? 0) - (w.start ?? 0)), 0);
    let why = '';
    if (!known) why = 'desconeguda';
    else if (wakeConf < this.th.wake || avg < this.th.avg) why = 'poca confiança';
    else if (this.th.clean && firstCmd > 0) why = 'hi havia so abans';
    else if (gap < this.th.gap) why = 'sense pausa abans del nom';
    else if (longest > this.th.maxWord) why = 'massa llarga';
    const accepted = !why;
    this.log.unshift({ t: Date.now(), text, wake: +wakeConf.toFixed(2), avg: +avg.toFixed(2), gap: gap === 99 ? null : +gap.toFixed(2), accepted, why });
    this.log.length = Math.min(this.log.length, 30);
    // Confiança mínima: evita que un fragment musical es confongui amb una ordre
    if (!accepted) return;
    const t = this.targets.find((x) => x.phrase === rest);
    if (!t) return;
    const key = JSON.stringify(t.action);
    const now = Date.now();
    if (this.lastFire.key === key && now - this.lastFire.t < 2500) return;
    this.lastFire = { key, t: now };
    this.onCommand(t.action, t.phrase);
  }
}
