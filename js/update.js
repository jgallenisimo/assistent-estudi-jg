// Avís de versió nova a l'app Android. Es mira la darrera Release de GitHub, i no el número de la web,
// perquè l'avís no surti mai abans que l'APK es pugui baixar.
const LATEST = 'https://api.github.com/repos/jgallenisimo/assistent-estudi-jg/releases/latest';
export const INSTALL_URL = 'https://jgallenisimo.github.io/assistent-estudi-jg/instala/';
const KEY = 'assistent-estudi:update'; // { t: darrera consulta, v: versió publicada }
const EVERY = 6 * 3600 * 1000;
let asking = false;

function saved() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}

export function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split('.').map(Number));
  for (let i = 0; i < 3; i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

// La versió nova que s'ha d'avisar, o null. Sense connexió no s'avisa, perquè no es podria baixar.
export function updateVersion(current) {
  const { v } = saved();
  return navigator.onLine && v && isNewer(v, current) ? v : null;
}

// Consulta com a molt cada 6 hores. Retorna true si l'avís ha canviat. Si falla, no passa res.
export async function checkUpdate(current) {
  const age = Date.now() - (saved().t || 0);
  if (asking || !navigator.onLine || (age >= 0 && age < EVERY)) return false;
  asking = true;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(LATEST, { cache: 'no-cache', signal: ctl.signal });
    if (!r.ok) return false;
    const rel = await r.json();
    const v = /^v?(\d+(?:\.\d+){0,2})$/.exec(rel.tag_name || '')?.[1];
    if (!v || !rel.assets.some((a) => /\.apk$/.test(a.name))) return false;
    const before = updateVersion(current);
    localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), v }));
    return updateVersion(current) !== before;
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
    asking = false;
  }
}
