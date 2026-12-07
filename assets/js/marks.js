// Segni a pennarello (stile dell'app): linee a zig-zag e forme piene, con grana.
export const COLORS = {
  red: '#d94a3b', gold: '#edba3d', green: '#5cab5c', blue: '#4a73d6', ink: '#212121',
};
// colore -> strumento (come nell'app e nei fogli guida)
export const INSTRUMENT = { red: 'guitar', gold: 'violin', green: 'flute', blue: 'piano', ink: 'bass' };
export const SHAPE_DRUM = { circle: 'kick', triangle: 'hat', square: 'snare', diamond: 'tom' };

const NS = 'http://www.w3.org/2000/svg';
export const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

// Filtro "pennarello": bordi irregolari + puntini bianchi. Una volta per pagina.
export function ensureGrainFilter() {
  if (document.getElementById('grain')) return;
  const svg = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
  svg.innerHTML = `
    <filter id="grain" x="-15%" y="-15%" width="130%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="t"/>
      <feDisplacementMap in="SourceGraphic" in2="t" scale="4" xChannelSelector="R" yChannelSelector="G" result="rough"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="1" seed="9" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.3 0 0 0 -0.7" result="speck"/>
      <feComposite in="speck" in2="rough" operator="in" result="speckIn"/>
      <feMerge><feMergeNode in="rough"/><feMergeNode in="speckIn"/></feMerge>
    </filter>`;
  document.body.prepend(svg);
}

export function rng(seed = 1) {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647, (s - 1) / 2147483646);
}

// Linea a zig-zag: ritorna la lista di punti
export function squigglePoints(rnd, w, amp = 14) {
  const n = Math.max(4, Math.round(w / 20));
  const pts = [[0, amp]];
  let x = 0;
  for (let i = 0; i < n; i++) {
    x += (w / n) * (0.7 + rnd() * 0.6);
    pts.push([x, (i % 2 ? amp * 0.3 : amp * 1.7) + rnd() * 6]);
  }
  return pts;
}
export const toPath = pts => 'M ' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L ');

export function drawStroke(parent, d, color, sw = 14, x = 0, y = 0) {
  const g = el('g', { transform: `translate(${x} ${y})` }, parent);
  return el('path', {
    d, fill: 'none', stroke: color, 'stroke-width': sw,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#grain)', class: 'mark',
  }, g);
}

export function drawShape(parent, kind, cx, cy, s = 32, color = COLORS.ink) {
  const g = el('g', { transform: `translate(${cx} ${cy})` }, parent);
  const a = { fill: color, filter: 'url(#grain)', class: 'mark' };
  const h = s / 2;
  if (kind === 'circle') return el('circle', { ...a, r: h }, g);
  if (kind === 'triangle') return el('path', { ...a, d: `M 0 ${-h} L ${h * 1.1} ${h * 0.8} L ${-h * 1.1} ${h * 0.8} Z` }, g);
  if (kind === 'square') return el('rect', { ...a, x: -h * 0.8, y: -h, width: h * 1.6, height: s, transform: 'rotate(-3)' }, g);
  return el('rect', { ...a, x: -h * 0.72, y: -h * 0.72, width: h * 1.44, height: h * 1.44, transform: 'rotate(45)' }, g);
}

// Disegno casuale per le anteprime: <svg data-doodle="seed" data-count="5">
export function renderDoodle(svg) {
  ensureGrainFilter();
  const rnd = rng(+svg.dataset.doodle || 7);
  const count = +svg.dataset.count || 5;
  const W = 600, H = W * (svg.dataset.ratio ? 1 / +svg.dataset.ratio : 220 / 363);
  svg.setAttribute('viewBox', `0 0 ${W} ${H.toFixed(0)}`);
  svg.setAttribute('role', 'img');
  if (!svg.getAttribute('aria-label')) svg.setAttribute('aria-label', 'Drawing');
  const keys = Object.keys(COLORS);
  const shapes = Object.keys(SHAPE_DRUM);
  for (let i = 0; i < count; i++) {
    const cx = W * (0.14 + 0.72 * rnd()), cy = H * (0.18 + 0.64 * rnd());
    if (rnd() < 0.75) {
      const w = 90 + rnd() * 150;
      const pts = squigglePoints(rnd, w, 10 + rnd() * 12);
      drawStroke(svg, toPath(pts), COLORS[keys[Math.floor(rnd() * 5)]], 14 + rnd() * 6, cx - w / 2, cy - 20);
    } else {
      drawShape(svg, shapes[Math.floor(rnd() * 4)], cx, cy, 30 + rnd() * 14);
    }
  }
}
