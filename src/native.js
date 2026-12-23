import { Capacitor } from '@capacitor/core';
import { store } from './cloud/sync.js';

/* Puente con iOS y Android. En la web, todo esto no hace nada y los complementos ni se descargan. */
export const platform = Capacitor.getPlatform();
export const isNative = Capacitor.isNativePlatform();

let haptics = null;
export function haptic(kind = 'light') {
  if (!haptics) return;
  (kind === 'success' ? haptics.Haptics.notification({ type: 'SUCCESS' }) : haptics.Haptics.impact({ style: 'LIGHT' })).catch(() => {});
}

/*
  El sistema puede vaciar el localStorage de una app si falta espacio.
  Por eso cada guardado se copia en el almacenamiento nativo y se recupera al arrancar.
*/
export async function prepare() {
  if (!isNative) return;
  const { Preferences } = await import('@capacitor/preferences');
  for (const key of ['mareta.save', 'mareta.sync', 'mareta.prefs', 'mareta.build']) {
    const { value } = await Preferences.get({ key });
    try { if (value && !localStorage.getItem(key)) localStorage.setItem(key, value); } catch { /* se juega en memoria */ }
  }
  store.mirror = (key, value) => { (value === null ? Preferences.remove({ key }) : Preferences.set({ key, value })).catch(() => {}); };
}

export async function ready() {
  if (!isNative) return;
  const { SplashScreen } = await import('@capacitor/splash-screen');
  await SplashScreen.hide({ fadeOutDuration: 300 });
}

export async function onNative({ back, pause, resume, night }) {
  haptics = await import('@capacitor/haptics');
  const [{ App }, { SystemBars }] = await Promise.all([import('@capacitor/app'), import('@capacitor/core')]);
  App.addListener('backButton', () => { if (!back()) App.minimizeApp(); });
  App.addListener('pause', pause);
  App.addListener('resume', resume);
  // Reloj y batería en claro u oscuro según sea de día o de noche en el pueblo
  let dark = null;
  setInterval(() => { const n = night(); if (n !== dark) { dark = n; SystemBars.setStyle({ style: n ? 'DARK' : 'LIGHT' }).catch(() => {}); } }, 1000);
}
