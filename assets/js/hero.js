/* INKODY — hero interattiva della home.
   1. I disegni si tracciano da soli, come fatti a mano (entro ~14 s).
   2. Play: spariscono titolo e bottoni, una linea del tempo scorre e il disegno suona.
      In basso: 5 colori + gomma per disegnare sopra.
   3. Scroll in giù (o Stop): si cancella tutto e si ricomincia. */
(function () {
  'use strict';

  const hero = document.querySelector('[data-hero]');
  if (!hero) return;
  const ink = hero.querySelector('#ink');
  const fx = hero.querySelector('#fx');
  const ctx = ink.getContext('2d', { willReadFrequently: true });
  const fctx = fx.getContext('2d');
  const { buildScene } = window.INKODY_SCENE;
  const scene = buildScene();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- palette = strumenti ---------- */
  const PAL = [
    { id: 'black', hex: '#252525', inst: 'bass' },
    { id: 'red', hex: '#E04F5A', inst: 'guitar' },
    { id: 'blue', hex: '#5759E6', inst: 'piano' },
    { id: 'green', hex: '#52B48E', inst: 'flute' },
    { id: 'yellow', hex: '#F5C862', inst: 'violin' },
  ];
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  PAL.forEach(p => { p.rgb = rgbOf(p.hex); });

  /* ---------- grana del pastello ---------- */
  // texture opache (o buchi trasparenti): ripassare lo stesso punto non lo scurisce
  const texCache = {};
  function texture(hex, kind) {
    const key = hex + kind;
    if (texCache[key]) return texCache[key];
    const N = 96, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    const [r, gg, b] = rgbOf(hex);
    const fill = kind === 'fill';
    let s = 7 + hex.charCodeAt(2) * 13 + (fill ? 99 : 0);
    const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < N; y++) {
      const row = R() * 0.12;
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 4;
        const n = R();
        const hole = n < (fill ? 0.2 : 0.09) + row * 0.6;
        const w = (fill ? 0.12 : 0) + R() * (fill ? 0.3 : 0.16);
        d[i] = r + (255 - r) * w; d[i + 1] = gg + (255 - gg) * w; d[i + 2] = b + (255 - b) * w;
        d[i + 3] = hole ? 0 : 255;
      }
    }
    g.putImageData(img, 0, 0);
    return (texCache[key] = c);
  }
  const patCache = {};
  function pattern(hex, kind) {
    const key = hex + kind;
    if (!patCache[key]) patCache[key] = ctx.createPattern(texture(hex, kind), 'repeat');
    return patCache[key];
  }

  /* ---------- misure e impaginazione ---------- */
  let W = 0, H = 0, dpr = 1, k = 1, mobile = false;
  const nav = document.querySelector('.nav');

  function layout() {
    document.documentElement.style.setProperty('--nav-h', (nav ? nav.offsetHeight : 76) + 'px');
    const r = hero.getBoundingClientRect();
    W = Math.round(r.width); H = Math.round(r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [ink, fx].forEach(c => { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const key in patCache) delete patCache[key];
    mobile = W / H < 0.85;
    k = mobile ? W / 1050 : Math.min(W / scene.W, H / scene.H);
    hero.style.setProperty('--k', mobile ? Math.min(1, W / 900) : k.toFixed(3));
    scene.drawings.forEach(d => {
      let tx, ty, kk = k;
      if (mobile && d.mobile) { tx = d.mobile[0] * W; ty = d.mobile[1] * H; kk = k * d.mobile[2]; }
      else { tx = d.anchor[0] / scene.W * W; ty = d.anchor[1] / scene.H * H; }
      d.k = kk;
      d.strokes.forEach(s => {
        s.sp = s.pts.map(([x, y]) => [tx + (x - d.anchor[0]) * kk, ty + (y - d.anchor[1]) * kk]);
        s.lw = Math.max(1.6, s.w * kk);
      });
    });
  }

  function strokePath(points, from, to, style, lw, erase) {
    if (to - from < 1 && from > 0) return;
    ctx.save();
    ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = style;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    const a = points[Math.max(0, from)];
    ctx.moveTo(a[0], a[1]);
    if (to === from) ctx.lineTo(a[0] + 0.01, a[1]);
    for (let i = from + 1; i <= to; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------- 1. i disegni che si tracciano ---------- */
  let introStart = performance.now();
  let introDone = false;

  function ease(p) { return p - Math.sin(2 * Math.PI * p) / (2 * Math.PI) * 0.55; } // la mano accelera e rallenta

  function targetIndex(s, t) {
    if (t <= s.t0) return -1;
    if (t >= s.t1) return s.pts.length - 1;
    const dist = ease((t - s.t0) / (s.t1 - s.t0)) * s.len;
    let lo = 0, hi = s.cum.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s.cum[m] <= dist) lo = m; else hi = m - 1; }
    return lo;
  }

  function drawIntro(t) {
    let all = true;
    for (const d of scene.drawings) for (const s of d.strokes) {
      const done = s.drawn == null ? -1 : s.drawn;
      if (done >= s.pts.length - 1) continue;
      all = false;
      const ti = targetIndex(s, t);
      if (ti < 0 || ti <= done) continue;
      strokePath(s.sp, Math.max(0, done), ti, pattern(s.color, s.kind), s.lw);
      s.drawn = ti;
    }
    return all;
  }

  function resetIntroState() { scene.drawings.forEach(d => d.strokes.forEach(s => { s.drawn = -1; })); }

  /* ---------- disegno dell'utente ---------- */
  let userOps = [];       // tratti in coordinate 0..1, per ridisegnare dopo un resize
  let tool = 'blue';
  let liveOp = null;

  function userStyle(op) { return op.tool === 'eraser' ? '#000' : pattern(PAL.find(p => p.id === op.tool).hex, 'line'); }
  function userWidth(op) { return op.tool === 'eraser' ? 34 : 7; }

  function redrawAll() {
    ctx.clearRect(0, 0, W, H);
    resetIntroState();
    drawIntro(introDone ? Infinity : (performance.now() - introStart) / 1000);
    userOps.forEach(op => {
      const pts = op.pts.map(([x, y]) => [x * W, y * H]);
      strokePath(pts, 0, pts.length - 1, userStyle(op), userWidth(op), op.tool === 'eraser');
    });
  }

  ink.addEventListener('pointerdown', e => {
    if (!playing) return;
    e.preventDefault();
    ink.setPointerCapture(e.pointerId);
    const r = ink.getBoundingClientRect();
    const p = [e.clientX - r.left, e.clientY - r.top];
    liveOp = { tool, pts: [[p[0] / W, p[1] / H]], last: p };
    userOps.push(liveOp);
    strokePath([p], 0, 0, userStyle(liveOp), userWidth(liveOp), tool === 'eraser');
  });
  ink.addEventListener('pointermove', e => {
    if (!liveOp) return;
    const r = ink.getBoundingClientRect();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const p = [ev.clientX - r.left, ev.clientY - r.top];
      if (Math.hypot(p[0] - liveOp.last[0], p[1] - liveOp.last[1]) < 1.5) continue;
      strokePath([liveOp.last, p], 0, 1, userStyle(liveOp), userWidth(liveOp), liveOp.tool === 'eraser');
      liveOp.pts.push([p[0] / W, p[1] / H]);
      liveOp.last = p;
    }
  });
  const endStroke = () => { liveOp = null; };
  ink.addEventListener('pointerup', endStroke);
  ink.addEventListener('pointercancel', endStroke);

  /* ---------- 2. audio ---------- */
  let actx = null, master = null, wet = null;
  const STEPS = 32, ROWS = 16, STEP = 0.19;
  const SCALE = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84]; // pentatonica di Do
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

  function initAudio() {
    if (actx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC();
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    master = actx.createGain(); master.gain.value = 0.7;
    master.connect(comp); comp.connect(actx.destination);
    // riverbero leggero
    const len = actx.sampleRate * 1.8, ir = actx.createBuffer(2, len, actx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const b = ir.getChannelData(ch); for (let i = 0; i < len; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const conv = actx.createConvolver(); conv.buffer = ir;
    wet = actx.createGain(); wet.gain.value = 0.22;
    wet.connect(conv); conv.connect(master);
  }

  function osc(type, f, t) { const o = actx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); return o; }

  // ogni strumento restituisce { stop(t) }
  const INST = {
    piano(f, t) {
      const g = actx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.005); g.gain.setTargetAtTime(0.0001, t + 0.01, 0.55);
      const a = osc('triangle', f, t), b = osc('sine', f * 2, t), bg = actx.createGain(); bg.gain.value = 0.25;
      a.connect(g); b.connect(bg); bg.connect(g);
      return { out: g, nodes: [a, b], rel: 0.18 };
    },
    guitar(f, t) {
      const g = actx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.004); g.gain.setTargetAtTime(0.0001, t + 0.01, 0.35);
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
      lp.frequency.setValueAtTime(4200, t); lp.frequency.setTargetAtTime(700, t, 0.09);
      const a = osc('sawtooth', f, t), b = osc('square', f * 1.003, t), bg = actx.createGain(); bg.gain.value = 0.3;
      a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(g);
      return { out: g, nodes: [a, b], rel: 0.12 };
    },
    violin(f, t) {
      const g = actx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.09); g.gain.setTargetAtTime(0.1, t + 0.09, 0.3);
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.8;
      const a = osc('sawtooth', f, t);
      const lfo = osc('sine', 5.6, t), lg = actx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35);
      lfo.connect(lg); lg.connect(a.frequency);
      a.connect(lp); lp.connect(g);
      return { out: g, nodes: [a, lfo], rel: 0.25 };
    },
    flute(f, t) {
      const g = actx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.06); g.gain.setTargetAtTime(0.15, t + 0.06, 0.25);
      const a = osc('sine', f, t), b = osc('triangle', f * 2, t), bg = actx.createGain(); bg.gain.value = 0.08;
      const lfo = osc('sine', 4.8, t), lg = actx.createGain(); lg.gain.value = f * 0.004;
      lfo.connect(lg); lg.connect(a.frequency);
      a.connect(g); b.connect(bg); bg.connect(g);
      return { out: g, nodes: [a, b, lfo], rel: 0.2 };
    },
    bass(f, t) {
      const g = actx.createGain(); g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.008); g.gain.setTargetAtTime(0.2, t + 0.01, 0.2);
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const a = osc('triangle', f, t), b = osc('sine', f / 2, t), bg = actx.createGain(); bg.gain.value = 0.5;
      a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(g);
      return { out: g, nodes: [a, b], rel: 0.1 };
    },
  };
  const OCT = { bass: -12, guitar: 0, piano: 0, violin: 0, flute: 12 };
  const RETRIG = { bass: 2, guitar: 3, piano: 4, violin: 99, flute: 99 }; // ogni quanti passi si ribatte una nota tenuta

  function startVoice(inst, row, t) {
    const m = SCALE[ROWS - 1 - row] + OCT[inst] - (inst === 'flute' && row < 5 ? 12 : 0);
    const v = INST[inst](midiHz(m), t);
    v.out.connect(master); v.out.connect(wet);
    return v;
  }
  function stopVoice(v, t) {
    const g = v.out.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, v.rel / 3);
    v.nodes.forEach(n => { try { n.stop(t + v.rel * 2 + 0.05); } catch (e) { /* già fermo */ } });
  }

  /* ---------- lettura della colonna ---------- */
  function nearest(r, g, b) {
    let best = -1, bd = 1e9;
    for (let i = 0; i < PAL.length; i++) {
      const p = PAL[i].rgb, d = (r - p[0]) ** 2 + (g - p[1]) ** 2 * 1.2 + (b - p[2]) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return bd < 150 * 150 ? best : -1;
  }

  function readColumn(step) {
    const x0 = Math.floor(step * ink.width / STEPS), x1 = Math.floor((step + 1) * ink.width / STEPS);
    const w = Math.max(1, x1 - x0), h = ink.height;
    const data = ctx.getImageData(x0, 0, w, h).data;
    const rowH = h / ROWS;
    const counts = new Array(ROWS * PAL.length).fill(0);
    const ysum = new Array(ROWS * PAL.length).fill(0);
    const S = Math.max(2, Math.round(dpr * 1.5));
    for (let y = 0; y < h; y += S) {
      const row = Math.min(ROWS - 1, Math.floor(y / rowH));
      for (let x = 0; x < w; x += S) {
        const i = (y * w + x) * 4;
        if (data[i + 3] < 120) continue;
        const c = nearest(data[i], data[i + 1], data[i + 2]);
        if (c < 0) continue;
        counts[row * PAL.length + c]++;
        ysum[row * PAL.length + c] += y;
      }
    }
    const notes = [];
    for (let c = 0; c < PAL.length; c++) {
      // righe con inchiostro -> gruppi contigui -> una nota sul bordo alto di ogni gruppo
      const runs = [];
      let cur = null;
      for (let r = 0; r < ROWS; r++) {
        const on = counts[r * PAL.length + c] >= 3;
        if (on && !cur) { cur = { top: r, size: 0 }; runs.push(cur); }
        if (on) cur.size++; else cur = null;
      }
      runs.sort((a, b) => b.size - a.size).slice(0, 2).forEach(run => {
        const idx = run.top * PAL.length + c;
        notes.push({ c, row: run.top, y: ysum[idx] / counts[idx] / dpr, x: (x0 + w / 2) / dpr });
      });
    }
    return notes.slice(0, 8);
  }

  /* ---------- sequencer ---------- */
  let playing = false, timer = null, nextTime = 0, stepIdx = 0, loopStart = 0;
  const voices = new Map(); // chiave colore:riga -> { v, age }
  const rings = [];

  function doStep(step, t) {
    const notes = readColumn(step);
    const seen = new Set();
    notes.forEach(n => {
      const inst = PAL[n.c].inst, key = n.c + ':' + n.row;
      seen.add(key);
      const old = voices.get(key);
      if (old && old.age < RETRIG[inst]) { old.age++; return; }
      if (old) stopVoice(old.v, t);
      voices.set(key, { v: startVoice(inst, n.row, t), age: 1 });
      rings.push({ x: n.x, y: n.y, color: PAL[n.c].hex, t });
    });
    voices.forEach((o, key) => { if (!seen.has(key)) { stopVoice(o.v, t); voices.delete(key); } });
  }

  function schedule() {
    if (!playing) return;
    const now = actx.currentTime;
    if (nextTime < now - 0.05) { // la scheda è stata in pausa: si riparte da qui
      const skipped = Math.ceil((now - nextTime) / STEP);
      nextTime += skipped * STEP; stepIdx = (stepIdx + skipped) % STEPS;
    }
    while (nextTime < now + 0.12) {
      doStep(stepIdx, nextTime);
      nextTime += STEP;
      stepIdx = (stepIdx + 1) % STEPS;
    }
  }

  function drawFx() {
    fctx.clearRect(0, 0, W, H);
    if (!playing || !actx) return;
    const now = actx.currentTime;
    const el = now - loopStart;
    if (el >= 0) {
      const x = ((el / STEP) % STEPS) / STEPS * W;
      const grd = fctx.createLinearGradient(x - 70, 0, x, 0);
      grd.addColorStop(0, 'rgba(245,200,98,0)'); grd.addColorStop(1, 'rgba(245,200,98,.28)');
      fctx.fillStyle = grd; fctx.fillRect(x - 70, 0, 70, H);
      fctx.fillStyle = '#252525'; fctx.fillRect(x - 1, 0, 2, H);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i], a = now - r.t;
      if (a < 0) continue;
      if (a > 0.7) { rings.splice(i, 1); continue; }
      const p = a / 0.7;
      fctx.globalAlpha = (1 - p) * 0.9;
      fctx.strokeStyle = r.color; fctx.lineWidth = 3 * (1 - p) + 1;
      fctx.beginPath(); fctx.arc(r.x, r.y, 6 + p * 26, 0, Math.PI * 2); fctx.stroke();
      fctx.globalAlpha = 1;
    }
  }

  /* ---------- stati ---------- */
  const playBtns = document.querySelectorAll('[data-play]');

  function play() {
    if (playing) return;
    initAudio();
    actx.resume();
    playing = true;
    hero.classList.add('is-playing');
    playBtns.forEach(b => { if (b.dataset.play === 'nav') b.textContent = 'Stop'; });
    stepIdx = 0; nextTime = actx.currentTime + 0.25; loopStart = nextTime;
    timer = setInterval(schedule, 25);
    schedule();
    const first = hero.querySelector('.tool[aria-pressed="true"]');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 400);
  }

  function reset() {
    if (playing) {
      playing = false;
      clearInterval(timer);
      const t = actx.currentTime;
      voices.forEach(o => stopVoice(o.v, t));
      voices.clear(); rings.length = 0;
    }
    hero.classList.remove('is-playing');
    playBtns.forEach(b => { if (b.dataset.play === 'nav') b.textContent = 'Play'; });
    userOps = []; liveOp = null;
    introStart = performance.now(); introDone = reduceMotion;
    ctx.clearRect(0, 0, W, H);
    resetIntroState();
    if (introDone) drawIntro(Infinity);
    fctx.clearRect(0, 0, W, H);
  }

  playBtns.forEach(b => b.addEventListener('click', e => {
    e.preventDefault();
    if (playing && b.dataset.play === 'nav') reset(); else play();
  }));

  // strumenti
  hero.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => {
    tool = b.dataset.tool;
    hero.querySelectorAll('.tool').forEach(x => x.setAttribute('aria-pressed', x === b));
    hero.classList.toggle('is-erasing', tool === 'eraser');
  }));

  /* ---------- 3. scroll in giù = ricomincia ---------- */
  let wheelAcc = 0, wheelT = 0, lastReset = 0;
  const canReset = () => playing && performance.now() - lastReset > 900;
  function scrollReset() { if (!canReset()) return; lastReset = performance.now(); reset(); }
  window.addEventListener('wheel', e => {
    if (!playing) return;
    const now = performance.now();
    if (now - wheelT > 300) wheelAcc = 0;
    wheelT = now;
    if (e.deltaY > 0) wheelAcc += e.deltaY;
    if (wheelAcc > 60) { wheelAcc = 0; scrollReset(); }
  }, { passive: true });
  window.addEventListener('keydown', e => {
    if (!playing) return;
    if (['ArrowDown', 'PageDown', 'End', 'Escape'].includes(e.key)) { e.preventDefault(); scrollReset(); }
  });
  // sul telefono: trascinare in su fuori dal foglio, oppure con due dita
  let touchY = null;
  window.addEventListener('touchstart', e => {
    touchY = (e.touches.length >= 2 || e.target !== ink) ? e.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener('touchmove', e => {
    if (touchY != null && touchY - e.touches[0].clientY > 70) { touchY = null; scrollReset(); }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!actx) return;
    if (document.hidden) actx.suspend(); else if (playing) actx.resume();
  });

  /* ---------- avvio ---------- */
  function frame() {
    if (!introDone) introDone = drawIntro((performance.now() - introStart) / 1000);
    drawFx();
    requestAnimationFrame(frame);
  }

  let rz = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      const r = hero.getBoundingClientRect();
      if (Math.round(r.width) === W && Math.round(r.height) === H) return;
      layout(); redrawAll();
    });
  });

  layout();
  if (reduceMotion) { introDone = true; drawIntro(Infinity); }
  requestAnimationFrame(frame);

  // per i test
  window.INKODY_HERO = { play, reset, get playing() { return playing; }, get introDone() { return introDone; }, scene, voicesCount: () => voices.size, ringsCount: () => rings.length };
})();
