(function () {
  'use strict';
  var VERSION = '0.3.1', C = Cards;
  var S = { items: [], index: C.buildIndex([]), cat: {}, events: [], cfg: { usd: 1000, unidad: 2000, lote: 500, game: '', close: false } };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function fmt(n) { return Math.round(n || 0).toLocaleString('es-CL'); }
  function clp(usd) { return usd == null ? null : Math.round(usd * S.cfg.usd / 10) * 10; }
  function uid() { return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }

  // ---------- Datos en el equipo ----------
  var db;
  function open() { return new Promise(function (ok, no) { var r = indexedDB.open('gd-cartas', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); r.result.createObjectStore('events', { keyPath: 'id' }); }; r.onsuccess = function () { db = r.result; ok(); }; r.onerror = function () { no(r.error); }; }); }
  function run(store, mode, fn) { return new Promise(function (ok, no) { var t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = function () { ok(q && q.result); }; t.onerror = t.onabort = function () { no(t.error || new Error('No se pudo guardar')); }; }); }
  function get(k) { return run('kv', 'readonly', function (s) { return s.get(k); }); }
  function put(k, v) { return run('kv', 'readwrite', function (s) { return s.put(v, k); }); }
  function saveCfg() { return put('cfg', S.cfg); }

  function toast(t) { var e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2200); }
  function msg(t) { $('msg').textContent = t || ''; }
  function fail(e) { console.error(e); toast('Error: ' + (e && e.message || e)); }

  function setTemplate(items) {
    S.items = items; S.index = C.buildIndex(items);
    var by = {}; items.forEach(function (i) { if (i.key) { var g = i.game || 'otro'; by[g] = (by[g] || 0) + 1; } });
    $('tplInfo').textContent = items.length ? fmt(items.length) + ' fichas, ' + fmt(S.index.count) + ' son cartas con código: ' + Object.keys(by).map(function (g) { return (g === 'otro' ? 'promos P-' : C.GAMES[g]) + ' ' + fmt(by[g]); }).join(', ') + '.' : 'Sin plantilla cargada.';
    $('needTemplate').classList.toggle('hidden', !!items.length);
  }
  function pricesInfo() {
    var k = PLAY.filter(function (g) { return S.cat[g]; });
    $('prInfo').textContent = k.length ? 'Precios del ' + k.map(function (g) { return S.cat[g].fecha.split('-').reverse().join('-') + ' (' + C.GAMES[g] + ')'; }).join(', ') + '.' : 'Se bajan al elegir un juego. La primera vez necesita internet.';
  }
  // Catálogo de cada juego (nombre, edición, rareza, imagen y precio): viene con la app y se baja la primera vez que se usa.
  var PLAY = Object.keys(C.GAMES).filter(function (g) { return g !== 'otro' && g !== 'riftbound'; }), wait = {};
  function catalog(g) {
    if (!wait[g]) wait[g] = fetch('datos/' + g + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { S.cat[g] = j; pricesInfo(); }).catch(function () { delete wait[g]; });
    return wait[g];
  }
  function catalogs() { return (S.cfg.game ? [S.cfg.game] : PLAY).reduce(function (p, g) { return p.then(function () { return catalog(g); }); }, Promise.resolve()); }
  function known(k) { return !!S.index.by[k] || PLAY.some(function (g) { return S.cat[g] && S.cat[g].cartas[k]; }); }
  function knownSet(k) { return !!S.index.sets[k] || PLAY.some(function (g) { return S.cat[g] && S.cat[g].sets[k]; }); }
  function entries(c) {
    var out = [];
    PLAY.forEach(function (g) {
      var k = S.cat[g]; if (!k || c.game && c.game !== g) return;
      (k.cartas[c.key] || []).forEach(function (e) { var t = {}; if (e[3]) e[3].split('|').forEach(function (x) { x = x.split('='); t[x[0]] = x[1] ? +x[1] : null; }); out.push([e[0], k.ediciones[e[1]], e[2], t, e[4], g]); });
    });
    return out;
  }
  function parse(text) { return C.parseText(text, { game: S.cfg.game, known: known, knownSet: knownSet }); }

  // ---------- Cámara ----------
  // Se toma una sola foto por carta y todos los intentos de lectura se hacen con ella.
  var stream = null, job = 0, speeds = [], LIMIT = 15000;
  function now() { return performance.now(); }
  function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function layout() {
    var W = $('stage').clientWidth, H = $('stage').clientHeight, f = $('frame'), w, h;
    if (S.cfg.close) { w = W * .86; h = w * .2; } else { h = Math.min(H * .94, W * .94 * 88 / 63); w = h * 63 / 88; }
    f.style.cssText = 'width:' + w + 'px;height:' + h + 'px;left:' + (W - w) / 2 + 'px;top:' + (H - h) / 2 + 'px';
    $('btnMode').textContent = S.cfg.close ? 'Carta completa' : 'Acercar al código';
    return { w: w, h: h, W: W, H: H };
  }
  async function start() {
    try {
      msg('Abriendo la cámara…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      var v = $('video'); v.srcObject = stream; await v.play();
      $('idle').classList.add('hidden'); $('camBar').classList.remove('hidden'); $('btnShot').classList.remove('hidden'); layout();
      var tr = stream.getVideoTracks()[0], cap = tr.getCapabilities ? tr.getCapabilities() : {};
      $('btnTorch').classList.toggle('hidden', !cap.torch);
      if (cap.focusMode && cap.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {});
      live();
    } catch (e) {
      stop(); msg(e.name === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara. Actívalo en los ajustes del sitio.' : 'No se pudo abrir la cámara: ' + e.message);
    }
  }
  function stop() { job++; if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; $('video').srcObject = null; $('idle').classList.remove('hidden'); $('camBar').classList.add('hidden'); $('btnShot').classList.add('hidden'); panel(''); msg(''); }
  function hint() { return (S.cfg.close ? 'Pon el código dentro de la franja' : 'Pon la carta completa dentro del marco') + ' y toca "Tomar foto".'; }
  // Vuelve a mostrar la cámara, lista para la carta siguiente.
  function live() { panel(''); $('btnShot').textContent = 'Tomar foto'; $('btnShot').classList.add('primary'); $('btnShot').disabled = false; if (stream) { $('video').play().catch(function () {}); msg(hint()); } }

  // Aviso sobre la imagen: '' lo esconde, 'busy' muestra el avance y 'fail' ofrece qué hacer.
  function panel(mode, title, step, part) {
    $('scan').classList.toggle('hidden', !mode); $('frame').classList.toggle('busy', mode === 'busy');
    $('scan').classList.toggle('fail', mode === 'fail');
    if (!mode) return;
    $('scanTitle').textContent = title; $('scanStep').textContent = step;
    $('scanBar').classList.toggle('hidden', mode !== 'busy'); $('scanBar').firstElementChild.style.width = Math.round((part || 0) * 100) + '%';
    $('scanAct').classList.toggle('hidden', mode !== 'fail');
  }

  // De tres cuadros seguidos se queda con el más nítido: el toque suele mover el celular.
  async function capture() {
    var v = $('video'), best = null, spare = null;
    // Marco en pantalla -> píxeles del video (object-fit: cover), con un margen para probar otros encuadres.
    var l = layout(), k = Math.min(v.videoWidth / l.W, v.videoHeight / l.H), rw = l.w * k, rh = l.h * k, mx = rw * .1, my = rh * .1;
    for (var i = 0; i < 3; i++) {
      if (i) await pause(90);
      if (!stream) return null;
      var c = spare || document.createElement('canvas'); c.width = Math.round(rw + 2 * mx); c.height = Math.round(rh + 2 * my);
      c.getContext('2d').drawImage(v, (v.videoWidth - rw) / 2 - mx, (v.videoHeight - rh) / 2 - my, rw + 2 * mx, rh + 2 * my, 0, 0, c.width, c.height);
      var s = Reader.sharpness(c);
      if (!best || s > best.s) { spare = best && best.c; best = { c: c, s: s }; } else spare = c;
    }
    return { src: best.c, rect: { x: mx, y: my, w: rw, h: rh } };
  }
  async function shoot() {
    if (!stream || !$('video').videoWidth) return;
    var me = ++job, t0 = now();
    $('btnShot').textContent = 'Cancelar'; $('btnShot').classList.remove('primary'); msg('');
    panel('busy', 'Tomando la foto…', 'No muevas el celular', 0);
    try {
      var p = await capture(); if (me !== job || !p) return;
      $('video').pause(); if (navigator.vibrate) navigator.vibrate(40);
      await recognize(p.src, p.rect, S.cfg.close, me, t0, 'Foto tomada. Ya puedes mover el celular');
    } catch (e) { if (me === job) { fail(e); live(); } }
  }
  async function photo(file) {
    var me = ++job, t0 = now();
    try {
      panel('busy', 'Leyendo la foto', 'Abriendo la imagen…', 0); msg('');
      var b = await createImageBitmap(file), w = b.width, h = b.height, nw = Math.min(w, h * 63 / 88);
      if (w < nw * 1.15) nw = w;
      if (me === job) await recognize(b, { x: (w - nw) / 2, y: 0, w: nw, h: h }, false, me, t0, 'Leyendo la foto');
    } catch (e) { if (me === job) { fail(e); live(); } }
  }

  /* Lee la foto y muestra la carta, o explica por qué no se pudo. */
  async function recognize(src, rect, close, me, t0, title) {
    var alive = function () { return me === job; }, step = function (t, part) { if (alive()) panel('busy', title, t, part); };
    var pic = close ? null : Match.snap(src, rect, src.width, src.height);
    step('Preparando el lector…', .03); await Reader.init(); if (!alive()) return;
    step('Preparando los datos de las cartas…', .06); await Promise.race([catalogs(), pause(5000)]); if (!alive()) return;
    var c = await identify(src, rect, close, pic, alive, step); if (!alive()) return;
    if (c) {
      var s = (now() - t0) / 1000; speeds = speeds.concat(s).slice(-30); speedInfo();
      if (navigator.vibrate) navigator.vibrate([30, 50, 30]);
      $('btnShot').disabled = true; panel(''); show(c, null, pic, s); return;
    }
    if (navigator.vibrate) navigator.vibrate(200);
    $('btnShot').textContent = 'Tomar otra foto'; $('btnShot').classList.add('primary');
    panel('fail', 'No pude leer el código', close ? 'Acerca el celular hasta que el código llene la franja, sin reflejos.' : 'Prueba con más luz y sin reflejos, o con "Acercar al código".');
  }
  function ids(c) { return C.versions(entries(c)).map(function (x) { return x.id; }).filter(Boolean); }
  /* Prueba varios encuadres de la misma foto. Un solo dígito mal leído puede ser el código de otra carta:
     basta una lectura si la imagen coincide; si no, se pide leer dos veces lo mismo, y tres si la imagen no se parece. */
  async function identify(src, rect, close, pic, alive, step) {
    var fits = Reader.fits(close), votes = {}, seen = {}, doubt = {}, alike = {}, end = now() + LIMIT;
    // Un código cuya imagen no se parece pierde prioridad, para que el lector siga buscando.
    function read(t) { return parse(t).map(function (c) { if (doubt[c.key]) { c.sure = false; c.score = 0; } return c; }).sort(function (a, b) { return b.score - a.score; }); }
    for (var i = 0; i < fits.length && now() < end; i++) {
      var base = .1 + .85 * i / fits.length, say = i ? 'Sigo buscando el código, intento ' + (i + 1) + ' de ' + fits.length + '…' : 'Buscando el código…';
      step(say, base);
      var r = await Reader.read(src, rect, S.cfg.game, close, read, alive, fits[i], function (n, all) { step(say, base + .85 * n / all / fits.length); });
      if (!alive()) return null;
      var c = r.found[0]; if (!c) continue;
      votes[c.key] = (votes[c.key] || 0) + 1; seen[c.key] = c;
      if (pic && c.known && !(c.key in alike)) {
        alike[c.key] = null; var list = ids(c);
        if (list.length && list.length <= 30) {
          step('Leí ' + c.code + '. Comparando con su imagen…', base + .85 / fits.length);
          var m = await Match.rank(pic, list).catch(function () { return null; });
          if (!alive()) return null;
          if (m && c.sure && m.list[0].like >= .65) return c;
          if (m) alike[c.key] = m.list[0].like;
          if (m && m.list[0].like < .45) doubt[c.key] = true;
        }
      }
      // La misma foto puede repetir el mismo error: si la imagen se pudo comparar, dos lecturas iguales no bastan.
      if (votes[c.key] >= (c.known ? 2 : 3) && (alike[c.key] == null || alike[c.key] >= .6)) return c;
    }
    if (pic) { var fixed = await rescue(Object.keys(seen).map(function (k) { return seen[k]; }), pic, alive, step); if (fixed || !alive()) return fixed; }
    // Se acabaron los intentos: sirve un código que existe y no contradice la imagen. La pantalla siguiente deja compararlo.
    return Object.keys(seen).filter(function (k) { return seen[k].known && !doubt[k]; }).sort(function (a, b) { return votes[b] - votes[a] || seen[b].score - seen[a].score; }).map(function (k) { return seen[k]; })[0] || null;
  }
  /* Un dígito mal leído se corrige buscando, entre los códigos vecinos, la carta cuya imagen sí es la de la foto. */
  async function rescue(list, pic, alive, step) {
    list.sort(function (a, b) { return b.score - a.score; });
    for (var i = 0; i < list.length && i < 2; i++) {
      var own = {}, all = [];
      C.near(list[i]).concat(list[i]).forEach(function (n) { ids(n).slice(0, 4).forEach(function (id) { own[id] = n; all.push(id); }); });
      if (!all.length || all.length > 90) continue;
      step('Leí ' + list[i].code + ', pero no estoy seguro. Comparando con cartas de código parecido…', .97);
      var m = await Match.rank(pic, all).catch(function () { return null; }); if (!alive()) return null;
      if (!m) return null;
      var top = m.list[0], other = m.list.filter(function (x) { return own[x.id].key !== own[top.id].key; })[0];
      if (top.like >= .65 && (!other || top.like - other.like >= .08)) { var c = own[top.id]; return { key: c.key, code: c.code, game: c.game, known: true, sure: true, score: 6 }; }
    }
    return null;
  }
  function sec(s) { return s.toFixed(1).replace('.', ',') + ' s'; }
  function speedInfo() { $('version').textContent = 'Versión ' + VERSION + (speeds.length ? ' · Lectura: ' + sec(speeds.slice().sort(function (a, b) { return a - b; })[speeds.length >> 1]) + ' por carta (mitad de las últimas ' + speeds.length + ')' : ''); }

  // ---------- Ficha de la carta ----------
  function close() { $('sheet').classList.add('hidden'); $('zoom').classList.add('hidden'); turn++; live(); }
  var FIN = { 'Holofoil': 'Holo', 'Reverse Holofoil': 'Reverse', '1st Edition': '1ª edición', '1st Edition Holofoil': '1ª edición holo', 'Unlimited': 'Ilimitada', 'Unlimited Holofoil': 'Ilimitada holo', 'Limited': 'Limitada' };
  var NOTE = { codigo: 'mismo nombre, pero otro código en Bsale', otro: 'mismo código, pero otro nombre' };
  var NONE = 'ninguna', turn = 0;
  /* Pantalla de una carta: primero la versión (con imágenes), después la terminación, la ficha de Bsale y la cantidad. */
  function show(c, forced, pic, secs) {
    var me = ++turn, raw = entries(c), vers = C.versions(raw), cand = forced ? [{ it: forced, aviso: '' }] : C.candidates(S.index, c, entries);
    var ver = null, tipo = '', order = cand.map(function (x, i) { return i; }), fic = -1, touched = false, all = false, qty = 1, FIRST = 6;
    function money(usd) { var v = clp(usd); return v == null ? 'Sin precio' : '$' + fmt(v); }
    function range(x) { var p = x.tipos.map(function (t) { return x.precios[t]; }).filter(function (n) { return n != null; }); return !p.length ? 'Sin precio' : p.length > 1 && clp(Math.min.apply(null, p)) !== clp(Math.max.apply(null, p)) ? money(Math.min.apply(null, p)) + ' a ' + fmt(clp(Math.max.apply(null, p))) : money(p[0]); }
    function ready() { return (!vers.length || ver) && !(ver && ver !== NONE && ver.tipos.length > 1 && !tipo) && (!cand.length || fic !== -1); }
    function price() { return ver && ver !== NONE && (tipo || ver.tipos.length < 2) ? { usd: tipo ? ver.precios[tipo] : null } : null; }
    function img(id, size, alt) { return '<img crossorigin="anonymous" alt="' + esc(alt) + '" src="' + Match.url(id, size) + '">'; }
    function noImage(root) { root.querySelectorAll('img').forEach(function (i) { i.onerror = function () { this.parentNode.textContent = 'Sin imagen'; }; }); }

    // Al cambiar la versión o la terminación se vuelve a proponer la ficha; -2 = guardar sin ficha.
    function propose() {
      if (forced) { fic = 0; return; }
      if (!cand.length) return;
      if (ver && ver !== NONE) { var s = C.suggest(raw, cand, ver.id, tipo); order = s.order; fic = ver.tipos.length > 1 && !tipo ? -1 : s.auto; }
      else fic = (!vers.length || ver === NONE) && cand.length === 1 && !cand[0].aviso ? 0 : -1;
    }
    function pick(x) { ver = x; tipo = x !== NONE && x.tipos.length === 1 ? x.tipos[0] : ''; propose(); }

    $('card').innerHTML = '<p class="muted" id="cCode"></p><h2 id="cName"></h2><div id="cPair" class="pair"></div><p id="cHint" role="status"></p><div id="cGrid" class="grid"></div><button id="cAll" class="hidden"></button>' +
      '<div id="cKind"></div><div id="cFicha"></div><div id="cPrice"></div>' +
      '<div class="foot"><div class="stepper"><button id="less" aria-label="Menos">−</button><input id="qty" type="number" min="1" inputmode="numeric" value="1" aria-label="Cantidad"><button id="more" aria-label="Más">+</button></div><div class="actions"><button id="no">Descartar</button><button id="ok" class="primary">Agregar</button></div></div>';
    $('cCode').textContent = c.code + (c.game ? ' · ' + C.GAMES[c.game] : '') + (secs ? ' · leída en ' + sec(secs) : '');
    var mine = pic ? pic.toDataURL('image/jpeg', .85) : '';

    function hint(t, warn) { $('cHint').textContent = t || ''; $('cHint').className = warn ? 'new' : 'muted'; }
    function drawGrid() {
      var list = all ? vers : vers.slice(0, FIRST);
      if (ver && ver !== NONE && list.indexOf(ver) < 0) list = list.concat(ver);
      $('cGrid').innerHTML = !vers.length ? '' : list.map(function (x) {
        return '<button class="ver" data-id="' + x.id + '"><div class="im">' + img(x.id, '200w', '') + '</div>' + (x.sigla[0] ? '<i class="rar" title="' + esc(x.sigla[1] || x.sigla[0]) + '">' + esc(x.sigla[0]) + '</i>' : '') + '<span>' + esc(x.nombre) + '</span>' + (x.sigla[1] ? '<span class="rn">' + esc(x.sigla[1]) + '</span>' : '') + '<span class="muted">' + esc(x.set) + '</span><b>' + range(x) + '</b></button>';
      }).join('') + '<button class="ver" data-id="' + NONE + '"><div class="im">Ninguna de estas</div><span>Guardar sin precio</span></button>';
      noImage($('cGrid'));
      $('cAll').classList.toggle('hidden', all || vers.length <= FIRST); $('cAll').textContent = 'Ver las ' + vers.length + ' versiones';
      mark();
    }
    function mark() { $('cGrid').querySelectorAll('.ver').forEach(function (b) { var on = !!ver && b.dataset.id === String(ver === NONE ? NONE : ver.id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
    function draw() {
      var v = ver && ver !== NONE ? ver : null, it = fic >= 0 ? cand[fic].it : null, p = price(), val = p ? clp(p.usd) : null, pot = C.potential(val, S.cfg);
      $('cName').textContent = v ? v.nombre : it ? it.nombre : ver === NONE ? c.code : vers.length ? 'Elige la versión' : cand.length ? 'Elige la ficha' : 'Carta sin ficha en Bsale';
      $('cPair').innerHTML = (mine ? '<figure><figcaption>Tu carta</figcaption><button class="pic" data-zoom="mine" aria-label="Ampliar tu foto"><img alt="Foto de tu carta" src="' + mine + '"></button></figure>' : '') +
        (vers.length ? '<figure><figcaption>Versión elegida</figcaption>' + (v ? '<button class="pic" data-zoom="' + v.id + '" aria-label="Ampliar la versión elegida">' + img(v.id, '400w', v.nombre) + '</button>' : '<div class="pic">' + (ver === NONE ? 'Ninguna' : 'Toca una imagen') + '</div>') + '</figure>' : '');
      noImage($('cPair'));
      $('cKind').innerHTML = v && v.tipos.length > 1 ? '<p class="muted">¿Cómo es la tuya? Mira el brillo, por la imagen no se distingue.</p><div class="kinds">' + v.tipos.map(function (t) { return '<button data-t="' + esc(t) + '" aria-pressed="' + (t === tipo) + '"' + (t === tipo ? ' class="on"' : '') + '>' + esc(FIN[t] || t) + '<small>' + money(v.precios[t]) + '</small>' + '</button>'; }).join('') + '</div>' : '';
      var x = fic >= 0 ? cand[fic] : null;
      $('cFicha').innerHTML = forced ? '<p class="muted">Ficha de Bsale: ' + esc(forced.nombre) + '</p>' : cand.length ? '<label>Ficha de Bsale<select id="fic"><option value="-1"' + (fic === -1 ? ' selected' : '') + ' disabled>Elige la ficha</option>' + order.map(function (i) { return '<option value="' + i + '"' + (i === fic ? ' selected' : '') + '>' + esc(cand[i].it.nombre) + (cand[i].aviso ? ' (' + NOTE[cand[i].aviso] + ')' : '') + '</option>'; }).join('') + '<option value="-2"' + (fic === -2 ? ' selected' : '') + '>Ninguna: guardar sin ficha</option></select></label>' + (x && x.aviso === 'codigo' ? '<p class="new">En Bsale tiene el código ' + esc(x.it.code) + '; quedará anotado para corregirla.</p>' : '') : '';
      if (!forced && cand.length && fic === -1 && v && (v.tipos.length < 2 || tipo)) $('cFicha').innerHTML += '<p class="new">Ninguna ficha calza con seguridad con esta versión. Elige una o guárdala sin ficha.</p>';
      if (!it && (!cand.length || fic === -2)) $('cFicha').innerHTML += '<p class="new">No está en Bsale. Se guarda en la lista de fichas por crear.</p><label>Nota<input id="nota" value="' + esc(c.nota || '') + '" placeholder="Ej: español, dañada"></label>';
      $('cPrice').innerHTML = p ? '<div class="price"><span>' + esc(v.sigla.filter(Boolean).join(' · ') || 'Rareza sin dato') + '<br><span class="tag ' + (pot[7] === 'p' ? 'u' : pot === 'Revisar' ? 'r' : 'l') + '">' + pot + '</span></span><b>' + (val == null ? 'Sin precio' : '$' + fmt(val)) + '</b></div><p class="muted">' + 'TCGplayer, EE. UU.' + (p.usd == null ? '' : ': US$' + p.usd.toFixed(2)) + '</p>' : !vers.length ? '<p class="muted">Sin imágenes, precio ni rareza para este código.</p>' : '';
      if ($('fic')) $('fic').onchange = function () { keep(); fic = +this.value; draw(); };
      $('ok').disabled = !ready();
      $('ok').textContent = ready() ? 'Agregar' : vers.length && !ver ? 'Elige la versión' : v && v.tipos.length > 1 && !tipo ? 'Elige la terminación' : 'Elige la ficha';
    }
    function keep() { qty = Math.max(1, parseInt($('qty').value, 10) || 1); if ($('nota')) c.nota = $('nota').value.trim(); }

    $('cGrid').onclick = function (e) {
      var b = e.target.closest('.ver'); if (!b) return;
      keep(); touched = true; pick(b.dataset.id === NONE ? NONE : vers.filter(function (x) { return String(x.id) === b.dataset.id; })[0]); mark(); draw();
    };
    $('cAll').onclick = function () { all = true; drawGrid(); };
    $('cKind').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; keep(); tipo = b.dataset.t; propose(); draw(); };
    $('cPair').onclick = function (e) {
      var b = e.target.closest('[data-zoom]'); if (!b) return;
      $('zoom').innerHTML = b.dataset.zoom === 'mine' ? '<img alt="Foto de tu carta" src="' + mine + '">' : img(b.dataset.zoom, 'in_1000x1000', 'Versión elegida'); $('zoom').classList.remove('hidden');
    };
    $('less').onclick = function () { keep(); qty = Math.max(1, qty - 1); $('qty').value = qty; };
    $('more').onclick = function () { keep(); qty++; $('qty').value = qty; };
    $('no').onclick = close;
    $('ok').onclick = function () {
      keep(); this.disabled = true;
      var v = ver && ver !== NONE ? ver : null, x = fic >= 0 ? cand[fic] : null, it = x && x.it, p = price();
      add({ id: uid(), ts: new Date().toISOString(), code: c.code, game: (it && it.game) || c.game || '', sku: it ? it.sku : '', nombre: it ? it.nombre : (v ? v.nombre : ''), nota: [c.nota, x && x.aviso ? 'Revisar ficha: ' + NOTE[x.aviso] : ''].filter(Boolean).join('. '), cantidad: qty,
        usd: p ? p.usd : null, rareza: v ? v.rareza : '', edicion: v ? v.set : '', tipoPrecio: tipo, version: v ? v.nombre : '', idTcg: v ? v.id : null })
        .then(function () { close(); toast('Agregada: ' + qty + ' × ' + (it ? it.nombre : c.code)); }, function (e) { fail(e); $('ok').disabled = false; });
    };

    if (vers.length === 1) pick(vers[0]); else propose();
    drawGrid(); draw(); $('sheet').classList.remove('hidden'); $('card').scrollTop = 0;
    if (!vers.length) {
      // Si el catálogo todavía se está bajando, la carta se vuelve a mostrar completa al llegar.
      var need = (c.game ? [c.game] : PLAY).filter(function (g) { return PLAY.indexOf(g) >= 0 && !S.cat[g]; });
      if (need.length) { hint('Bajando imágenes, rareza y precios…'); Promise.all(need.map(catalog)).then(function () { if (me !== turn) return; if (entries(c).length) { keep(); show(c, forced, pic, secs); $('qty').value = qty; } else hint(need.every(function (g) { return S.cat[g]; }) ? '' : 'No pude bajar las imágenes. Revisa la conexión.', true); }); }
      return;
    }
    if (!pic) { hint(vers.length > 1 ? 'Toca la versión igual a tu carta.' : ''); return; }
    hint('Comparando con tu carta…');
    Match.rank(pic, vers.map(function (x) { return x.id; })).then(function (r) {
      if (me !== turn) return;
      if (!r) return hint('No pude bajar las imágenes para comparar. Elige por el nombre.', true);
      var pos = {}; r.list.forEach(function (x, i) { pos[x.id] = i; });
      // Si ya tocó una versión, no se mueve nada bajo el dedo.
      if (!touched) { keep(); vers.sort(function (a, b) { return pos[a.id] - pos[b.id]; }); if (vers.length > 1 && r.best) pick(vers[0]); FIRST = Math.max(6, r.group ? r.twins.length + 1 : 0); drawGrid(); draw(); }
      if (!r.same) hint(vers.length > 1 ? 'Ninguna imagen se parece mucho a tu foto. Compara con cuidado y revisa el código.' : 'La imagen no se parece mucho a tu foto. Revisa el código.', true);
      else if (vers.length === 1) hint('');
      else if (r.best) hint('Marqué la más parecida. Confirma que sea igual a la tuya.');
      else if (r.twins.length) hint('Las primeras ' + (r.twins.length + 1) + ' se ven casi iguales. Fíjate en el sello, el texto y el brillo.', true);
      else hint('Hay varias parecidas. Toca la que sea igual a la tuya.', true);
    }).catch(fail);
  }
  function add(e) { return run('events', 'readwrite', function (s) { return s.put(e); }).then(function () { S.events.push(e); render(); }); }

  function search(q) {
    job++; live();
    var c = parse(q)[0];
    if (c && (c.known || c.sure)) return show(c);
    var r = C.searchText(S.items, q, 40);
    if (!r.length) return msg('No encontré "' + q + '" en tus fichas de Bsale.');
    $('card').innerHTML = '<h2>' + r.length + (r.length === 40 ? ' o más' : '') + ' resultados</h2><div class="opts">' + r.map(function (x, i) { return '<button class="opt" data-i="' + i + '">' + esc(x.nombre) + '</button>'; }).join('') + '</div><div class="actions"><button id="no">Cerrar</button></div>';
    $('no').onclick = close;
    $('card').querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { var x = r[+b.dataset.i]; show({ key: x.key || '', code: x.code || x.sku, game: x.game || '' }, x); }; });
    $('sheet').classList.remove('hidden');
  }

  // ---------- Lista ----------
  function view(e) { var v = clp(e.usd); return { v: v, pot: C.potential(v, S.cfg) }; }
  function row(e, btn) {
    var x = view(e);
    return '<li><span class="t">' + esc(e.nombre || e.code) + (e.nota ? ' (' + esc(e.nota) + ')' : '') + '<br><span class="muted">' + esc([e.code, FIN[e.tipoPrecio] || e.tipoPrecio, e.rareza, x.v == null ? 'sin precio' : '$' + fmt(x.v)].filter(Boolean).join(' · ')) + (e.sku ? '' : ' · <span class="new">sin ficha</span>') + '</span></span>' + (btn ? '' : '<span class="tag ' + (x.pot === 'Vender por unidad' ? 'u' : x.pot === 'Revisar' ? 'r' : 'l') + '">' + x.pot + '</span>') + '<span class="qty">' + e.cantidad + '</span>' + (btn || '') + '</li>';
  }
  function render() {
    var t = C.totals(S.events), units = 0, val = 0, nw = 0;
    t.list.forEach(function (e) { units += e.cantidad; val += (clp(e.usd) || 0) * e.cantidad; if (!e.sku) nw += e.cantidad; });
    $('status').textContent = fmt(units) + (units === 1 ? ' carta' : ' cartas');
    $('sums').innerHTML = [['Cartas', fmt(units)], ['Versiones distintas', fmt(t.list.length)], ['Valor de referencia', '$' + fmt(val)], ['Sin ficha en Bsale', fmt(nw)]].map(function (x) { return '<div><b>' + x[1] + '</b>' + x[0] + '</div>'; }).join('');
    var live = S.events.filter(function (e) { return !e.anula && !t.dead[e.id]; }).slice(-15).reverse();
    $('recent').innerHTML = live.map(function (e) { return row(e, '<button data-undo="' + esc(e.id) + '">Anular</button>'); }).join('') || '<li class="muted">Todavía no hay cartas.</li>';
    var f = $('filter').value;
    $('list').innerHTML = t.list.filter(function (e) { return !f || (f === 'nuevas' ? !e.sku : view(e).pot === f); }).sort(function (a, b) { return (b.usd || 0) - (a.usd || 0); }).slice(0, 500).map(function (e) { return row(e); }).join('') || '<li class="muted">No hay cartas en esta vista.</li>';
  }
  function stamp() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace(/[:T]/g, '-'); }
  function save(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3e4); }
  function workbook() {
    var t = C.totals(S.events), wb = XLSX.utils.book_new();
    function line(e) { var x = view(e); return { 'SKU': e.sku, 'Carta': e.nombre || '', 'Cantidad': e.cantidad, 'Código': e.code, 'Juego': C.GAMES[e.game] || '', 'Nota': e.nota || '', 'Edición': e.edicion || '', 'Rareza': e.rareza || '', 'Terminación': FIN[e.tipoPrecio] || e.tipoPrecio || '', 'Versión TCGplayer': e.version || '', 'US$ TCGplayer': e.usd == null ? '' : e.usd, 'Referencia CLP': x.v == null ? '' : x.v, 'Total CLP': x.v == null ? '' : x.v * e.cantidad, 'Potencial': x.pot }; }
    function sheet(name, rows, empty) { XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Aviso': empty }]), name); }
    sheet('Con ficha en Bsale', t.list.filter(function (e) { return e.sku; }).map(line), 'No hay cartas con ficha.');
    sheet('Fichas por crear', t.list.filter(function (e) { return !e.sku; }).map(line), 'No hay fichas por crear.');
    sheet('Registro', S.events.filter(function (e) { return !e.anula; }).map(function (e) { return { 'Fecha': new Date(e.ts).toLocaleString('es-CL'), 'Código': e.code, 'SKU': e.sku, 'Carta': e.nombre, 'Nota': e.nota || '', 'Cantidad': e.cantidad, 'Anulada': t.dead[e.id] ? 'Sí' : '' }; }), 'Sin registros.');
    return wb;
  }

  // ---------- Inicio ----------
  function tab(n) { ['scan', 'list', 'setup'].forEach(function (x) { $('tab-' + x).classList.toggle('hidden', x !== n); }); document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === n); }); if (n !== 'scan' && stream) stop(); render(); }
  function chips() { $('games').innerHTML = [''].concat(PLAY).map(function (g) { return '<button data-g="' + g + '" aria-pressed="' + (g === S.cfg.game) + '" class="' + (g === S.cfg.game ? 'on' : '') + '">' + (g ? C.GAMES[g] : 'Todos') + '</button>'; }).join(''); }
  function file(id, fn) { $(id).onchange = function () { var fs = [].slice.call(this.files), el = this; if (!fs.length) return; Promise.resolve(fn(fs)).catch(fail).then(function () { el.value = ''; }); }; }

  document.querySelector('nav').onclick = function (e) { if (e.target.dataset.tab) tab(e.target.dataset.tab); };
  $('games').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.cfg.game = b.dataset.g; saveCfg(); chips(); catalogs(); };
  $('btnStart').onclick = start; $('btnStop').onclick = stop;
  $('btnMode').onclick = function () { S.cfg.close = !S.cfg.close; saveCfg(); job++; layout(); live(); };
  // El botón toma la foto, cancela la lectura en curso o vuelve a intentar.
  $('btnShot').onclick = function () { if ($('scan').classList.contains('hidden')) shoot(); else { job++; live(); } };
  $('video').onclick = function () { if ($('scan').classList.contains('hidden')) shoot(); };
  $('scanWrite').onclick = function () { live(); $('q').focus(); };
  var torch = false; $('btnTorch').onclick = function () { torch = !torch; stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: torch }] }).catch(fail); };
  $('manual').onsubmit = function (e) { e.preventDefault(); var q = $('q').value.trim(); if (q) search(q); };
  $('recent').onclick = function (e) { var id = e.target.dataset.undo; if (!id) return; add({ id: uid(), ts: new Date().toISOString(), anula: id }).then(function () { toast('Anulada'); }, fail); };
  $('filter').onchange = render;
  $('sheet').onclick = function (e) { if (e.target === this) close(); };
  $('btnExcel').onclick = function () { XLSX.writeFile(workbook(), 'cartas-' + stamp() + '.xlsx'); };
  $('btnExport').onclick = function () { save(new Blob([JSON.stringify({ tipo: 'gd-cartas', eventos: S.events })], { type: 'application/json' }), 'cartas-respaldo-' + stamp() + '.json'); };
  $('btnWipe').onclick = function () {
    $('card').innerHTML = '<h2>¿Borrar la lista?</h2><p>Se borran las cartas registradas en este equipo. Exporta antes un respaldo si las necesitas.</p><div class="actions"><button id="no">Volver</button><button id="yes" class="primary">Borrar lista</button></div>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close;
    $('yes').onclick = function () { run('events', 'readwrite', function (s) { return s.clear(); }).then(function () { S.events = []; render(); close(); toast('Lista borrada'); }, fail); };
  };
  file('photo', function (f) { return photo(f[0]); });
  file('fTemplate', async function (f) { var wb = XLSX.read(await f[0].arrayBuffer(), { raw: true }), items = C.parseTemplate(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true })); await put('items', items); setTemplate(items); toast('Plantilla cargada'); });
  file('fImport', async function (fs) { var have = {}, n = 0; S.events.forEach(function (e) { have[e.id] = 1; }); for (var f of fs) { var j = JSON.parse(await f.text()); if (j.tipo !== 'gd-cartas') throw new Error(f.name + ' no es un respaldo de esta app'); for (var e of j.eventos) if (e && e.id && !have[e.id]) { have[e.id] = 1; await run('events', 'readwrite', function (s) { return s.put(e); }); S.events.push(e); n++; } } render(); toast(n + ' registros nuevos'); });
  [['cUsd', 'usd'], ['cUnit', 'unidad'], ['cLot', 'lote']].forEach(function (x) { $(x[0]).onchange = function () { var v = parseFloat(this.value); if (v >= 0 && (x[1] !== 'usd' || v > 0)) { S.cfg[x[1]] = v; saveCfg(); render(); } this.value = S.cfg[x[1]]; }; });
  window.addEventListener('resize', layout);

  open().then(async function () {
    Object.assign(S.cfg, await get('cfg') || {});
    S.events = (await run('events', 'readonly', function (s) { return s.getAll(); })).sort(function (a, b) { return a.ts < b.ts ? -1 : 1; });
    setTemplate((await get('items')) || []);
    // Los precios cargados a mano en versiones anteriores ya no se usan.
    PLAY.forEach(function (g) { run('kv', 'readwrite', function (o) { return o.delete('precios:' + g); }).catch(function () {}); });
    pricesInfo(); chips(); layout(); render(); catalogs();
    $('cUsd').value = S.cfg.usd; $('cUnit').value = S.cfg.unidad; $('cLot').value = S.cfg.lote; speedInfo();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }).catch(fail);
  $('zoom').onclick = function () { this.classList.add('hidden'); this.innerHTML = ''; };
  // Deja el lector listo antes de la primera carta.
  setTimeout(function () { Reader.init().catch(function () {}); }, 800);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Al llegar una versión nueva, la página se recarga sola si no se está usando la cámara ni hay una carta abierta.
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && !stream && $('sheet').classList.contains('hidden')) location.reload(); had = true; });
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  window.GD = { S: S, parse: parse, photo: photo, workbook: workbook, show: show };
})();
