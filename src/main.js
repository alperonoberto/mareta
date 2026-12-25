import '@fontsource-variable/grandstander/wght.css';
import '@fontsource-variable/nunito/wght.css';
import '@ionic/core/css/core.css';
import './ui/style.css';
import { prepare, ready } from './native.js';
import { applyPending } from './update.js';

/* Entrada: comprueba que hay WebGL 2 antes de cargar el juego y, si no, lo explica en vez de dejar la página vacía. */
function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch (e) { console.warn(e); return false; }
}

function notice(title, body) {
  document.getElementById('ui').innerHTML = `<div class="veil"><div class="modal tile" role="alert"><h2>${title}</h2>${body}<div class="btns"><button class="btn sun" id="retry">Volver a intentar</button></div></div></div>`;
  document.getElementById('retry').onclick = () => location.reload();
  ready();
}
const noWebGL = () => notice('Mareta necesita gráficos 3D', `<p>Este navegador no tiene WebGL 2 disponible, así que no puede dibujar el pueblo. Prueba esto:</p>
  <ul class="tips"><li>Actualiza el navegador.</li><li>Activa la aceleración por hardware en sus ajustes y reinícialo.</li><li>Abre Mareta en otro navegador o dispositivo.</li></ul>`);

if (!hasWebGL()) { console.warn('Sin WebGL 2 en la comprobación inicial'); noWebGL(); }
else prepare().then(applyPending).catch((e) => { console.warn(e); return false; }).then((reloading) => reloading || import('./app.js')).catch((e) => {
  console.error('Arranque:', String(e?.stack || e));
  if (/webgl/i.test(e?.message)) noWebGL(); else notice('Mareta no ha podido cargarse', '<p>Comprueba tu conexión y vuelve a intentarlo.</p>');
});
