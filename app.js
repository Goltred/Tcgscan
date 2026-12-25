(function () {
  'use strict';
  var VERSION = '0.6.0', C = Cards, PAGE = 30;
  var S = { items: [], index: C.buildIndex([]), cat: {}, rows: {}, events: [], cfg: null };
  var BASE = { usd: 1000, unidad: 2000, lote: 500, game: '', idioma: 'Inglés', caja: '', excel: null }; S.cfg = Object.assign({}, BASE);
  var FIN = { 'Holofoil': 'Holo', 'Reverse Holofoil': 'Reverse', '1st Edition': '1ª edición', '1st Edition Holofoil': '1ª edición holo', 'Unlimited': 'Ilimitada', 'Unlimited Holofoil': 'Ilimitada holo', 'Limited': 'Limitada' };
  var NOTE = { codigo: 'mismo nombre, pero otro código en Bsale', otro: 'mismo código, pero otro nombre' };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function fmt(n) { return Math.round(n || 0).toLocaleString('es-CL'); }
  function clp(usd) { return usd == null ? null : Math.round(usd * S.cfg.usd / 10) * 10; }
  function money(usd) { var v = clp(usd); return v == null ? 'Sin precio' : '$' + fmt(v); }
  function uid() { return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function img(id, size, alt) { return '<img loading="lazy" alt="' + esc(alt || '') + '" src="https://tcgplayer-cdn.tcgplayer.com/product/' + id + '_' + size + '.jpg">'; }

  // ---------- Datos en el equipo ----------
  var db;
  function open() { return new Promise(function (ok, no) { var r = indexedDB.open('gd-cartas', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); r.result.createObjectStore('events', { keyPath: 'id' }); }; r.onsuccess = function () { db = r.result; ok(); }; r.onerror = function () { no(r.error); }; }); }
  function run(store, mode, fn) { return new Promise(function (ok, no) { var t = db.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = function () { ok(q && q.result); }; t.onerror = t.onabort = function () { no(t.error || new Error('No se pudo guardar')); }; }); }
  function get(k) { return run('kv', 'readonly', function (s) { return s.get(k); }); }
  function put(k, v) { return run('kv', 'readwrite', function (s) { return s.put(v, k); }); }
  function saveCfg() { return put('cfg', S.cfg).catch(fail); }
  // Varios registros se guardan juntos: o quedan todos o ninguno.
  function add(list) { return run('events', 'readwrite', function (s) { list.forEach(function (e) { s.put(e); }); }).then(function () { S.events = S.events.concat(list); render(); marks(); }); }
  function undo(ids) { return ids.map(function (id) { return { id: uid(), ts: new Date().toISOString(), anula: id }; }); }

  function toast(t) { var e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on'); }, 2200); }
  function fail(e) { console.error(e); toast('Error: ' + (e && e.message || e)); }

  function setTemplate(items) {
    S.items = items; S.index = C.buildIndex(items); S.sku = {}; items.forEach(function (i) { S.sku[i.sku] = i; });
    var by = {}; items.forEach(function (i) { if (i.key) { var g = i.game || 'otro'; by[g] = (by[g] || 0) + 1; } });
    $('tplInfo').textContent = items.length ? fmt(items.length) + ' fichas, ' + fmt(S.index.count) + ' son cartas con código: ' + Object.keys(by).map(function (g) { return (g === 'otro' ? 'promos P-' : C.GAMES[g]) + ' ' + fmt(by[g]); }).join(', ') + '.' : 'Sin plantilla cargada.';
    $('needTemplate').classList.toggle('hidden', !!items.length);
  }

  // Catálogo de cada juego (nombre, edición, rareza, imagen y precio): viene con la app y se baja la primera vez que se usa.
  var PLAY = Object.keys(C.GAMES).filter(function (g) { return g !== 'otro'; }), wait = {}, lost = {};
  function breath() { return new Promise(function (r) { setTimeout(r, 0); }); }
  function catalog(g) {
    if (!wait[g]) wait[g] = fetch('datos/' + g + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { return C.buildRows(j, breath).then(function (rows) { S.cat[g] = j; S.rows[g] = rows; delete lost[g]; pricesInfo(); }); })
      .catch(function (e) { console.error(g, e); lost[g] = true; delete wait[g]; });
    return wait[g];
  }
  function scope() { return S.cfg.game ? [S.cfg.game] : PLAY; }
  // Baja los juegos de a uno y va completando los resultados.
  function catalogs() { return scope().reduce(function (p, g) { return p.then(function () { if (S.rows[g] || scope().indexOf(g) < 0) return; return catalog(g).then(function () { find(true); }); }); }, Promise.resolve()); }
  function pricesInfo() {
    var k = PLAY.filter(function (g) { return S.cat[g]; });
    $('prInfo').textContent = k.length ? 'Precios del ' + k.map(function (g) { return S.cat[g].fecha.split('-').reverse().join('-') + ' (' + C.GAMES[g] + ')'; }).join(', ') + '.' : 'Se bajan al elegir un juego. La primera vez necesita internet.';
  }
  function prices(e) { var t = {}; if (e[3]) e[3].split('|').forEach(function (x) { x = x.split('='); t[x[0]] = x[1] ? +x[1] : null; }); return t; }
  function entries(c) {
    var out = [];
    PLAY.forEach(function (g) { var k = S.cat[g]; if (k && (!c.game || c.game === g)) (k.cartas[c.key] || []).forEach(function (e) { out.push([e[0], k.ediciones[e[1]], e[2], prices(e), e[4], g]); }); });
    return out;
  }

  // ---------- Buscar ----------
  var found = [], shown = [], page = 1, last = '', timer = 0;
  function msg(t) { $('msg').textContent = t || ''; }
  /* keep: vuelve a buscar lo mismo (llegó otro juego) sin perder filtros ni página. */
  function find(keep) {
    var q = $('q').value.trim(), ok = q.length >= 2;
    $('recentBox').classList.toggle('hidden', ok);
    if (!ok) { found = []; last = ''; $('filters').classList.add('hidden'); draw(); return msg(q ? 'Escribe al menos 2 letras.' : loading() || ''); }
    var r = C.search(scope().map(function (g) { return S.rows[g]; }).filter(Boolean), q, S.index);
    found = r.rows; last = r.fix;
    if (!keep) { page = 1; $('fRare').value = $('fSet').value = ''; }
    filters(); draw();
  }
  function loading() {
    var n = scope().filter(function (g) { return !S.rows[g] && !lost[g]; }), bad = scope().filter(function (g) { return lost[g]; });
    return n.length ? 'Cargando ' + C.GAMES[n[0]] + (n.length > 1 ? ' y ' + (n.length - 1) + ' juegos más' : '') + '…' : bad.length ? 'No pude cargar ' + bad.map(function (g) { return C.GAMES[g]; }).join(', ') + '. Revisa la conexión y vuelve a tocar el juego.' : '';
  }
  function rare(r) { return C.rarity(r.game, r.e[2]); }
  function rareName(r) { var x = rare(r); return x[1] || x[0]; }
  function options(id, first, count) {
    var v = $(id).value, k = Object.keys(count).sort(function (a, b) { return count[b] - count[a] || (a < b ? -1 : 1); });
    if (v && !count[v]) k.push(v);
    $(id).innerHTML = '<option value="">' + first + '</option>' + k.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + ' (' + (count[x] || 0) + ')</option>'; }).join('');
    $(id).value = v;
  }
  function pass(r, skip) { return (skip === 'r' || !$('fRare').value || rareName(r) === $('fRare').value) && (skip === 's' || !$('fSet').value || r.set === $('fSet').value) && (!$('fBsale').checked || r.fic); }
  function filters() {
    var a = {}, b = {};
    found.forEach(function (r) { if (pass(r, 'r')) { var n = rareName(r); if (n) a[n] = (a[n] || 0) + 1; } if (pass(r, 's')) b[r.set] = (b[r.set] || 0) + 1; });
    options('fRare', 'Toda rareza', a); options('fSet', 'Toda edición', b);
    $('filters').classList.toggle('hidden', !found.length);
  }
  function range(e) {
    var t = prices(e), p = Object.keys(t).map(function (k) { return t[k]; }).filter(function (n) { return n != null; }), lo = Math.min.apply(null, p), hi = Math.max.apply(null, p);
    return !p.length ? 'Sin precio' : clp(lo) === clp(hi) ? money(lo) : money(lo) + ' a ' + fmt(clp(hi));
  }
  function draw() {
    shown = found.filter(function (r) { return pass(r); });
    var list = shown.slice(0, page * PAGE), many = !S.cfg.game;
    $('results').innerHTML = list.map(function (r, i) {
      var s = rare(r);
      return '<button class="ver" data-i="' + i + '" data-id="' + r.id + '"><div class="im">' + img(r.id, '200w') + '</div>' + (s[0] ? '<i class="rar">' + esc(s[0]) + '</i>' : '') + '<i class="got hidden"></i><span>' + esc(r.e[0]) + '</span>' + (s[1] ? '<span class="rn">' + esc(s[1]) + '</span>' : '') +
        '<span class="muted">' + esc((many ? C.GAMES[r.game] + ' · ' : '') + r.set) + '</span><b>' + range(r.e) + '</b>' + (r.fic ? '<span class="fic">En Bsale</span>' : '') + '</button>';
    }).join('');
    $('btnMore').classList.toggle('hidden', shown.length <= list.length); $('btnMore').textContent = 'Ver más (quedan ' + fmt(shown.length - list.length) + ')';
    marks();
    var q = $('q').value.trim(), l = loading();
    if (q.length >= 2) msg((!shown.length ? (l ? '' : found.length ? 'Ninguna carta con esos filtros.' : 'No encontré "' + q + '". Prueba con otra parte del nombre' + (S.cfg.game ? ' o con otro juego.' : '.')) : fmt(shown.length) + (shown.length === 1 ? ' carta' : ' cartas') + (last ? ' para "' + last + '"' : '')) + (l ? (shown.length ? '. ' : '') + l : ''));
  }
  // Cuántas de cada carta están registradas, en cualquier caja.
  function marks() {
    var n = {}; C.totals(S.events).live.forEach(function (e) { if (e.idTcg) n[e.idTcg] = (n[e.idTcg] || 0) + e.cantidad; });
    $('results').querySelectorAll('.ver').forEach(function (b) { var g = b.querySelector('.got'), x = n[b.dataset.id]; g.classList.toggle('hidden', !x); g.textContent = x ? '✓ ' + x : ''; });
  }

  // ---------- Carta elegida ----------
  function close() { $('card').onchange = null; $('sheet').classList.add('hidden'); $('zoom').classList.add('hidden'); }
  /* Terminación, idioma, ficha de Bsale y cantidad de una carta. */
  function show(r) {
    var c = { key: r.key, code: C.printed(r.game, r.key, r.e[5]), game: r.game }, raw = entries(c), v = C.versions(raw).filter(function (x) { return x.id === r.id; })[0];
    var cand = C.candidates(S.index, c, entries), order = [], fic = -1, any = false, qty = 1, idioma = S.cfg.idioma, tipo = v.tipos.length === 1 ? v.tipos[0] : '';
    // fic: índice de la ficha, -1 = falta elegir, -2 = crear ficha nueva.
    function propose() {
      if (!cand.length) { fic = -2; return; }
      var s = C.suggest(raw, cand, v.id, tipo, idioma); order = s.order; any = s.idioma; fic = v.tipos.length > 1 && !tipo ? -1 : any ? s.auto : -2;
    }
    function record() {
      var x = fic >= 0 ? cand[fic] : null, it = x && x.it;
      return { id: uid(), ts: new Date().toISOString(), code: c.code, game: r.game, sku: it ? it.sku : '', nombre: it ? it.nombre : v.nombre, nota: note(x), descartadas: fic === -2 ? cand.map(function (y) { return y.it.sku; }) : [], cantidad: qty, caja: S.cfg.caja, idioma: idioma,
        usd: tipo ? v.precios[tipo] : null, rareza: v.rareza, edicion: v.set, tipoPrecio: tipo, unico: v.tipos.length < 2, version: v.nombre, idTcg: v.id };
    }
    $('card').innerHTML = '<div class="top"><button class="pic" id="big" aria-label="Ampliar imagen">' + img(v.id, '400w', v.nombre) + '</button><div><h2>' + esc(v.nombre) + '</h2><p>' + esc(v.sigla.filter(Boolean).join(' · ') || 'Rareza sin dato') + '</p><p class="muted">' + esc(C.GAMES[r.game]) + '<br>' + esc(v.set) + '<br>' + esc(c.code) + '</p><div id="cPrice"></div></div></div>' +
      '<div id="cKind"></div><p class="lab">Idioma</p><div id="cLang" class="kinds small"></div><div id="cFicha"></div><div id="cWhere">' + where(v.id) + '</div>' +
      '<div class="foot"><div class="stepper"><button id="less" aria-label="Menos">−</button><input id="qty" type="number" min="1" inputmode="numeric" value="1" aria-label="Cantidad"><button id="more" aria-label="Más">+</button></div><div class="actions"><button id="no">Volver</button><button id="ok" class="primary">Agregar</button></div></div>';
    $('big').querySelector('img').onerror = function () { this.parentNode.textContent = 'Sin imagen'; };
    function paint() {
      var need = v.tipos.length > 1 && !tipo, val = tipo ? clp(v.precios[tipo]) : null, pot = C.potential(val, S.cfg), x = fic >= 0 ? cand[fic] : null;
      $('cPrice').innerHTML = need ? '<b>' + range(r.e) + '</b>' : '<b>' + (val == null ? 'Sin precio' : '$' + fmt(val)) + '</b><br><span class="tag ' + cls(pot) + '">' + pot + '</span>' + (tipo && v.precios[tipo] != null ? '<br><span class="muted">US$' + v.precios[tipo].toFixed(2) + ' en TCGplayer</span>' : '');
      $('cKind').innerHTML = v.tipos.length > 1 ? '<p class="lab">Terminación</p><div class="kinds">' + v.tipos.map(function (t) { return '<button data-t="' + esc(t) + '" aria-pressed="' + (t === tipo) + '"' + (t === tipo ? ' class="on"' : '') + '>' + esc(FIN[t] || t) + '<small>' + money(v.precios[t]) + '</small></button>'; }).join('') + '</div>' : '';
      $('cLang').innerHTML = C.LANG.map(function (l) { return '<button data-l="' + l + '" aria-pressed="' + (l === idioma) + '"' + (l === idioma ? ' class="on"' : '') + '>' + l + '</button>'; }).join('');
      var h = '';
      if (cand.length && !need) h = '<label>Ficha de Bsale<select id="fic"><option value="-1"' + (fic === -1 ? ' selected' : '') + ' disabled>Elige la ficha</option>' + order.map(function (i) { return '<option value="' + i + '"' + (i === fic ? ' selected' : '') + '>' + esc(cand[i].it.nombre) + (cand[i].aviso ? ' (' + NOTE[cand[i].aviso] + ')' : '') + '</option>'; }).join('') + '<option value="-2"' + (fic === -2 ? ' selected' : '') + '>Ninguna: crear ficha nueva</option></select></label>';
      if (need) h += '';
      else if (fic === -1) h += '<p class="new">Ninguna ficha calza con seguridad con esta versión. Elige una o crea una nueva.</p>';
      else if (x && x.aviso === 'codigo') h += '<p class="new">En Bsale tiene el código ' + esc(x.it.code) + '; quedará anotado para corregirla.</p>';
      else if (fic === -2) { var n = C.nueva(record()); h += '<p class="new">' + (S.items.length ? (cand.length && !any ? 'No hay ficha en ' + idioma.toLowerCase() + '. ' : 'No está en Bsale. ') : 'Sin plantilla de Bsale cargada. ') + 'Quedará como ficha nueva: ' + esc(n.nombre + ' ' + n.variante) + '</p>'; }
      $('cFicha').innerHTML = h;
      if ($('fic')) $('fic').onchange = function () { fic = +this.value; paint(); };
      $('ok').disabled = need || fic === -1; $('ok').textContent = need ? 'Elige la terminación' : fic === -1 ? 'Elige la ficha' : S.cfg.caja ? 'Agregar a ' + boxName(S.cfg.caja) : 'Agregar';
    }
    function keep() { qty = Math.max(1, parseInt($('qty').value, 10) || 1); }
    $('big').onclick = function () { $('zoom').innerHTML = img(v.id, 'in_1000x1000', v.nombre); $('zoom').classList.remove('hidden'); };
    $('cKind').onclick = function (e) { var b = e.target.closest('button'); if (b) { tipo = b.dataset.t; propose(); paint(); } };
    $('cLang').onclick = function (e) { var b = e.target.closest('button'); if (b) { idioma = S.cfg.idioma = b.dataset.l; saveCfg(); propose(); paint(); } };
    $('less').onclick = function () { keep(); $('qty').value = qty = Math.max(1, qty - 1); };
    $('more').onclick = function () { keep(); $('qty').value = ++qty; };
    $('qty').onfocus = function () { this.select(); };
    $('no').onclick = close;
    $('ok').onclick = function () { keep(); this.disabled = true; var e = record(); add([e]).then(function () { close(); toast('Agregada: ' + qty + ' × ' + e.nombre + (e.caja ? ' en ' + boxName(e.caja) : '')); }, function (x) { fail(x); $('ok').disabled = false; }); };
    propose(); paint(); $('sheet').classList.remove('hidden'); $('card').scrollTop = 0;
  }

  // ---------- Cajas ----------
  var boxes = [], openBox = null, inBox = [], tot = null, picked = {};
  function boxName(id) { var b = boxes.filter(function (x) { return x.id === id; })[0]; return b ? b.nombre : 'Sin caja'; }
  function boxOptions(sel, extra) { return '<option value=""' + (sel ? '' : ' selected') + '>Sin caja</option>' + boxes.map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === sel ? ' selected' : '') + '>' + esc(b.nombre) + (b.terminada ? ' (terminada)' : '') + '</option>'; }).join('') + (extra ? '<option value="+">+ Nueva caja…</option>' : ''); }
  function where(id) {
    var n = {}; tot.live.forEach(function (e) { if (e.idTcg === id) n[e.caja] = (n[e.caja] || 0) + e.cantidad; });
    var k = Object.keys(n); if (!k.length) return '';
    return '<p class="' + (k.some(function (x) { return x !== S.cfg.caja; }) ? 'new' : 'muted') + '">Ya tienes ' + k.map(function (x) { return '<b>' + fmt(n[x]) + '</b> ' + (x ? 'en ' + esc(boxName(x)) : 'sin caja'); }).join(', ') + '.</p>';
  }
  function useBox(id) { S.cfg.caja = id; saveCfg(); paintBox(); }
  function paintBox() { $('box').innerHTML = boxOptions(S.cfg.caja, true); }
  function define(b, change) { return Object.assign({ id: uid(), ts: new Date().toISOString(), defCaja: b.id, nombre: b.nombre, terminada: b.terminada }, change); }
  /* Pide un nombre. b = caja que se renombra, o null para crear una. then recibe el id. */
  function nameBox(b, then) {
    $('card').innerHTML = '<h2>' + (b ? 'Cambiar nombre' : 'Nueva caja') + '</h2><label>Nombre, igual al que tiene escrito la caja<input id="bName" maxlength="40" autocomplete="off" value="' + esc(b ? b.nombre : '') + '"></label><div class="actions"><button id="no">Volver</button><button id="ok" class="primary">' + (b ? 'Guardar' : 'Crear caja') + '</button></div>';
    $('sheet').classList.remove('hidden'); $('bName').focus(); $('no').onclick = close;
    $('bName').onkeydown = function (e) { if (e.key === 'Enter') $('ok').click(); };
    $('ok').onclick = function () {
      var n = $('bName').value.trim().replace(/\s+/g, ' '), k = C.norm(n); if (!k) return toast('Escribe un nombre');
      if (boxes.some(function (x) { return C.norm(x.nombre) === k && !(b && x.id === b.id); })) return toast('Ya existe una caja con ese nombre');
      // El id sale del nombre: si dos equipos crean "Caja 3", al juntar respaldos es la misma caja.
      var id = b ? b.id : boxes.some(function (x) { return x.id === k; }) ? k + ' ' + uid() : k;
      this.disabled = true; add([define({ id: id, nombre: n, terminada: !!(b && b.terminada) })]).then(function () { close(); then(id); }, fail);
    };
  }
  /* Toma n unidades de una fila. to = caja de destino, o null si salen de la tienda. Primero salen las ya cargadas en Bsale. */
  function take(g, n, to) {
    var out = [], now = new Date().toISOString();
    g.partes.slice().sort(function (a, b) { return b.cargada - a.cargada; }).forEach(function (e) {
      var q = Math.min(n, e.cantidad); if (!q) return; n -= q;
      if (to === null) return out.push({ id: uid(), ts: now, saca: e.id, cantidad: q });
      if (q === e.cantidad) return out.push({ id: uid(), ts: now, mueve: e.id, caja: to });
      var x = Object.assign({}, e, { id: uid(), ts: now, cantidad: q, caja: to, origen: e.origen || e.id }); delete x.cargada;
      out.push({ id: uid(), ts: now, saca: e.id, cantidad: q, mov: true }, x);
    });
    return out;
  }
  function cards(n) { return fmt(n) + (n === 1 ? ' carta' : ' cartas'); }
  function count(l) { return l.reduce(function (a, e) { return a + e.cantidad; }, 0); }
  function renderBoxes() {
    var q = C.norm($('bq').value), one = openBox !== null, b = boxes.filter(function (x) { return x.id === openBox; })[0];
    if (openBox && !b) { openBox = null; one = false; }
    $('boxList').classList.toggle('hidden', one || !!q); $('btnBox').classList.toggle('hidden', one || !!q); $('boxHead').classList.toggle('hidden', !one); $('boxCards').classList.toggle('hidden', !one && !q);
    $('bq').placeholder = one ? 'Buscar en ' + boxName(openBox) : 'Buscar en todas las cajas';
    var by = {}; tot.live.forEach(function (e) { var x = by[e.caja] = by[e.caja] || { n: 0, v: 0 }; x.n += e.cantidad; x.v += (clp(e.usd) || 0) * e.cantidad; });
    function line(id, name, done) { var x = by[id] || { n: 0, v: 0 }; return '<li><button class="open" data-box="' + esc(id) + '"><b>' + esc(name) + '</b><span class="muted">' + cards(x.n) + ' · $' + fmt(x.v) + (id && id === S.cfg.caja ? ' · caja actual' : '') + '</span></button>' + (id ? '<span class="tag ' + (done ? 'u' : 'r') + '">' + (done ? 'Terminada' : 'En curso') + '</span>' : '') + '</li>'; }
    $('boxList').innerHTML = (by[''] ? line('', 'Sin caja') : '') + boxes.map(function (x) { return line(x.id, x.nombre, x.terminada); }).join('') || '<li class="muted">Todavía no hay cajas. Crea una para empezar.</li>';
    if (one) {
      var n = (by[openBox] || { n: 0 }).n;
      $('boxHead').innerHTML = '<button data-a="back">← Todas las cajas</button><h2>' + esc(boxName(openBox)) + '</h2><p class="muted">' + cards(n) + (b ? b.terminada ? ' · Terminada' : ' · En curso' : '') + '</p><div class="kinds">' +
        (b ? (openBox === S.cfg.caja ? '' : '<button data-a="use">Ingresar cartas aquí</button>') + '<button data-a="done">' + (b.terminada ? 'Volver a abrir' : 'Marcar terminada') + '</button><button data-a="name">Cambiar nombre</button>' : '') + (n ? '<button data-a="all">Mover todo</button>' : b ? '<button data-a="del">Eliminar caja</button>' : '') + '</div>';
    }
    if (one || q) {
      inBox = C.group(tot.live.filter(function (e) { return !one || e.caja === openBox; }), true).filter(function (e) { var t = ' ' + C.norm([e.nombre, e.version, e.code, e.edicion].join(' ')) + ' '; return q.split(' ').every(function (w) { return t.indexOf(' ' + w) >= 0; }); })
        .sort(function (x, y) { return one && !openBox ? (x.partes[x.partes.length - 1].ts < y.partes[y.partes.length - 1].ts ? 1 : -1) : (x.nombre || '').localeCompare(y.nombre || '', 'es', { numeric: true }); });
      $('boxCards').innerHTML = inBox.slice(0, 300).map(function (e, i) { return row(e, '<button data-mv="' + i + '">Mover o sacar</button>', !one).replace('<li>', '<li><input type="checkbox" data-pick="' + i + '" aria-label="Elegir ' + esc(e.nombre || e.code).replace(/\$/g, '$$$$') + '"' + (e.ids.every(function (k) { return picked[k]; }) ? ' checked' : '') + '>'); }).join('') + (inBox.length > 300 ? '<li class="muted">Hay ' + fmt(inBox.length - 300) + ' más: usa el buscador.</li>' : '') || '<li class="muted">No hay cartas aquí.</li>';
    }
    if (!one && !q) picked = {}; paintPicked();
    var last = tot.retiros.slice(-5).reverse(); $('outBox').classList.toggle('hidden', !last.length || one || !!q);
    $('outs').innerHTML = last.map(function (x) { return '<li><span class="t">' + x.cantidad + ' × ' + esc(x.e.nombre || x.e.code) + '<br><span class="muted">' + new Date(x.ts).toLocaleDateString('es-CL') + ' · ' + esc(boxName(x.e.caja)) + '</span></span><button data-undo="' + esc(x.id) + '">Deshacer</button></li>'; }).join('');
    $('btnBoxes').disabled = !tot.live.length;
  }
  function moveSheet(g, to) {
    var free = g.cantidad - g.cargadas;
    $('card').innerHTML = '<h2>' + esc(g.nombre || g.code) + '</h2><p class="muted">' + esc([boxName(g.caja) + ': ' + cards(g.cantidad), g.edicion, FIN[g.tipoPrecio] || g.tipoPrecio].filter(Boolean).join(' · ')) + '</p><label>Cuántas<input id="qty" type="number" min="1" max="' + g.cantidad + '" inputmode="numeric" value="' + g.cantidad + '"></label><label>Mover a<select id="to">' + boxOptions(to || g.caja, true) + '</select></label><button id="mv" class="primary wide">Mover</button><button id="out" class="danger wide">Sacar: se vendió o ya no está</button><p class="muted">Sacar no descuenta stock en Bsale.' + (free ? ' ' + cards(free) + (free === 1 ? ' todavía no se carga' : ' todavía no se cargan') + ' en Bsale; si las sacas, tampoco irán en el Excel.' : '') + '</p><button id="no" class="wide">Volver</button>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close; $('qty').onfocus = function () { this.select(); }; pickBox(function (id) { moveSheet(g, id); });
    function go(to, t) { var n = parseInt($('qty').value, 10); if (!(n > 0 && n <= g.cantidad)) return toast('Escribe una cantidad entre 1 y ' + g.cantidad); add(take(g, n, to)).then(function () { close(); toast(t + n); }, fail); }
    $('mv').onclick = function () { var to = $('to').value; if (to === g.caja) return toast('Elige otra caja'); go(to, 'Movidas a ' + boxName(to) + ': '); };
    $('out').onclick = function () { go(null, 'Sacadas: '); };
  }
  /* Mueve completas las cartas de l (registros vigentes). */
  function moveMany(l, to) {
    $('card').innerHTML = '<h2>Mover ' + cards(count(l)) + '</h2><label>A la caja<select id="to">' + boxOptions(to || '', true) + '</select></label><div class="actions"><button id="no">Volver</button><button id="ok" class="primary">Mover</button></div>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close; pickBox(function (id) { moveMany(l, id); });
    $('ok').onclick = function () {
      var to = $('to').value, m = l.filter(function (e) { return e.caja !== to; }); if (!m.length) return toast('Elige otra caja');
      add(m.map(function (e) { return { id: uid(), ts: new Date().toISOString(), mueve: e.id, caja: to }; })).then(function () { picked = {}; renderBoxes(); close(); toast('Movidas a ' + boxName(to) + ': ' + cards(count(m))); }, fail);
    };
  }
  /* En el selector de destino, "Nueva caja" la crea y vuelve a la misma pantalla con ella elegida. */
  function pickBox(back) { $('to').onchange = function () { if (this.value === '+') nameBox(null, back); }; }
  function paintPicked() {
    var l = pickedCards(); $('btnMove').classList.toggle('hidden', !l.length); $('btnMove').textContent = 'Mover ' + cards(count(l)) + (l.length === 1 ? ' elegida' : ' elegidas');
  }
  function pickedCards() { return tot.live.filter(function (e) { return picked[e.id]; }); }

  // ---------- Fichas de cartas ya agregadas ----------
  function note(x) { return x && x.aviso ? 'Revisar ficha: ' + NOTE[x.aviso] : ''; }
  /* Fichas posibles para una carta de la lista. auto: índice de la que calza con seguridad, o -1. Las que ya se descartaron a mano no se proponen de nuevo. */
  function fichas(e) {
    var rows = (S.rows[e.game] || []).filter(function (r) { return e.idTcg ? r.id === e.idTcg : C.printed(r.game, r.key, r.e[5]) === e.code; }), out = { cand: [], order: [], auto: -1, nuevas: 0 };
    var no = {}, n = C.nueva(e), full = C.norm(n.nombre + ' ' + n.variante), set = C.norm(n.nombre + ' [' + e.edicion + '] ' + n.variante);
    (e.descartadas || []).forEach(function (k) { no[k] = 1; });
    if (rows.length) {
      var c = { key: rows[0].key, code: e.code, game: e.game }, raw = entries(c); out.cand = C.candidates(S.index, c, entries);
      if (out.cand.length) out.order = C.suggest(raw, out.cand, e.idTcg, e.tipoPrecio, e.idioma).order;
      var free = out.cand.filter(function (x) { return !no[x.it.sku]; });
      if (free.length) { var s = C.suggest(raw, free, e.idTcg, e.tipoPrecio, e.idioma); if (s.idioma && free.some(function (x) { return x.aviso !== 'otro'; })) out.nuevas = free.length; if (e.idTcg && s.auto >= 0) out.auto = out.cand.indexOf(free[s.auto]); }
    }
    // Una ficha creada con el nombre que propuso el Excel es la correcta, aunque tenga otro SKU.
    var same = [set, full].map(function (t) { return S.items.filter(function (i) { return !no[i.sku] && (i.fold2 = i.fold2 || C.norm(i.nombre)) === t; }); }).filter(function (l) { return l.length; })[0];
    if (same && same.length === 1) {
      var at = out.cand.map(function (x) { return x.it.sku; }).indexOf(same[0].sku);
      if (at < 0) { at = out.cand.push({ it: same[0], aviso: '' }) - 1; out.order.unshift(at); }
      if (!out.cand[at].aviso) out.auto = at;
    }
    return out;
  }
  /* Cambia la ficha de una carta de la lista. x = ficha elegida, o null para dejarla sin ficha. */
  function assign(e, x, cand) {
    return e.ids.map(function (id) { return { id: uid(), ts: new Date().toISOString(), ficha: id, sku: x ? x.it.sku : '', nombre: x ? x.it.nombre : e.version || e.nombre, nota: note(x), descartadas: x ? [] : cand.map(function (y) { return y.it.sku; }) }; });
  }
  function fichaSelect(f, sku, i) {
    return '<select data-f="' + i + '" aria-label="Ficha de Bsale"><option value="-2"' + (sku ? '' : ' selected') + '>Sin ficha</option>' + f.order.map(function (n) { var x = f.cand[n]; return '<option value="' + n + '"' + (x.it.sku === sku ? ' selected' : '') + '>' + esc(x.it.nombre) + (x.aviso ? ' (' + NOTE[x.aviso] + ')' : '') + '</option>'; }).join('') + '</select>';
  }
  /* Busca en la plantilla cargada las cartas de la lista que no tenían ficha, y muestra lo que encontró. prev = las que no tenían antes de cargarla. */
  async function relink(prev) {
    var all = prev || pending(), games = {}, done = [], many = [], none = 0, ev = [];
    if (!all.length || !S.items.length) return false;
    all.forEach(function (e) { if (C.GAMES[e.game]) games[e.game] = 1; });
    toast('Buscando fichas para ' + fmt(all.length) + (all.length === 1 ? ' carta…' : ' cartas…'));
    for (var g in games) if (!S.rows[g] && PLAY.indexOf(g) >= 0) await catalog(g);
    all.forEach(function (e) {
      var k = skuOf(e), f = fichas(e);
      if (k) return done.push({ e: e, f: f, sku: k });
      if (f.auto >= 0) { ev = ev.concat(assign(e, f.cand[f.auto], f.cand)); return done.push({ e: e, f: f, sku: f.cand[f.auto].it.sku }); }
      if (f.nuevas) many.push({ e: e, f: f, sku: '' }); else none++;
    });
    if (ev.length) await add(ev); else render();
    var list = many.concat(done), bad = Object.keys(games).filter(function (g) { return lost[g]; });
    function rows(l, from) { return '<ul class="items link">' + l.map(function (x, i) { return '<li>' + (x.e.idTcg ? img(x.e.idTcg, '200w') : '') + '<span class="t">' + x.e.cantidad + ' × ' + esc(x.e.version || x.e.nombre) + '<br><span class="muted">' + esc([x.e.code, FIN[x.e.tipoPrecio] || x.e.tipoPrecio, x.e.idioma].filter(Boolean).join(' · ')) + '</span>' + (x.f.cand.some(function (y) { return y.it.sku === x.sku; }) || !x.sku ? fichaSelect(x.f, x.sku, from + i) : '<br>' + esc(S.sku[x.sku].nombre)) + '</span></li>'; }).join('') + '</ul>'; }
    $('card').innerHTML = '<h2>Cartas que no tenían ficha</h2><p>' + (done.length ? '<b>' + fmt(done.length) + '</b> ya ' + (done.length === 1 ? 'tiene' : 'tienen') + ' ficha en Bsale. ' : '') + (many.length ? '<b>' + fmt(many.length) + '</b> por elegir entre fichas posibles. ' : '') + (none ? '<b>' + fmt(none) + '</b> ' + (none === 1 ? 'sigue' : 'siguen') + ' sin ficha.' : '') + '</p>' +
      (bad.length ? '<p class="new">No pude cargar ' + bad.map(function (g) { return C.GAMES[g]; }).join(', ') + '. Revisa la conexión y busca de nuevo desde Lista.</p>' : '') +
      (many.length ? '<p class="lab">Elige la ficha</p>' + rows(many, 0) : '') + (done.length ? '<p class="lab">Encontradas: revisa que calcen</p>' + rows(done, many.length) : '') + '<div class="foot"><div class="actions one"><button id="ok" class="primary">Listo</button></div></div>';
    $('card').onchange = function (ev) {
      var i = ev.target.dataset.f, x = list[+i], v = +ev.target.value; if (i == null) return;
      add(assign(x.e, v < 0 ? null : x.f.cand[v], x.f.cand)).then(function () { toast(v < 0 ? 'Queda sin ficha' : 'Ficha guardada'); }, fail);
    };
    $('ok').onclick = close; $('sheet').classList.remove('hidden'); $('card').scrollTop = 0;
    return true;
  }
  function pending() { return C.totals(S.events).list.filter(function (e) { return !skuOf(e); }); }

  // ---------- Lista ----------
  function cls(pot) { return pot === 'Vender por unidad' ? 'u' : pot === 'Revisar' ? 'r' : 'l'; }
  function view(e) { var v = clp(e.usd); return { v: v, pot: C.potential(v, S.cfg) }; }
  // Una ficha creada desde el Excel se reconoce por su SKU al volver a cargar la plantilla.
  function skuOf(e) { if (e.sku) return e.sku; var n = C.nueva(e).sku; return n && S.sku && S.sku[n] ? n : ''; }
  function row(e, btn, box) {
    var x = view(e);
    return '<li>' + (e.idTcg ? img(e.idTcg, '200w') : '') + '<span class="t">' + esc(e.nombre || e.code) + '<br><span class="muted">' + esc([e.nombre && e.nombre.indexOf(e.code) >= 0 ? '' : e.code, FIN[e.tipoPrecio] || e.tipoPrecio, e.sku ? '' : e.idioma, box && (tot.cajas.length || e.caja) ? boxName(e.caja) : '', x.v == null ? 'sin precio' : '$' + fmt(x.v)].filter(Boolean).join(' · ')) + (skuOf(e) ? '' : ' · <span class="new">sin ficha</span>') + '</span></span><span class="qty">' + e.cantidad + '</span>' + btn + '</li>';
  }
  var groups = [];
  function when(ts) { return new Date(ts).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); }
  /* Cargas a Bsale ya marcadas, de la más reciente a la más antigua. */
  function loads() { var dead = {}; S.events.forEach(function (e) { if (e.anula) dead[e.anula] = 1; }); return S.events.filter(function (e) { return e.cargadas && !dead[e.id]; }).map(function (e) { return { id: e.id, ts: e.ts, n: e.n }; }).sort(function (a, b) { return a.ts < b.ts ? 1 : -1; }); }
  function render() {
    var t = tot = C.totals(S.events, true), units = 0, val = 0, nw = 0, kinds = C.group(t.live.filter(function (e) { return !e.cargada; })).length; boxes = t.cajas;
    if (S.cfg.caja && !boxes.some(function (b) { return b.id === S.cfg.caja; })) S.cfg.caja = '';
    paintBox(); renderBoxes();
    t.list.forEach(function (e) { units += e.cantidad; val += (clp(e.usd) || 0) * e.cantidad; if (!skuOf(e)) nw += e.cantidad; });
    $('status').textContent = fmt(units) + ' por cargar';
    $('sums').innerHTML = [['Cartas por cargar', fmt(units)], ['Versiones distintas', fmt(kinds)], ['Valor de referencia', '$' + fmt(val)], ['Sin ficha en Bsale', fmt(nw)]].map(function (x) { return '<div><b>' + x[1] + '</b>' + x[0] + '</div>'; }).join('');
    var live = t.live.filter(function (e) { return !e.cargada; }).slice(-15).reverse(), sent = loads()[0];
    $('recent').innerHTML = live.map(function (e) { return row(e, '<button data-undo="' + esc(e.id) + '">Anular</button>', true); }).join('') || '<li class="muted">Todavía no hay cartas.</li>';
    var f = $('filter').value, st = stock();
    groups = t.list.filter(function (e) { return !f || (f === 'nuevas' ? !skuOf(e) : view(e).pot === f); }).sort(function (a, b) { return (b.usd || 0) - (a.usd || 0); });
    $('list').innerHTML = groups.slice(0, 500).map(function (e, i) { return row(e, '<button data-edit="' + i + '">Editar</button>', true); }).join('') || '<li class="muted">No hay cartas en esta vista.</li>';
    $('bsaleInfo').innerHTML = '<p>' + (units ? '<b>' + fmt(sum(st.con)) + '</b> cartas listas para cargar, en ' + fmt(st.con.length) + ' SKU.' + (nw ? ' <span class="new"><b>' + fmt(nw) + '</b> sin ficha: van en una hoja aparte para crearlas.</span>' : '') : 'Agrega cartas para armar el Excel.') + '</p>';
    $('btnLink').classList.toggle('hidden', !nw || !S.items.length); $('btnExcel').disabled = $('btnWipe').disabled = !units; $('btnCopy').disabled = !st.con.length;
    $('loads').innerHTML = sent ? '<p class="muted">Última carga marcada: ' + when(sent.ts) + ', ' + cards(sent.n) + '. <button data-undo="' + esc(sent.id) + '">Deshacer</button></p>' : '';
  }
  function edit(e) {
    var f = fichas(e), had = f.cand.map(function (x) { return x.it.sku; }).indexOf(e.sku), now = had < 0 ? -2 : had;
    $('card').innerHTML = '<h2>' + esc(e.nombre || e.code) + '</h2><p class="muted">' + esc([e.version, e.edicion, FIN[e.tipoPrecio] || e.tipoPrecio, boxes.length ? boxName(e.caja) : ''].filter(Boolean).join(' · ')) + '</p><label>Cantidad<input id="qty" type="number" min="1" inputmode="numeric" value="' + e.cantidad + '"></label>' + (f.cand.length && (!e.sku || had >= 0) ? '<label>Ficha de Bsale' + fichaSelect(f, e.sku, 0) + '</label>' : '') + '<div class="actions"><button id="no">Volver</button><button id="del" class="danger">Quitar</button><button id="ok" class="primary">Guardar</button></div>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close;
    function done(list, t) { add(list).then(function () { close(); toast(t); }, fail); }
    $('del').onclick = function () { done(undo(e.ids), 'Quitada'); };
    $('ok').onclick = function () {
      var n = parseInt($('qty').value, 10); if (!(n > 0)) return toast('Escribe una cantidad mayor que 0');
      var sel = $('card').querySelector('[data-f]'), v = sel ? +sel.value : now, x = Object.assign({}, e, { id: uid(), ts: new Date().toISOString(), cantidad: n }), list = []; ['ids', 'partes', 'cargadas', 'cargada', 'origen'].forEach(function (k) { delete x[k]; });
      if (n !== e.cantidad) list = undo(e.ids).concat(x);
      if (v !== now) list = list.concat(assign(n !== e.cantidad ? Object.assign({}, e, { ids: [x.id] }) : e, v < 0 ? null : f.cand[v], f.cand));
      if (list.length) done(list, exported(e) ? 'Guardado. Descarga el Excel de nuevo antes de cargarlo' : 'Guardado'); else close();
    };
  }

  // ---------- Excel para Bsale ----------
  /* Recuerda qué cartas iban en el último Excel, para marcar después solo esas como cargadas. */
  function remember(all) {
    var p = tot.live.filter(function (e) { return !e.cargada; }); S.cfg.excel = { ts: new Date().toISOString(), con: [], nuevas: [] };
    p.forEach(function (e) { if (skuOf(e)) S.cfg.excel.con.push(e.id); else if (all) S.cfg.excel.nuevas.push(e.id); }); saveCfg();
  }
  function exported(g) { var x = S.cfg.excel; return !!x && g.partes.some(function (e) { return x.con.concat(x.nuevas).some(function (i) { return i === e.id || i === e.origen; }); }); }
  function markLoaded() {
    var x = S.cfg.excel, p = tot.live.filter(function (e) { return !e.cargada; }), a = [], b = [], rest = [];
    p.forEach(function (e) { function has(l) { return l.indexOf(e.id) >= 0 || l.indexOf(e.origen) >= 0; } (!x ? (skuOf(e) ? a : b) : has(x.con) ? a : has(x.nuevas) ? b : rest).push(e); });
    function opt(id, l, on, t) { return l.length ? '<label class="check"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + t + ' (' + cards(count(l)) + ')</label>' : ''; }
    $('card').innerHTML = '<h2>¿Qué ya cargaste en Bsale?</h2><p>Esas cartas no vuelven a salir en el Excel. La app sigue recordando en qué caja están.</p>' + opt('mCon', a, true, 'Hoja Stock') + opt('mNew', b, false, 'Hoja Stock fichas nuevas') +
      (x ? '<p class="muted">Según el Excel del ' + when(x.ts) + '.' + (rest.length ? ' ' + cards(count(rest)) + (count(rest) === 1 ? ' agregada o cambiada después queda' : ' agregadas o cambiadas después quedan') + ' en la lista.' : '') + '</p>' : '<p class="new">Todavía no descargas un Excel desde este equipo. Marca solo lo que ya cargaste.</p>') +
      '<div class="actions"><button id="no">Volver</button><button id="yes" class="primary">Marcar como cargadas</button></div>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close;
    $('yes').onclick = function () {
      var l = ($('mCon') && $('mCon').checked ? a : []).concat($('mNew') && $('mNew').checked ? b : []); if (!l.length) return toast('Marca qué cargaste');
      this.disabled = true; add([{ id: uid(), ts: new Date().toISOString(), cargadas: l.map(function (e) { return e.id; }), n: count(l) }]).then(function () { close(); toast('Marcadas: ' + cards(count(l))); }, fail);
    };
  }
  function sum(l) { return l.reduce(function (a, x) { return a + x.Stock; }, 0); }
  /* con: stock por SKU existente. nuevas: fichas por crear, con su SKU propio y su stock. */
  function stock() {
    var con = {}, nue = {}, a = [], b = [], names = {};
    C.totals(S.events).list.forEach(function (e) {
      var k = skuOf(e), n;
      if (k) { if (!con[k]) a.push(con[k] = { SKU: k, Stock: 0 }); con[k].Stock += e.cantidad; return; }
      n = C.nueva(e); k = n.sku || n.nombre + n.variante;
      if (!nue[k]) b.push(nue[k] = Object.assign(n, { edicion: e.edicion || '', Stock: 0 })); nue[k].Stock += e.cantidad;
    });
    // Bsale no acepta la misma variante dos veces: si el nombre se repite, se le agrega la edición, y si aún así, el número de TCGplayer.
    S.items.forEach(function (i) { names[i.fold2 = i.fold2 || C.norm(i.nombre)] = 2; });
    function count() { var m = {}; b.forEach(function (n) { var k = C.norm(n.nombre + ' ' + n.variante); m[k] = (m[k] || 0) + 1; }); return function (n) { var k = C.norm(n.nombre + ' ' + n.variante); return m[k] > 1 || names[k]; }; }
    var rep = count(); b.filter(rep).forEach(function (n) { if (n.edicion) n.nombre += ' [' + n.edicion + ']'; });
    rep = count(); b.filter(rep).forEach(function (n) { if (n.sku) n.nombre += ' #' + n.sku.slice(3); });
    return { con: a, nuevas: b };
  }
  function stamp() { var d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace(/[:T]/g, '-'); }
  function save(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3e4); }
  function backup() { save(new Blob([JSON.stringify({ tipo: 'gd-cartas', eventos: S.events })], { type: 'application/json' }), 'cartas-respaldo-' + stamp() + '.json'); }
  // El SKU va siempre como texto: como número, Excel lo muestra 6,83E+13 y se pierde al copiar.
  function addSheet(wb, name, head, rows) {
    var ws = XLSX.utils.aoa_to_sheet([head].concat(rows)); ws['!cols'] = head.map(function (h, i) { return { wch: Math.min(60, Math.max(h.length, 8, Math.max.apply(null, rows.slice(0, 200).map(function (r) { return String(r[i] == null ? '' : r[i]).length; }).concat(0))) + 2) }; });
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  function boxSheet(wb) {
    var done = {}; boxes.forEach(function (b) { done[b.id] = b.terminada; });
    addSheet(wb, 'Cajas', ['Caja', 'Estado', 'Código', 'Carta', 'Juego', 'Edición', 'Idioma', 'Terminación', 'Cantidad', 'Ya cargadas en Bsale', 'Por cargar', 'SKU'], C.group(tot.live, true).map(function (e) { return [boxName(e.caja), !e.caja ? '' : done[e.caja] ? 'Terminada' : 'En curso', e.code, e.nombre || '', C.GAMES[e.game] || '', e.edicion || '', e.idioma || '', FIN[e.tipoPrecio] || e.tipoPrecio || '', e.cantidad, e.cargadas, e.cantidad - e.cargadas, skuOf(e)]; })
      .sort(function (a, b) { return a[0].localeCompare(b[0], 'es', { numeric: true }) || a[3].localeCompare(b[3], 'es', { numeric: true }); }));
    return wb;
  }
  function workbook() {
    var t = C.totals(S.events, true), st = stock(), wb = XLSX.utils.book_new(), nom = {};
    st.nuevas.forEach(function (n) { nom[n.sku] = n; });
    function sheet(name, head, rows) { addSheet(wb, name, head, rows); }
    sheet('Stock', ['SKU', 'Stock'], st.con.map(function (x) { return [x.SKU, x.Stock]; }));
    if (st.nuevas.length) {
      sheet('Fichas nuevas', ['Clasificación', 'Tipo de producto o servicio', 'Nombre Producto/Servicio', 'Variante', 'Marca', 'Permite Decimal', 'Código Barras', 'SKU', 'Controla Stock', 'Costo Neto', 'Precio Unitario', 'Nombre impuestos', 'Sucursales', 'Manejar serie de producto', 'Serie por lotes'],
        st.nuevas.map(function (n) { return ['Producto', n.tipo, n.nombre, n.variante, '', 'No', n.sku, n.sku, 'Si', '', '', '', '', 'No', 'No']; }));
      sheet('Stock fichas nuevas', ['SKU', 'Stock'], st.nuevas.filter(function (n) { return n.sku; }).map(function (n) { return [n.sku, n.Stock]; }));
    }
    sheet('Detalle', ['SKU', 'Carta', 'Cantidad', 'En Bsale', 'Código', 'Juego', 'Idioma', 'Edición', 'Rareza', 'Terminación', 'Versión TCGplayer', 'US$ TCGplayer', 'Referencia CLP', 'Total CLP', 'Potencial', 'Nota', 'Caja'], t.list.map(function (e) {
      var x = view(e), k = skuOf(e), n = k ? null : nom[C.nueva(e).sku], rr = C.rarity(e.game, e.rareza);
      return [k || (n ? n.sku : ''), n ? n.nombre + ' ' + n.variante : e.nombre || '', e.cantidad, k ? 'Sí' : 'No', e.code, C.GAMES[e.game] || '', e.idioma || '', e.edicion || '', rr[1] || rr[0], FIN[e.tipoPrecio] || e.tipoPrecio || '', e.version || '', e.usd == null ? '' : e.usd, x.v == null ? '' : x.v, x.v == null ? '' : x.v * e.cantidad, x.pot, e.nota || '', e.caja ? boxName(e.caja) : ''];
    }));
    if (boxes.length) boxSheet(wb);
    return wb;
  }

  // ---------- Inicio ----------
  function tab(n) { ['find', 'list', 'boxes', 'setup'].forEach(function (x) { $('tab-' + x).classList.toggle('hidden', x !== n); }); document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === n); }); render(); }
  function chips() { $('games').innerHTML = [''].concat(PLAY).map(function (g) { return '<button data-g="' + g + '" aria-pressed="' + (g === S.cfg.game) + '" class="' + (g === S.cfg.game ? 'on' : '') + '">' + (g ? C.GAMES[g] : 'Todos') + '</button>'; }).join(''); }
  function file(id, fn) { $(id).onchange = function () { var fs = [].slice.call(this.files), el = this; if (!fs.length) return; Promise.resolve(fn(fs)).catch(fail).then(function () { el.value = ''; }); }; }

  document.querySelector('nav').onclick = function (e) { var n = e.target.dataset.tab; if (n === 'boxes') { openBox = null; picked = {}; $('bq').value = ''; } if (n) tab(n); };
  $('games').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.cfg.game = b.dataset.g; lost = {}; saveCfg(); chips(); find(); catalogs(); };
  $('q').oninput = function () { clearTimeout(timer); timer = setTimeout(find, 180); };
  $('q').onkeydown = function (e) { if (e.key === 'Enter') { clearTimeout(timer); find(); this.blur(); } };
  ['fRare', 'fSet', 'fBsale'].forEach(function (id) { $(id).onchange = function () { page = 1; filters(); draw(); }; });
  $('results').onclick = function (e) { var b = e.target.closest('.ver'); if (b) show(shown[+b.dataset.i]); };
  $('results').addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.parentNode.textContent = 'Sin imagen'; }, true);
  ['recent', 'list', 'boxCards'].forEach(function (id) { $(id).addEventListener('error', function (e) { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden'; }, true); });
  $('btnMore').onclick = function () { page++; draw(); };
  $('recent').onclick = function (e) { var id = e.target.dataset.undo; if (id) add(undo([id])).then(function () { toast('Anulada'); }, fail); };
  $('list').onclick = function (e) { var i = e.target.dataset.edit; if (i) edit(groups[+i]); };
  $('filter').onchange = render;
  $('sheet').onclick = function (e) { if (e.target === this) close(); };
  $('zoom').onclick = function () { this.classList.add('hidden'); this.innerHTML = ''; };
  $('btnExcel').onclick = function () { XLSX.writeFile(workbook(), 'cartas-bsale-' + stamp() + '.xlsx'); remember(true); };
  $('box').onchange = function () { if (this.value !== '+') return useBox(this.value); paintBox(); nameBox(null, function (id) { useBox(id); toast('Caja actual: ' + boxName(id)); }); };
  $('btnBox').onclick = function () { nameBox(null, function (id) { openBox = id; renderBoxes(); }); };
  $('btnBoxes').onclick = function () { XLSX.writeFile(boxSheet(XLSX.utils.book_new()), 'cajas-' + stamp() + '.xlsx'); };
  $('bq').oninput = renderBoxes;
  $('btnMove').onclick = function () { moveMany(pickedCards()); };
  $('boxCards').onchange = function (e) { var i = e.target.dataset.pick; if (i) { inBox[+i].ids.forEach(function (k) { if (e.target.checked) picked[k] = 1; else delete picked[k]; }); paintPicked(); } };
  $('boxList').onclick = function (e) { var b = e.target.closest('[data-box]'); if (b) { openBox = b.dataset.box; picked = {}; renderBoxes(); scrollTo(0, 0); } };
  $('boxCards').onclick = function (e) { var i = e.target.dataset.mv; if (i) moveSheet(inBox[+i]); };
  $('boxHead').onclick = function (e) {
    var a = e.target.dataset.a, b = boxes.filter(function (x) { return x.id === openBox; })[0];
    if (a === 'back') { openBox = null; picked = {}; $('bq').value = ''; renderBoxes(); }
    if (a === 'use') { useBox(b.id); tab('find'); toast('Caja actual: ' + b.nombre); }
    if (a === 'name') nameBox(b, function () { toast('Nombre guardado'); });
    if (a === 'all') moveMany(tot.live.filter(function (x) { return x.caja === openBox; }));
    if (a === 'done') { if (!b.terminada && S.cfg.caja === b.id) useBox(''); add([define(b, { terminada: !b.terminada })]).then(function () { toast(b.terminada ? 'Caja abierta' : 'Caja terminada'); }, fail); }
    if (a === 'del') add([define(b, { borrada: true })]).then(function () { openBox = null; renderBoxes(); toast('Caja eliminada'); }, fail);
  };
  $('outs').onclick = $('loads').onclick = function (e) { var id = e.target.dataset.undo; if (id) add(undo([id])).then(function () { toast('Deshecho'); }, fail); };
  $('btnCopy').onclick = function () { navigator.clipboard.writeText('SKU\tStock\n' + stock().con.map(function (x) { return x.SKU + '\t' + x.Stock; }).join('\n')).then(function () { remember(false); toast('Copiado. Pégalo en Bsale'); }, fail); };
  $('btnExport').onclick = backup;
  $('btnWipe').onclick = markLoaded;
  $('btnLink').onclick = function () { var b = this; b.disabled = true; relink().catch(fail).then(function () { b.disabled = false; }); };
  $('btnClear').onclick = function () {
    var n = C.totals(S.events).live.reduce(function (a, e) { return a + e.cantidad; }, 0);
    function opt(id, on, t) { return '<label class="check"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + t + '</label>'; }
    $('card').innerHTML = '<h2>Limpiar datos de este equipo</h2><p>No cambia nada en Bsale ni en otros equipos.</p>' + opt('xList', true, 'Lista de cartas y cajas (' + fmt(n) + (n === 1 ? ' carta)' : ' cartas)')) + opt('xItems', true, 'Fichas de Bsale (' + fmt(S.items.length) + ')') + opt('xCfg', false, 'Ajustes: dólar, montos, juego, idioma y caja actual') +
      (n ? '<p class="muted">Si borras la lista, antes se descarga un respaldo que puedes volver a importar.</p>' : '') + '<div class="actions"><button id="no">Volver</button><button id="yes" class="danger">Limpiar</button></div>';
    $('sheet').classList.remove('hidden'); $('no').onclick = close;
    $('yes').onclick = async function () {
      var l = $('xList').checked, t = $('xItems').checked, a = $('xCfg').checked; if (!l && !t && !a) return toast('Marca qué quieres limpiar');
      this.disabled = true;
      try {
        if (l) { if (S.events.length) backup(); await run('events', 'readwrite', function (s) { return s.clear(); }); S.events = []; S.cfg.caja = ''; S.cfg.excel = null; await put('cfg', S.cfg); }
        if (t) { await put('items', []); setTemplate([]); }
        if (a) { S.cfg = Object.assign({}, BASE); await put('cfg', S.cfg); settings(); chips(); catalogs(); }
        render(); find(true); close(); toast('Datos limpios');
      } catch (e) { fail(e); this.disabled = false; }
    };
  };
  function settings() { $('cUsd').value = S.cfg.usd; $('cUnit').value = S.cfg.unidad; $('cLot').value = S.cfg.lote; }
  file('fTemplate', async function (f) { var wb = XLSX.read(await f[0].arrayBuffer(), { raw: true }), items = C.parseTemplate(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true })); if (!items.length) throw new Error('Ese archivo no trae fichas de Bsale'); var prev = pending(); await put('items', items); setTemplate(items); render(); find(true); if (!await relink(prev)) toast('Plantilla cargada'); });
  file('fImport', async function (fs) { var have = {}, list = []; S.events.forEach(function (e) { have[e.id] = 1; }); for (var f of fs) { var j = JSON.parse(await f.text()); if (j.tipo !== 'gd-cartas') throw new Error(f.name + ' no es un respaldo de esta app'); j.eventos.forEach(function (e) { if (e && e.id && !have[e.id]) { have[e.id] = 1; list.push(e); } }); } await add(list); if (!list.length || !await relink()) toast(list.length + ' registros nuevos'); });
  [['cUsd', 'usd'], ['cUnit', 'unidad'], ['cLot', 'lote']].forEach(function (x) { $(x[0]).onchange = function () { var v = parseFloat(this.value); if (v >= 0 && (x[1] !== 'usd' || v > 0)) { S.cfg[x[1]] = v; saveCfg(); render(); draw(); } this.value = S.cfg[x[1]]; }; });

  open().then(async function () {
    Object.assign(S.cfg, await get('cfg') || {});
    S.events = (await run('events', 'readonly', function (s) { return s.getAll(); })).sort(function (a, b) { return a.ts < b.ts ? -1 : 1; });
    setTemplate((await get('items')) || []);
    pricesInfo(); chips(); render(); find(); catalogs();
    settings(); $('version').textContent = 'Versión ' + VERSION;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }).catch(fail);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Al llegar una versión nueva, la página se recarga sola si no se está buscando ni hay una carta abierta.
    var had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && !$('q').value && $('sheet').classList.contains('hidden')) location.reload(); had = true; });
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  window.GD = { S: S, workbook: workbook, stock: stock };
})();
