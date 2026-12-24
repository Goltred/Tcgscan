/* Lectura del código impreso: recorta las zonas donde cada juego lo pone, limpia la imagen y la pasa por Tesseract (todo en el equipo). */
(function (root) {
  'use strict';
  // Pasadas de lectura por juego: [zona de la carta (x, y, ancho, alto en proporción), alto en píxeles, limpieza, modo de Tesseract].
  // Ajustadas con imágenes reales: las que más aciertan van primero.
  var DG = [.66, .735, .32, .11], OP = [.66, .925, .27, .06], PL = [.03, .925, .4, .06], PR = [.55, .925, .42, .06], MG = [.03, .905, .4, .08], YG = [.55, .705, .42, .055], TR = [.7, .004, .29, .056], YN = [.6, .715, .35, .035], GN = [.72, .012, .17, .035], FW = [.66, .868, .32, .065];
  var PASSES = {
    digimon: [[DG, 150, 0, '6'], [DG, 300, 0, '6'], [DG, 300, 2, '11']],
    onepiece: [[OP, 170, 0, '6'], [OP, 120, 0, '11'], [OP, 170, 2, '11'], [OP, 120, 1, '6']],
    pokemon: [[PL, 80, 0, '11'], [PL, 120, 1, '6'], [PR, 100, 0, '11'], [PL, 170, 0, '11'], [PR, 120, 1, '6'], [PL, 120, 0, '6'], [PL, 120, 2, '11']],
    magic: [[MG, 130, 0, '6'], [MG, 180, 0, '6'], [MG, 130, 2, '6'], [MG, 130, 1, '6']],
    yugioh: [[YG, 90, 1, '6'], [YN, 60, 1, '6'], [YG, 140, 1, '11'], [YN, 90, 0, '11'], [YG, 140, 1, '6']],
    dragonball: [[FW, 150, 0, '6'], [FW, 110, 0, '11'], [FW, 150, 2, '11'], [FW, 150, 1, '6']],
    gundam: [[TR, 90, 0, '6'], [GN, 60, 2, '6'], [TR, 140, 0, '6'], [GN, 90, 0, '6']]
  };
  PASSES[''] = [PASSES.digimon[0], PASSES.onepiece[0], PASSES.pokemon[0], PASSES.magic[0], PASSES.yugioh[0], PASSES.dragonball[0], PASSES.gundam[0], PASSES.onepiece[1], PASSES.pokemon[1], PASSES.magic[1], PASSES.yugioh[1], PASSES.digimon[1]];
  var CLOSE = [[[0, 0, 1, 1], 130, 0, '6'], [[0, 0, 1, 1], 180, 0, '11'], [[0, 0, 1, 1], 130, 1, '6'], [[0, 0, 1, 1], 130, 2, '6']];
  var workers = [], loading = null, last = {};

  function create() {
    var base = new URL('vendor/tesseract/', location.href).href;
    return Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang', workerBlobURL: false, gzip: true })
      .then(function (w) { return w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/•. ', tessedit_pageseg_mode: '6', user_defined_dpi: '300' }).then(function () { w.free = Promise.resolve(); workers.push(w); return w; }); });
  }
  // Un segundo lector lee otra zona al mismo tiempo; en equipos modestos queda uno solo.
  function init() {
    if (loading) return loading;
    loading = create();
    loading.then(function () { if ((navigator.hardwareConcurrency || 4) >= 4 && (navigator.deviceMemory || 4) > 2) create().catch(function () {}); }, function () { loading = null; });
    return loading;
  }

  // Recorta una zona y la lleva a un alto cómodo para leer. mode: 0 gris con contraste, 1 umbral local, 2 umbral local invertido.
  function crop(src, x, y, w, h, targetH, mode) {
    var k = Math.min(5, targetH / h), c = document.createElement('canvas');
    c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(h * k));
    var g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
    var im = g.getImageData(0, 0, c.width, c.height), d = im.data, n = c.width * c.height, L = new Uint8Array(n), i, hist = new Uint32Array(256);
    for (i = 0; i < n; i++) { L[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; hist[L[i]]++; }
    if (!mode) {
      var lo = 0, hi = 255, a = 0;
      while (lo < 254 && (a += hist[lo]) < n * .02) lo++;
      a = 0; while (hi > lo + 1 && (a += hist[hi]) < n * .02) hi--;
      for (i = 0; i < n; i++) { var v = Math.max(0, Math.min(255, (L[i] - lo) * 255 / (hi - lo))); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; }
    } else {
      var W = c.width, H = c.height, S = new Float64Array((W + 1) * (H + 1)), r = Math.round(targetH / 9), X, Y;
      for (Y = 0; Y < H; Y++) { var row = 0; for (X = 0; X < W; X++) { row += L[Y * W + X]; S[(Y + 1) * (W + 1) + X + 1] = S[Y * (W + 1) + X + 1] + row; } }
      for (Y = 0; Y < H; Y++) for (X = 0; X < W; X++) {
        var x0 = Math.max(0, X - r), x1 = Math.min(W, X + r + 1), y0 = Math.max(0, Y - r), y1 = Math.min(H, Y + r + 1);
        var m = (S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        var df = L[Y * W + X] - m, ink = mode === 1 ? df < -12 : df > 12;
        i = (Y * W + X) * 4; d[i] = d[i + 1] = d[i + 2] = ink ? 0 : 255;
      }
    }
    g.putImageData(im, 0, 0);
    return c;
  }

  /* Lee una carta. rect = carta (o franja, si close) dentro de src. parse(texto) -> candidatos. Se detiene al primer código conocido y limpio. */
  // Encuadres [tamaño, corrimiento vertical] que se prueban sobre la misma foto, porque nadie alinea la carta perfecto.
  var FIT = [[1, 0], [.95, 0], [1.03, 0], [.9, 0], [.97, -.03], [.97, .03], [.86, 0]], FIT_CLOSE = [[1, 0], [.85, 0], [1.15, 0]];
  function fits(close) { return close ? FIT_CLOSE : FIT; }
  async function read(src, rect, game, close, parse, alive, fit, onPass) {
    fit = fit || FIT[0];
    rect = { x: rect.x + rect.w * (1 - fit[0]) / 2, y: rect.y + rect.h * ((1 - fit[0]) / 2 + fit[1]), w: rect.w * fit[0], h: rect.h * fit[0] };
    await init();
    var passes = close ? CLOSE : PASSES[game] || PASSES[''], id = close ? 'close' : game, found = [], texts = [], done = false, next = 0, ended = 0;
    // Parte por la zona que funcionó en la carta anterior.
    var order = passes.map(function (p, i) { return i; }).sort(function (a, b) { return (b === last[id]) - (a === last[id]) || a - b; });
    async function work(w) {
      while (!done && next < order.length) {
        if (alive && !alive()) { done = true; break; }
        var i = order[next++], p = passes[i], z = p[0], c = crop(src, rect.x + rect.w * z[0], rect.y + rect.h * z[1], rect.w * z[2], rect.h * z[3], p[1], p[2]);
        if (w.psm !== p[3]) { await w.setParameters({ tessedit_pageseg_mode: p[3] }); w.psm = p[3]; }
        var t = (await w.recognize(c)).data.text;
        if (done) break;
        if (onPass) onPass(++ended, order.length);
        var list = parse(t);
        texts.push(t); found = found.concat(list);
        if (list.length && list[0].known && list[0].sure) { done = true; last[id] = i; }
      }
    }
    // Termina con el primer código conocido y limpio; el otro lector acaba lo suyo antes de tomar la carta siguiente.
    await new Promise(function (ok, no) {
      Promise.all(workers.map(function (w) {
        var job = w.free.then(function () { return done ? null : work(w); });
        w.free = job.catch(function () {});
        return job.then(function () { if (done) ok(); });
      })).then(ok, no);
    });
    if (alive && !alive()) return { found: [], text: '' };
    // Un código que sale en varias pasadas pesa más que una lectura suelta.
    var by = {}, out = [];
    found.forEach(function (c) { if (by[c.key]) { by[c.key].score += c.score + 1; by[c.key].sure = by[c.key].sure || c.sure; } else out.push(by[c.key] = c); });
    out.sort(function (a, b) { return b.score - a.score; });
    return { found: out, text: texts.join('\n') };
  }
  // Nitidez del centro de la foto: diferencia entre puntos vecinos.
  function sharpness(c) {
    var n = Math.min(400, c.width, c.height), t = document.createElement('canvas'), g, d, s = 0, i; t.width = t.height = n;
    g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, (c.width - n) / 2, (c.height - n) / 2, n, n, 0, 0, n, n); d = g.getImageData(0, 0, n, n).data;
    for (i = 1; i + 8 < d.length; i += 4) s += Math.abs(d[i] - d[i + 8]);
    return s;
  }
  root.Reader = { fits: fits, sharpness: sharpness, init: init, read: read, crop: crop, PASSES: PASSES };
})(this);
