# Mareta

Un city builder cozy e incremental sobre el mar, inspirado en Townscaper. Toca el agua para levantar casas, gana monedas, lleva servicios a tus vecinos y haz crecer una cala hasta convertirla en la Perla de la costa.

**Jugar:** <https://alperonoberto.github.io/mareta/>

![Portada de Mareta](docs/portada.jpg)

## Qué tiene

- Rejilla orgánica de cuadriláteros distinta en cada partida, con edificios que se funden entre sí: tejados continuos, hastiales, torres, balcones y azoteas.
- 17 construcciones que se pueden mezclar por plantas (una panadería debajo, casas encima y un jardín en la azotea).
- 7 servicios con alcance, bienestar de los vecinos, 9 niveles de ciudad, 24 mejoras, 25 encargos y ganancias mientras no estás.
- Travesías: al zarpar empiezas en otra cala con conchas que multiplican las ganancias.
- Ciclo de día y noche, vecinos, barcas, gaviotas y botellas con regalo.
- Música y efectos generados en directo con Web Audio, sin archivos de sonido.
- Guardado automático en el navegador y, con Google, en la nube.

## Ponerlo en marcha

```bash
npm install
npm run dev       # desarrollo
npm test          # reglas, economía y guardado
npm run balance   # jugador automático que mide el ritmo de la partida
npm run build     # versión para publicar, en dist/
```

## Activar el inicio de sesión con Google

El juego usa Firebase (Authentication y Firestore), que tiene un plan gratuito. Sin configurar, la partida se guarda solo en el navegador.

1. Crea un proyecto en <https://console.firebase.google.com>.
2. En **Authentication → Método de acceso**, activa **Google**.
3. En **Authentication → Configuración → Dominios autorizados**, añade el dominio donde publiques, `alperonoberto.github.io`.
4. En **Firestore Database**, crea la base de datos en modo producción y pega el contenido de `firestore.rules` en la pestaña **Reglas**.
5. En **Configuración del proyecto → Tus apps**, registra una app web y copia sus valores en `src/cloud/config.js`.

Esos valores son públicos por diseño: los datos los protegen las reglas, que solo dejan a cada cuenta leer y escribir su propia partida.

## Publicar en GitHub Pages

En **Settings → Pages** del repositorio, elige **GitHub Actions** como origen. Cada cambio en `main` pasa los tests y se publica solo.

## Cómo está organizado

| Carpeta | Contenido |
| --- | --- |
| `src/core` | Rejilla, datos, economía y estado. Sin DOM ni 3D |
| `src/render` | Generador de edificios, agua, cielo, partículas y vida |
| `src/audio` | Compositor y efectos |
| `src/ui` | Interfaz |
| `src/cloud` | Guardado local, Firebase y sincronización |

Para reequilibrar el juego basta con tocar `src/core/data.js` y ejecutar `npm run balance`.
