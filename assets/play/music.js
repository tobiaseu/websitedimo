/* INKODY · DIMO v12 · musica
   Il suono vero è il motore della v11 (lettore-disegni/sound-v8.js, campioni in lettore-disegni/campioni/): qui c'è solo
   il sequencer, portato dalla v11 (modalità Tratto con autotune):
     - il foglio dura 64 sedicesimi × LUNGHEZZA (4/4, 8/4, 16/4); ogni sedicesimo ha 4 colonne fini (256 in tutto);
     - ogni tratto (dalla scansione) è UNA voce che scivola di altezza seguendo la linea, volume dallo spessore vero;
     - l'altezza si aggancia alle note del MOOD (Sole, Luna, Blues, Deserto, Libero) con isteresi, come nella v11;
     - la matrice 4 × 16 suona cassa, battimani, charleston e rullante;
     - riverbero di ogni strumento = area del suo colore sul foglio / 50 % (regola della v9).
   Foto e camera passano dalla stessa scansione, quindi danno gli stessi tratti e la stessa musica. */
(function (root) {
  'use strict';
  var COLS = 64, INST = ['flute', 'violin', 'piano', 'guitar', 'bass'];
  var INST_BASE = { flute: 60, violin: 60, piano: 48, guitar: 48, bass: 36 };
  var INST_SPAN = { flute: 24, violin: 36, piano: 36, guitar: 36, bass: 36 };
  var MOODS = [
    { id: 'sole', steps: [0, 2, 4, 7, 9] },            /* pentatonica maggiore */
    { id: 'luna', steps: [0, 3, 5, 7, 10] },           /* pentatonica minore */
    { id: 'blues', steps: [0, 3, 5, 6, 7, 10] },       /* minore con la blue note */
    { id: 'deserto', steps: [0, 2, 3, 5, 7, 8, 11] },  /* minore armonica */
    { id: 'libero', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] } /* cromatica */
  ];
  var BARS = [1, 2, 4];
  var DEFAULTS = { bpm: 90, bars: 1, mood: 0, transpose: 0 };
  function beat(k, c, h, r) { return [k, c, h, r].map(function (l) { var row = []; for (var i = 0; i < 16; i++) row.push(l.indexOf(i) >= 0 ? 1 : 0); return row; }); }

  var S = {
    bpm: DEFAULTS.bpm, bars: DEFAULTS.bars, mood: DEFAULTS.mood, transpose: DEFAULTS.transpose, volume: .8,
    muteC: [0, 0, 0, 0, 0], muteD: [0, 0, 0, 0],
    grid: beat([0, 8], [], [0, 2, 4, 6, 8, 10, 12, 14], [4, 12]),   /* cassa, battimani, charleston, rullante */
    tracks: [], area: [0, 0, 0, 0, 0], playing: false
  };
  var AC = null, master = null, recDest = null, listeners = [];
  function emit(ev) { listeners.forEach(function (f) { try { f(ev, S); } catch (e) { console.warn(e); } }); }

  /* ---------- audio ---------- */
  function init(samplesBase) {
    if (AC) { if (AC.state != 'running') AC.resume(); return AC; }
    var C = root.AudioContext || root.webkitAudioContext; if (!C || !root.SOUND4) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} /* iPhone: suona anche col silenzioso */
    AC = new C({ latencyHint: 'interactive' });
    master = AC.createGain(); master.gain.value = S.volume * S.volume * 1.25; master.connect(AC.destination);
    if (AC.createMediaStreamDestination) { recDest = AC.createMediaStreamDestination(); master.connect(recDest); }
    if (samplesBase) root.SOUND4.samples.base = samplesBase;
    root.SOUND4.init(AC, [master]);
    applyMutes(); applyRev();
    if (AC.state != 'running') AC.resume();
    return AC;
  }
  function samplesState() { var s = root.SOUND4 && root.SOUND4.samples; return s ? { state: s.state, done: s.done, total: s.total } : { state: 'none', done: 0, total: 0 }; }
  function whenSamples(maxMs, onTick) {
    return new Promise(function (res) {
      var t0 = Date.now();
      (function chk() {
        var s = samplesState(); if (onTick) onTick(s);
        if (!AC || s.state == 'ready' || s.state == 'partial' || s.state == 'error' || s.state == 'none' || Date.now() - t0 > maxMs) return res(s);
        setTimeout(chk, 150);
      })();
    });
  }
  function applyMutes() { if (!AC) return; for (var i = 0; i < 5; i++) root.SOUND4.setExtMute('c', i, !!S.muteC[i]); for (var d = 0; d < 4; d++) root.SOUND4.setExtMute('d', d, !!S.muteD[d]); }
  function applyRev() { if (!AC) return; for (var i = 0; i < 5; i++) try { root.SOUND4.setAutoRev(INST[i], Math.round(Math.min(1, S.area[i] / .5) * 1000) / 1000); } catch (e) {} }

  /* ---------- altezze (v11, modalità Tratto, autotune) ---------- */
  function contMidi(i, y) { var k = INST[i], r = INST_SPAN[k]; return INST_BASE[k] + Math.max(0, Math.min(r, y * (r + 1) - .5)); }
  function allowed(i, cc) {
    var st = MOODS[S.mood].steps, minor = st.indexOf(3) >= 0 && st.indexOf(4) < 0;
    if (INST[i] == 'bass' && S.mood != 4) return cc % 4 == 0 ? [0] : [0, 7, minor ? 3 : 4]; /* basso: fondamentale sul battere, poi quinta e terza */
    return st;
  }
  function near(raw, pcs) { var b = null; for (var m = Math.floor(raw) - 7; m <= Math.ceil(raw) + 7; m++) if (pcs.indexOf(((m % 12) + 12) % 12) >= 0 && (b == null || Math.abs(m - raw) < Math.abs(b - raw))) b = m; return b == null ? Math.round(raw) : b; }
  function autoPath(tr, tBase, c, cd) {
    /* la nota cambia solo quando il tratto si avvicina davvero a quella nuova (niente tremolio), poi ci arriva con uno scivolamento corto */
    var path = [], cur = null, gl = Math.min(.03, cd / 6);
    tr.pts.forEach(function (p, k) {
      var tt = tBase + (p[0] / 4 - c) * cd + (k ? cd / 8 : 0), cc = p[0] >> 2, pcs = allowed(tr.i, cc), raw = contMidi(tr.i, p[1]), cand = near(raw, pcs), nx = cur;
      if (cur == null) nx = cand;
      else if (pcs.indexOf(((cur % 12) + 12) % 12) < 0) nx = near(cur + (raw - cur) * .5, pcs);
      else if (cand != cur && Math.abs(raw - cand) + .45 < Math.abs(raw - cur)) nx = cand;
      if (cur != null && nx != cur && path.length) { var tp = Math.max(path[path.length - 1][0] + .001, tt - gl); path.push([tp, cur + S.transpose]); }
      cur = nx; path.push([Math.max(tt, path.length ? path[path.length - 1][0] + .001 : tt), cur + S.transpose]);
    });
    return path;
  }

  /* ---------- sequencer (v11) ---------- */
  var nextCol = 0, nextTime = 0, queue = [], LOOK = .22, tickLast = 0, tickGap = 0;
  function colDur() { return 60 / S.bpm / 16 * S.bars; }
  function scheduleCol(c, t) {
    if (c % 4 == 0) for (var d = 0; d < 4; d++) if (S.grid[d][c / 4]) root.SOUND4.playDrum(d, t);
    var cd = colDur(), n = 0;
    S.tracks.forEach(function (tr) {
      var f0 = tr.pts[0][0]; if ((f0 >> 2) != c || n >= 18) return; n++;
      var last = tr.pts[tr.pts.length - 1][0], dur = Math.max(.07, ((last - f0) / 4 + .25) * cd), sh = (f0 / 4 - c) * cd;
      var path = autoPath(tr, t - sh, c, cd), amp = tr.pts.map(function (p) { return [t + (p[0] / 4 - c) * cd - sh + cd / 8, p[2]]; });
      root.SOUND4.playNote(tr.i, path[0][1], t, dur, { path: path, amp: amp });
    });
  }
  function tick() {
    if (!AC || !S.playing) return;
    var tn = performance.now(); if (tickLast) { var gp = (tn - tickLast) / 1000; tickGap = Math.max(gp, tickGap * .997); LOOK = Math.max(.22, Math.min(.9, tickGap * 1.4 + .1)); } tickLast = tn;
    if (nextTime < AC.currentTime - .03) { var cd0 = colDur(), miss = Math.ceil((AC.currentTime - nextTime) / cd0); nextTime += miss * cd0; nextCol = (nextCol + miss) % COLS; }
    while (nextTime < AC.currentTime + LOOK) {
      try { scheduleCol(nextCol, nextTime); } catch (e) { console.warn('colonna saltata', e); }
      queue.push({ c: nextCol, t: nextTime, d: colDur() }); if (queue.length > 80) queue.shift();
      nextTime += colDur(); nextCol = (nextCol + 1) % COLS;
    }
  }
  /* orologio in un Worker: nella pagina setInterval rallenta quando la scheda va in secondo piano */
  var clock = (function () {
    var w = null, iv = null;
    try { w = new Worker(URL.createObjectURL(new Blob(['var t=null;onmessage=function(e){clearInterval(t);t=null;if(e.data=="go")t=setInterval(function(){postMessage(0)},25)}'], { type: 'text/javascript' }))); w.onmessage = tick; } catch (e) { w = null; }
    return { start: function () { if (w) w.postMessage('go'); else { clearInterval(iv); iv = setInterval(tick, 25); } }, stop: function () { if (w) w.postMessage('stop'); clearInterval(iv); iv = null; } };
  })();
  function play() {
    if (!AC) return false; if (AC.state != 'running') AC.resume();
    if (S.playing) return true;
    nextCol = 0; nextTime = AC.currentTime + .08; queue = []; tickLast = 0; S.playing = true; clock.start(); tick(); emit('play'); return true;
  }
  function stop() { if (!S.playing) return; S.playing = false; clock.stop(); queue = []; emit('stop'); }
  function playhead() {
    if (!S.playing || !AC) return null;
    var now = AC.currentTime, cur = null;
    for (var k = queue.length - 1; k >= 0; k--) if (queue[k].t <= now) { cur = queue[k]; break; }
    return cur ? Math.min(COLS, cur.c + Math.min(1, (now - cur.t) / cur.d)) : null;
  }

  /* ---------- registrazione (modulo REC) ---------- */
  var rec = null;
  function recStart() {
    if (!recDest || !root.MediaRecorder) return false;
    var types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'], mime = '';
    for (var i = 0; i < types.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; }
    var mr = new MediaRecorder(recDest.stream, mime ? { mimeType: mime } : undefined), chunks = [];
    mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec = { mr: mr, chunks: chunks, t0: Date.now(), mime: mr.mimeType || mime || 'audio/webm' };
    mr.start(500); return true;
  }
  function recStop() {
    return new Promise(function (res) {
      if (!rec) return res(null); var r = rec; rec = null;
      r.mr.onstop = function () { res({ blob: new Blob(r.chunks, { type: r.mime }), secs: (Date.now() - r.t0) / 1000, ext: /mp4/.test(r.mime) ? 'm4a' : /ogg/.test(r.mime) ? 'ogg' : 'webm' }); };
      try { r.mr.stop(); } catch (e) { res(null); }
    });
  }
  function recSecs() { return rec ? (Date.now() - rec.t0) / 1000 : 0; }

  /* ---------- impostazioni ---------- */
  function set(o) {
    var ch = false;
    if (o.bpm != null) { var b = Math.round(Math.max(60, Math.min(240, o.bpm))); if (b != S.bpm) { S.bpm = b; ch = true; } }
    if (o.bars != null && BARS.indexOf(o.bars) >= 0 && o.bars != S.bars) { S.bars = o.bars; ch = true; }
    if (o.mood != null && MOODS[o.mood] && o.mood != S.mood) { S.mood = o.mood; ch = true; }
    if (o.transpose != null) { var tr = Math.round(Math.max(-6, Math.min(6, o.transpose))); if (tr != S.transpose) { S.transpose = tr; ch = true; } }
    if (o.volume != null) { S.volume = Math.max(0, Math.min(1, o.volume)); if (master) master.gain.setTargetAtTime(S.volume * S.volume * 1.25, AC.currentTime, .03); }
    if (ch) emit('settings');
  }
  function setTracks(tracks, area) { S.tracks = tracks || []; S.area = area || [0, 0, 0, 0, 0]; applyRev(); emit('tracks'); }
  function muteColor(i, v) { S.muteC[i] = v ? 1 : 0; applyMutes(); emit('mute'); }
  function muteDrum(i, v) { S.muteD[i] = v ? 1 : 0; applyMutes(); emit('mute'); }
  function toggleCell(r, c) { S.grid[r][c] = S.grid[r][c] ? 0 : 1; emit('grid'); return S.grid[r][c]; }

  root.DimoMusic = {
    S: S, COLS: COLS, INST: INST, MOODS: MOODS, BARS: BARS, DEFAULTS: DEFAULTS,
    init: init, ready: function () { return !!AC; }, samplesState: samplesState, whenSamples: whenSamples,
    play: play, stop: stop, playhead: playhead, set: set, setTracks: setTracks, muteColor: muteColor, muteDrum: muteDrum, toggleCell: toggleCell,
    recStart: recStart, recStop: recStop, recSecs: recSecs, recording: function () { return !!rec; },
    on: function (f) { listeners.push(f); }
  };
})(typeof window != 'undefined' ? window : this);
