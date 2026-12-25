import { initialize } from '@ionic/core/components';
import { defineCustomElement as app } from '@ionic/core/components/ion-app.js';
import { defineCustomElement as modal } from '@ionic/core/components/ion-modal.js';
import { defineCustomElement as alert } from '@ionic/core/components/ion-alert.js';
import { defineCustomElement as header } from '@ionic/core/components/ion-header.js';
import { defineCustomElement as toolbar } from '@ionic/core/components/ion-toolbar.js';
import { defineCustomElement as title } from '@ionic/core/components/ion-title.js';
import { defineCustomElement as buttons } from '@ionic/core/components/ion-buttons.js';
import { defineCustomElement as button } from '@ionic/core/components/ion-button.js';
import { defineCustomElement as content } from '@ionic/core/components/ion-content.js';
import { defineCustomElement as list } from '@ionic/core/components/ion-list.js';
import { defineCustomElement as item } from '@ionic/core/components/ion-item.js';
import { defineCustomElement as label } from '@ionic/core/components/ion-label.js';
import { defineCustomElement as range } from '@ionic/core/components/ion-range.js';
import { defineCustomElement as segment } from '@ionic/core/components/ion-segment.js';
import { defineCustomElement as segmentButton } from '@ionic/core/components/ion-segment-button.js';
import { defineCustomElement as progress } from '@ionic/core/components/ion-progress-bar.js';

/* Componentes de Ionic que usa Mareta, con el mismo aspecto en todas partes. Solo se empaquetan estos. */
export function setupIonic() {
  initialize({ mode: 'ios', animated: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  for (const define of [app, modal, alert, header, toolbar, title, buttons, button, content, list, item, label, range, segment, segmentButton, progress]) define();
}

const parse = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const shape = (a, b) => a.nodeName === b.nodeName && a.childNodes.length === b.childNodes.length && [...a.childNodes].every((c, i) => shape(c, b.childNodes[i]));
/* Devuelve false si lo que hay en pantalla no se corresponde: ion-label esconde sus hijos hasta que se dibuja por primera vez */
function update(was, now, live) {
  if (!live) return false;
  if (now.nodeType === Node.TEXT_NODE) { if (was.data !== now.data) live.data = now.data; return true; }
  if (now.attributes) {
    for (const { name, value } of now.attributes) {
      if (was.getAttribute(name) === value) continue;
      if (name === 'class') { live.classList.remove(...was.classList); live.classList.add(...now.classList); } else live.setAttribute(name, value); // Ionic añade sus propias clases: no se pisan
    }
    for (const { name } of was.attributes) if (!now.hasAttribute(name)) { if (name === 'class') live.classList.remove(...was.classList); else live.removeAttribute(name); }
  }
  return [...now.childNodes].every((c, i) => update(was.childNodes[i], c, live.childNodes[i]));
}
/*
  Escribe `html` en `box` cambiando solo lo distinto. Recrear un componente de Ionic lo deja en blanco un fotograma
  y corta el gesto que tenga entre manos, así que se comparan las dos fuentes y se tocan los nodos que ya hay.
*/
const sources = new WeakMap();
export function patch(box, html) {
  const was = sources.get(box); if (was?.html === html) return;
  const now = parse(html); sources.set(box, { html, now });
  if (!was || !shape(was.now, now) || !update(was.now, now, box)) box.replaceChildren(document.importNode(now, true));
}
