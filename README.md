# Mareta

Un city builder cozy e incremental sobre el mar, inspirado en Townscaper. Toca el agua para levantar casas, gana monedas, lleva servicios a tus vecinos y haz crecer una cala hasta convertirla en la Perla de la costa.

**Jugar:** <https://alperonoberto.github.io/mareta/>

![Portada de Mareta](docs/portada.jpg)

## Qué tiene

- Rejilla orgánica de cuadriláteros distinta en cada partida, con edificios que se funden entre sí: tejados continuos, hastiales, torres, balcones y azoteas.
- 32 construcciones, con cinco tipos de vivienda, que se pueden mezclar por plantas (una panadería debajo, casas encima y un jardín en la azotea).
- Caminos, calles, carreteras y puentes que se trazan arrastrando. Los servicios y los clientes viajan por la red, y con dos paradas pasa el autobús.
- 7 servicios con alcance, bienestar de los vecinos, 9 niveles de ciudad, 30 mejoras, 32 encargos y ganancias mientras no estás.
- Travesías: al zarpar empiezas en otra cala con conchas que multiplican las ganancias.
- Ciclo de día y noche, vecinos, coches, barcas, gaviotas y botellas con regalo.
- Música y efectos generados en directo con Web Audio, sin archivos de sonido.
- Guardado automático en el navegador y, con Google, en la nube cada minuto y al salir.

## Ponerlo en marcha

```bash
npm install
npm run dev       # desarrollo
npm test          # reglas, economía y guardado
npm run balance   # jugador automático que mide el ritmo de la partida
npm run build     # versión para publicar, en dist/
```


## Jugar en un iPhone

La app se instala firmada con tu propio Apple ID; vale uno gratuito.

**Con un Mac** (Xcode 26 o posterior y Node 22):

1. `npm install && npm run app:ios` compila el juego y abre el proyecto en Xcode.
2. En **App → Signing & Capabilities**, elige tu Apple ID en *Team*. Si Xcode dice que el identificador está cogido, cambia *Bundle Identifier* por uno tuyo.
3. Conecta el iPhone, elígelo arriba como destino y pulsa ▶.
4. La primera vez, en el iPhone: activa **Ajustes → Privacidad y seguridad → Modo de desarrollador** y confía en tu cuenta en **Ajustes → General → VPN y gestión de dispositivos**.

**Sin Mac:** en **Actions → Apps de Android y iOS → Run workflow**, elige la rama e `ios`. Al terminar, descarga `mareta-iphone` y descomprímelo: dentro está `mareta.ipa`, sin firmar. Instálalo con [Sideloadly](https://sideloadly.io) o [AltStore](https://altstore.io), que lo firman con tu Apple ID.

Con un Apple ID gratuito la app caduca a los 7 días: vuelve a instalarla encima y el pueblo se conserva. Para llevarte tu pueblo de otro sitio, entra con Google en los dos o usa **Ajustes → Copia con código**. Si cambias el *Bundle Identifier*, registra el nuevo en Firebase y actualiza `googleClients.ios` y el esquema de URL de `Info.plist`, o no se podrá entrar con Google.

## Apps de Android y iOS

La interfaz usa componentes de [Ionic](https://ionicframework.com) y el mismo juego va dentro de una app nativa con [Capacitor](https://capacitorjs.com). Identificador: `io.github.alperonoberto.mareta`.

```bash
npm run app:android   # compila, sincroniza y abre Android Studio
npm run app:ios       # lo mismo con Xcode (hace falta un Mac)
```

- Cada cambio en la rama `app-movil` compila las dos apps, las abre en un emulador y un simulador, y deja en **Actions** el APK de pruebas y las capturas.
- La app de pruebas se instala aparte (`…mareta.debug`) y se firma con una clave pública, solo para probar.
- **Se actualiza sola.** Cada publicación de la web incluye un paquete (`app/version.json`) que las apps descargan al abrirse y estrenan la siguiente vez. Si una versión no arranca, la app vuelve a la anterior. Solo hay que instalar un APK nuevo cuando cambia la parte nativa: sube entonces `mareta.nativo` en `package.json`, y `versionCode` y `CURRENT_PROJECT_VERSION` al mismo número.
- Para firmar la versión de publicar en Android, define `MARETA_KEYSTORE`, `MARETA_KEYSTORE_PASSWORD`, `MARETA_KEY_ALIAS` y `MARETA_KEY_PASSWORD`. Esa clave nunca debe subirse al repositorio.
- Para cambiar el icono, edita los PNG de `assets/` y ejecuta `npx @capacitor/assets generate --android --ios`.

## Cómo está organizado

| Carpeta | Contenido |
| --- | --- |
| `src/core` | Rejilla, datos, economía y estado. Sin DOM ni 3D |
| `src/render` | Generador de edificios, agua, cielo, partículas y vida |
| `src/audio` | Compositor y efectos |
| `src/ui` | Interfaz. `ionic.js` registra los componentes de Ionic que se usan |
| `src/update.js` | Actualización automática de las apps |
| `src/native.js` | Puente con las apps: vibración, botón atrás, guardado nativo |
| `src/cloud` | Guardado local, Firebase y sincronización |

Para reequilibrar el juego basta con tocar `src/core/data.js` y ejecutar `npm run balance`.
