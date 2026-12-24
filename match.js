/* Compara la foto de una carta con las imágenes de cada versión (todo en el equipo). */
(function (root) {
  'use strict';
  var W = 34, H = 48, N = W * H * 3, M = .08; // M: margen que se guarda alrededor del marco
  // Nadie alinea la carta perfecto: se prueban recortes un poco más chicos, más grandes y corridos.
  var SCALES = [.86, .92, .98, 1.04, 1.1], SHIFTS = [-.04, 0, .04];
  var CDN = 'https://tcgplayer-cdn.tcgplayer.com/product/';

  function canvas(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  /* Copia chica de la carta con su margen. rect = carta dentro de src, sw y sh = tamaño de src. */
  function snap(src, rect, sw, sh) {
    var c = canvas(336, 336 * rect.h / rect.w), g = c.getContext('2d', { willReadFrequently: true }), k = c.width / (rect.w * (1 + 2 * M));
    g.fillStyle = '#777'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, sw, sh, -(rect.x - rect.w * M) * k, -(rect.y - rect.h * M) * k, sw * k, sh * k);
    return c;
  }
  var tiny = null;
  // Colores de la carta en 34 x 48 puntos, sin el efecto de la luz ni del contraste.
  function feature(src, x, y, w, h) {
    tiny = tiny || canvas(W, H).getContext('2d', { willReadFrequently: true });
    tiny.imageSmoothingQuality = 'high'; tiny.drawImage(src, x, y, w, h, 0, 0, W, H);
    var d = tiny.getImageData(0, 0, W, H).data, f = new Float32Array(N), m = [0, 0, 0], v = 0, i, j, k;
    for (i = 0, j = 0; i < d.length; i += 4) for (k = 0; k < 3; k++) m[k] += f[j++] = d[i + k];
    for (j = 0; j < N; j++) { f[j] -= m[j % 3] / (W * H); v += f[j] * f[j]; }
    v = Math.sqrt(v / N) || 1; for (j = 0; j < N; j++) f[j] /= v;
    return f;
  }
  function like(a, b) { var s = 0; for (var i = 0; i < N; i++) s += a[i] * b[i]; return s / N; }
  function crops(s) {
    var w = s.width / (1 + 2 * M), h = s.height / (1 + 2 * M), out = [];
    SCALES.forEach(function (k) { SHIFTS.forEach(function (dx) { SHIFTS.forEach(function (dy) { out.push(feature(s, (s.width - w * k) / 2 + dx * w, (s.height - h * k) / 2 + dy * h, w * k, h * k)); }); }); });
    return out;
  }
  function center(s) { var a = M / (1 + 2 * M); return feature(s, s.width * a, s.height * a, s.width * (1 - 2 * a), s.height * (1 - 2 * a)); }

  function url(id, size) { return CDN + id + '_' + (size || '200w') + '.jpg'; }
  var refs = {}, order = [];
  /* Imagen de una versión, reducida. Devuelve null si no existe o si no hay internet. */
  function ref(id) {
    if (refs[id]) return refs[id];
    refs[id] = new Promise(function (ok) {
      var im = new Image(), t = setTimeout(function () { end(null); }, 6000);
      function end(f) { clearTimeout(t); if (!f) delete refs[id]; ok(f); }
      im.crossOrigin = 'anonymous';
      im.onload = function () { try { end(feature(im, 0, 0, im.naturalWidth, im.naturalHeight)); } catch (e) { end(null); } };
      im.onerror = function () { end(null); };
      im.src = url(id);
    });
    order.push(id); if (order.length > 400) delete refs[order.shift()];
    return refs[id];
  }

  // Medidos con fotos simuladas: desde SAME la carta es la de la imagen; desde TWIN dos imágenes solo se diferencian en un detalle.
  var SAME = .6, TWIN = .9;
  /* Ordena las versiones por parecido. Devuelve { list: [{id, like}], best, twins, same } o null si no hay con qué comparar.
     best solo viene si una versión se distingue de las demás; twins son las casi iguales a la primera. */
  async function rank(s, ids) {
    var fs = await Promise.all(ids.map(ref)), cs = crops(s);
    var list = ids.map(function (id, i) { return { id: id, f: fs[i], like: fs[i] ? Math.max.apply(null, cs.map(function (c) { return like(c, fs[i]); })) : -1 }; });
    list.sort(function (a, b) { return b.like - a.like; });
    var top = list[0]; if (!top || !top.f) return null;
    var twins = list.filter(function (x) { return x !== top && x.f && like(x.f, top.f) >= TWIN; });
    var rest = list.filter(function (x) { return x !== top && twins.indexOf(x) < 0; });
    var same = top.like >= SAME, clear = same && (!rest.length || top.like - rest[0].like >= .03);
    return { list: [top].concat(twins, rest).map(function (x) { return { id: x.id, like: x.like }; }), twins: twins.map(function (x) { return x.id; }), same: same, best: clear && !twins.length ? top.id : null, group: clear };
  }
  root.Match = { snap: snap, rank: rank, ref: ref, url: url, like: like, center: center, feature: feature };
})(this);
