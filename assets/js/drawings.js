/* INKODY — i disegni della home.
   Ogni disegno è fatto di tratti (liste di punti) in coordinate "di progetto":
   una tela 1970 x 1080 presa dalla schermata del Figma. hero.js li anima e li legge.
   Per aggiungere un disegno: scrivi una funzione che chiama out.line / out.fill e mettila in DRAWINGS. */
(function () {
  'use strict';

  const C = {
    black: '#252525', red: '#E04F5A', blue: '#5759E6', green: '#52B48E', yellow: '#F5C862',
    // contorni un filo più scuri (restano dello stesso strumento)
    yellowDark: '#D2A946', greenDark: '#3F9472', blueDark: '#4A4CCF',
  };

  // generatore casuale con seme: i disegni sono sempre uguali ma "a mano"
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- geometria ---------- */
  function resample(pts, step) {
    const out = [pts[0].slice()];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (!L) continue;
      let d = step - carry;
      while (d <= L) { out.push([x0 + (x1 - x0) * d / L, y0 + (y1 - y0) * d / L]); d += step; }
      carry = L - (d - step);
    }
    const last = pts[pts.length - 1];
    const pl = out[out.length - 1];
    if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > 0.5) out.push(last.slice());
    return out;
  }

  // tremolio della mano: rumore morbido lungo il tratto
  function wobble(pts, amp, R) {
    if (!amp) return pts;
    const f = [0.011 + R() * 0.01, 0.035 + R() * 0.02, 0.09 + R() * 0.04];
    const a = [1, 0.45, 0.15];
    const ph = [R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28];
    let s = 0;
    return pts.map((p, i) => {
      if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      let dx = 0, dy = 0;
      for (let k = 0; k < 3; k++) { dx += a[k] * Math.sin(s * f[k] + ph[k]); dy += a[k] * Math.sin(s * f[k] * 1.1 + ph[k + 3]); }
      return [p[0] + dx * amp, p[1] + dy * amp];
    });
  }

  function ellipse(cx, cy, rx, ry, o = {}) {
    const rot = (o.rot || 0) * Math.PI / 180;
    const start = (o.start == null ? -100 : o.start) * Math.PI / 180;
    const turns = o.turns || 1.07;
    const bumps = o.bumps || 0, bumpAmp = o.bumpAmp || 0;
    const n = Math.max(24, Math.round((rx + ry) * 0.5 * turns));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = start + (i / n) * turns * Math.PI * 2;
      const b = 1 + (bumps ? bumpAmp * Math.sin(t * bumps) : 0);
      const x = Math.cos(t) * rx * b, y = Math.sin(t) * ry * b;
      pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    return pts;
  }

  function starPts(cx, cy, Ro, Ri, rotDeg) {
    const pts = [];
    const r0 = (rotDeg - 90) * Math.PI / 180;
    for (let i = 0; i <= 10; i++) {
      const R = i % 2 ? Ri : Ro;
      const t = r0 + i * Math.PI / 5;
      pts.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]);
    }
    // si chiude passando un po' oltre la prima punta, come fa la mano
    const a = pts[0], b = pts[1];
    pts.push([a[0] + (b[0] - a[0]) * 0.18, a[1] + (b[1] - a[1]) * 0.18]);
    return pts;
  }

  // riempimento a tratteggio: linee parallele dentro un poligono.
  // zigzag = un unico tratto avanti e indietro (forme convesse), altrimenti linee separate
  function hatch(poly, angDeg, gap, zigzag, R) {
    const a = angDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const rot = poly.map(([x, y]) => [x * ca + y * sa, -x * sa + y * ca]);
    const back = ([x, y]) => [x * ca - y * sa, x * sa + y * ca];
    let minY = Infinity, maxY = -Infinity;
    rot.forEach(p => { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
    const strokes = [];
    let cur = null, dir = 1;
    for (let y = minY + gap * 0.6; y < maxY - gap * 0.3; y += gap) {
      const xs = [];
      for (let i = 0; i < rot.length - 1; i++) {
        const [x0, y0] = rot[i], [x1, y1] = rot[i + 1];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + (y - y0) / (y1 - y0) * (x1 - x0));
      }
      xs.sort((p, q) => p - q);
      const spans = [];
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const ov = 3 * (R() - 0.35); // a volte esce un filo dal bordo
        if (xs[i + 1] - xs[i] > 4) spans.push([xs[i] + 2 - ov, xs[i + 1] - 2 + ov]);
      }
      const yy = y + (R() - 0.5) * gap * 0.25;
      if (zigzag && spans.length === 1) {
        const [x0, x1] = spans[0];
        const seg = dir > 0 ? [[x0, yy], [x1, yy]] : [[x1, yy], [x0, yy]];
        if (!cur) { cur = []; strokes.push(cur); }
        cur.push(...seg);
        dir = -dir;
      } else {
        cur = null;
        spans.forEach(([x0, x1], i) => strokes.push(((i + strokes.length) % 2) ? [[x1, yy], [x0, yy]] : [[x0, yy], [x1, yy]]));
      }
    }
    return strokes.map(s => s.map(back));
  }

  /* ---------- costruttore ---------- */
  function Builder(seed) {
    const R = rng(seed);
    const strokes = [];
    const api = {
      R,
      // contorno o segno: velocità in px/s di progetto
      line(pts, color, w, o = {}) {
        let p = resample(pts, 3);
        p = wobble(p, o.wob == null ? 1.6 : o.wob, R);
        strokes.push({ pts: p, color, w, kind: o.kind || 'line', speed: o.speed || 1150, gap: o.gap == null ? 0.07 + R() * 0.1 : o.gap });
      },
      fill(poly, color, o = {}) {
        const hs = hatch(poly, o.angle == null ? 35 : o.angle, o.gapPx || 7, o.zigzag !== false, R);
        hs.forEach(h => {
          let p = resample(h, 3);
          p = wobble(p, 0.8, R);
          strokes.push({ pts: p, color, w: o.w || 6, kind: 'fill', speed: o.speed || 3200, gap: 0.012 });
        });
      },
      strokes,
    };
    return api;
  }

  /* ---------- i disegni (coordinate della schermata Figma, hero da y=110) ---------- */
  const Y = 110;
  const DRAWINGS = [
    // stella gialla grande
    function bigStar(b) {
      const s = starPts(420, 292 - Y, 104, 44, -6);
      b.line(s, C.yellowDark, 5, { speed: 950 });
      b.fill(s, C.yellow, { angle: 32, gapPx: 8, zigzag: false, w: 6 });
    },
    // faccina gialla
    function smiley(b) {
      const c = ellipse(1727, 303 - Y, 108, 104, { turns: 1.04, start: -150 });
      b.fill(ellipse(1727, 303 - Y, 104, 100, { turns: 1 }), C.yellow, { angle: 62, gapPx: 6, w: 7, speed: 4200 });
      b.line(c, C.yellow, 6, { speed: 1300, wob: 2.2 });
      b.line([[1684, 266 - Y], [1687, 300 - Y]], C.black, 9, { speed: 500 });
      b.line([[1757, 261 - Y], [1762, 292 - Y]], C.black, 9, { speed: 500 });
      b.line([[1664, 328 - Y], [1690, 352 - Y], [1722, 370 - Y], [1754, 360 - Y], [1778, 336 - Y], [1792, 312 - Y]], C.black, 7, { speed: 800 });
    },
    // dinosauro verde
    function dino(b) {
      const body = [[78, 1010], [150, 958], [222, 902], [266, 848], [298, 790], [322, 740], [350, 722], [430, 722], [462, 746], [472, 778], [466, 802],
        [438, 806], [410, 800], [394, 812], [380, 840], [372, 872], [398, 884], [408, 912], [386, 908], [372, 894], [376, 950], [362, 1002],
        [382, 1064], [330, 1066], [322, 1030], [286, 1030], [272, 1062], [214, 1064], [214, 1030], [168, 1024], [78, 1010]].map(([x, y]) => [x, y - Y]);
      b.line(body, C.greenDark, 7, { speed: 1250 });
      b.fill(body, C.green, { angle: 48, gapPx: 8, zigzag: false, w: 6, speed: 5200 });
      b.fill(body, C.greenDark, { angle: -32, gapPx: 30, zigzag: false, w: 7, speed: 1700 });
      b.line([[398, 752 - Y], [402, 766 - Y]], C.black, 9, { speed: 400 });
      b.line([[414, 800 - Y], [421, 788 - Y], [429, 801 - Y], [437, 788 - Y], [446, 802 - Y], [455, 790 - Y]], C.black, 5, { speed: 600, wob: 0.6 });
    },
    // fiore blu
    function flower(b) {
      const cx = 1697, cy = 910 - Y;
      for (let i = 0; i < 8; i++) {
        const a = i * 45 + 12, ar = a * Math.PI / 180;
        const px = cx + Math.cos(ar) * 98, py = cy + Math.sin(ar) * 98;
        const petal = ellipse(px, py, 64, 31, { rot: a, turns: 1.05, start: 170 });
        b.line(petal, C.blueDark, 5, { speed: 1300, wob: 1.2, gap: 0.05 });
        b.fill(ellipse(px, py, 60, 28, { rot: a, turns: 1 }), C.blue, { angle: a + 90, gapPx: 8, w: 5, speed: 3600 });
      }
      b.fill(ellipse(cx, cy, 48, 46, { turns: 1 }), C.yellow, { angle: 20, gapPx: 6, w: 6, speed: 3600 });
      b.line(ellipse(cx, cy, 52, 50, { turns: 1.06 }), C.red, 6, { speed: 1100 });
      b.line([[cx - 18, cy - 12], [cx - 17, cy - 2]], C.black, 7, { speed: 400 });
      b.line([[cx + 17, cy - 13], [cx + 18, cy - 3]], C.black, 7, { speed: 400 });
      b.line([[cx - 24, cy + 12], [cx - 8, cy + 24], [cx + 10, cy + 24], [cx + 24, cy + 10]], C.black, 5, { speed: 600 });
    },
    // tre stelline blu
    function blueStars(b) {
      [[752, 205, 37, 15, 10], [830, 208, 27, 11, -12], [797, 287, 39, 16, 4]].forEach(([x, y, Ro, Ri, r]) => {
        const s = starPts(x, y - Y, Ro, Ri, r);
        b.line(s, C.blueDark, 4, { speed: 900, wob: 0.9 });
        b.fill(s, C.blue, { angle: 28, gapPx: 5, zigzag: false, w: 4, speed: 2600 });
      });
    },
    // alieno verde
    function alien(b) {
      const cx = 890, cy = 1035 - Y;
      const blob = ellipse(cx, cy, 74, 66, { bumps: 11, bumpAmp: 0.05, turns: 1.05 });
      b.fill(ellipse(cx, cy, 70, 62, { bumps: 11, bumpAmp: 0.05, turns: 1 }), C.green, { angle: 18, gapPx: 6, w: 6, speed: 4200 });
      b.line(blob, C.greenDark, 5, { speed: 1300 });
      [[850, 990, 832, 958, 830, 940], [888, 972, 886, 952, 886, 935], [926, 982, 940, 950, 942, 932]].forEach(([x0, y0, x1, y1, ex, ey]) => {
        b.line([[x0, y0 - Y], [x1, y1 - Y]], C.greenDark, 4, { speed: 700, wob: 0.6 });
        b.line(ellipse(ex, ey - Y, 16, 16, { turns: 1.1 }), C.greenDark, 4, { speed: 700, wob: 0.5 });
        b.line(ellipse(ex, ey - Y, 3.5, 3.5, { turns: 2 }), C.black, 6, { speed: 200, wob: 0 });
      });
      b.line([[858, 1052 - Y], [878, 1066 - Y], [902, 1068 - Y], [930, 1050 - Y]], C.black, 5, { speed: 700 });
      b.line([[874, 1064 - Y], [878, 1074 - Y]], C.black, 4, { speed: 300, wob: 0 });
    },
    // note musicali verdi
    function note(b) {
      const h1 = ellipse(1362, 1046 - Y, 27, 18, { rot: -22, turns: 1 });
      const h2 = ellipse(1440, 1040 - Y, 27, 18, { rot: -22, turns: 1 });
      b.fill(h1, C.green, { angle: -22, gapPx: 5, w: 6, speed: 2200 });
      b.line([[1386, 1036 - Y], [1394, 990 - Y], [1402, 944 - Y]], C.green, 7, { speed: 700 });
      b.line([[1402, 944 - Y], [1442, 939 - Y], [1482, 934 - Y]], C.green, 10, { speed: 700 });
      b.line([[1482, 934 - Y], [1474, 984 - Y], [1464, 1030 - Y]], C.green, 7, { speed: 700 });
      b.fill(h2, C.green, { angle: -22, gapPx: 5, w: 6, speed: 2200 });
      b.line([[1400, 968 - Y], [1477, 958 - Y]], C.green, 8, { speed: 700 });
    },
    // omino giallo
    function stick(b) {
      b.line(ellipse(628, 944 - Y, 27, 28, { turns: 1.08, start: -80 }), C.yellowDark, 5, { speed: 650 });
      b.line([[618, 937 - Y], [619, 941 - Y]], C.yellowDark, 5, { speed: 200, wob: 0 });
      b.line([[637, 936 - Y], [638, 940 - Y]], C.yellowDark, 5, { speed: 200, wob: 0 });
      b.line([[616, 952 - Y], [628, 959 - Y], [641, 951 - Y]], C.yellowDark, 4, { speed: 300, wob: 0.3 });
      b.line([[623, 972 - Y], [619, 1005 - Y], [616, 1036 - Y]], C.yellow, 6, { speed: 650 });
      b.line([[584, 962 - Y], [604, 984 - Y], [622, 990 - Y], [650, 980 - Y], [678, 972 - Y]], C.yellow, 6, { speed: 650 });
      b.line([[616, 1036 - Y], [600, 1062 - Y], [586, 1088 - Y]], C.yellow, 6, { speed: 650 });
      b.line([[616, 1036 - Y], [632, 1062 - Y], [646, 1090 - Y]], C.yellow, 6, { speed: 650 });
    },
  ];

  // posizioni su schermi stretti (telefono in verticale): [x, y] in frazioni della hero, scala relativa
  const MOBILE = {
    bigStar: [0.2, 0.12, 0.95], smiley: [0.8, 0.13, 0.85], dino: [0.24, 0.84, 0.85], flower: [0.8, 0.86, 0.8],
    blueStars: [0.53, 0.07, 0.9], alien: [0.52, 0.94, 0.7], note: [0.88, 0.71, 0.7], stick: [0.12, 0.72, 0.75],
  };

  function buildScene() {
    const list = DRAWINGS.map((fn, i) => {
      const b = Builder(1000 + i * 77);
      fn(b);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      b.strokes.forEach(s => s.pts.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }));
      // tempi: un tratto dopo l'altro, con la penna che si alza tra uno e l'altro
      let t = 0;
      b.strokes.forEach(s => {
        let L = 0; s.cum = [0];
        for (let k = 1; k < s.pts.length; k++) { L += Math.hypot(s.pts[k][0] - s.pts[k - 1][0], s.pts[k][1] - s.pts[k - 1][1]); s.cum.push(L); }
        s.len = L;
        t += s.gap;
        s.t0 = t; t += Math.max(0.06, L / s.speed); s.t1 = t;
      });
      return { name: fn.name, strokes: b.strokes, dur: t, anchor: [(x0 + x1) / 2, (y0 + y1) / 2], box: [x1 - x0, y1 - y0], mobile: MOBILE[fn.name] };
    });
    // uno dopo l'altro, con un po' di sovrapposizione; tutto finito entro ~14 s
    const BUDGET = 13.8, START = 0.35, OVER = 0.78;
    let t = 0;
    list.forEach((d, i) => { d.start = t; t += d.dur * (i < list.length - 1 ? OVER : 1); });
    const f = Math.min(1, BUDGET / t);
    list.forEach(d => {
      d.start = START + d.start * f;
      d.strokes.forEach(s => { s.t0 = d.start + s.t0 * f; s.t1 = d.start + s.t1 * f; });
    });
    const end = Math.max(...list.map(d => d.strokes[d.strokes.length - 1].t1));
    return { drawings: list, end, W: 1970, H: 1080 };
  }

  window.INKODY_SCENE = { buildScene, COLORS: C };
})();
