(function () {
  'use strict';
  var VERSION = '0.1.0', C = Cards;
  var S = { items: [], index: C.buildIndex([]), prices: {}, events: [], cfg: { usd: 1000, unidad: 2000, lote: 500, game: '', close: false } };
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
    var k = Object.keys(S.prices);
    $('prInfo').textContent = k.length ? k.map(function (g) { return (C.GAMES[g] || g) + ' (' + S.prices[g].fecha + ')'; }).join(', ') : 'Sin precios cargados. Se puede escanear igual.';
  }
  function entries(c) {
    var out = [];
    Object.keys(S.prices).forEach(function (g) { if (!c.game || c.game === g) out = out.concat(S.prices[g].cartas[c.key] || []); });
    return out;
  }
  function parse(text) {
    return C.parseText(text, { game: S.cfg.game, known: function (k) { return !!S.index.by[k] || Object.keys(S.prices).some(function (g) { return S.prices[g].cartas[k]; }); },
      knownSet: function (k) { return !!S.index.sets[k] || Object.keys(S.prices).some(function (g) { return (S.prices[g].sets || {})[k]; }); } });
  }

  // ---------- Cámara ----------
  var stream = null, busy = false, paused = false, ignore = '', misses = 0, tries = 0, recent = [];
  function layout() {
    var W = $('stage').clientWidth, H = $('stage').clientHeight, f = $('frame'), w, h;
    if (S.cfg.close) { w = W * .86; h = w * .2; } else { h = Math.min(H * .94, W * .94 * 88 / 63); w = h * 63 / 88; }
    f.style.cssText = 'width:' + w + 'px;height:' + h + 'px;left:' + (W - w) / 2 + 'px;top:' + (H - h) / 2 + 'px';
    $('btnMode').textContent = S.cfg.close ? 'Volver a carta completa' : 'Acercar solo al código';
    return { w: w, h: h, W: W, H: H };
  }
  async function start() {
    try {
      msg('Preparando el lector…');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      var v = $('video'); v.srcObject = stream; await v.play();
      $('idle').classList.add('hidden'); $('camBar').classList.remove('hidden'); layout();
      var tr = stream.getVideoTracks()[0], cap = tr.getCapabilities ? tr.getCapabilities() : {};
      $('btnTorch').classList.toggle('hidden', !cap.torch);
      if (cap.focusMode && cap.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {});
      await Reader.init(); ignore = ''; recent = []; loop();
    } catch (e) {
      stop(); msg(e.name === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara. Actívalo en los ajustes del sitio.' : 'No se pudo abrir la cámara: ' + e.message);
    }
  }
  function stop() { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; $('video').srcObject = null; $('idle').classList.remove('hidden'); $('camBar').classList.add('hidden'); msg(''); }
  function hint() { return S.cfg.close ? 'Pon el código dentro de la franja' : 'Pon la carta completa dentro del marco'; }
  async function loop() {
    if (busy) return; busy = true;
    var v = $('video'), shot = document.createElement('canvas');
    try {
      while (stream) {
        if (paused || !v.videoWidth || document.hidden) { await new Promise(function (r) { setTimeout(r, 150); }); continue; }
        // Marco en pantalla -> píxeles del video (object-fit: cover).
        var l = layout(), k = Math.min(v.videoWidth / l.W, v.videoHeight / l.H), rw = l.w * k, rh = l.h * k;
        shot.width = rw; shot.height = rh;
        shot.getContext('2d').drawImage(v, (v.videoWidth - rw) / 2, (v.videoHeight - rh) / 2, rw, rh, 0, 0, rw, rh);
        var r = await Reader.read(shot, { x: 0, y: 0, w: rw, h: rh }, S.cfg.game, S.cfg.close, parse, function () { return stream && !paused; }, tries);
        if (paused || !stream) continue;
        var c = r.found[0];
        if (!c) { tries++; if (++misses > 2) { ignore = ''; recent = []; msg(hint()); } continue; }
        misses = 0;
        if (c.key === ignore) { msg('Registrada. Pasa a la siguiente carta'); continue; }
        // Siempre se pide leer dos veces lo mismo: un solo dígito mal leído puede ser el código de otra carta.
        // El encuadre se mantiene mientras lee bien; si las lecturas no coinciden, se prueba otro.
        if (recent.filter(function (k) { return k === c.key; }).length >= (c.known ? 1 : 2)) { recent = []; hit(c); } else { if (recent.length) tries++; recent = recent.concat(c.key).slice(-4); msg('Leyendo ' + c.code + '…'); }
      }
    } catch (e) { fail(e); stop(); }
    busy = false;
  }
  function hit(c) {
    ignore = c.key; if (navigator.vibrate) navigator.vibrate(40);
    $('frame').classList.add('hit'); setTimeout(function () { $('frame').classList.remove('hit'); }, 400);
    msg(''); show(c);
  }
  async function photo(file) {
    try {
      msg('Leyendo la foto…');
      var b = await createImageBitmap(file), w = b.width, h = b.height, a = 63 / 88;
      if (w / h > a * 1.15) { var nw = h * a; var r0 = { x: (w - nw) / 2, y: 0, w: nw, h: h }; } else r0 = { x: 0, y: 0, w: w, h: h };
      var r = { found: [] };
      for (var i = 0; i < Reader.FIT.length && !(r.found[0] && r.found[0].known); i++) r = await Reader.read(b, r0, S.cfg.game, false, parse, null, i);
      if (!r.found.length) r = await Reader.read(b, { x: 0, y: 0, w: w, h: h }, S.cfg.game, true, parse);
      if (r.found.length) { msg(''); show(r.found[0]); } else msg('No pude leer el código. Prueba más cerca, con buena luz y sin reflejos, o escríbelo abajo.');
    } catch (e) { fail(e); msg(''); }
  }

  // ---------- Ficha de la carta ----------
  function close() { $('sheet').classList.add('hidden'); paused = false; }
  function show(c, forced) {
    paused = true;
    var cand = forced ? [{ it: forced, aviso: '' }] : C.candidates(S.index, c, entries), list = cand.map(function (x) { return x.it; }), sel = list.length === 1 && !cand[0].aviso ? 0 : -1, pr = [], ps = 0, raw = entries(c), qty = 1;
    var NOTE = { codigo: 'mismo nombre, pero otro código en Bsale', otro: 'mismo código, pero otro nombre' };
    // Si ninguna ficha calza bien, se puede guardar como carta sin ficha.
    if (cand.length && cand.every(function (x) { return x.aviso; })) list.push(null);
    function reprice() { var it = list[sel]; pr = C.priceOptions(raw, it ? it.nombre : ''); ps = 0; }
    reprice();
    function draw() {
      var it = list[sel], p = pr[ps], v = p ? clp(p.usd) : null, pot = C.potential(v, S.cfg);
      $('card').innerHTML = (p && p.id ? '<img id="ref" class="ref" alt="Imagen de referencia" src="https://tcgplayer-cdn.tcgplayer.com/product/' + p.id + '_200w.jpg">' : '') +
        '<p class="muted">' + esc(c.code) + (c.game ? ' · ' + esc(C.GAMES[c.game]) : '') + '</p>' +
        '<h2>' + esc(it ? it.nombre : list.length && sel < 0 ? 'Elige la versión' : (p ? p.nombre : 'Carta sin ficha en Bsale')) + '</h2>' +
        (it && p && !p.mismo ? '<p class="new">En TCGplayer este código es "' + esc(p.nombre) + '". Revisa que la ficha corresponda a tu carta.</p>' : '') +
        (it && it.code && cand[sel].aviso === 'codigo' ? '<p class="new">En Bsale tiene el código ' + esc(it.code) + '; quedará anotado para corregirla.</p>' : '') +
        (list.length > 1 ? '<div class="opts">' + list.map(function (x, i) { return '<button class="opt' + (i === sel ? ' on' : '') + '" data-i="' + i + '">' + (x ? '<span>' + esc(x.nombre) + (cand[i].aviso ? '<br><small class="new">' + NOTE[cand[i].aviso] + '</small>' : '') + '</span>' : 'Ninguna: guardar sin ficha') + '</button>'; }).join('') + '</div>' : '') +
        (!it && (!list.length || sel >= 0) ? '<p class="new">No está en Bsale. Se guarda en la lista de fichas por crear.</p><label>Nombre o versión<input id="nota" value="' + esc(c.nota || '') + '" placeholder="Ej: foil, español"></label>' : '') +
        (p ? '<div class="price"><span>' + esc(p.rareza || 'Rareza sin dato') + '<br><span class="tag ' + (pot[7] === 'p' ? 'u' : pot === 'Revisar' ? 'r' : 'l') + '">' + pot + '</span></span><b>' + (v == null ? 'Sin precio' : '$' + fmt(v)) + '</b></div><p class="muted">TCGplayer, EE. UU.' + (p.usd == null ? '' : ': US$' + p.usd.toFixed(2)) + '</p>' +
          (pr.length > 1 ? '<label>Precio usado<select id="pr">' + pr.slice(0, 40).map(function (x, i) { return '<option value="' + i + '"' + (i === ps ? ' selected' : '') + '>' + esc([x.nombre, x.tipo, x.set, x.usd == null ? 'sin precio' : 'US$' + x.usd.toFixed(2)].filter(Boolean).join(' · ')) + '</option>'; }).join('') + '</select></label>' : '')
          : '<p class="muted">Sin precio ni rareza para este código.</p>') +
        '<div class="stepper"><button id="less" aria-label="Menos">−</button><input id="qty" type="number" min="1" inputmode="numeric" value="' + qty + '" aria-label="Cantidad"><button id="more" aria-label="Más">+</button></div>' +
        '<div class="actions"><button id="no">Descartar</button><button id="ok" class="primary"' + (list.length && sel < 0 ? ' disabled' : '') + '>Agregar</button></div>';
      $('card').querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { keep(); sel = +b.dataset.i; reprice(); draw(); }; });
      if ($('ref')) $('ref').onerror = function () { this.remove(); };
      if ($('pr')) $('pr').onchange = function () { keep(); ps = +this.value; draw(); };
      $('less').onclick = function () { keep(); qty = Math.max(1, qty - 1); $('qty').value = qty; };
      $('more').onclick = function () { keep(); qty++; $('qty').value = qty; };
      $('no').onclick = function () { close(); };
      $('ok').onclick = function () {
        keep(); this.disabled = true; var it = list[sel], p = pr[ps];
        add({ id: uid(), ts: new Date().toISOString(), code: c.code, game: (it && it.game) || c.game || '', sku: it ? it.sku : '', nombre: it ? it.nombre : (p ? p.nombre : ''), nota: [c.nota, it && cand[sel].aviso ? 'Revisar ficha: ' + NOTE[cand[sel].aviso] : ''].filter(Boolean).join('. '), cantidad: qty,
          usd: p ? p.usd : null, rareza: p ? p.rareza : '', edicion: p ? p.set : '', tipoPrecio: p ? p.tipo : '' })
          .then(function () { close(); toast('Agregada: ' + qty + ' × ' + (it ? it.nombre : c.code)); }, function (e) { fail(e); $('ok').disabled = false; });
      };
    }
    function keep() { qty = Math.max(1, parseInt($('qty').value, 10) || 1); if ($('nota')) c.nota = $('nota').value.trim(); }
    draw(); $('sheet').classList.remove('hidden');
  }
  function add(e) { return run('events', 'readwrite', function (s) { return s.put(e); }).then(function () { S.events.push(e); render(); }); }

  function search(q) {
    var c = parse(q)[0];
    if (c && (c.known || c.sure)) return show(c);
    var r = C.searchText(S.items, q, 40);
    if (!r.length) return msg('No encontré "' + q + '" en tus fichas de Bsale.');
    paused = true;
    $('card').innerHTML = '<h2>' + r.length + (r.length === 40 ? ' o más' : '') + ' resultados</h2><div class="opts">' + r.map(function (x, i) { return '<button class="opt" data-i="' + i + '">' + esc(x.nombre) + '</button>'; }).join('') + '</div><div class="actions"><button id="no">Cerrar</button></div>';
    $('no').onclick = close;
    $('card').querySelectorAll('.opt').forEach(function (b) { b.onclick = function () { var x = r[+b.dataset.i]; show({ key: x.key || '', code: x.code || x.sku, game: x.game || '' }, x); }; });
    $('sheet').classList.remove('hidden');
  }

  // ---------- Lista ----------
  function view(e) { var v = clp(e.usd); return { v: v, pot: C.potential(v, S.cfg) }; }
  function row(e, btn) {
    var x = view(e);
    return '<li><span class="t">' + esc(e.nombre || e.code) + (e.nota ? ' (' + esc(e.nota) + ')' : '') + '<br><span class="muted">' + esc([e.code, e.rareza, x.v == null ? 'sin precio' : '$' + fmt(x.v)].filter(Boolean).join(' · ')) + (e.sku ? '' : ' · <span class="new">sin ficha</span>') + '</span></span>' + (btn ? '' : '<span class="tag ' + (x.pot === 'Vender por unidad' ? 'u' : x.pot === 'Revisar' ? 'r' : 'l') + '">' + x.pot + '</span>') + '<span class="qty">' + e.cantidad + '</span>' + (btn || '') + '</li>';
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
    function line(e) { var x = view(e); return { 'SKU': e.sku, 'Carta': e.nombre || '', 'Cantidad': e.cantidad, 'Código': e.code, 'Juego': C.GAMES[e.game] || '', 'Nota': e.nota || '', 'Edición': e.edicion || '', 'Rareza': e.rareza || '', 'Precio usado': e.tipoPrecio || '', 'US$ TCGplayer': e.usd == null ? '' : e.usd, 'Referencia CLP': x.v == null ? '' : x.v, 'Total CLP': x.v == null ? '' : x.v * e.cantidad, 'Potencial': x.pot }; }
    function sheet(name, rows, empty) { XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Aviso': empty }]), name); }
    sheet('Con ficha en Bsale', t.list.filter(function (e) { return e.sku; }).map(line), 'No hay cartas con ficha.');
    sheet('Fichas por crear', t.list.filter(function (e) { return !e.sku; }).map(line), 'No hay fichas por crear.');
    sheet('Registro', S.events.filter(function (e) { return !e.anula; }).map(function (e) { return { 'Fecha': new Date(e.ts).toLocaleString('es-CL'), 'Código': e.code, 'SKU': e.sku, 'Carta': e.nombre, 'Nota': e.nota || '', 'Cantidad': e.cantidad, 'Anulada': t.dead[e.id] ? 'Sí' : '' }; }), 'Sin registros.');
    return wb;
  }

  // ---------- Inicio ----------
  function tab(n) { ['scan', 'list', 'setup'].forEach(function (x) { $('tab-' + x).classList.toggle('hidden', x !== n); }); document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === n); }); if (n !== 'scan' && stream) stop(); render(); }
  function chips() { $('games').innerHTML = [''].concat(Object.keys(C.GAMES).filter(function (g) { return g !== 'otro' && g !== 'riftbound'; })).map(function (g) { return '<button data-g="' + g + '" aria-pressed="' + (g === S.cfg.game) + '" class="' + (g === S.cfg.game ? 'on' : '') + '">' + (g ? C.GAMES[g] : 'Todos') + '</button>'; }).join(''); }
  function file(id, fn) { $(id).onchange = function () { var fs = [].slice.call(this.files), el = this; if (!fs.length) return; Promise.resolve(fn(fs)).catch(fail).then(function () { el.value = ''; }); }; }

  document.querySelector('nav').onclick = function (e) { if (e.target.dataset.tab) tab(e.target.dataset.tab); };
  $('games').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; S.cfg.game = b.dataset.g; ignore = ''; recent = []; saveCfg(); chips(); };
  $('btnStart').onclick = start; $('btnStop').onclick = stop;
  $('btnMode').onclick = function () { S.cfg.close = !S.cfg.close; saveCfg(); layout(); msg(hint()); };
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
  file('fPrices', async function (fs) { for (var f of fs) { var j = JSON.parse(await f.text()); if (j.tipo !== 'gd-precios') throw new Error(f.name + ' no es un archivo de precios'); S.prices[j.juego] = j; await put('precios:' + j.juego, j); } pricesInfo(); toast('Precios cargados'); });
  file('fImport', async function (fs) { var have = {}, n = 0; S.events.forEach(function (e) { have[e.id] = 1; }); for (var f of fs) { var j = JSON.parse(await f.text()); if (j.tipo !== 'gd-cartas') throw new Error(f.name + ' no es un respaldo de esta app'); for (var e of j.eventos) if (e && e.id && !have[e.id]) { have[e.id] = 1; await run('events', 'readwrite', function (s) { return s.put(e); }); S.events.push(e); n++; } } render(); toast(n + ' registros nuevos'); });
  [['cUsd', 'usd'], ['cUnit', 'unidad'], ['cLot', 'lote']].forEach(function (x) { $(x[0]).onchange = function () { var v = parseFloat(this.value); if (v >= 0 && (x[1] !== 'usd' || v > 0)) { S.cfg[x[1]] = v; saveCfg(); render(); } this.value = S.cfg[x[1]]; }; });
  window.addEventListener('resize', layout);

  open().then(async function () {
    Object.assign(S.cfg, await get('cfg') || {});
    S.events = (await run('events', 'readonly', function (s) { return s.getAll(); })).sort(function (a, b) { return a.ts < b.ts ? -1 : 1; });
    setTemplate((await get('items')) || []);
    for (var g of Object.keys(C.GAMES)) { var p = await get('precios:' + g); if (p) S.prices[g] = p; }
    pricesInfo(); chips(); layout(); render();
    $('cUsd').value = S.cfg.usd; $('cUnit').value = S.cfg.unidad; $('cLot').value = S.cfg.lote; $('version').textContent = 'Versión ' + VERSION;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }).catch(fail);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  window.GD = { S: S, parse: parse, photo: photo, workbook: workbook, show: show };
})();
