/* INKODY · DIMO v12 · la scansione gira qui, fuori dalla pagina: la camera e i pulsanti restano fluidi mentre legge il foglio */
importScripts('scan.js?v=2026-12-18');
onmessage = function (e) {
  var m = e.data, S = self.DimoScan;
  try {
    if (m.type == 'detect') { postMessage({ id: m.id, det: S.detectSheet(m.img, m.opts) }); return; }
    if (m.type == 'scan') {
      /* angoli messi a mano: li avvicino al bordo vero del foglio se è lì vicino (un dito non è preciso come un bordo) */
      var q = m.quad; if (m.refine) q = S.refineQuad(m.img, S.orderQuad(q), .045).quad;
      var res = S.scanImage(m.img, { quad: q }), enh = S.enhanced(res);
      var area = res.stats.area;
      postMessage({ id: m.id, w: res.w, h: res.h, labels: res.labels, enhanced: enh, tracks: res.tracks, area: area, stats: res.stats, quad: res.det.quad }, [res.labels.buffer, enh.buffer]);
    }
  } catch (err) { postMessage({ id: m.id, error: String(err && err.stack || err) }); }
};
