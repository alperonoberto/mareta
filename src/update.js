import { isNative } from './native.js';

/*
  Actualización automática de las apps. El juego entero es contenido web, así que la app descarga la versión nueva
  de la web publicada y la usa al volver a abrirse, sin reinstalar. Solo hace falta un APK nuevo cuando cambia la parte
  nativa: entonces se sube `mareta.nativo` en package.json (y el versionCode) y las apps antiguas avisan en vez de actualizarse.
*/
export const BUILD = __BUILD__, VERSION = __VERSION__;
const HOME = 'https://alperonoberto.github.io/mareta/app/';
const TRIED = 'mareta.intento', BAD = 'mareta.descartada';

/* Qué hacer con la versión publicada. Función pura, para poder probarla. */
export function decide(info, { build, native, bad = 0 }) {
  if (!info || !Number.isInteger(info.build) || !/^mareta-\d+\.zip$/.test(info.file || '') || !/^[0-9a-f]{64}$/.test(info.checksum || '')) return 'nada';
  if (info.build <= build || info.build === bad) return 'nada';
  return native >= info.nativo ? 'descargar' : 'reinstalar';
}
/* De lo ya descargado, la versión más nueva que se puede estrenar */
export const newest = (bundles, build, bad = 0) => bundles.filter((b) => +b.version > build && +b.version !== bad && ['success', 'pending'].includes(b.status)).sort((a, b) => b.version - a.version)[0] || null;

let updater = null, prefs = null, bad = 0, ready = null, busy = false, lastCheck = 0, fails = 0, report = () => {};
const say = (state) => { document.documentElement.dataset.update = state; report(state); };

/* Al abrir la app, antes de cargar el juego: si hay una versión descargada, se estrena. Devuelve true si se va a recargar. */
export async function applyPending() {
  document.documentElement.dataset.build = BUILD;
  if (!isNative) return false;
  [{ CapacitorUpdater: updater }, { Preferences: prefs }] = await Promise.all([import('@capgo/capacitor-updater'), import('@capacitor/preferences')]);
  const get = async (key) => +(await prefs.get({ key })).value || 0, tried = await get(TRIED);
  bad = await get(BAD);
  if (tried > BUILD) { bad = tried; await prefs.set({ key: BAD, value: String(bad) }); } // se probó y el sistema volvió atrás
  if (tried) await prefs.remove({ key: TRIED });
  const next = newest((await updater.list()).bundles, BUILD, bad);
  if (!next || (await updater.current()).bundle.version === next.version) return false;
  await use(next); return true;
}
async function use(bundle) {
  await prefs.set({ key: TRIED, value: bundle.version });
  await updater.set({ id: bundle.id }); // recarga la app con la versión nueva
}

/* El juego ya se ve: confirma que esta versión funciona y empieza a buscar otras. */
export async function watch(onState) {
  if (!updater) return;
  report = onState; await updater.notifyAppReady();
  setTimeout(check, 5000); setInterval(check, 3600e3);
}
export async function check() {
  if (!updater || busy || ready) return;
  busy = true; lastCheck = Date.now();
  try {
    say('buscando');
    const { App } = await import('@capacitor/app'), r = await fetch(`${HOME}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`version.json: ${r.status}`);
    const info = await r.json(), what = decide(info, { build: BUILD, native: +(await App.getInfo()).build || 0, bad });
    if (what === 'nada') say('al-dia');
    else if (what === 'reinstalar') say('reinstalar');
    else {
      const version = String(info.build);
      ready = newest((await updater.list()).bundles, info.build - 1, bad);
      if (!ready) { say('descargando'); ready = await updater.download({ url: HOME + info.file, version, checksum: info.checksum }); }
      say('lista');
    }
    fails = 0;
  } catch (e) { // sin red al abrir es normal: se reintenta a los 20 s, 40 s, 80 s…
    console.warn('Actualización:', e?.message || e); document.documentElement.dataset.updateError = String(e?.message || e); say('sin-conexion');
    setTimeout(check, Math.min(20e3 * 2 ** fails++, 1800e3));
  } finally { busy = false; }
}
/* Al volver a la app: tras un buen rato fuera, estrena lo descargado; si no, mira si hay algo nuevo. */
export async function resumed(awayMs) {
  if (ready && awayMs > 5 * 60e3) await use(ready); else if (Date.now() - lastCheck > 10 * 60e3) check();
}
export const updateNow = () => (ready ? use(ready) : check());
