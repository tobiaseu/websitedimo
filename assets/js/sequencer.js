// Ciclo a passi: la barra scorre da sinistra a destra e suona gli eventi.
// events: [{ step, type: 'note'|'drum', name, degree, node }]
import { audio, playNote, playDrum } from './audio.js';

export function createSequencer({ steps = 64, bpm = 96, onFrame, onHit } = {}) {
  let events = [], timer = 0, raf = 0, start = 0, next = 0, playing = false;
  const stepDur = () => 60 / bpm / 4; // sedicesimi

  function schedule() {
    const ctx = audio();
    const ahead = ctx.currentTime + 0.12;
    while (start + next * stepDur() < ahead) {
      const s = next % steps;
      const t = start + next * stepDur() - ctx.currentTime;
      for (const e of events) {
        if (e.step !== s) continue;
        if (e.type === 'drum') playDrum(e.name, Math.max(0, t), e.vel ?? 1);
        else playNote(e.name, e.degree, Math.max(0, t), e.vel ?? 1);
        if (onHit) setTimeout(() => onHit(e), Math.max(0, t * 1000));
      }
      next++;
    }
  }
  function frame() {
    const ctx = audio();
    const pos = (((ctx.currentTime - start) / (stepDur() * steps)) % 1 + 1) % 1;
    onFrame && onFrame(pos);
    raf = requestAnimationFrame(frame);
  }
  return {
    get playing() { return playing; },
    set events(v) { events = v; },
    get events() { return events; },
    setBpm(v) { bpm = v; },
    play() {
      if (playing) return;
      const ctx = audio();
      start = ctx.currentTime + 0.05; next = 0; playing = true;
      timer = setInterval(schedule, 25); schedule(); frame();
    },
    stop() {
      playing = false; clearInterval(timer); cancelAnimationFrame(raf);
    },
  };
}
