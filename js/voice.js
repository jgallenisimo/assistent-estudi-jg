// Assistent d'estudi · ordres de veu
// Reconeixement local (Vosk, model català petit) que funciona dins el dispositiu i sense connexió.
// Només s'escolten frases tancades («pep escales», «pep pausa»...), de manera que la música
// i les converses es descarten com a so desconegut.

const MODEL_URL = new URL('../models/ca.tar.gz', import.meta.url).href;
const WORDS_URL = new URL('../models/ca-words.txt.gz', import.meta.url).href;
const VOSK_URL = new URL('../vendor/vosk.js', import.meta.url).href;

export const COMMANDS = {
  pause: ['pausa', 'descans', 'para'],
  resume: ['continua', 'segueix'],
  stop: ['fi', 'acaba', 'prou'],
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
    this.wake = 'pep'; this.requireWake = true;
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
  configure({ wake, requireWake, targets }) {
    this.wake = normalize(wake) || 'pep';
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
    // L'ordre és el que ve després de la darrera aparició del nom («… pep escales»)
    const toks = text.split(' ');
    const wi = toks.lastIndexOf(this.wake);
    let rest = null, used = words;
    if (wi >= 0 && wi < toks.length - 1) { rest = toks.slice(wi + 1).join(' '); used = words.slice(-(toks.length - wi)); }
    else if (!this.requireWake) rest = text;
    if (!rest) return;
    // Confiança mínima: evita que un fragment musical es confongui amb una ordre
    if (used.length) {
      const avg = used.reduce((a, w) => a + (w.conf ?? 1), 0) / used.length;
      if (avg < 0.55) return;
    }
    const t = this.targets.find((x) => x.phrase === rest);
    if (!t) return;
    const key = JSON.stringify(t.action);
    const now = Date.now();
    if (this.lastFire.key === key && now - this.lastFire.t < 2500) return;
    this.lastFire = { key, t: now };
    this.onCommand(t.action, t.phrase);
  }
}
