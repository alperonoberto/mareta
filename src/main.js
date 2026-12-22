import '@fontsource-variable/grandstander/wght.css';
import '@fontsource-variable/nunito/wght.css';
import './ui/style.css';
import { prepare, ready } from './native.js';

/* Entrada: comprueba que hay WebGL 2 antes de cargar el juego y, si no, lo explica en vez de dejar la página vacía. */
function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // libera el contexto de prueba
    return !!gl;
  } catch { return false; }
}

function notice(title, body) {
  document.getElementById('ui').innerHTML = `<div class="veil"><div class="modal tile" role="alert"><h2>${title}</h2>${body}<div class="btns"><button class="btn sun" id="retry">Volver a intentar</button></div></div></div>`;
  document.getElementById('retry').onclick = () => location.reload();
  ready();
}
const noWebGL = () => notice('Mareta necesita gráficos 3D', `<p>Este navegador no tiene WebGL 2 disponible, así que no puede dibujar el pueblo. Prueba esto:</p>
  <ul class="tips"><li>Actualiza el navegador.</li><li>Activa la aceleración por hardware en sus ajustes y reinícialo.</li><li>Abre Mareta en otro navegador o dispositivo.</li></ul>`);

if (!hasWebGL()) noWebGL();
else prepare().catch(console.warn).then(() => import('./app.js')).catch((e) => {
  console.error(e);
  if (/webgl/i.test(e?.message)) noWebGL(); else notice('Mareta no ha podido cargarse', '<p>Comprueba tu conexión y vuelve a intentarlo.</p>');
});
