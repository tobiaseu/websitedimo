# INKODY · sito web

Sito del progetto DIMO (Design by Components, Politecnico di Torino).
Live: https://tobiaseu.github.io/websitedimo/ (GitHub Pages da `main`, si aggiorna a ogni push).

## Com'è fatto
HTML + CSS + JavaScript, senza build.

| File | Cosa contiene |
| --- | --- |
| `index.html` | Home: hero interattiva |
| `dimo.html`, `build.html`, `community.html`, `about.html`, `login.html` | Pagine ancora in wireframe grigio |
| `assets/style.css` | Stile. Palette in `:root` |
| `assets/js/drawings.js` | I disegni della home (tratti, tratteggi, tempi, posizioni su telefono) |
| `assets/js/hero.js` | Animazione dei disegni, linea del tempo, suoni, colori + gomma, reset con lo scroll |

## La hero
1. I disegni si tracciano da soli come fatti a mano, tutti entro ~14 s.
2. **Play**: spariscono titolo e bottoni, la linea del tempo scorre da sinistra (32 passi, ~6 s) e legge la tela.
   Altezza = nota (pentatonica di Do), colore = strumento: nero basso, rosso chitarra, blu piano, verde flauto, giallo violino.
   In basso: 5 colori + gomma per disegnare sopra.
3. **Scroll in giù** (o Stop, freccia giù, Esc) = si cancella tutto e riparte "Turn drawings into music".

## Provare in locale
```
python3 -m http.server 8000
```
