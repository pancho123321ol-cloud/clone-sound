<p align="center">
  <img src="build/icon.png" width="120" alt="Clone Sound">
</p>

<h1 align="center">Clone Sound</h1>

<p align="center">
  <b>Convierte cualquier canción en un chart de Clone Hero, automáticamente.</b><br>
  Guitarra, bajo y batería · 4 dificultades · listo en segundos
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/pancho123321ol-cloud/clone-sound?label=descargar&style=for-the-badge" alt="Descargar"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?style=for-the-badge&logo=windows" alt="Windows">
  <img src="https://img.shields.io/badge/licencia-MIT-green?style=for-the-badge" alt="Licencia MIT">
</p>

<p align="center">
  <img src="docs/captura.png" width="820" alt="Captura de Clone Sound">
</p>

## ¿Qué es?

**Clone Sound** es una app para PC que escucha una canción (MP3, OGG, WAV, OPUS, FLAC o M4A) y crea sola el nivel jugable para [Clone Hero](https://clonehero.net): detecta el tempo, las notas de la melodía, el bajo y la batería, y genera el `notes.chart` y el `song.ini` en la carpeta de canciones del juego.

No necesitas saber hacer charts ni usar un editor: agregas la canción, revisas la vista previa y la guardas.

## Funciones

- 🎵 **Análisis automático** — tempo (BPM), compases, notas reales de la melodía y del bajo, y golpes de batería (bombo, caja y platillos).
- 🎸 **Guitarra, bajo y batería** en **Experto, Difícil, Medio y Fácil**, con acordes, notas largas, Star Power y secciones.
- 🧠 **Sigue la música** — si la melodía sube, los botones suben; si baja, bajan; la misma nota cae en el mismo botón. Elige sola si seguir la melodía o el riff grave (típico del rock).
- 🔁 **Repite patrones** — si un compás suena igual a otro, recibe las mismas notas, como haría un charter.
- 👀 **Vista previa** con la pista animada y la opción de **oír las notas detectadas** para comprobar a oído que siguen la canción.
- 🔎 **Datos de internet** — busca título, artista, álbum, año, género y portada en iTunes y Deezer (sin cuenta).
- 💾 **Guarda directo en Clone Hero** — crea la carpeta `Artista - Título` con todo lo necesario.
- 🕘 **Historial** — recuerda las canciones que ya hiciste y te avisa si vuelves a agregar una.
- ⚙️ **Ajustes** — densidad de notas, tempo fijo o variable, acordes, notas largas y ajuste de sincronía.

## Descarga e instalación

1. Ve a **[Releases](../../releases/latest)** y descarga **`Clone Sound.exe`**.
2. Ábrelo con doble clic. Es **portable**: no se instala, puedes guardarlo en cualquier carpeta o pendrive.

> **Aviso de Windows:** como el programa no tiene firma digital (un certificado de pago), la primera vez Windows puede mostrar *«Windows protegió tu PC»*. Pulsa **Más información → Ejecutar de todas formas**.

## Cómo se usa

1. Pulsa **Cambiar carpeta** y elige tu carpeta de canciones de Clone Hero (por ejemplo `Documentos\Clone Hero\Songs`).
2. Agrega canciones con los botones o **arrastrándolas** a la ventana (también carpetas de canciones con `song.ini`).
3. Espera unos segundos mientras se analiza. Revisa la **vista previa** y ajusta si quieres.
4. Pulsa **Guardar en Clone Hero**.
5. En Clone Hero: **Ajustes → Escanear canciones**.

## ¿Qué tan bien funciona?

Lo comparamos con **55 charts hechos a mano** por personas:

| | Coincidencia con charts humanos |
|---|---|
| Ritmo (notas donde las pondría una persona) | ~62 % |
| Dirección de los botones (sube / baja) | ~56 %, hasta 80 % en canciones con melodía clara |

Da un chart **jugable y coherente con la canción** en segundos, pero no reemplaza el criterio de un charter humano. Si quieres pulir uno, abre el `notes.chart` con [Moonscraper Chart Editor](https://github.com/FireFox2000000/Moonscraper-Chart-Editor).

## Privacidad

Todo el análisis se hace **en tu PC**: tus canciones no se suben a ningún lado. Lo único que sale a internet es la búsqueda de datos (artista y título) a iTunes y Deezer.

## Para desarrolladores

Hecho con [Electron](https://www.electronjs.org) y JavaScript puro, sin librerías de audio externas.

```bash
npm install
npm start          # abre la app sin empaquetar
npm run dist       # crea dist/Clone Sound.exe (portable)
```

| Archivo | Qué hace |
|---|---|
| `main.js`, `preload.js` | Programa de escritorio: ventana, guardado de archivos, carpetas, historial y búsqueda de datos |
| `app/index.html` | Interfaz |
| `app/analyzer.js` | Análisis de audio: FFT, separación armónico/percusivo, tempo, seguimiento de tono, batería |
| `app/chart.js` | Generación del `notes.chart` y `song.ini` |

## Licencia

[MIT](LICENSE) — libre para usar, modificar y compartir.

*Clone Sound no está afiliado a Clone Hero.*
