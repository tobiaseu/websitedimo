/* INKODY · DIMO v12 · scansione del foglio (stesso codice per foto, camera e, in futuro, Raspberry)
   ---------------------------------------------------------------------------------------------
   Obiettivo: quello che il bambino ha disegnato deve diventare digitale così com'è: stessi segni, stessa grossezza,
   stessi colori, anche i puntini e le righe sottili, con qualsiasi camera (anche una webcam 1080p con pochi colori).

   Catena (ogni passo ha il suo equivalente OpenCV/numpy per il port in Python, scritto accanto):
     1. trova il foglio      foglio = la zona chiara e neutra più "rettangolare" (più soglie, tengo la forma migliore),
                             poi i 4 lati si rifiniscono sulla foto vera con un fit di rette sul gradino carta/tavolo.
                             (cv2.resize INTER_AREA, soglie, cv2.connectedComponents, cv2.convexHull, cv2.fitLine)
     2. raddrizza            A4 a 4 px/mm = 1188 x 840, 4 campioni per pixel (niente scalini).
                             (cv2.getPerspectiveTransform + cv2.warpPerspective INTER_LINEAR dopo cv2.resize INTER_AREA)
     3. carta bianca         colore della carta stimato a tasselli di 4 mm dal 25 % più chiaro di ogni tassello (come la
                             scansione delle lavagne di Zhang e He, Microsoft Research); tasselli colorati o scuri scartati e
                             riempiti dai vicini; si divide la foto per la carta: ombre, luce gialla e vignettatura spariscono.
                             (np.percentile per tassello, cv2.GaussianBlur normalizzato, cv2.resize INTER_LINEAR, cv2.divide)
     4. inchiostro           forza = 1 - canale più basso (un pennarello assorbe almeno un colore); soglie dal rumore della
                             carta di QUELLA foto (mediana + MAD), contorno del segno a metà della sua forza (larghezza a
                             metà altezza: lo spessore vero non cambia con la sfocatura), isteresi: i bordi deboli restano
                             solo se toccano un cuore forte (le righe sottili restano collegate, il rumore sparisce).
                             Righe sottilissime e chiare: media della forza lungo 4 direzioni (2,25 mm), soglia dal suo rumore.
                             (cv2.dilate per il massimo locale, cv2.filter2D con 4 nuclei lineari, apply_hysteresis_threshold)
     5. colore               tinta sul colore normalizzato (carta = bianco); nero = poco colore rispetto a quanto è scuro.
                             Sulle righe sottili il colore si legge dalla media pesata di 1,75 mm intorno (la camera lo diluisce).
                             Poi ogni pixel prende il colore che domina intorno a lui pesato per la forza (i bordi colorati
                             delle righe nere spariscono) e i pezzetti incollati a un segno di altro colore prendono il suo.
                             (cv2.boxFilter per classe + argmax, cv2.connectedComponents)
     6. pulizia              via i granelli < 0,5 mm², la fascia di 2,5 mm sul bordo e le strisce di tavolo lungo i lati.
   Uscita: etichetta per pixel (-1 carta, 0 flauto/verde, 1 violino/giallo, 2 piano/blu, 3 chitarra/rosso, 4 basso/nero),
   scansione "pulita" (foto raddrizzata, carta bianca, colori saturati) e i tratti per la musica. */
(function (root) {
  'use strict';
  var PX = 4, SW = 297 * PX, SH = 210 * PX;
  var NAMES = ['flute', 'violin', 'piano', 'guitar', 'bass'];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return (typeof performance != 'undefined' ? performance : Date).now(); }

  /* ================= 1. trova il foglio ================= */
  function downscale(img, maxSide) {
    var W = img.width, H = img.height, f = Math.max(1, Math.ceil(Math.max(W, H) / maxSide)), w = Math.floor(W / f), h = Math.floor(H / f), D = img.data;
    var r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h), n = f * f;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var sr = 0, sg = 0, sb = 0;
      for (var yy = 0; yy < f; yy++) { var o = ((y * f + yy) * W + x * f) * 4; for (var xx = 0; xx < f; xx++, o += 4) { sr += D[o]; sg += D[o + 1]; sb += D[o + 2]; } }
      var i = y * w + x; r[i] = sr / n; g[i] = sg / n; b[i] = sb / n;
    }
    return { w: w, h: h, f: f, r: r, g: g, b: b };
  }
  function otsu(hist) {
    var tot = 0, sum = 0, i; for (i = 0; i < 256; i++) { tot += hist[i]; sum += i * hist[i]; }
    var wB = 0, sB = 0, best = 0, th = 128;
    for (i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; var wF = tot - wB; if (!wF) break; sB += i * hist[i]; var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; th = i; } }
    return th;
  }
  function pctl(hist, tot, p) { var lim = tot * p, a = 0; for (var i = 0; i < 256; i++) { a += hist[i]; if (a >= lim) return i; } return 255; }
  function hull(pts) { /* monotone chain */
    pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function cr(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
    var lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
    for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
    up.pop(); lo.pop(); return lo.concat(up);
  }
  function polyArea(P) { var a = 0; for (var i = 0; i < P.length; i++) { var p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
  /* riduce il contorno convesso a 4 vertici togliendo ogni volta quello che fa perdere meno area (Visvalingam) */
  function toQuad(Hl) {
    var P = Hl.slice();
    function tri(a, b, c) { return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; }
    while (P.length > 4) { var bi = 0, bv = 1e18; for (var i = 0; i < P.length; i++) { var v = tri(P[(i + P.length - 1) % P.length], P[i], P[(i + 1) % P.length]); if (v < bv) { bv = v; bi = i; } } P.splice(bi, 1); }
    return P.length == 4 ? P : null;
  }
  function orderQuad(q) {
    var cx = 0, cy = 0; q.forEach(function (p) { cx += p[0] / 4; cy += p[1] / 4; });
    var s = q.slice().sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); }); /* senso orario sullo schermo (y in giù) */
    var k = 0, bv = 1e18; s.forEach(function (p, i) { var v = p[0] + p[1]; if (v < bv) { bv = v; k = i; } });
    var o = [s[k], s[(k + 1) % 4], s[(k + 2) % 4], s[(k + 3) % 4]];
    function d(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
    /* il lato lungo dell'A4 va in orizzontale (il tempo scorre da sinistra a destra) */
    if (d(o[0], o[1]) + d(o[3], o[2]) < (d(o[0], o[3]) + d(o[1], o[2])) * .92) o = [o[3], o[0], o[1], o[2]];
    return o;
  }
  function quadAspect(q) { function d(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); } var a = (d(q[0], q[1]) + d(q[3], q[2])) / 2, b = (d(q[0], q[3]) + d(q[1], q[2])) / 2; return Math.max(a, b) / Math.max(1, Math.min(a, b)); }

  function detectSheet(img, opts) {
    opts = opts || {}; var t0 = now();
    var s = downscale(img, opts.maxSide || 480), w = s.w, h = s.h, N = w * h, P = new Uint8Array(N), hist = new Float64Array(256), i;
    for (i = 0; i < N; i++) { var r = s.r[i], g = s.g[i], b = s.b[i], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      var v = .299 * r + .587 * g + .114 * b - 1.1 * (mx - mn); P[i] = v < 0 ? 0 : v > 255 ? 255 : v; hist[P[i]]++; }
    var levels = [otsu(hist)]; for (var pp = .15; pp < .97; pp += .05) levels.push(pctl(hist, N, pp));
    var lab = new Int32Array(N), stack = new Int32Array(N), best = null, seen = {};
    function evalComp(c, isIn) {
      /* contorno: per ogni riga il primo e l'ultimo pixel (riempie i buchi dei disegni) */
      var pts = [], span = 0;
      for (var y = c.bb[1]; y <= c.bb[3]; y++) { var l = -1, rr = -1; for (var x = c.bb[0]; x <= c.bb[2]; x++) if (isIn(y * w + x)) { if (l < 0) l = x; rr = x; } if (l >= 0) { pts.push([l, y], [rr + 1, y], [l, y + 1], [rr + 1, y + 1]); span += rr - l + 1; } }
      if (pts.length < 8) return;
      var Hl = hull(pts), ha = polyArea(Hl), q = toQuad(Hl); if (!q) return;
      var qa = polyArea(q), quadness = qa / ha, solid = span / ha, asp = quadAspect(orderQuad(q)), la = Math.log(asp / 1.414);
      var aspS = Math.exp(-(la * la) / (2 * .3 * .3)), edgeP = Math.exp(-6 * c.edge / Math.max(1, 2 * (w + h))); /* tocca tanto i bordi della foto = è il tavolo */
      var score = Math.sqrt(qa / N) * Math.pow(quadness, 3) * Math.pow(solid, 2) * aspS * edgeP;
      if (!best || score > best.score) best = { score: score, q: q, th: c.th, quadness: quadness, solid: solid, asp: asp, how: c.how };
    }
    levels.forEach(function (th) {
      if (seen[th] || th <= 5) return; seen[th] = 1;
      lab.fill(0); var nl = 0, comps = [];
      for (var st = 0; st < N; st++) {
        if (lab[st] || P[st] <= th) continue;
        nl++; var sp = 0, area = 0, edge = 0; stack[sp++] = st; lab[st] = nl;
        var minX = w, maxX = 0, minY = h, maxY = 0;
        while (sp) { var k = stack[--sp], x = k % w, y = (k / w) | 0; area++; if (x == 0 || y == 0 || x == w - 1 || y == h - 1) edge++;
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (x > 0 && !lab[k - 1] && P[k - 1] > th) { lab[k - 1] = nl; stack[sp++] = k - 1; }
          if (x < w - 1 && !lab[k + 1] && P[k + 1] > th) { lab[k + 1] = nl; stack[sp++] = k + 1; }
          if (y > 0 && !lab[k - w] && P[k - w] > th) { lab[k - w] = nl; stack[sp++] = k - w; }
          if (y < h - 1 && !lab[k + w] && P[k + w] > th) { lab[k + w] = nl; stack[sp++] = k + w; } }
        if (area > N * .05) comps.push({ id: nl, area: area, edge: edge, bb: [minX, minY, maxX, maxY] });
      }
      comps.forEach(function (c) { c.th = th; c.how = 'soglia'; evalComp(c, function (k) { return lab[k] == c.id; }); });
    });
    /* 2º modo: la carta è liscia. Riempio dal centro dove la foto non ha gradini (così anche su un tavolo chiaro con la luce
       che cambia: il bordo del foglio è un gradino, una sfumatura di luce no) */
    var Yb = new Float32Array(N), Gm = new Float32Array(N), x, y;
    for (i = 0; i < N; i++) Yb[i] = .299 * s.r[i] + .587 * s.g[i] + .114 * s.b[i];
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { var k0 = y * w + x;
      var gx = (Yb[k0 - w + 1] + 2 * Yb[k0 + 1] + Yb[k0 + w + 1]) - (Yb[k0 - w - 1] + 2 * Yb[k0 - 1] + Yb[k0 + w - 1]), gy = (Yb[k0 + w - 1] + 2 * Yb[k0 + w] + Yb[k0 + w + 1]) - (Yb[k0 - w - 1] + 2 * Yb[k0 - w] + Yb[k0 - w + 1]);
      Gm[k0] = Math.sqrt(gx * gx + gy * gy) / 8; }
    var pMed = pctl(hist, N, .55), seeds = [];
    for (var sy = 0; sy < 7; sy++) for (var sx = 0; sx < 7; sx++) { var k1 = Math.round(h * (.2 + .6 * sy / 6)) * w + Math.round(w * (.2 + .6 * sx / 6)); if (P[k1] >= pMed) seeds.push(k1); }
    [3.5, 6, 10].forEach(function (tg) {
      var reg = new Uint8Array(N), area = 0, edge = 0, bb = [w, h, 0, 0];
      seeds.forEach(function (sd) {
        if (reg[sd] || Gm[sd] >= tg) return;
        var sub = new Uint8Array(0), sp = 0, a2 = 0, e2 = 0, list = []; stack[sp++] = sd; reg[sd] = 2;
        while (sp) { var k = stack[--sp], xx = k % w, yy = (k / w) | 0; list.push(k); a2++; if (xx == 0 || yy == 0 || xx == w - 1 || yy == h - 1) e2++;
          if (xx > 0 && !reg[k - 1] && Gm[k - 1] < tg) { reg[k - 1] = 2; stack[sp++] = k - 1; }
          if (xx < w - 1 && !reg[k + 1] && Gm[k + 1] < tg) { reg[k + 1] = 2; stack[sp++] = k + 1; }
          if (yy > 0 && !reg[k - w] && Gm[k - w] < tg) { reg[k - w] = 2; stack[sp++] = k - w; }
          if (yy < h - 1 && !reg[k + w] && Gm[k + w] < tg) { reg[k + w] = 2; stack[sp++] = k + w; } }
        /* una zona che tocca molto i bordi della foto è il tavolo: la scarto */
        var keep = e2 < (w + h) * .25;
        list.forEach(function (k) { reg[k] = keep ? 1 : 3; if (keep) { var xx = k % w, yy = (k / w) | 0; if (xx < bb[0]) bb[0] = xx; if (xx > bb[2]) bb[2] = xx; if (yy < bb[1]) bb[1] = yy; if (yy > bb[3]) bb[3] = yy; } });
        if (keep) { area += a2; edge += e2; }
      });
      if (area > N * .05) evalComp({ bb: bb, edge: edge, th: tg, how: 'bordi' }, function (k) { return reg[k] == 1; });
    });
    var res = { found: false, quad: null, conf: 0, ms: 0 };
    if (best && best.score > .2) {
      var q = best.q.map(function (p) { return [p[0] * s.f, p[1] * s.f]; });
      var rf = refineQuad(img, orderQuad(q));
      res.found = true; res.quad = rf.quad; res.refined = rf.ok; res.conf = clamp((best.score - .2) / .45, 0, 1) * (rf.ok >= 3 ? 1 : .7); res.dbg = best;
    } else {
      var m = .04; res.quad = [[img.width * m, img.height * m], [img.width * (1 - m), img.height * m], [img.width * (1 - m), img.height * (1 - m)], [img.width * m, img.height * (1 - m)]];
    }
    res.ms = Math.round(now() - t0);
    return res;
  }
  /* i 4 lati sulla foto vera: lungo la normale cerco il gradino carta/tavolo, poi una retta robusta per lato */
  function refineQuad(img, q, reach) { /* reach: quanto cercare il bordo vero, in frazione del lato (3 % se non detto) */
    var W = img.width, H = img.height, D = img.data;
    function Y(x, y) { if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return -1; var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = (y0 * W + x0) * 4;
      function l(o2) { return .299 * D[o2] + .587 * D[o2 + 1] + .114 * D[o2 + 2]; }
      return (l(o) * (1 - fx) + l(o + 4) * fx) * (1 - fy) + (l(o + W * 4) * (1 - fx) + l(o + W * 4 + 4) * fx) * fy; }
    var cx = 0, cy = 0; q.forEach(function (p) { cx += p[0] / 4; cy += p[1] / 4; });
    var lines = [], ok = 0;
    for (var s = 0; s < 4; s++) {
      var A = q[s], B = q[(s + 1) % 4], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = uy, ny = -ux;
      var mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2; if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
      var R = Math.max(6, Math.round(L * (reach || .03))), pts = [], NS = 32, sgn = 0;
      for (var k = 0; k < NS; k++) {
        var t = .08 + .84 * k / (NS - 1), bx = A[0] + dx * t, by = A[1] + dy * t, prof = [];
        for (var d = -R - 3; d <= R + 3; d++) prof.push(Y(bx + nx * d, by + ny * d));
        if (prof.indexOf(-1) >= 0) continue;
        var bestD = 0, bestV = 0;
        for (var j = 3; j < prof.length - 3; j++) { var v = (prof[j - 3] + prof[j - 2] + prof[j - 1]) - (prof[j + 1] + prof[j + 2] + prof[j + 3]); if (Math.abs(v) > Math.abs(bestV)) { bestV = v; bestD = j - R - 3; } }
        if (Math.abs(bestV) < 3 * 10) continue;
        pts.push([bx + nx * bestD, by + ny * bestD, bestV > 0 ? 1 : -1]);
      }
      /* tengo i punti con il segno più frequente (dentro più chiaro o più scuro del fuori) */
      var pos = pts.filter(function (p) { return p[2] > 0; }), neg = pts.filter(function (p) { return p[2] < 0; }); pts = pos.length >= neg.length ? pos : neg;
      var line = fitLine(pts); if (line && pts.length >= NS * .35) { lines.push(line); ok++; } else lines.push(null);
    }
    var out = [];
    for (var c = 0; c < 4; c++) {
      var l1 = lines[(c + 3) % 4], l2 = lines[c], p = q[c];
      if (l1 && l2) { var X = intersect(l1, l2); if (X && Math.hypot(X[0] - p[0], X[1] - p[1]) < Math.max(W, H) * .06) p = X; }
      out.push([p[0], p[1]]);
    }
    return { quad: out, ok: ok };
  }
  function fitLine(pts) {
    if (pts.length < 5) return null;
    var use = pts.slice(), line = null;
    for (var it = 0; it < 3; it++) {
      var n = use.length, mx = 0, my = 0, i; for (i = 0; i < n; i++) { mx += use[i][0] / n; my += use[i][1] / n; }
      var sxx = 0, syy = 0, sxy = 0; for (i = 0; i < n; i++) { var ax = use[i][0] - mx, ay = use[i][1] - my; sxx += ax * ax; syy += ay * ay; sxy += ax * ay; }
      var th = .5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th); line = { x: mx, y: my, ux: ux, uy: uy };
      var res = pts.map(function (p) { return Math.abs((p[0] - mx) * -uy + (p[1] - my) * ux); }), srt = res.slice().sort(function (a, b) { return a - b; }), med = srt[srt.length >> 1];
      var lim = Math.max(1.5, med * 2.5); use = pts.filter(function (p, k) { return res[k] <= lim; }); if (use.length < 5) break;
    }
    return line;
  }
  function intersect(a, b) { var den = a.ux * b.uy - a.uy * b.ux; if (Math.abs(den) < 1e-6) return null; var t = ((b.x - a.x) * b.uy - (b.y - a.y) * b.ux) / den; return [a.x + a.ux * t, a.y + a.uy * t]; }

  /* ================= 2. raddrizza ================= */
  function homography(src, dst) { /* dst -> src: risolve 8 incognite */
    var A = [], i;
    for (i = 0; i < 4; i++) { var x = dst[i][0], y = dst[i][1], u = src[i][0], v = src[i][1]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]); A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (var c = 0; c < 8; c++) { var p = c; for (i = c + 1; i < 8; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i; var tmp = A[c]; A[c] = A[p]; A[p] = tmp;
      for (i = 0; i < 8; i++) if (i != c) { var f = A[i][c] / A[c][c]; for (var k = c; k < 9; k++) A[i][k] -= f * A[c][k]; } }
    var hh = []; for (i = 0; i < 8; i++) hh.push(A[i][8] / A[i][i]); hh.push(1); return hh;
  }
  function rectify(img, quad, opts) {
    opts = opts || {}; var t0 = now(), W = opts.w || SW, H = opts.h || SH;
    var M = homography(quad, [[0, 0], [W, 0], [W, H], [0, H]]), IW = img.width, IH = img.height, D = img.data, out = new Uint8ClampedArray(W * H * 3);
    var side = Math.max(Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]), Math.hypot(quad[2][0] - quad[3][0], quad[2][1] - quad[3][1])), sc = side / W;
    var subs = sc > 1.15 ? [[.25, .25], [.75, .25], [.25, .75], [.75, .75]] : [[.5, .5]], ns = subs.length;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var r = 0, g = 0, b = 0;
      for (var s = 0; s < ns; s++) {
        var X = x + subs[s][0], Yy = y + subs[s][1], den = M[6] * X + M[7] * Yy + 1, u = (M[0] * X + M[1] * Yy + M[2]) / den - .5, v = (M[3] * X + M[4] * Yy + M[5]) / den - .5;
        if (u < 0) u = 0; if (v < 0) v = 0; if (u > IW - 1.001) u = IW - 1.001; if (v > IH - 1.001) v = IH - 1.001;
        var x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, o = (y0 * IW + x0) * 4, o2 = o + IW * 4;
        var w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        r += D[o] * w00 + D[o + 4] * w10 + D[o2] * w01 + D[o2 + 4] * w11;
        g += D[o + 1] * w00 + D[o + 5] * w10 + D[o2 + 1] * w01 + D[o2 + 5] * w11;
        b += D[o + 2] * w00 + D[o + 6] * w10 + D[o2 + 2] * w01 + D[o2 + 6] * w11;
      }
      var q = (y * W + x) * 3; out[q] = r / ns; out[q + 1] = g / ns; out[q + 2] = b / ns;
    }
    return { rgb: out, w: W, h: H, scale: sc, ms: Math.round(now() - t0) };
  }

  /* ================= 3-6. carta, inchiostro, colore, pulizia ================= */
  function boxMax(src, w, h, r) { /* massimo locale separabile (cv2.dilate con un quadrato 2r+1) */
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, k;
    for (y = 0; y < h; y++) { var o = y * w; for (x = 0; x < w; x++) { var m = 0, a = Math.max(0, x - r), b = Math.min(w - 1, x + r); for (k = a; k <= b; k++) if (src[o + k] > m) m = src[o + k]; tmp[o + x] = m; } }
    for (x = 0; x < w; x++) for (y = 0; y < h; y++) { var m2 = 0, a2 = Math.max(0, y - r), b2 = Math.min(h - 1, y + r); for (k = a2; k <= b2; k++) { var v = tmp[k * w + x]; if (v > m2) m2 = v; } out[y * w + x] = m2; }
    return out;
  }
  function blurGrid(v, wgt, gw, gh, sig) { /* sfocatura gaussiana normalizzata sulla griglia dei tasselli (riempie i buchi) */
    var R = Math.ceil(sig * 2.5), ker = [], s = 0, i, x, y, k; for (i = -R; i <= R; i++) { var e = Math.exp(-i * i / (2 * sig * sig)); ker.push(e); s += e; }
    function pass(src, dx) { var out = new Float32Array(src.length); for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) { var a = 0; for (k = -R; k <= R; k++) { var xx = dx ? x + k : x, yy = dx ? y : y + k; if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue; a += src[yy * gw + xx] * ker[k + R]; } out[y * gw + x] = a; } return out; }
    var ww = pass(pass(wgt, 1), 0), res = [];
    for (var c = 0; c < v.length; c++) { var m = new Float32Array(gw * gh); for (i = 0; i < m.length; i++) m[i] = v[c][i] * wgt[i]; var bm = pass(pass(m, 1), 0), o = new Float32Array(gw * gh); for (i = 0; i < o.length; i++) o[i] = ww[i] > 1e-4 ? bm[i] / ww[i] : NaN; res.push(o); }
    return { v: res, w: ww };
  }
  function hueOf(r, g, b) { var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d <= 1e-6) return 0; var h = mx == r ? ((g - b) / d) % 6 : mx == g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; return h < 0 ? h + 360 : h; }
  function hueClass(h) { /* stessi confini della v11: rosso/rosa, giallo/arancio, verde/verde acqua, blu/viola */
    if (h < 22 || h >= 300) return 3; if (h < 40) return h < 31 ? 3 : 1; if (h < 78) return 1; if (h < 192) return 0; return 2;
  }

  function analyze(rect, opts) {
    opts = opts || {}; var t0 = now(), W = rect.w, H = rect.h, N = W * H, C = rect.rgb, i, x, y;
    /* --- 3. colore della carta per tasselli di 4 mm --- */
    var T = 4 * PX, gw = Math.ceil(W / T), gh = Math.ceil(H / T), G = gw * gh, tr = new Float32Array(G), tg = new Float32Array(G), tb = new Float32Array(G), tY = new Float32Array(G);
    var hist = new Uint32Array(64);
    for (var ty = 0; ty < gh; ty++) for (var tx = 0; tx < gw; tx++) {
      var x0 = tx * T, y0 = ty * T, x1 = Math.min(W, x0 + T), y1 = Math.min(H, y0 + T), n = (x1 - x0) * (y1 - y0); hist.fill(0);
      for (y = y0; y < y1; y++) for (x = x0; x < x1; x++) { var o = (y * W + x) * 3; hist[(C[o] * .299 + C[o + 1] * .587 + C[o + 2] * .114) >> 2]++; }
      var lim = n * .25, a = 0, cut = 63; for (cut = 63; cut >= 0; cut--) { a += hist[cut]; if (a >= lim) break; }
      var sr = 0, sg = 0, sb = 0, m = 0;
      for (y = y0; y < y1; y++) for (x = x0; x < x1; x++) { var o2 = (y * W + x) * 3; if (((C[o2] * .299 + C[o2 + 1] * .587 + C[o2 + 2] * .114) >> 2) >= cut) { sr += C[o2]; sg += C[o2 + 1]; sb += C[o2 + 2]; m++; } }
      var ti = ty * gw + tx; tr[ti] = sr / m; tg[ti] = sg / m; tb[ti] = sb / m; tY[ti] = (sr * .299 + sg * .587 + sb * .114) / m;
    }
    /* colore "tipico" della carta: cromaticità più frequente (come noteshrink), luminosità alta tra quei tasselli */
    var bins = {}, bk, bestK = null, bestN = 0;
    for (i = 0; i < G; i++) { var s3 = tr[i] + tg[i] + tb[i] + 1e-3, k1 = Math.round(tr[i] / s3 * 120) + ':' + Math.round(tg[i] / s3 * 120); bins[k1] = (bins[k1] || 0) + 1; }
    for (bk in bins) if (bins[bk] > bestN) { bestN = bins[bk]; bestK = bk; }
    var kk = bestK.split(':'), cR = +kk[0] / 120, cG = +kk[1] / 120, ys = [];
    for (i = 0; i < G; i++) { var s4 = tr[i] + tg[i] + tb[i] + 1e-3; if (Math.abs(tr[i] / s4 - cR) + Math.abs(tg[i] / s4 - cG) < .02) ys.push(tY[i]); }
    ys.sort(function (a2, b2) { return a2 - b2; }); var pY = ys.length ? ys[Math.floor(ys.length * .9)] : 200;
    var valid = new Float32Array(G), nValid = 0;
    /* carta = si cresce dai tasselli chiari della tinta della carta verso i vicini, a passi piccoli: un'ombra o una sfumatura di
       luce scende piano (al massimo -14 % ogni 4 mm) e viene raggiunta; una campitura scura (anche grande) ha un gradino netto
       sul bordo e resta inchiostro. (BFS sulla griglia dei tasselli) */
    var dcA = new Float32Array(G), queue = [], qh = 0;
    for (i = 0; i < G; i++) { var s5 = tr[i] + tg[i] + tb[i] + 1e-3; dcA[i] = Math.abs(tr[i] / s5 - cR) + Math.abs(tg[i] / s5 - cG); if (dcA[i] < .035 && tY[i] >= pY * .82) { valid[i] = 1; nValid++; queue.push(i); } }
    while (qh < queue.length) { var cu = queue[qh++], cx0 = cu % gw, cy0 = (cu / gw) | 0;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var xx0 = cx0 + d[0], yy0 = cy0 + d[1]; if (xx0 < 0 || yy0 < 0 || xx0 >= gw || yy0 >= gh) return; var nb = yy0 * gw + xx0;
        if (valid[nb] || dcA[nb] > .05 || Math.abs(dcA[nb] - dcA[cu]) > .014 || tY[nb] < tY[cu] * .86 || tY[nb] < pY * .22) return; valid[nb] = 1; nValid++; queue.push(nb); }); }
    var fill = blurGrid([tr, tg, tb], valid, gw, gh, 1.2), fill2 = blurGrid([tr, tg, tb], valid, gw, gh, 5);
    var pr = new Float32Array(G), pg = new Float32Array(G), pb = new Float32Array(G);
    for (i = 0; i < G; i++) {
      var src = valid[i] ? null : (fill.w[i] > .15 ? fill : (fill2.w[i] > .02 ? fill2 : null));
      if (valid[i]) { pr[i] = tr[i]; pg[i] = tg[i]; pb[i] = tb[i]; }
      else if (src) { pr[i] = src.v[0][i]; pg[i] = src.v[1][i]; pb[i] = src.v[2][i]; }
      else { pr[i] = pY * cR * 3; pg[i] = pY * cG * 3; pb[i] = pY * (1 - cR - cG) * 3; }
    }
    var one = new Float32Array(G).fill(1), sm = blurGrid([pr, pg, pb], one, gw, gh, .8);
    /* --- divisione per la carta (interpolazione bilineare dei tasselli) e forza dell'inchiostro --- */
    var nR = new Float32Array(N), nG = new Float32Array(N), nB = new Float32Array(N), K = new Float32Array(N);
    for (y = 0; y < H; y++) {
      var gy = (y + .5) / T - .5, iy = Math.max(0, Math.min(gh - 2, Math.floor(gy))), fy = clamp(gy - iy, 0, 1);
      for (x = 0; x < W; x++) {
        var gx = (x + .5) / T - .5, ix = Math.max(0, Math.min(gw - 2, Math.floor(gx))), fx = clamp(gx - ix, 0, 1), a0 = iy * gw + ix, a1 = a0 + 1, a2 = a0 + gw, a3 = a2 + 1;
        var w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy, p = y * W + x, q = p * 3;
        var PR = sm.v[0][a0] * w0 + sm.v[0][a1] * w1 + sm.v[0][a2] * w2 + sm.v[0][a3] * w3, PG = sm.v[1][a0] * w0 + sm.v[1][a1] * w1 + sm.v[1][a2] * w2 + sm.v[1][a3] * w3, PB = sm.v[2][a0] * w0 + sm.v[2][a1] * w1 + sm.v[2][a2] * w2 + sm.v[2][a3] * w3;
        var r = Math.min(1.25, C[q] / Math.max(8, PR)), g = Math.min(1.25, C[q + 1] / Math.max(8, PG)), b = Math.min(1.25, C[q + 2] / Math.max(8, PB));
        nR[p] = r; nG[p] = g; nB[p] = b; var mn = r < g ? (r < b ? r : b) : (g < b ? g : b); K[p] = mn > 1 ? 0 : 1 - mn;
      }
    }
    /* --- 4. soglie dal rumore di QUESTA foto --- */
    var smp = [], smpC = [], step = 7;
    for (i = 0; i < N; i += step) { var tI = Math.floor((i % W) / T) + Math.floor(i / W / T) * gw; if (valid[tI]) { smp.push(K[i]); var mx2 = Math.max(nR[i], nG[i], nB[i]); smpC.push(mx2 - Math.min(nR[i], nG[i], nB[i])); } }
    function medMad(arr) { if (!arr.length) return [0, .03]; arr.sort(function (a3, b3) { return a3 - b3; }); var md = arr[arr.length >> 1], dev = arr.map(function (v) { return Math.abs(v - md); }).sort(function (a3, b3) { return a3 - b3; }); return [md, dev[dev.length >> 1] * 1.4826]; }
    var mk = medMad(smp), mc = medMad(smpC);
    var lo = clamp(mk[0] + 4.5 * mk[1], .07, .22), hi = Math.max(lo + .1, .26), cMin = clamp(mc[0] + 5 * mc[1], .035, .16);
    if (opts.sens) { lo *= 1 - opts.sens * .3; hi *= 1 - opts.sens * .2; }
    /* righe sottilissime e chiare (penna, pastello leggero): media della forza lungo 4 direzioni su 9 px (2,25 mm). Il rumore della
       carta si abbassa di ~3 volte, la riga no: la soglia di questo filtro viene dal suo rumore sulla carta di questa foto.
       La media è solo lungo la riga, quindi lo spessore non si allarga. (cv2.filter2D con 4 nuclei lineari + np.maximum) */
    var KL = lineMax(K, W, H, 4), smL = [];
    for (i = 0; i < N; i += step) { var tI2 = Math.floor((i % W) / T) + Math.floor(i / W / T) * gw; if (valid[tI2]) smL.push(KL[i]); }
    var ml = medMad(smL), loL = Math.max(ml[0] + 5 * ml[1], lo * .45), hiL = Math.max(loL * 1.6, loL + .04);
    if (opts.sens) { loL *= 1 - opts.sens * .3; }
    /* contorno a metà della forza locale (larghezza a metà altezza) + isteresi */
    var LM = boxMax(K, W, H, 4), cand = new Uint8Array(N), lab = new Int32Array(N), stack = new Int32Array(N);
    var B0 = Math.round(2.5 * PX);
    for (y = B0; y < H - B0; y++) for (x = B0; x < W - B0; x++) { var p2 = y * W + x, kv = K[p2]; if ((kv >= lo && kv >= LM[p2] * .5) || (KL[p2] >= loL && kv >= LM[p2] * .5 && kv >= loL * .7)) cand[p2] = 1; }
    var comps = [], nl = 0;
    for (var st = 0; st < N; st++) {
      if (!cand[st] || lab[st]) continue;
      nl++; var sp = 0, area = 0, strong = 0, edgeN = 0; stack[sp++] = st; lab[st] = nl;
      while (sp) { var k2 = stack[--sp], xx = k2 % W, yy = (k2 / W) | 0; area++; if (K[k2] >= hi || KL[k2] >= hiL) strong++;
        if (xx < 6 * PX || yy < 6 * PX || xx >= W - 6 * PX || yy >= H - 6 * PX) edgeN++;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; var x3 = xx + dx, y3 = yy + dy; if (x3 < 0 || y3 < 0 || x3 >= W || y3 >= H) continue; var j = y3 * W + x3; if (cand[j] && !lab[j]) { lab[j] = nl; stack[sp++] = j; } } }
      var keep = strong >= 3 && area >= 8 && !(edgeN > area * .7 && area < 6000);
      comps.push({ area: area, keep: keep });
    }
    /* --- 5. colore per pixel --- */
    /* colore medio intorno (7 x 7 = 1,75 mm, pesato per la forza, solo sui segni): su una riga sottile la camera (sottocampionamento
       4:2:0, JPEG) lascia poco colore a ogni pixel, ma il colore va sempre nella stessa direzione e la media lo fa riemergere,
       mentre il rumore di un segno nero si annulla. Un pixel davvero grigio (riga nera che attraversa una campitura rossa) resta nero. */
    var inS = new Float32Array(N), wR = new Float32Array(N), wG = new Float32Array(N), wB = new Float32Array(N);
    for (i = 0; i < N; i++) { var li0 = lab[i]; if (!li0 || !comps[li0 - 1].keep) continue; var kw = K[i]; inS[i] = kw; wR[i] = kw * nR[i]; wG[i] = kw * nG[i]; wB[i] = kw * nB[i]; }
    var SW0 = boxSum(inS, W, H, 3), SR0 = boxSum(wR, W, H, 3), SG0 = boxSum(wG, W, H, 3), SB0 = boxSum(wB, W, H, 3);
    var cLoc = Math.max(.03, cMin * .6);
    var cls = new Int8Array(N).fill(-1), wgt = new Float32Array(N);
    for (i = 0; i < N; i++) {
      if (!inS[i]) continue;
      var R = nR[i], Gg = nG[i], Bb = nB[i], ch = Math.max(R, Gg, Bb) - Math.min(R, Gg, Bb), kv2 = K[i];
      var sw0 = SW0[i], aR = SR0[i] / sw0, aG = SG0[i] / sw0, aB = SB0[i] / sw0, aCh = Math.max(aR, aG, aB) - Math.min(aR, aG, aB), aK = 1 - Math.min(aR, aG, aB);
      if (ch >= cMin && ch >= .22 * kv2) cls[i] = hueClass(hueOf(R, Gg, Bb));
      else if (aCh >= cLoc && aCh >= .15 * aK && ch >= .4 * aCh) cls[i] = hueClass(hueOf(aR, aG, aB));
      else cls[i] = 4;
      wgt[i] = kv2 * kv2;
    }
    /* colore dominante intorno (5 x 5, pesato per forza): niente frange colorate ai bordi dei segni */
    var r2 = 2, ACC = [], c;
    for (c = 0; c < 5; c++) { var m1 = new Float32Array(N); for (i = 0; i < N; i++) if (cls[i] == c) m1[i] = wgt[i]; ACC.push(boxSum(m1, W, H, r2)); }
    var cls2 = new Int8Array(N).fill(-1);
    for (i = 0; i < N; i++) { if (cls[i] < 0) continue; var bc = cls[i], bv = -1; for (c = 0; c < 5; c++) if (ACC[c][i] > bv) { bv = ACC[c][i]; bc = c; } cls2[i] = bc; }
    /* pezzetti di colore incollati a un segno di un altro colore (frange della camera, JPEG): se quasi tutto il pezzetto tocca
       l'altro colore, o è minuscolo, prende il colore del vicino. Una riga vera che attraversa un altro segno resta sua. */
    var frag = new Int32Array(N), area5 = new Float64Array(5), inkN = 0, nf = 0;
    for (var st2 = 0; st2 < N; st2++) {
      if (cls2[st2] < 0 || frag[st2]) continue;
      var cc0 = cls2[st2], sp2 = 0, list = [], touch = 0, nbc = new Float64Array(5); nf++; stack[sp2++] = st2; frag[st2] = nf;
      while (sp2) { var k3 = stack[--sp2], x4 = k3 % W, y4 = (k3 / W) | 0, tc = false; list.push(k3);
        for (var dy2 = -1; dy2 <= 1; dy2++) for (var dx2 = -1; dx2 <= 1; dx2++) { if (!dx2 && !dy2) continue; var x5 = x4 + dx2, y5 = y4 + dy2; if (x5 < 0 || y5 < 0 || x5 >= W || y5 >= H) continue; var j2 = y5 * W + x5, c5 = cls2[j2];
          if (c5 == cc0) { if (!frag[j2]) { frag[j2] = nf; stack[sp2++] = j2; } } else if (c5 >= 0) { tc = true; nbc[c5] += wgt[j2] + .01; } }
        if (tc) touch++; }
      var n5 = list.length;
      if (touch > 0 && (n5 < 25 || touch > n5 * .5)) { var bn = cc0, bw = 0; for (c = 0; c < 5; c++) if (nbc[c] > bw) { bw = nbc[c]; bn = c; } if (bn != cc0) list.forEach(function (k4) { cls2[k4] = bn; }); }
    }
    for (i = 0; i < N; i++) if (cls2[i] >= 0) { area5[cls2[i]]++; inkN++; }
    var keptComps = 0; comps.forEach(function (cc) { if (cc.keep) keptComps++; });
    var stats = { ms: 0, lo: +lo.toFixed(3), hi: +hi.toFixed(3), cMin: +cMin.toFixed(3), noise: +mk[1].toFixed(4), paperTiles: +(nValid / G).toFixed(2), strokes: keptComps,
      area: Array.prototype.map.call(area5, function (v) { return +(v / N).toFixed(4); }), ink: +(inkN / N).toFixed(4) };
    stats.ms = Math.round(now() - t0);
    return { w: W, h: H, labels: cls2, K: K, n: [nR, nG, nB], lo: lo, hi: hi, stats: stats };
  }
  function lineMax(src, w, h, r) { /* massimo, tra 4 direzioni, della media su un segmento lungo 2r+1 */
    var out = new Float32Array(w * h), D4 = [[1, 0], [0, 1], [1, 1], [1, -1]], n = 2 * r + 1, x, y, k;
    for (var d = 0; d < 4; d++) { var dx = D4[d][0], dy = D4[d][1];
      for (y = r; y < h - r; y++) for (x = r; x < w - r; x++) { var a = 0, o = y * w + x, st = dy * w + dx; for (k = -r; k <= r; k++) a += src[o + k * st]; a /= n; if (a > out[o]) out[o] = a; } }
    return out;
  }
  function boxSum(src, w, h, r) { /* cv2.boxFilter(normalize=False) */
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y;
    for (y = 0; y < h; y++) { var o = y * w, acc = 0; for (x = -r; x < w + r; x++) { var a = x + r, b = x - r - 1; if (a < w && a >= 0) acc += src[o + a]; if (b >= 0 && b < w) acc -= src[o + b]; if (x >= 0 && x < w) tmp[o + x] = acc; } }
    for (x = 0; x < w; x++) { var acc2 = 0; for (y = -r; y < h + r; y++) { var a2 = y + r, b2 = y - r - 1; if (a2 < h && a2 >= 0) acc2 += tmp[a2 * w + x]; if (b2 >= 0 && b2 < h) acc2 -= tmp[b2 * w + x]; if (y >= 0 && y < h) out[y * w + x] = acc2; } }
    return out;
  }

  /* ================= immagini da mostrare ================= */
  /* scansione "pulita": foto raddrizzata con carta bianca, inchiostro contrastato e colori saturati */
  function enhanced(res, out) {
    var W = res.w, H = res.h, N = W * H, nR = res.n[0], nG = res.n[1], nB = res.n[2], lo = res.lo, o = out || new Uint8ClampedArray(N * 4);
    for (var i = 0; i < N; i++) {
      var dR = 1 - nR[i], dG = 1 - nG[i], dB = 1 - nB[i], k = Math.max(dR, dG, dB), g = k <= lo ? 0 : Math.min(1.35, (k - lo) / Math.max(.05, k) * 1.25);
      var m = (dR + dG + dB) / 3, sat = 1.45; dR = m + (dR - m) * sat; dG = m + (dG - m) * sat; dB = m + (dB - m) * sat;
      var q = i * 4; o[q] = 255 * (1 - clamp(dR * g, 0, 1)); o[q + 1] = 255 * (1 - clamp(dG * g, 0, 1)); o[q + 2] = 255 * (1 - clamp(dB * g, 0, 1)); o[q + 3] = 255;
    }
    return o;
  }
  /* scansione virtuale: carta bianca, segni nei colori del marchio, bordi morbidi */
  function virtual(res, palette, out, bg) {
    var W = res.w, H = res.h, N = W * H, L = res.labels, o = out || new Uint8ClampedArray(N * 4), P = palette.map(hexRgb), B = hexRgb(bg || '#ffffff');
    for (var i = 0; i < N; i++) {
      var c = L[i], q = i * 4, col = B, a = 1;
      if (c >= 0) col = P[c];
      else { /* mezzo pixel di bordo morbido verso il segno vicino */
        var x = i % W, nb = -1; if (x > 0 && L[i - 1] >= 0) nb = L[i - 1]; else if (x < W - 1 && L[i + 1] >= 0) nb = L[i + 1]; else if (i >= W && L[i - W] >= 0) nb = L[i - W]; else if (i + W < N && L[i + W] >= 0) nb = L[i + W];
        if (nb >= 0) { col = P[nb]; a = .45; }
      }
      o[q] = B[0] + (col[0] - B[0]) * a; o[q + 1] = B[1] + (col[1] - B[1]) * a; o[q + 2] = B[2] + (col[2] - B[2]) * a; o[q + 3] = 255;
    }
    return o;
  }
  function hexRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }

  /* ================= musica: dai pixel ai tratti ================= */
  /* 256 colonne nel tempo (4 per sedicesimo), altezza con la precisione dei pixel (0,25 mm). Ogni colonna: per ogni colore le
     strisce verticali di quel colore; corta = una nota con volume dallo spessore vero, alta (> 15 mm) = forma piena (bordo alto,
     metà, bordo basso). Le note vicine colonna per colonna diventano un tratto che scivola (stesso algoritmo della v11). */
  function tracksFromLabels(res, opts) {
    opts = opts || {}; var FC = opts.fc || 256, W = res.w, H = res.h, L = res.labels, out = [], MAXJ = 5 / 120, SHAPE = 15 * PX;
    function amp(mm) { return Math.min(1, .15 + .85 * Math.pow(Math.min(1, mm / 14), .75)); }
    for (var ins = 0; ins < 5; ins++) {
      var active = [];
      for (var c = 0; c < FC; c++) {
        var xa = Math.floor(c * W / FC), xb = Math.max(xa + 1, Math.floor((c + 1) * W / FC)), need = Math.max(1, Math.round((xb - xa) * .34)), pts = [], start = -1, gap = 0;
        for (var y = 0; y <= H; y++) {
          var hit = false;
          if (y < H) { var n = 0, o = y * W; for (var x = xa; x < xb; x++) if (L[o + x] == ins) n++; hit = n >= need; }
          if (hit) { if (start < 0) start = y; gap = 0; }
          else if (start >= 0) { gap++; if (gap > 2 || y == H) { var end = y - gap, len = end - start + 1;
            if (len < SHAPE) pts.push({ y: 1 - (start + end + 1) / 2 / H, a: amp(len / PX) });
            else { pts.push({ y: 1 - (start + 6) / H, a: .7, f: 1 }); if (len >= SHAPE * 2.2) pts.push({ y: 1 - (start + end + 1) / 2 / H, a: .55, f: 1 }); pts.push({ y: 1 - (end - 6) / H, a: .7, f: 1 }); }
            start = -1; gap = 0; } }
        }
        var pairs = [], usedT = {}, usedP = {}, born = [];
        active.forEach(function (tr, ti) { pts.forEach(function (p, pi) { var d = Math.abs(tr.y - p.y); if (d <= MAXJ + tr.miss * 2 / 120) pairs.push([d, ti, pi]); }); });
        pairs.sort(function (a, b) { return a[0] - b[0]; });
        pairs.forEach(function (q) { if (usedT[q[1]] || usedP[q[2]]) return; usedT[q[1]] = usedP[q[2]] = 1; var tr = active[q[1]], p = pts[q[2]]; tr.pts.push([c, p.y, p.a]); tr.y = p.y; tr.miss = 0; });
        pts.forEach(function (p, pi) {
          if (usedP[pi]) return;
          var tr = { i: ins, pts: [], y: p.y, miss: 0 }, best = null, bd = 1e9;
          active.forEach(function (t, ti) { if (!usedT[ti]) return; var pr = t.pts[t.pts.length - 2]; if (!pr || pr[0] != c - 1) return; var d = Math.abs(pr[1] - p.y); if (d < bd && d <= MAXJ * 2.5) { bd = d; best = pr; } });
          if (best) tr.pts.push([c - 1, best[1], best[2]]);
          tr.pts.push([c, p.y, p.a]); born.push(tr);
        });
        active.forEach(function (t, ti) {
          if (usedT[ti]) return;
          var near = null, bd = 1e9;
          pts.forEach(function (p, pi) { if (!usedP[pi]) return; var d = Math.abs(p.y - t.y); if (d < bd && d <= MAXJ * 2.5) { bd = d; near = p; } });
          if (near) { t.pts.push([c, near.y, near.a]); t.done = true; } else if (++t.miss > 1) t.done = true;
        });
        active = active.filter(function (t) { if (t.done) out.push(t); return !t.done; }).concat(born);
      }
      active.forEach(function (t) { out.push(t); });
    }
    out.forEach(function (t) { delete t.done; delete t.miss; delete t.y; });
    return out;
  }

  /* tutto insieme: immagine -> foglio -> risultato */
  function scanImage(img, opts) {
    opts = opts || {}; var t0 = now();
    var det = opts.quad ? { found: true, quad: opts.quad, conf: 1, manual: true } : detectSheet(img, opts);
    var rect = rectify(img, det.quad, opts), res = analyze(rect, opts);
    res.det = det; res.rect = rect; res.tracks = tracksFromLabels(res, opts); res.stats.total = Math.round(now() - t0); res.stats.rectMs = rect.ms;
    return res;
  }
  /* nitidezza (varianza del laplaciano) su una zona: per scegliere il fotogramma migliore */
  function sharpness(img, quad) {
    var W = img.width, D = img.data, xs = quad.map(function (p) { return p[0]; }), ys = quad.map(function (p) { return p[1]; });
    var x0 = Math.max(2, Math.min.apply(null, xs) | 0), x1 = Math.min(W - 3, Math.max.apply(null, xs) | 0), y0 = Math.max(2, Math.min.apply(null, ys) | 0), y1 = Math.min(img.height - 3, Math.max.apply(null, ys) | 0);
    var s = 0, s2 = 0, n = 0;
    for (var y = y0; y < y1; y += 3) for (var x = x0; x < x1; x += 3) { var o = (y * W + x) * 4; var c = D[o + 1] * 4 - D[o - 4 + 1] - D[o + 4 + 1] - D[o - W * 4 + 1] - D[o + W * 4 + 1]; s += c; s2 += c * c; n++; }
    return n ? s2 / n - (s / n) * (s / n) : 0;
  }

  var api = { PX: PX, W: SW, H: SH, NAMES: NAMES, detectSheet: detectSheet, refineQuad: refineQuad, orderQuad: orderQuad, homography: homography, rectify: rectify, analyze: analyze,
    enhanced: enhanced, virtual: virtual, tracksFromLabels: tracksFromLabels, scanImage: scanImage, sharpness: sharpness, hexRgb: hexRgb };
  if (typeof module != 'undefined' && module.exports) module.exports = api; else root.DimoScan = api;
})(this);
