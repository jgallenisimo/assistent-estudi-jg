// Ponts amb l'app Android (Capacitor). A la versió web no fan res i es fa servir l'API del navegador.
const Cap = globalThis.Capacitor;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const plug = (n) => (isNative && Cap.Plugins ? Cap.Plugins[n] : null);

export async function nativeKeepAwake(on) {
  const k = plug('KeepAwake');
  if (!k) return false;
  try { on ? await k.keepAwake() : await k.allowSleep(); } catch (e) { /* */ }
  return true;
}

function toBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

// Desa el fitxer a la memòria cau de l'app i obre el diàleg de compartir d'Android
// (des d'allà es pot desar a Drive, enviar per correu, WhatsApp...).
export async function nativeShareFile(blob, name, title) {
  const fs = plug('Filesystem'), sh = plug('Share');
  if (!fs || !sh) return false;
  const { uri } = await fs.writeFile({ path: name, data: await toBase64(blob), directory: 'CACHE' });
  try { await sh.share({ title: title || name, files: [uri] }); } catch (e) { /* cancel·lat */ }
  return true;
}
