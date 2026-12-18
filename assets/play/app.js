/* INKODY · DIMO v12 · pagina Play
   Una sola schermata: DIMO visto dall'alto (linee), il foglio A4 al centro con doppia azione (camera / immagine),
   tre moduli adagiati accanto (TEMPO a sinistra, MOOD e REC a destra) da trascinare sui posti con il "+".
   Un modulo funziona solo quando è attaccato; staccato, la musica torna ai valori di partenza.
   Scansione: scan.js (in un Worker). Musica: music.js + motore della v11. Dati d'uso: Umami Cloud (se c'è l'ID). */
(function () {
  'use strict';
  var M = window.DimoMusic, DS = window.DimoScan, NS = 'http://www.w3.org/2000/svg';
  var SAMPLES = (window.DIMO_SOUND_ROOT || '/lettore-disegni/') + 'campioni/';
  var PAL = ['#52B48E', '#F5C862', '#5759E6', '#E04F5A', '#252525']; /* flauto, violino, piano, chitarra, basso */
  function $(id) { return document.getElementById(id); }

  /* ================= testi (italiano / inglese) ================= */
  var LANG = (new URLSearchParams(location.search).get('lang') || navigator.language || 'en').slice(0, 2).toLowerCase() == 'it' ? 'it' : 'en';
  var TX = {
    it: {
      empty: 'Nessun foglio inserito', scan: 'Scansiona un disegno', upload: "Carica un'immagine", rescan: 'Nuova scansione', rotate: 'Gira di 180°', corners: 'Sistema gli angoli',
      close: 'Chiudi', shot: 'Scatta', tutTitle: 'Il tuo disegno suona', tutText: 'Disegna su un foglio A4, scansionalo con la camera e ascoltalo su DIMO.',
      tutHow: 'Guarda come funziona', tutSkip: 'Salta', next: 'Avanti', start: 'Inizia',
      s1t: 'Disegna', s1: 'Foglio A4 bianco e pennarelli. Ogni colore è uno strumento. In alto le note acute, in basso le gravi.',
      s2t: 'Scansiona', s2: 'Inquadra tutto il foglio con la camera, oppure carica una foto. DIMO lo legge da solo.',
      s3t: 'Suona', s3: 'Premi play. Trascina i moduli sui + per cambiare tempo e mood, o per registrare.',
      flute: 'verde · flauto', violin: 'giallo · violino', piano: 'blu · piano', guitar: 'rosso · chitarra', bass: 'nero · basso',
      camFind: 'Inquadra tutto il foglio', camHold: 'Tieni fermo…', camSmall: 'Avvicinati un po’', camFail: 'Camera non disponibile: carica una foto del disegno', camStart: 'Accendo la camera…',
      reading: 'Leggo il disegno…', sounds: 'Preparo i suoni…', noInk: 'Non trovo segni: prova con più luce o pennarelli più scuri', scanFail: 'Qualcosa non ha funzionato, riprova',
      cornersMsg: 'Sposta i 4 pallini sugli angoli del foglio', cancel: 'Annulla', done: 'Fatto',
      play: 'PLAY', perc: 'PERCUSSIONI', inst: 'STRUMENTI', vol: 'VOLUME', tempo: 'TEMPO', length: 'LUNGHEZZA', transpose: 'TRASPORTA', mood: 'MOOD', rec: 'REC',
      dragMe: 'trascinami su un +', attach: 'aggiungi', detach: 'Stacca il modulo', save: 'SALVA', saveLong: 'Salva la registrazione', matrix: 'MATRICE',
      moods: ['Sole', 'Luna', 'Blues', 'Deserto', 'Libero'], attached: 'Modulo {m} attivo', detached: 'Modulo {m} staccato', recNoAudio: 'La registrazione non è supportata da questo browser'
    },
    en: {
      empty: 'No sheet inserted', scan: 'Scan a drawing', upload: 'Upload an image', rescan: 'New scan', rotate: 'Turn 180°', corners: 'Fix the corners',
      close: 'Close', shot: 'Take photo', tutTitle: 'Your drawing plays', tutText: 'Draw on an A4 sheet, scan it with the camera and listen to it on DIMO.',
      tutHow: 'See how it works', tutSkip: 'Skip', next: 'Next', start: 'Start',
      s1t: 'Draw', s1: 'White A4 sheet and markers. Every colour is an instrument. High notes at the top, low notes at the bottom.',
      s2t: 'Scan', s2: 'Frame the whole sheet with the camera, or upload a photo. DIMO reads it by itself.',
      s3t: 'Play', s3: 'Press play. Drag the modules onto a + to change tempo and mood, or to record.',
      flute: 'green · flute', violin: 'yellow · violin', piano: 'blue · piano', guitar: 'red · guitar', bass: 'black · bass',
      camFind: 'Frame the whole sheet', camHold: 'Hold still…', camSmall: 'Move a bit closer', camFail: 'Camera not available: upload a photo of the drawing', camStart: 'Starting the camera…',
      reading: 'Reading the drawing…', sounds: 'Getting the sounds ready…', noInk: 'No marks found: try more light or darker markers', scanFail: 'Something went wrong, try again',
      cornersMsg: 'Move the 4 dots onto the corners of the sheet', cancel: 'Cancel', done: 'Done',
      play: 'PLAY', perc: 'DRUMS', inst: 'INSTRUMENTS', vol: 'VOLUME', tempo: 'TEMPO', length: 'LENGTH', transpose: 'TRANSPOSE', mood: 'MOOD', rec: 'REC',
      dragMe: 'drag me onto a +', attach: 'add', detach: 'Detach the module', save: 'SAVE', saveLong: 'Save the recording', matrix: 'MATRIX',
      moods: ['Sun', 'Moon', 'Blues', 'Desert', 'Free'], attached: '{m} module on', detached: '{m} module off', recNoAudio: 'Recording is not supported by this browser'
    }
  };
  var T = TX[LANG];
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-t]').forEach(function (e) { e.textContent = T[e.getAttribute('data-t')]; });
  document.querySelectorAll('[data-ta]').forEach(function (e) { var s = T[e.getAttribute('data-ta')]; e.setAttribute('aria-label', s); e.title = s; });
  $('bHelp').setAttribute('aria-label', LANG == 'it' ? 'Come funziona' : 'How it works');

  /* ================= Umami (dati d'uso anonimi) ================= */
  var UMAMI = ((document.querySelector('meta[name=umami-website-id]') || {}).content || '').trim(), umQ = [];
  if (UMAMI) {
    var us = document.createElement('script'); us.defer = true; us.src = 'https://cloud.umami.is/script.js'; us.setAttribute('data-website-id', UMAMI);
    us.onload = function () { setTimeout(function () { umQ.splice(0).forEach(function (q) { track(q[0], q[1]); }); }, 300); };
    document.head.appendChild(us);
  }
  function track(name, data) {
    try {
      if (!UMAMI) { console.debug('[umami]', name, data || ''); return; }
      if (window.umami && window.umami.track) window.umami.track(name, data); else if (umQ.length < 50) umQ.push([name, data]);
    } catch (e) {}
  }
  var debounced = {};
  function trackSoon(name, data) { clearTimeout(debounced[name]); debounced[name] = setTimeout(function () { track(name, data); }, 900); }

  /* ================= audio: parte al primo tocco (serve un gesto) ================= */
  function audio() { if (!M.ready()) M.init(SAMPLES); else M.init(); }
  document.addEventListener('pointerdown', audio, { once: true, capture: true });
  document.addEventListener('touchend', function () { if (M.ready()) M.init(); }, { passive: true, capture: true }); /* iPhone: l'audio si sblocca alla fine del tocco */
  document.addEventListener('keydown', audio, { once: true, capture: true });

  /* ================= geometria (mm, il foglio A4 parte da 0,0) ================= */
  var A4 = { x: 0, y: 0, w: 297, h: 210 };
  var BODY = { x: -78, y: -152, w: 453, h: 462, r: 26 };
  var MAT = { x: 22, y: -106, w: 253, h: 74 };
  var SLOT_W = 56, SLOT_H = 114, MOD_W = 52, MOD_H = 110;
  var SLOTS = [{ id: 'L1', x: -70, y: -8, side: 'L' }, { id: 'L2', x: -70, y: 110, side: 'L' }, { id: 'R1', x: 311, y: -8, side: 'R' }, { id: 'R2', x: 311, y: 110, side: 'R' }];
  var CY = 268; /* riga dei comandi in basso */
  var VB = { desk: [-172, -166, 634, 490], mob: [-84, -160, 465, 480] };

  /* ================= SVG ================= */
  var svg = $('scene'), stage = $('stage');
  function el(tag, at, parent) { var e = document.createElementNS(NS, tag); for (var k in at) if (at[k] != null) e.setAttribute(k, at[k]); if (parent) parent.appendChild(e); return e; }
  function txt(parent, x, y, s, cls) { var t = el('text', { x: x, y: y, 'class': cls }, parent); t.textContent = s; return t; }
  function arc(cx, cy, r, a0, a1) { function p(a) { a = a * Math.PI / 180; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; } var s = p(a0), e = p(a1); return 'M' + s[0].toFixed(2) + ' ' + s[1].toFixed(2) + 'A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + e[0].toFixed(2) + ' ' + e[1].toFixed(2); }
  function shape(parent, k, cx, cy, s, cls) { /* forme della matrice: cerchio cassa, triangolo battimani, rombo charleston, quadrato rullante */
    if (k == 0) return el('circle', { cx: cx, cy: cy, r: s * .5, 'class': cls }, parent);
    if (k == 1) return el('path', { d: 'M' + cx + ' ' + (cy - s * .52) + 'L' + (cx + s * .56) + ' ' + (cy + s * .44) + 'H' + (cx - s * .56) + 'Z', 'class': cls }, parent);
    if (k == 2) return el('path', { d: 'M' + cx + ' ' + (cy - s * .58) + 'L' + (cx + s * .45) + ' ' + cy + 'L' + cx + ' ' + (cy + s * .58) + 'L' + (cx - s * .45) + ' ' + cy + 'Z', 'class': cls }, parent);
    return el('rect', { x: cx - s * .42, y: cy - s * .42, width: s * .84, height: s * .84, rx: s * .08, 'class': cls }, parent);
  }

  /* manopola: trascina su/giù (o rotella, frecce); un tocco senza trascinare = azione (scatto successivo o comandi grandi) */
  function knob(parent, cx, cy, r, o) {
    var g = el('g', { 'class': 'knob', tabindex: 0, role: 'slider', 'aria-label': o.label }, parent);
    el('circle', { cx: cx, cy: cy, r: r + 6, fill: 'transparent' }, g);
    el('path', { 'class': 'tr', d: arc(cx, cy, r + 3.2, -135, 135) }, g);
    var ar = el('path', { 'class': 'ar' }, g);
    el('circle', { 'class': 'kb', cx: cx, cy: cy, r: r }, g);
    var nd = el('line', { 'class': 'nd', x1: cx, y1: cy }, g);
    function draw() {
      var t = Math.max(0, Math.min(1, o.get())), a = -135 + 270 * t, rad = a * Math.PI / 180;
      nd.setAttribute('x2', (cx + (r - 2.5) * Math.sin(rad)).toFixed(2)); nd.setAttribute('y2', (cy - (r - 2.5) * Math.cos(rad)).toFixed(2));
      ar.setAttribute('d', t > .005 ? arc(cx, cy, r + 3.2, -135, a) : ''); g.setAttribute('aria-valuetext', o.text ? o.text() : '');
    }
    var drag = null;
    g.addEventListener('pointerdown', function (e) {
      if (o.enabled && !o.enabled()) return; /* modulo non attaccato: si trascina il modulo */
      e.stopPropagation(); e.preventDefault(); g.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, t: o.get(), moved: false };
    });
    g.addEventListener('pointermove', function (e) {
      if (!drag) return; var dy = drag.y - e.clientY; if (Math.abs(dy) > 4) drag.moved = true; if (!drag.moved) return;
      o.set(drag.t + dy / 220); draw();
    });
    g.addEventListener('pointerup', function (e) { if (!drag) return; var d = drag; drag = null; if (!d.moved && o.tap) o.tap(g); else if (o.done) o.done(); });
    g.addEventListener('pointercancel', function () { drag = null; });
    g.addEventListener('wheel', function (e) { if (o.enabled && !o.enabled()) return; e.preventDefault(); o.set(o.get() + (e.deltaY < 0 ? 1 : -1) * (o.step || .02)); draw(); if (o.done) o.done(); }, { passive: false });
    g.addEventListener('keydown', function (e) {
      if (o.enabled && !o.enabled()) return; var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); o.set(o.get() + d * (o.step || .02)); draw(); if (o.done) o.done(); } else if (e.key == 'Enter' && o.tap) o.tap(g);
    });
    draw(); return { draw: draw, g: g };
  }

  var R = {}; /* riferimenti agli elementi da aggiornare */
  function build() {
    svg.textContent = '';
    var defs = el('defs', {}, svg);
    var clip = el('clipPath', { id: 'a4clip' }, defs); el('rect', { x: 0, y: 0, width: A4.w, height: A4.h, rx: 2 }, clip);
    var root = el('g', {}, svg);
    /* corpo */
    el('rect', { 'class': 'body', x: BODY.x, y: BODY.y, width: BODY.w, height: BODY.h, rx: BODY.r }, root);
    el('line', { 'class': 'ln2', x1: BODY.x, x2: BODY.x + BODY.w, y1: 236, y2: 236, opacity: .25 }, root);
    /* camera e altoparlanti */
    el('rect', { 'class': 'ln', x: 126.5, y: -145, width: 44, height: 13, rx: 6.5 }, root); el('circle', { 'class': 'ln', cx: 148.5, cy: -138.5, r: 3.6 }, root);
    [[-42, -100], [339, -100]].forEach(function (c) {
      el('circle', { 'class': 'ln', cx: c[0], cy: c[1], r: 27 }, root);
      for (var q = 0; q < 46; q++) { var rr = 23 * Math.sqrt((q + .5) / 46), an = q * 2.39996; el('circle', { cx: (c[0] + rr * Math.cos(an)).toFixed(2), cy: (c[1] + rr * Math.sin(an)).toFixed(2), r: .95, fill: '#5C5C5C' }, root); }
    });
    /* matrice 4 × 16 */
    el('rect', { 'class': 'ln', x: MAT.x, y: MAT.y, width: MAT.w, height: MAT.h, rx: 5 }, root);
    var cw = (MAT.w - 12) / 16, rh = (MAT.h - 10) / 4, mx0 = MAT.x + 6, my0 = MAT.y + 5;
    R.colhi = el('rect', { 'class': 'colhi', x: mx0, y: MAT.y + 3, width: cw * 1, height: MAT.h - 6, rx: 3 }, root);
    for (var b = 1; b < 4; b++) el('line', { 'class': 'ln2', x1: mx0 + b * 4 * cw, x2: mx0 + b * 4 * cw, y1: MAT.y + 6, y2: MAT.y + MAT.h - 6, opacity: .3 }, root);
    R.cells = []; R.rows = [];
    for (var r = 0; r < 4; r++) {
      var row = el('g', { 'class': 'row' }, root); R.rows.push(row); R.cells.push([]);
      for (var c = 0; c < 16; c++) (function (r, c) {
        var cg = el('g', { 'class': 'cell' }, row), cx = mx0 + (c + .5) * cw, cy = my0 + (r + .5) * rh;
        el('rect', { x: mx0 + c * cw, y: my0 + r * rh, width: cw, height: rh, fill: 'transparent' }, cg);
        shape(cg, r, cx, cy, 8.6, 'sh');
        cg.addEventListener('click', function () {
          if (document.body.classList.contains('mobile')) { openMatrixSheet(); return; }
          var on = M.toggleCell(r, c); track('matrix_edit', { row: r, col: c, on: on });
        });
        R.cells[r].push(cg);
      })(r, c);
    }
    /* luci della linea del tempo (64) */
    for (var k = 0; k < 64; k++) el('circle', { 'class': 'led', cx: ((k + .5) * A4.w / 64).toFixed(2), cy: -17, r: 1.05 }, root);
    R.ledOn = el('circle', { 'class': 'led on', cx: 0, cy: -17, r: 1.9, opacity: 0 }, root);
    /* foglio A4 con gli angoli a L */
    R.a4 = el('rect', { 'class': 'a4', x: 0, y: 0, width: A4.w, height: A4.h, rx: 2 }, root);
    var ga = el('g', { 'clip-path': 'url(#a4clip)' }, root);
    R.imgE = el('image', { 'class': 'scanimg', x: 0, y: 0, width: A4.w, height: A4.h, preserveAspectRatio: 'none', opacity: 0 }, ga);
    R.imgV = el('image', { 'class': 'scanimg', x: 0, y: 0, width: A4.w, height: A4.h, preserveAspectRatio: 'none', opacity: 0 }, ga);
    R.sweep = el('rect', { 'class': 'sweep', x: -4, y: 0, width: 2.2, height: A4.h, opacity: 0 }, ga);
    [[0, 0, 1, 1], [A4.w, 0, -1, 1], [0, A4.h, 1, -1], [A4.w, A4.h, -1, -1]].forEach(function (q) {
      el('path', { d: 'M' + (q[0] - 3.5 * q[2]) + ' ' + (q[1] + 13 * q[3]) + 'V' + (q[1] - 3.5 * q[3]) + 'H' + (q[0] + 13 * q[2]), fill: 'none', stroke: '#252525', 'stroke-width': 2.6 }, root);
    });
    R.ph2 = el('line', { 'class': 'phead2', x1: 0, x2: 0, y1: -1, y2: A4.h + 1 }, root);
    R.ph = el('line', { 'class': 'phead', x1: 0, x2: 0, y1: -1, y2: A4.h + 1 }, root);
    /* comandi del corpo */
    var gp = el('g', { 'class': 'play hit', role: 'button', tabindex: 0, 'aria-label': 'Play' }, root); R.play = gp;
    el('circle', { 'class': 'pc', cx: 8, cy: CY, r: 17 }, gp);
    el('path', { 'class': 'tri', d: 'M3 ' + (CY - 8) + 'L16 ' + CY + 'L3 ' + (CY + 8) + 'Z' }, gp);
    el('rect', { 'class': 'sq', x: 1.5, y: CY - 6.5, width: 13, height: 13, rx: 1.8 }, gp);
    gp.addEventListener('click', togglePlay); gp.addEventListener('keydown', function (e) { if (e.key == 'Enter') togglePlay(); });
    txt(root, 8, 299, T.play, 'lbl');
    R.perc = [52, 76, 100, 124].map(function (x, i) {
      var g = el('g', { 'class': 'perc hit', role: 'button', tabindex: 0 }, root);
      el('rect', { 'class': 'ln', x: x - 9, y: CY - 9, width: 18, height: 18, rx: 4, fill: '#fff' }, g); shape(g, i, x, CY, 8.4, 'ln');
      g.addEventListener('click', function () { var v = !M.S.muteD[i]; M.muteDrum(i, v); track('mute_drum', { drum: i, muted: v }); });
      return g;
    });
    txt(root, 88, 299, T.perc, 'lbl');
    R.colors = [160, 186, 212, 238, 264].map(function (x, i) {
      var g = el('g', { 'class': 'color hit', role: 'button', tabindex: 0, 'aria-label': T[M.INST[i]] }, root);
      el('circle', { cx: x, cy: CY, r: 10, fill: PAL[i], stroke: '#252525', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' }, g);
      g.addEventListener('click', function () { var v = !M.S.muteC[i]; M.muteColor(i, v); track('mute_color', { color: M.INST[i], muted: v }); });
      return g;
    });
    txt(root, 212, 299, T.inst, 'lbl');
    R.vol = knob(root, 336, CY, 14, { label: T.vol, get: function () { return M.S.volume; }, set: function (t) { M.set({ volume: Math.max(0, Math.min(1, t)) }); },
      tap: function (g) { openKnobSheet('vol', g); }, done: function () { trackSoon('volume', { v: Math.round(M.S.volume * 100) }); } });
    txt(root, 336, 299, T.vol, 'lbl');
    /* posti per i moduli */
    R.slots = SLOTS.map(function (s) {
      var g = el('g', { 'class': 'slot', role: 'button', tabindex: 0, 'aria-label': '+' }, root);
      el('rect', { x: s.x, y: s.y, width: SLOT_W, height: SLOT_H, rx: 9 }, g);
      el('path', { d: 'M' + (s.x + SLOT_W / 2 - 6) + ' ' + (s.y + SLOT_H / 2) + 'h12M' + (s.x + SLOT_W / 2) + ' ' + (s.y + SLOT_H / 2 - 6) + 'v12' }, g);
      g.addEventListener('click', function () { var m = nearestRest(s); if (m) attach(m, s, 'slot'); });
      s.g = g; return g;
    });
    /* moduli */
    MODS.forEach(function (m) { buildModule(root, m); });
  }

  /* ================= moduli ================= */
  var BARS_TXT = { 1: '4/4', 2: '8/4', 4: '16/4' };
  var MODS = [
    { id: 'tempo', name: T.tempo, pref: 'L', rest: [-158, -6], v: { bpm: 90, bars: 1 }, knobs: [
      { key: 'bpm', label: 'BPM', min: 60, max: 240, step: 1, fmt: function (v) { return String(v); } },
      { key: 'bars', label: T.length, opts: [1, 2, 4], fmt: function (v) { return BARS_TXT[v]; } }] },
    { id: 'mood', name: T.mood, pref: 'R', rest: [397, -6], v: { mood: 0, transpose: 0 }, knobs: [
      { key: 'mood', label: T.mood, opts: [0, 1, 2, 3, 4], fmt: function (v) { return T.moods[v]; } },
      { key: 'transpose', label: T.transpose, min: -6, max: 6, step: 1, fmt: function (v) { return (v > 0 ? '+' : '') + v; } }] },
    { id: 'rec', name: T.rec, pref: 'R', rest: [397, 126], rec: true }
  ];
  var DEF = { bpm: 90, bars: 1, mood: 0, transpose: 0 };
  function kT(k, v) { return k.opts ? k.opts.indexOf(v) / (k.opts.length - 1) : (v - k.min) / (k.max - k.min); }
  function kV(k, t) { t = Math.max(0, Math.min(1, t)); if (k.opts) return k.opts[Math.round(t * (k.opts.length - 1))]; return Math.round((k.min + t * (k.max - k.min)) / k.step) * k.step; }
  function setModVal(m, key, v, src) {
    if (m.v[key] === v) return; m.v[key] = v;
    if (m.slot) { var o = {}; o[key] = v; M.set(o); }
    refreshMod(m); refreshDock();
    if (key == 'bpm') trackSoon('tempo', { bpm: v, src: src }); else if (key == 'bars') track('length', { bars: v }); else if (key == 'mood') track('mood', { mood: M.MOODS[v].id }); else if (key == 'transpose') trackSoon('transpose', { v: v });
  }
  function buildModule(root, m) {
    var g = el('g', { 'class': 'mod rest', 'data-id': m.id }, root); m.g = g;
    el('rect', { 'class': 'shadow', x: 2, y: 4, width: MOD_W, height: MOD_H, rx: 9 }, g);
    el('rect', { 'class': 'mb', x: 0, y: 0, width: MOD_W, height: MOD_H, rx: 9 }, g);
    txt(g, MOD_W / 2, 11.5, m.name, 'ttl');
    var ctl = el('g', { 'class': 'ctl' }, g); m.vals = []; m.kn = [];
    if (m.knobs) m.knobs.forEach(function (k, i) {
      var cy = i ? 78 : 34;
      m.kn.push(knob(ctl, MOD_W / 2, cy, 9.5, {
        label: k.label, step: k.opts ? 1 / (k.opts.length - 1) : k.step / (k.max - k.min),
        enabled: function () { return !!m.slot; },
        get: function () { return kT(k, m.v[k.key]); }, set: function (t) { setModVal(m, k.key, kV(k, t), 'knob'); },
        text: function () { return k.fmt(m.v[k.key]); },
        tap: function (kg) { if (k.opts && !document.body.classList.contains('mobile')) { var ix = (k.opts.indexOf(m.v[k.key]) + 1) % k.opts.length; setModVal(m, k.key, k.opts[ix], 'tap'); m.kn[i].draw(); } else openModSheet(m, kg); }
      }));
      m.vals.push(txt(ctl, MOD_W / 2, cy + 20.5, '', 'val'));
      txt(ctl, MOD_W / 2, cy + 27, k.label, 'lbl');
    });
    if (m.rec) {
      var rb = el('g', { 'class': 'hit' }, ctl); m.recBtn = rb;
      el('circle', { 'class': 'recring', cx: MOD_W / 2, cy: 42, r: 15 }, rb); m.recDot = el('circle', { 'class': 'recdot', cx: MOD_W / 2, cy: 42, r: 7 }, rb);
      m.recTime = txt(ctl, MOD_W / 2, 72, '0:00', 'val');
      var sb = el('g', { 'class': 'savebtn', role: 'button', 'aria-label': T.saveLong }, ctl); m.saveBtn = sb; sb.style.display = 'none';
      el('rect', { x: 9, y: 84, width: MOD_W - 18, height: 14, rx: 7 }, sb); txt(sb, MOD_W / 2, 93.3, T.save, '');
      rb.addEventListener('pointerdown', function (e) { if (m.slot) e.stopPropagation(); });
      rb.addEventListener('click', function () { if (m.slot) toggleRec(); });
      sb.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      sb.addEventListener('click', function () { saveRec(); });
    }
    txt(g, MOD_W / 2, MOD_H + 9, T.dragMe, 'hint');
    m.x = m.rest[0]; m.y = m.rest[1]; place(m);
    /* trascinare il modulo */
    var drag = null;
    g.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return; e.preventDefault(); g.setPointerCapture(e.pointerId);
      var p = toSvg(e); drag = { px: p.x, py: p.y, x: m.x, y: m.y, cx: e.clientX, cy: e.clientY, moved: false };
    });
    g.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 6) return;
      if (!drag.moved) { drag.moved = true; g.classList.add('lift'); svg.classList.add('dragging'); g.parentNode.appendChild(g); }
      var p = toSvg(e); m.x = drag.x + p.x - drag.px; m.y = drag.y + p.y - drag.py; place(m);
      var s = slotNear(m); R.slots.forEach(function (sg, i) { sg.classList.toggle('near', SLOTS[i] == s); });
    });
    function end() {
      if (!drag) return; var d = drag; drag = null; g.classList.remove('lift'); svg.classList.remove('dragging'); R.slots.forEach(function (sg) { sg.classList.remove('near'); });
      if (!d.moved) { if (!m.slot) attachAuto(m, 'tap'); else if (document.body.classList.contains('mobile')) openModSheet(m, g); return; }
      var s = slotNear(m);
      if (s && (!s.mod || s.mod == m)) attach(m, s, 'drag');
      else if (m.slot) { var sl = m.slot; if (Math.hypot(m.x - sl.x - 2, m.y - sl.y - 2) > 34) detach(m, 'drag'); else { m.x = sl.x + 2; m.y = sl.y + 2; place(m); } }
      else { m.x = m.rest[0]; m.y = m.rest[1]; place(m); }
    }
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    refreshMod(m);
  }
  function place(m) { m.g.style.transform = 'translate(' + m.x.toFixed(2) + 'px,' + m.y.toFixed(2) + 'px)'; }
  function slotNear(m) {
    var best = null, bd = 46, cx = m.x + MOD_W / 2, cy = m.y + MOD_H / 2;
    SLOTS.forEach(function (s) { if (s.mod && s.mod != m) return; var d = Math.hypot(cx - (s.x + SLOT_W / 2), cy - (s.y + SLOT_H / 2)); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  function nearestRest(s) { var best = null, bd = 1e9; MODS.forEach(function (m) { if (m.slot) return; var d = Math.hypot(m.x - s.x, m.y - s.y); if (d < bd) { bd = d; best = m; } }); return best; }
  function attachAuto(m, how) {
    var free = SLOTS.filter(function (s) { return !s.mod; }); if (!free.length) return;
    free.sort(function (a, b) { return (a.side == m.pref ? 0 : 1) - (b.side == m.pref ? 0 : 1); });
    attach(m, free[0], how);
  }
  function attach(m, s, how) {
    var was = m.slot;
    if (was && was != s) was.mod = null;
    m.slot = s; s.mod = m; m.x = s.x + 2; m.y = s.y + 2; place(m);
    m.g.classList.remove('rest'); s.g.classList.add('full');
    if (!was) { if (m.knobs) M.set(m.v); toast(T.attached.replace('{m}', m.name)); }
    track('module_attach', { module: m.id, slot: s.id, how: how });
    refreshMod(m); refreshDock();
  }
  function detach(m, how) {
    if (!m.slot) return; var s = m.slot; s.mod = null; m.slot = null; s.g.classList.remove('full');
    m.g.classList.add('rest'); m.x = m.rest[0]; m.y = m.rest[1]; place(m);
    if (m.knobs) { var o = {}; m.knobs.forEach(function (k) { o[k.key] = DEF[k.key]; }); M.set(o); }
    if (m.rec && M.recording()) toggleRec();
    toast(T.detached.replace('{m}', m.name)); track('module_detach', { module: m.id, slot: s.id, how: how });
    refreshMod(m); refreshDock();
  }
  function refreshMod(m) {
    if (m.knobs) m.knobs.forEach(function (k, i) { m.vals[i].textContent = k.fmt(m.v[k.key]); if (m.kn[i]) m.kn[i].draw(); });
    if (m.rec) {
      var on = M.recording(); m.g.classList.toggle('recon', on); m.recDot.setAttribute('r', on ? 5.5 : 7);
      m.recTime.textContent = fmtT(on ? M.recSecs() : (REC.last ? REC.last.secs : 0)); m.saveBtn.style.display = !on && REC.last ? '' : 'none';
    }
  }
  function fmtT(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }

  /* registrazione */
  var REC = { last: null };
  function toggleRec() {
    audio();
    var m = MODS[2];
    if (M.recording()) {
      M.recStop().then(function (r) { if (r && r.blob.size) { REC.last = r; track('rec_done', { secs: Math.round(r.secs) }); } refreshMod(m); refreshDock(); renderSheet(); });
    } else {
      if (!M.recStart()) { toast(T.recNoAudio); return; }
      REC.last = null; if (!M.S.playing) startPlay('rec'); track('rec_start');
    }
    refreshMod(m); refreshDock(); renderSheet(); loop();
  }
  function saveRec() {
    if (!REC.last) return; var d = new Date(), p = function (n) { return ('0' + n).slice(-2); };
    var a = document.createElement('a'); a.href = URL.createObjectURL(REC.last.blob); a.download = 'inkody-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.' + REC.last.ext;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    track('rec_save', { secs: Math.round(REC.last.secs) });
  }

  /* ================= suono: play / stop e linea del tempo ================= */
  var playT0 = 0;
  function startPlay(src) { audio(); if (M.play()) { playT0 = Date.now(); track('play', { source: src || 'button' }); } }
  function togglePlay() { if (M.S.playing) { M.stop(); track('stop', { secs: Math.round((Date.now() - playT0) / 1000) }); if (M.recording()) toggleRec(); } else startPlay('button'); }
  M.on(function (ev) {
    if (ev == 'play' || ev == 'stop') { R.play.classList.toggle('on', M.S.playing); $('dPlay').classList.toggle('on', M.S.playing); loop(); }
    if (ev == 'mute') { R.colors.forEach(function (g, i) { g.classList.toggle('off', !!M.S.muteC[i]); }); R.perc.forEach(function (g, i) { g.classList.toggle('off', !!M.S.muteD[i]); }); R.rows.forEach(function (g, i) { g.classList.toggle('off', !!M.S.muteD[i]); }); drawVirtual(); }
    if (ev == 'grid' || ev == 'init') { for (var r = 0; r < 4; r++) for (var c = 0; c < 16; c++) R.cells[r][c].classList.toggle('on', !!M.S.grid[r][c]); renderSheet(); }
  });
  var raf = 0;
  function loop() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0; var ph = M.playhead(), on = ph != null;
    var x = on ? ph / 64 * A4.w : 0;
    R.ph.setAttribute('x1', x); R.ph.setAttribute('x2', x); R.ph2.setAttribute('x1', x); R.ph2.setAttribute('x2', x);
    R.ph.style.opacity = on ? 1 : 0; R.ph2.style.opacity = on ? 1 : 0;
    R.ledOn.setAttribute('cx', ((Math.floor(ph || 0) + .5) * A4.w / 64).toFixed(2)); R.ledOn.setAttribute('opacity', on ? 1 : 0);
    var cw = (MAT.w - 12) / 16; R.colhi.setAttribute('x', MAT.x + 6 + Math.floor((ph || 0) / 4) * cw); R.colhi.style.opacity = on ? .45 : 0;
    if (M.recording()) { refreshMod(MODS[2]); if (sheetFor == MODS[2]) renderSheet(); refreshDock(); }
    if (M.S.playing || M.recording()) loop();
  }

  /* ================= posizioni a schermo ================= */
  var mobile = null;
  function toSvg(e) { var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
  function box(x, y, w, h) { var m = svg.getScreenCTM(), sr = stage.getBoundingClientRect(); return { left: m.a * x + m.e - sr.left, top: m.d * y + m.f - sr.top, width: m.a * w, height: m.d * h }; }
  function put(elm, b) { elm.style.left = b.left + 'px'; elm.style.top = b.top + 'px'; if (b.width != null) elm.style.width = b.width + 'px'; if (b.height != null) elm.style.height = b.height + 'px'; }
  function layout() {
    var mob = innerWidth < 720 || (innerWidth < 1000 && innerHeight > innerWidth * 1.15);
    if (mob !== mobile) {
      mobile = mob; document.body.classList.toggle('mobile', mob); $('dock').hidden = !mob;
      svg.setAttribute('viewBox', (mob ? VB.mob : VB.desk).join(' '));
      MODS.forEach(function (m) { m.g.style.display = mob && !m.slot ? 'none' : ''; });
      closeSheet();
    }
    MODS.forEach(function (m) { m.g.style.display = mob && !m.slot ? 'none' : ''; });
    var a = box(A4.x, A4.y, A4.w, A4.h);
    put($('a4cta'), a); put($('a4busy'), a);
    /* comandi del foglio: sotto il foglio sul computer, sotto il dispositivo sul telefono (sul foglio coprirebbero il disegno) */
    var t = $('a4tools'), k = a.width / A4.w; t.style.left = '';
    if (mob) { var bb = box(BODY.x, BODY.y + BODY.h, BODY.w, 1); t.style.top = (bb.top + 12) + 'px'; t.style.right = ((stage.clientWidth - t.offsetWidth) / 2) + 'px'; }
    else { t.style.top = (a.top + a.height + 4 * k) + 'px'; t.style.right = (stage.clientWidth - a.left - a.width + 16 * k) + 'px'; }
    $('a4cta').querySelector('.a4cta__hint').hidden = a.height < 190;
  }
  addEventListener('resize', layout);

  /* ================= telefono: barra con play e moduli ================= */
  function refreshDock() {
    var d = $('dMods'); if (!d.children.length) MODS.forEach(function (m) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'chip' + (m.rec ? ' rec' : ''); b.innerHTML = '<b></b><span></span>'; b.querySelector('b').textContent = m.name;
      b.addEventListener('click', function () { audio(); if (!m.slot) { attachAuto(m, 'chip'); layout(); } else openModSheet(m, b); });
      m.chip = b; d.appendChild(b);
    });
    MODS.forEach(function (m) {
      var s = m.chip.querySelector('span'); m.chip.classList.toggle('on', !!m.slot);
      if (!m.slot) s.textContent = T.attach;
      else if (m.rec) { m.chip.classList.toggle('live', M.recording()); s.textContent = M.recording() ? '● ' + fmtT(M.recSecs()) : (REC.last ? '↓ ' + fmtT(REC.last.secs) : '●'); }
      else s.textContent = m.knobs.map(function (k) { return k.fmt(m.v[k.key]); }).join(' · ');
    });
    if (mobile) MODS.forEach(function (m) { m.g.style.display = !m.slot ? 'none' : ''; });
  }
  $('dPlay').addEventListener('click', togglePlay);

  /* ================= comandi grandi (modulo, volume, matrice) ================= */
  var sheetFor = null, sheetAnchor = null;
  function openModSheet(m, anchor) { sheetFor = m; sheetAnchor = anchor; renderSheet(true); }
  function openKnobSheet(kind, anchor) { sheetFor = kind; sheetAnchor = anchor; renderSheet(true); }
  function openMatrixSheet() { sheetFor = 'matrix'; sheetAnchor = R.rows[0]; renderSheet(true); }
  function closeSheet() { sheetFor = null; $('sheet').hidden = true; }
  $('sheet').addEventListener('pointerdown', function (e) { if (e.target == $('sheet')) closeSheet(); });
  addEventListener('keydown', function (e) { if (e.key == 'Escape') closeSheet(); });
  function stepper(label, val, onDelta, range) {
    var w = document.createElement('div'); w.className = 'sh__ctl';
    w.innerHTML = '<div class="sh__lbl"><span></span><output></output></div><div class="step"><button type="button" aria-label="−">−</button><input type="range"><button type="button" aria-label="+">+</button></div>';
    w.querySelector('span').textContent = label; w.querySelector('output').textContent = val;
    var bs = w.querySelectorAll('button'), rg = w.querySelector('input');
    rg.min = range[0]; rg.max = range[1]; rg.step = range[2]; rg.value = range[3];
    bs[0].onclick = function () { onDelta(-1); }; bs[1].onclick = function () { onDelta(1); };
    rg.oninput = function () { onDelta(0, +rg.value); };
    return w;
  }
  function seg(label, val, opts, cur, onPick) {
    var w = document.createElement('div'); w.className = 'sh__ctl';
    w.innerHTML = '<div class="sh__lbl"><span></span><output></output></div><div class="seg"></div>';
    w.querySelector('span').textContent = label; w.querySelector('output').textContent = val;
    opts.forEach(function (o) { var b = document.createElement('button'); b.type = 'button'; b.textContent = o[1]; b.setAttribute('aria-pressed', o[0] === cur); b.onclick = function () { onPick(o[0]); }; w.querySelector('.seg').appendChild(b); });
    return w;
  }
  function renderSheet(open) {
    if (!sheetFor) return; var sh = $('sheet'), card = $('sheetCard'), keepFocus = document.activeElement && card.contains(document.activeElement) ? document.activeElement.className : null;
    if (!open && sh.hidden) return;
    card.textContent = '';
    var head = document.createElement('div'); head.className = 'sh__head'; head.innerHTML = '<b></b><button class="sh__x" type="button" aria-label="' + T.close + '">×</button>';
    head.querySelector('.sh__x').onclick = closeSheet; card.appendChild(head);
    var m = sheetFor;
    if (m == 'vol') {
      head.querySelector('b').textContent = T.vol;
      card.appendChild(stepper(T.vol, Math.round(M.S.volume * 100), function (d, v) { M.set({ volume: v != null ? v / 100 : M.S.volume + d * .1 }); R.vol.draw(); trackSoon('volume', { v: Math.round(M.S.volume * 100) }); renderSheet(); }, [0, 100, 1, Math.round(M.S.volume * 100)]));
    } else if (m == 'matrix') {
      head.querySelector('b').textContent = T.matrix;
      var mx = document.createElement('div'); mx.className = 'mx';
      for (var r = 0; r < 4; r++) {
        var ic = document.createElement('i'); ic.innerHTML = '<svg viewBox="-6 -6 12 12" width="16" height="16"></svg>'; shape(ic.firstChild, r, 0, 0, 9, ''); ic.firstChild.firstChild.setAttribute('fill', '#252525'); mx.appendChild(ic);
        for (var c = 0; c < 16; c++) (function (r, c) {
          var b = document.createElement('button'); b.type = 'button'; b.className = (M.S.grid[r][c] ? 'on' : '') + (c % 4 == 0 && c ? ' b4' : '');
          b.setAttribute('aria-label', (r + 1) + '·' + (c + 1)); b.onclick = function () { var on = M.toggleCell(r, c); track('matrix_edit', { row: r, col: c, on: on }); };
          mx.appendChild(b);
        })(r, c);
      }
      card.appendChild(mx);
    } else {
      head.querySelector('b').textContent = m.name;
      if (m.knobs) m.knobs.forEach(function (k) {
        if (k.opts) card.appendChild(seg(k.label, k.fmt(m.v[k.key]), k.opts.map(function (o) { return [o, k.fmt(o)]; }), m.v[k.key], function (v) { setModVal(m, k.key, v, 'sheet'); renderSheet(); }));
        else card.appendChild(stepper(k.label, k.fmt(m.v[k.key]), function (d, v) { setModVal(m, k.key, v != null ? v : Math.max(k.min, Math.min(k.max, m.v[k.key] + d * k.step)), 'sheet'); renderSheet(); }, [k.min, k.max, k.step, m.v[k.key]]));
      });
      if (m.rec) {
        var rw = document.createElement('div'); rw.className = 'sh__rec';
        rw.innerHTML = '<button class="recbig' + (M.recording() ? ' on' : '') + '" type="button" aria-label="REC"><i></i></button><span></span>';
        rw.querySelector('span').textContent = fmtT(M.recording() ? M.recSecs() : (REC.last ? REC.last.secs : 0));
        rw.querySelector('button').onclick = toggleRec; card.appendChild(rw);
        if (REC.last && !M.recording()) { var sv = document.createElement('button'); sv.type = 'button'; sv.className = 'btn btn--yellow'; sv.textContent = T.saveLong; sv.onclick = saveRec; card.appendChild(sv); }
      }
      if (m.slot) { var ft = document.createElement('div'); ft.className = 'sh__foot'; ft.innerHTML = '<span></span><button class="lnk" type="button"></button>'; ft.querySelector('button').textContent = T.detach; ft.querySelector('button').onclick = function () { closeSheet(); detach(m, 'sheet'); layout(); }; card.appendChild(ft); }
    }
    sh.hidden = false; sh.classList.toggle('bottom', !!mobile);
    if (!mobile && sheetAnchor) {
      var a = sheetAnchor.getBoundingClientRect(), cwid = card.offsetWidth, ch = card.offsetHeight, left = a.left + a.width / 2 > innerWidth / 2 ? a.left - cwid - 14 : a.right + 14;
      card.style.left = Math.max(12, Math.min(innerWidth - cwid - 12, left)) + 'px'; card.style.top = Math.max(12, Math.min(innerHeight - ch - 12, a.top + a.height / 2 - ch / 2)) + 'px';
    } else { card.style.left = ''; card.style.top = ''; }
    if (keepFocus) { var f = card.querySelector('.' + keepFocus.split(' ')[0]); if (f) f.focus(); }
  }

  /* ================= toast ================= */
  var toastT = 0;
  function toast(s) { var t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600); }

  /* ================= scansione ================= */
  var worker = null, wq = {}, wid = 0;
  try { worker = new Worker('assets/play/scan-worker.js?v=2026-12-18'); worker.onmessage = function (e) { var cb = wq[e.data.id]; delete wq[e.data.id]; if (cb) cb(e.data); }; worker.onerror = function (e) { console.warn('worker', e.message); worker = null; }; } catch (e) { worker = null; }
  function work(type, msg, transfer) {
    msg.type = type; msg.id = ++wid;
    if (!worker) return new Promise(function (res) { setTimeout(function () { res(local(msg)); }, 20); });
    return new Promise(function (res) { wq[msg.id] = res; worker.postMessage(msg, transfer || []); });
  }
  function local(m) { /* senza Worker (pagina aperta da file): stessa cosa sul filo principale */
    if (m.type == 'detect') return { det: DS.detectSheet(m.img, m.opts) };
    var q = m.refine ? DS.refineQuad(m.img, DS.orderQuad(m.quad), .045).quad : m.quad, res = DS.scanImage(m.img, { quad: q }); return { w: res.w, h: res.h, labels: res.labels, enhanced: DS.enhanced(res), tracks: res.tracks, area: res.stats.area, stats: res.stats, quad: res.det.quad };
  }
  function copyImg(img) { return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }; }

  var CUR = { img: null, quad: null, res: null, source: '', urlE: null, urlV: null };
  var busy = false;
  function setBusy(s) { $('a4busy').hidden = !s; if (s) $('a4busyTxt').textContent = s; }
  function showEmpty() { var has = !!CUR.res; $('a4cta').hidden = has || busy; $('a4tools').hidden = !has || busy; R.a4.classList.toggle('on', has); if (has && !busy) layout(); }

  async function scanFrom(img, source, quad, refine) {
    if (busy) return; busy = true; showEmpty(); setBusy(T.reading);
    var t0 = performance.now(), how = quad ? 'manual' : 'auto', conf = 1;
    try {
      if (!quad) {
        var d = (await work('detect', { img: copyImg(img) })).det; conf = d.conf;
        if (!d || !d.found || d.conf < .3) {
          busy = false; setBusy(''); showEmpty();
          var q2 = await editCorners(img, d && d.quad); if (!q2) { return; }
          busy = true; showEmpty(); setBusy(T.reading); quad = q2; how = 'manual'; refine = true;
        } else quad = d.quad;
      }
      var r = await work('scan', { img: copyImg(img), quad: quad, refine: !!refine });
      if (r.error) throw new Error(r.error);
      CUR.img = img; CUR.quad = r.quad; CUR.res = r; CUR.source = source;
      await reveal(r);
      M.setTracks(r.tracks, r.area);
      var ink = r.stats.ink, nCol = r.area.filter(function (a) { return a > .0004; }).length;
      track('scan_done', { source: source, ms: Math.round(performance.now() - t0), colors: nCol, strokes: r.stats.strokes, tracks: r.tracks.length, corners: how, conf: Math.round(conf * 100) / 100, w: img.width, h: img.height });
      busy = false; showEmpty();
      if (ink < .0005) { setBusy(''); toast(T.noInk); return; }
      audio(); setBusy(T.sounds);
      await M.whenSamples(9000, function (s) { if (s.total) $('a4busyTxt').textContent = T.sounds + ' ' + Math.round(s.done / s.total * 100) + '%'; });
      setBusy('');
      if (!M.S.playing) startPlay('auto');
    } catch (e) {
      console.error(e); busy = false; setBusy(''); showEmpty(); toast(T.scanFail); track('scan_fail', { source: source, reason: String(e && e.message || e).slice(0, 80) });
    }
  }
  function canvasOf(rgba, w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer || rgba), w, h), 0, 0); return c; }
  function blobUrl(c) { return new Promise(function (res) { c.toBlob(function (b) { res(URL.createObjectURL(b)); }, 'image/png'); }); }
  function setImg(node, url, key) { if (CUR[key]) URL.revokeObjectURL(CUR[key]); CUR[key] = url; node.setAttribute('href', url); }
  async function reveal(r) {
    /* prima la foto raddrizzata e pulita con la linea che scorre, poi il disegno nei colori del marchio */
    R.imgV.style.opacity = 0; R.imgE.style.opacity = 0;
    setImg(R.imgE, await blobUrl(canvasOf(r.enhanced, r.w, r.h)), 'urlE');
    R.a4.classList.add('on'); R.imgE.style.opacity = 1;
    await sweep(1000);
    await drawVirtual();
    R.imgV.style.opacity = 1; await wait(500); R.imgE.style.opacity = 0;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function sweep(ms) {
    return new Promise(function (res) {
      var t0 = performance.now(); R.sweep.setAttribute('opacity', .9);
      (function f() { var t = Math.min(1, (performance.now() - t0) / ms); R.sweep.setAttribute('x', (t * (A4.w + 4) - 3).toFixed(1)); if (t < 1) requestAnimationFrame(f); else { R.sweep.setAttribute('opacity', 0); res(); } })();
    });
  }
  var vBuf = null;
  async function drawVirtual() {
    var r = CUR.res; if (!r) return;
    var pal = PAL.map(function (c, i) { if (!M.S.muteC[i]) return c; var v = DS.hexRgb(c).map(function (x) { return Math.round(x + (255 - x) * .8); }); return '#' + v.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
    vBuf = DS.virtual({ w: r.w, h: r.h, labels: r.labels }, pal, vBuf && vBuf.length == r.w * r.h * 4 ? vBuf : null, '#ffffff');
    setImg(R.imgV, await blobUrl(canvasOf(vBuf, r.w, r.h)), 'urlV');
  }

  /* ---------- immagine dal telefono o dal computer ---------- */
  async function loadFile(file) {
    var src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { src = await new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = URL.createObjectURL(file); }); }
    var w = src.width || src.naturalWidth, h = src.height || src.naturalHeight, f = Math.min(1, 2400 / Math.max(w, h)), cw = Math.round(w * f), ch = Math.round(h * f);
    var c = document.createElement('canvas'); c.width = cw; c.height = ch; var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, cw, ch);
    return x.getImageData(0, 0, cw, ch);
  }
  function pickFile(capture) { audio(); track('scan_start', { source: capture ? 'native_camera' : 'upload' }); (capture ? $('fileCam') : $('fileIn')).click(); }
  [$('fileIn'), $('fileCam')].forEach(function (inp) {
    inp.addEventListener('change', async function () {
      var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return;
      try { scanFrom(await loadFile(f), inp.id == 'fileCam' ? 'native_camera' : 'upload'); } catch (e) { toast(T.scanFail); track('scan_fail', { source: 'upload', reason: 'decode' }); }
    });
  });
  $('bUpload').addEventListener('click', function () { pickFile(false); });
  $('tUpload').addEventListener('click', function () { pickFile(false); });
  $('bScan').addEventListener('click', openCamera);
  $('tScan').addEventListener('click', openCamera);
  $('tRotate').addEventListener('click', function () { if (!CUR.img || busy) return; var q = CUR.quad; track('rotate'); scanFrom(CUR.img, CUR.source, [q[2], q[3], q[0], q[1]]); });
  $('tCorners').addEventListener('click', async function () { if (!CUR.img || busy) return; track('corners_edit', { from: 'tools' }); var q = await editCorners(CUR.img, CUR.quad); if (q) scanFrom(CUR.img, CUR.source, q, true); });

  /* ---------- camera dal vivo: cerca il foglio, quando è fermo scatta da solo ---------- */
  var CAM = null;
  async function openCamera() {
    audio(); if (busy) return;
    track('scan_start', { source: 'camera' });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(T.camFail); pickFile(true); return; }
    $('cam').hidden = false; $('camMsg').textContent = T.camStart; setProg(0);
    var stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); }
    catch (e) { $('cam').hidden = true; track('camera_denied', { err: e && e.name }); toast(T.camFail); return; }
    var v = $('camVideo'); v.srcObject = stream; try { await v.play(); } catch (e) {}
    CAM = { stream: stream, hist: [], since: 0, timer: 0, small: document.createElement('canvas'), stop: false };
    $('camMsg').textContent = T.camFind; camLoop();
  }
  function closeCamera() {
    if (!CAM) { $('cam').hidden = true; return; }
    CAM.stop = true; clearTimeout(CAM.timer); CAM.stream.getTracks().forEach(function (t) { t.stop(); }); $('camVideo').srcObject = null; CAM = null; $('cam').hidden = true;
  }
  $('camClose').addEventListener('click', function () { track('camera_close'); closeCamera(); });
  $('camPick').addEventListener('click', function () { closeCamera(); pickFile(false); });
  $('camShot').addEventListener('click', function () { if (CAM) capture('button'); });
  function setProg(t) { $('camProg').style.strokeDashoffset = (163.4 * (1 - t)).toFixed(1); }
  async function camLoop() {
    if (!CAM || CAM.stop) return; var v = $('camVideo'), C = CAM;
    if (v.readyState >= 2 && v.videoWidth) {
      var vw = v.videoWidth, vh = v.videoHeight, f = Math.min(1, 640 / Math.max(vw, vh)), sw = Math.round(vw * f), sh = Math.round(vh * f);
      C.small.width = sw; C.small.height = sh; var x = C.small.getContext('2d', { willReadFrequently: true }); x.drawImage(v, 0, 0, sw, sh);
      var det = (await work('detect', { img: x.getImageData(0, 0, sw, sh), opts: { maxSide: 320 } })).det;
      if (!CAM || CAM.stop) return;
      var q = det.quad.map(function (p) { return [p[0] / f, p[1] / f]; }), now = performance.now(), ok = det.found && det.conf >= .35;
      var area = ok ? Math.abs(q.reduce(function (a, p, i) { var n = q[(i + 1) % 4]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2 / (vw * vh) : 0;
      var prev = C.hist[C.hist.length - 1], diag = Math.hypot(vw, vh), still = ok && prev && prev.ok && q.every(function (p, i) { return Math.hypot(p[0] - prev.q[i][0], p[1] - prev.q[i][1]) < diag * .012; });
      C.hist.push({ q: q, ok: ok, t: now }); if (C.hist.length > 6) C.hist.shift();
      var good = still && area > .12;
      if (good) { if (!C.since) C.since = now; } else C.since = 0;
      var prog = C.since ? Math.min(1, (now - C.since) / 800) : 0; setProg(prog);
      $('camMsg').textContent = !ok ? T.camFind : area <= .12 ? T.camSmall : T.camHold;
      drawCamOverlay(ok ? q : null, good, vw, vh);
      if (prog >= 1) { capture('auto'); return; }
    }
    C.timer = setTimeout(camLoop, 120);
  }
  function drawCamOverlay(q, good, vw, vh) {
    var cv = $('camOverlay'), dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width != Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); if (!q) return;
    var s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    x.beginPath(); q.forEach(function (p, i) { var X = p[0] * s + ox, Y = p[1] * s + oy; if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }); x.closePath();
    x.fillStyle = good ? 'rgba(245,200,98,.22)' : 'rgba(255,255,255,.12)'; x.fill(); x.lineWidth = 3; x.strokeStyle = good ? '#F5C862' : 'rgba(255,255,255,.85)'; x.lineJoin = 'round'; x.stroke();
  }
  async function capture(how) {
    if (!CAM) return; var C = CAM, v = $('camVideo'); C.stop = true; clearTimeout(C.timer);
    var vw = v.videoWidth, vh = v.videoHeight, last = C.hist[C.hist.length - 1], q = last && last.ok ? last.q : [[0, 0], [vw, 0], [vw, vh], [0, vh]];
    /* 3 fotogrammi a piena risoluzione, tengo il più nitido */
    var best = null, bs = -1, cv = document.createElement('canvas'); cv.width = vw; cv.height = vh; var x = cv.getContext('2d', { willReadFrequently: true });
    for (var k = 0; k < 3; k++) { x.drawImage(v, 0, 0, vw, vh); var im = x.getImageData(0, 0, vw, vh), sh = DS.sharpness(im, q); if (sh > bs) { bs = sh; best = im; } if (k < 2) await wait(90); }
    closeCamera(); track('camera_capture', { how: how, w: vw, h: vh });
    scanFrom(best, 'camera');
  }

  /* ---------- angoli a mano ---------- */
  function editCorners(img, quad) {
    return new Promise(function (resolve) {
      var box = $('crnBox'), cv = $('crnCanvas'), sv = $('crnSvg'); $('crn').hidden = false;
      var W = img.width, H = img.height, q = (quad || [[W * .1, H * .1], [W * .9, H * .1], [W * .9, H * .9], [W * .1, H * .9]]).map(function (p) { return [p[0], p[1]]; });
      var bw = box.clientWidth, bh = box.clientHeight, s = Math.min(bw / W, bh / H), dw = W * s, dh = H * s, ox = (bw - dw) / 2, oy = (bh - dh) / 2, dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(dw * dpr); cv.height = Math.round(dh * dpr); cv.style.width = dw + 'px'; cv.style.height = dh + 'px'; cv.style.left = ox + 'px'; cv.style.top = oy + 'px';
      var tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; tmp.getContext('2d').putImageData(img instanceof ImageData ? img : new ImageData(img.data, W, H), 0, 0);
      var cx = cv.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(tmp, 0, 0, cv.width, cv.height);
      sv.setAttribute('width', bw); sv.setAttribute('height', bh); sv.style.width = bw + 'px'; sv.style.height = bh + 'px'; sv.textContent = '';
      var poly = el('polygon', { 'class': 'q' }, sv), hs = [];
      function sx(p) { return [p[0] * s + ox, p[1] * s + oy]; }
      function draw() { poly.setAttribute('points', q.map(function (p) { return sx(p).join(','); }).join(' ')); hs.forEach(function (h, i) { var P = sx(q[i]); h.setAttribute('cx', P[0]); h.setAttribute('cy', P[1]); }); }
      q.forEach(function (p, i) {
        var h = el('circle', { 'class': 'h', r: 15 }, sv); hs.push(h); var d = null;
        h.addEventListener('pointerdown', function (e) { e.preventDefault(); h.setPointerCapture(e.pointerId); d = true; });
        h.addEventListener('pointermove', function (e) { if (!d) return; var r = sv.getBoundingClientRect(); q[i] = [Math.max(0, Math.min(W, (e.clientX - r.left - ox) / s)), Math.max(0, Math.min(H, (e.clientY - r.top - oy) / s))]; draw(); });
        h.addEventListener('pointerup', function () { d = null; });
      });
      draw();
      function done(ok) { $('crn').hidden = true; $('crnOk').onclick = $('crnCancel').onclick = null; resolve(ok ? DS.orderQuad(q) : null); if (ok) track('corners_edit', { from: 'editor' }); }
      $('crnOk').onclick = function () { done(true); }; $('crnCancel').onclick = function () { done(false); };
    });
  }

  /* ================= benvenuto e come funziona ================= */
  var TUT_KEY = 'inkody-play-tutorial', tutPage = 0;
  function tutSeen() { try { if (localStorage.getItem(TUT_KEY)) return true; } catch (e) {} return /(?:^|; )inkody_tut=1/.test(document.cookie); }
  function tutMark(v) { try { localStorage.setItem(TUT_KEY, v); } catch (e) {} document.cookie = 'inkody_tut=1; max-age=31536000; path=/; SameSite=Lax'; }
  function tutShow(p) {
    tutPage = p; document.querySelectorAll('.tut__page').forEach(function (e) { e.hidden = +e.getAttribute('data-p') != p; });
    $('tutNav').hidden = p == 0; document.querySelectorAll('#tutDots i').forEach(function (d, i) { d.classList.toggle('on', i == p - 1); });
    $('tutNext').textContent = p == 3 ? T.start : T.next;
  }
  function tutOpen(auto) { $('tut').hidden = false; tutShow(0); track('tutorial_shown', { auto: !!auto }); setTimeout(function () { $('tutHow').focus(); }, 50); }
  function tutClose(how) { if ($('tut').hidden) return; $('tut').hidden = true; tutMark(how); track(how == 'done' ? 'tutorial_done' : 'tutorial_skip', { step: tutPage }); }
  $('tutHow').addEventListener('click', function () { track('tutorial_open'); tutShow(1); });
  $('tutSkip').addEventListener('click', function () { tutClose('skip'); });
  $('tutNext').addEventListener('click', function () { if (tutPage < 3) tutShow(tutPage + 1); else tutClose('done'); });
  $('tut').addEventListener('pointerdown', function (e) { if (e.target == $('tut')) tutClose('skip'); });
  addEventListener('keydown', function (e) { if (e.key == 'Escape' && !$('tut').hidden) tutClose('skip'); });
  $('bHelp').addEventListener('click', function () { tutOpen(false); });

  /* tastiera: spazio = play */
  addEventListener('keydown', function (e) {
    if (e.key != ' ' || e.repeat || !$('tut').hidden || !$('cam').hidden || !$('crn').hidden) return;
    var t = e.target; if (t && (t.tagName == 'INPUT' || t.tagName == 'BUTTON' || (t.getAttribute && t.getAttribute('role') == 'button'))) return;
    e.preventDefault(); togglePlay();
  });

  /* ================= avvio ================= */
  build(); layout(); refreshDock(); showEmpty();
  (function () { for (var r = 0; r < 4; r++) for (var c = 0; c < 16; c++) R.cells[r][c].classList.toggle('on', !!M.S.grid[r][c]); })();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  setTimeout(layout, 300);
  setTimeout(function () { if (!tutSeen()) tutOpen(true); }, 1200);
  track('page_open', { lang: LANG, mobile: !!mobile, camera: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) });
  window.INKODY_PLAY = { M: M, CUR: CUR, MODS: MODS, attach: attach, detach: detach, scanFrom: scanFrom, layout: layout }; /* per le prove */
})();
