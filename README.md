# INKODY · sito web

Sito del progetto DIMO (Design by Components, Politecnico di Torino, team Matrioska).
Live: https://tobiaseu.github.io/websitedimo/ (GitHub Pages da `main`, si aggiorna a ogni push).

Disegno di partenza: file Figma "DIMO – Sito web", pagine 🖥 Schermate desktop.

## Come è fatto

HTML + CSS + JavaScript, **senza build**: si modifica un file, si fa push e va online.

| File | Cosa contiene |
| --- | --- |
| `index.html` … `play.html` | Le 7 pagine (Home, DIMO, App, Build, Community, About, Play) |
| `assets/style.css` | Tutto lo stile. Colori e misure in `:root` |
| `assets/js/site.js` | Menu e footer (uguali su tutte le pagine), filtri galleria, form contatto |
| `assets/js/marks.js` | Segni a pennarello (zig-zag, forme, grana) e colore → strumento |
| `assets/js/audio.js` | Suoni: 5 strumenti + 4 percussioni (Web Audio) |
| `assets/js/sequencer.js` | La barra che scorre e suona gli eventi |
| `assets/js/home.js` | Home: disegni che compaiono + demo "Start playing now" |
| `assets/js/pad.js` | Play: tavolo da disegno nel browser che suona |

Regole: colore = strumento (rosso chitarra, giallo violino, verde flauto, blu piano, nero basso),
altezza = nota (scala pentatonica), forme piene = percussioni.

## Provare in locale

```
python3 -m http.server 8000
```
poi apri http://localhost:8000

## Da fare
- Font FFF Acid Grotesk: metti il file in `assets/fonts/` e togli il commento in cima a `style.css`.
- Foto e immagini al posto dei segnaposto (`.ph`).
- Suoni veri: sostituire i synth di `audio.js` con i campioni della v8 del lettore.
- Forum, galleria e add-on veri (ora sono esempi).
