// Home: i disegni riempiono lo schermo e "Start playing now" li fa suonare.
import { COLORS, INSTRUMENT, SHAPE_DRUM, el, ensureGrainFilter, drawStroke, drawShape } from './marks.js';
import { createSequencer } from './sequencer.js';
import { playNote, playDrum } from './audio.js';

// Segni presi dal Figma (cornice 1440 x 900)
const C = { r: COLORS.red, k: COLORS.ink, g: COLORS.green, b: COLORS.blue, y: COLORS.gold };
const MARKS = [
  ['s', 'r', -51, 70, 18, 'M 0 40.5 L 17.5 59.1 L 31.4 28.9 L 44.1 49.9 L 63.3 17 L 79.5 30.7 L 93.4 0 L 112.6 25.3 L 130.2 6.8 L 145.4 37.9 L 156.3 20.5 L 175.3 49.6'],
  ['s', 'k', 433, 86, 23, 'M 0 0 L 29.6 21.5 L 49.4 16.7 L 78.9 38.2 L 107.2 23 L 136.7 38.1 L 155.9 27.7 L 170.6 49.2'],
  ['s', 'g', 1207, 115, 21, 'M 0 0 L 25.1 21 L 41.1 13.8 L 72.6 32.3 L 94.6 13.9 L 117.1 40.5 L 134.2 25.9 L 152.7 54.8 L 178.7 28.1 L 195.6 65.9 L 230.5 42.6 L 256.7 66.9 L 288.9 46.4'],
  ['d', 'diamond', 82, 264, 42],
  ['d', 'circle', 1338, 285, 45],
  ['d', 'diamond', 137, 456, 42],
  ['s', 'b', 1290, 476, 19, 'M 0 8.6 L 16.9 28.3 L 39.8 1.3 L 57.4 20.9 L 78.4 2 L 101.4 29.4 L 122.1 0'],
  ['d', 'triangle', 137, 609, 44],
  ['s', 'k', 236, 597, 23, 'M 0 0 L 17.7 29.1 L 30 10.9 L 42.8 61.7 L 60 33 L 74.1 70.9 L 88.3 36.3 L 97.5 82.9 L 115.8 71.6'],
  ['d', 'diamond', 514, 606, 42],
  ['d', 'circle', 775, 648, 45],
  ['s', 'b', 850, 616, 21, 'M 0 0.5 L 21.2 23 L 31.4 0 L 52.2 35.7 L 62.2 9.8 L 80.1 46.2 L 95.3 25.8 L 106.7 63.6 L 123.8 48.9'],
  ['s', 'r', 1009, 619, 20, 'M 0 9.1 L 17 35.7 L 45.1 0 L 61 42.6 L 91 19.4 L 111.5 55.2 L 129.3 41.2 L 153.2 86.1 L 185.8 58.1 L 217.7 105.8'],
  ['s', 'b', 1301, 494, 20, 'M 0 121.7 L 12.7 163.1 L 29.6 108.1 L 47.6 117 L 56.6 76.1 L 65.4 101.7 L 81.2 60.8 L 95.8 78 L 107 27.5 L 117.2 37.6 L 136.6 0 L 156.3 20.4'],
  ['s', 'g', 60, 720, 19, 'M 0 50.4 L 25.4 74.4 L 52.8 52.2 L 70.2 62.9 L 87 21.7 L 115.2 29.6 L 139.8 0 L 166.5 32.7'],
  ['s', 'g', 290, 812, 20, 'M 0 0 L 21.5 43.7 L 36.3 15.5 L 61 57.8 L 80.1 24.9 L 98.2 70'],
  ['d', 'square', 499, 808, 42],
  ['s', 'y', 648, 744, 23, 'M 0 47.2 L 23.9 56.1 L 54.4 36.4 L 78.1 48.5 L 107.1 22.3 L 123.2 28.7 L 155.6 11.8 L 175.4 14.4 L 206.8 0'],
  ['s', 'r', 807, 746, 24, 'M 0 35.6 L 18.3 40.8 L 38.6 27.7 L 55.2 41 L 77.9 22.7 L 93.8 37.7 L 118 18.1 L 130.3 24.6 L 141.2 14.3 L 151.9 19.9 L 175.8 1.4 L 196.5 9.5 L 216.1 0'],
  ['s', 'b', 1005, 803, 23, 'M 0 1.9 L 20.1 19 L 35 0 L 46.4 24.1 L 69.7 6.7 L 93.8 33.7 L 107.6 16.3 L 119.3 40 L 140.1 23.7 L 164.9 44.7 L 181 37.5 L 204.5 57.9'],
  ['s', 'r', 1303, 717, 21, 'M 0 39.4 L 21.2 48.7 L 38.1 26.9 L 60.1 39.4 L 84.6 22.6 L 103.4 27.8 L 114.6 4.4 L 138.4 15.4 L 151.3 0 L 171.4 6.6'],
  ['s', 'b', 780, 79, 19, 'M 0 0 L 25.5 16.2 L 50.6 15.9 L 68.9 36.6 L 89.1 34.8 L 108.4 52.2 L 127.6 48'],
  ['s', 'y', 221, 74, 17, 'M 0 0 L 9.3 21.5 L 23.3 7.1 L 34.8 46.1 L 51.6 33.6 L 67.2 51.8 L 80.5 22.8 L 98 56.6'],
  ['s', 'g', 1019, 110, 16, 'M 0 0 L 19.1 12 L 38.7 5.8 L 63.1 18.8 L 90.5 16.8 L 118.2 39.8'],
  ['s', 'r', 652, 38, 19, 'M 0 26.8 L 12.5 45.4 L 29.8 11.5 L 40 26.4 L 56.7 0 L 68.9 25.7'],
  ['s', 'y', 1161, 29, 20, 'M 0 25.6 L 24.3 49 L 44.4 19.4 L 60.3 28 L 84.7 0 L 99.9 7.3'],
  ['s', 'y', 1179, 787, 17, 'M 0 34.7 L 30.5 51.5 L 60 19.5 L 90.9 36.1 L 107.9 13.9 L 137.3 28.2 L 151.8 0 L 168.6 19.8'],
];
const KEY = { r: 'red', k: 'ink', g: 'green', b: 'blue', y: 'gold' };
const W = 1440, H = 900, STEPS = 64;

const hero = document.querySelector('.home-hero');
if (hero) {
  ensureGrainFilter();
  const svg = el('svg', { class: 'home-hero__canvas', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
  hero.prepend(svg);
  const bar = el('rect', { x: -20, y: 0, width: 8, height: H, fill: '#ffdd00', opacity: 0 }, svg);
  const glow = el('rect', { x: -20, y: 0, width: 40, height: H, fill: '#ffdd00', opacity: 0 }, svg);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const events = [];
  // ordine casuale ma stabile per l'animazione di disegno
  const order = MARKS.map((_, i) => i).sort((a, b) => ((a * 7919) % 27) - ((b * 7919) % 27));
  MARKS.forEach((m, i) => {
    let node;
    if (m[0] === 's') {
      const [, c, x, y, sw, d] = m;
      node = drawStroke(svg, d, C[c], sw, x, y);
      node.setAttribute('pathLength', 1);
      // una nota ogni due vertici: x = tempo, altezza = nota
      const nums = d.match(/-?[\d.]+/g).map(Number);
      for (let p = 0; p < nums.length; p += 4) {
        const ax = x + nums[p], ay = y + nums[p + 1];
        if (ax < 0 || ax > W) continue;
        events.push({ step: Math.floor(ax / W * STEPS), type: 'note', name: INSTRUMENT[KEY[c]], degree: Math.round((1 - ay / H) * 11), vel: 0.8, node });
      }
    } else {
      const [, kind, cx, cy, s] = m;
      node = drawShape(svg, kind, cx, cy, s);
      events.push({ step: Math.floor(cx / W * STEPS), type: 'drum', name: SHAPE_DRUM[kind], node });
    }
    if (!reduce) {
      node.style.animationDelay = (0.3 + order.indexOf(i) * 0.26).toFixed(2) + 's';
      node.classList.add(m[0] === 's' ? 'draw-on' : 'pop-in');
    }
  });
  // niente doppioni (stesso strumento, stesso passo)
  const seen = new Set();
  const uniq = events.filter(e => { const k = e.step + e.name; if (seen.has(k)) return false; seen.add(k); return true; });

  const seq = createSequencer({
    steps: STEPS, bpm: 96,
    onFrame: pos => { const x = pos * W; bar.setAttribute('x', x - 4); glow.setAttribute('x', x - 20); },
    onHit: e => { e.node.classList.add('hit'); setTimeout(() => e.node.classList.remove('hit'), 160); },
  });
  seq.events = uniq;

  const btn = document.querySelector('[data-demo]');
  const label = btn.textContent;
  btn.addEventListener('click', () => {
    if (seq.playing) {
      seq.stop(); bar.setAttribute('opacity', 0); glow.setAttribute('opacity', 0);
      btn.textContent = label; btn.setAttribute('aria-pressed', 'false');
    } else {
      svg.querySelectorAll('.draw-on,.pop-in').forEach(n => n.classList.add('done'));
      seq.play(); bar.setAttribute('opacity', 1); glow.setAttribute('opacity', 0.3);
      btn.textContent = 'Stop'; btn.setAttribute('aria-pressed', 'true');
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && seq.playing) btn.click(); });
}

// Card strumenti: ogni riga suona il suo strumento
document.querySelectorAll('[data-inst]').forEach(b => b.addEventListener('click', () => {
  [0, 2, 4, 7].forEach((d, i) => playNote(b.dataset.inst, d + 3, i * 0.16));
}));
document.querySelectorAll('[data-drum]').forEach(b => b.addEventListener('click', () => playDrum(b.dataset.drum)));
