// Play: tavolo da disegno nel browser. Colore = strumento, altezza = nota, forme = percussioni.
import { COLORS, INSTRUMENT, SHAPE_DRUM, rng } from './marks.js';
import { createSequencer } from './sequencer.js';
import { playNote, playDrum } from './audio.js';

const root = document.querySelector('[data-pad]');
if (root) {
  const STEPS = 64, KEY = 'inkody-play-v1';
  const canvas = root.querySelector('canvas');
  const bar = root.querySelector('.pad__bar');
  const ctx = canvas.getContext('2d');
  let strokes = JSON.parse(localStorage.getItem(KEY) || '[]');
  let tool = { color: 'blue' };
  let current = null;

  // grana: puntini bianchi messi solo sopra il disegno
  const grain = document.createElement('canvas'); grain.width = grain.height = 128;
  { const g = grain.getContext('2d'), r = rng(5); for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; g.fillRect(r() * 128, r() * 128, 1.4, 1.4); } }

  function resize() {
    const r = canvas.getBoundingClientRect(), d = devicePixelRatio || 1;
    canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d);
    draw();
  }
  function shapePath(kind, x, y, s) {
    ctx.beginPath();
    if (kind === 'circle') ctx.arc(x, y, s / 2, 0, Math.PI * 2);
    else if (kind === 'triangle') { ctx.moveTo(x, y - s / 2); ctx.lineTo(x + s * 0.55, y + s * 0.4); ctx.lineTo(x - s * 0.55, y + s * 0.4); ctx.closePath(); }
    else ctx.rect(x - s * 0.4, y - s / 2, s * 0.8, s);
  }
  function draw() {
    const W = canvas.width, H = canvas.height, lw = W / 70;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    if (!strokes.length && !current) {
      ctx.fillStyle = '#b5b0a8'; ctx.textAlign = 'center';
      ctx.font = `${Math.round(W / 22)}px "Gochi Hand", cursive`;
      ctx.fillText('Draw here', W / 2, H / 2);
    }
    for (const s of current ? [...strokes, current] : strokes) {
      if (s.shape) { ctx.fillStyle = COLORS.ink; shapePath(s.shape, s.x * W, s.y * H, W / 22); ctx.fill(); continue; }
      ctx.strokeStyle = COLORS[s.color]; ctx.lineWidth = lw; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)));
      if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] * W + 0.1, s.pts[0][1] * H);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = ctx.createPattern(grain, 'repeat'); ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  // disegno -> eventi del ciclo
  const deg = y => Math.round((1 - y) * 11);
  function toEvents() {
    const ev = [];
    for (const s of strokes) {
      if (s.shape) { ev.push({ step: Math.min(STEPS - 1, Math.floor(s.x * STEPS)), type: 'drum', name: SHAPE_DRUM[s.shape] }); continue; }
      let lastStep = -9, lastDeg = null;
      for (const [x, y] of s.pts) {
        const step = Math.min(STEPS - 1, Math.floor(x * STEPS)), d = deg(y);
        if (step === lastStep) continue;
        if (d !== lastDeg || Math.abs(step - lastStep) >= 4) {
          ev.push({ step, type: 'note', name: INSTRUMENT[s.color], degree: d, vel: 0.8 });
          lastStep = step; lastDeg = d;
        }
      }
    }
    const seen = new Set();
    return ev.filter(e => { const k = e.step + e.name; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  const save = () => { localStorage.setItem(KEY, JSON.stringify(strokes)); seq.events = toEvents(); };

  const seq = createSequencer({ steps: STEPS, bpm: 96, onFrame: p => { bar.style.left = (p * 100) + '%'; } });
  seq.events = toEvents();

  // input (mouse, dito, penna)
  const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    if (tool.shape) { strokes.push({ shape: tool.shape, x, y }); playDrum(SHAPE_DRUM[tool.shape]); save(); draw(); return; }
    current = { color: tool.color, pts: [[x, y]] };
    playNote(INSTRUMENT[tool.color], deg(y), 0, 0.6);
    draw();
  });
  canvas.addEventListener('pointermove', e => {
    if (!current) return;
    const p = pos(e).map(v => Math.max(0, Math.min(1, v)));
    const l = current.pts[current.pts.length - 1];
    if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.004) { current.pts.push(p); draw(); }
  });
  const end = () => { if (!current) return; strokes.push(current); current = null; save(); draw(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // strumenti
  root.querySelectorAll('.swatch').forEach(b => b.addEventListener('click', () => {
    root.querySelectorAll('.swatch').forEach(x => x.setAttribute('aria-pressed', x === b));
    tool = b.dataset.shape ? { shape: b.dataset.shape } : { color: b.dataset.color };
    if (b.dataset.color) playNote(INSTRUMENT[b.dataset.color], 5, 0, 0.6); else playDrum(SHAPE_DRUM[b.dataset.shape]);
  }));
  const playBtn = root.querySelector('[data-play]');
  const toggle = () => {
    if (seq.playing) { seq.stop(); root.classList.remove('is-playing'); playBtn.textContent = 'Play'; playBtn.setAttribute('aria-pressed', 'false'); }
    else { seq.play(); root.classList.add('is-playing'); playBtn.textContent = 'Stop'; playBtn.setAttribute('aria-pressed', 'true'); }
  };
  playBtn.addEventListener('click', toggle);
  const undo = () => { strokes.pop(); save(); draw(); };
  root.querySelector('[data-undo]').addEventListener('click', undo);
  root.querySelector('[data-clear]').addEventListener('click', () => { if (!strokes.length) return; strokes = []; save(); draw(); });
  addEventListener('keydown', e => {
    if (e.target.closest('input, textarea')) return;
    if (e.code === 'Space' && !e.target.closest('button, a')) { e.preventDefault(); toggle(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && seq.playing) toggle(); });

  new ResizeObserver(resize).observe(canvas);
  document.fonts?.ready.then(draw);
}
