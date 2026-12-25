/* Códigos de cartas: sacarlos de los nombres, buscar cartas por nombre y cruzarlas con las fichas de Bsale. Sin DOM (navegador y Node). */
(function (root) {
  'use strict';
  var GAMES = { digimon: 'Digimon', onepiece: 'One Piece', yugioh: 'Yu-Gi-Oh!', magic: 'Magic', pokemon: 'Pokémon', dragonball: 'Dragon Ball', gundam: 'Gundam', riftbound: 'Riftbound', otro: 'Otro' };
  var LANGS = 'EN|SP|ES|FR|DE|IT|PT|JP|JA|KR|AE|E|S|G|F|I|P';

  function fold(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function int(s) { return String(parseInt(s, 10)); }

  // Familia Bandai (BT7-044, OP05-015, ST6-01, P-029, LM-001...). ST01 y ST1 dan la misma clave.
  function bandai(pre, setNo, no) { return 'B:' + pre + (setNo ? int(setNo) : '') + '-' + int(no); }
  function bandaiGame(pre, setNo, no) {
    if (/^(BT|EX|RB|LM|AD)$/.test(pre)) return 'digimon';
    if (/^(OP|EB|PRB)$/.test(pre)) return 'onepiece';
    if (/^(FB|FS|SB|FP)$/.test(pre)) return 'dragonball';
    if (/^(GD)$/.test(pre)) return 'gundam';
    if (pre === 'ST') return no.length >= 3 ? 'onepiece' : 'digimon';
    return '';
  }
  var BANDAI = 'BT|EX|RB|LM|AD|OP|EB|PRB|ST|FB|FS|SB|FP|GD|P';

  /* Saca el código de una ficha de Bsale a partir de su nombre. Devuelve null si no es una carta suelta. */
  function parseName(name) {
    var n = String(name || '').replace(/\s+/g, ' ').trim(), m;
    if ((m = new RegExp('^(' + BANDAI + ')(\\d{0,2})-(\\d{2,3})(?!\\d)', 'i').exec(n))) {
      var p = m[1].toUpperCase();
      return { key: bandai(p, m[2], m[3]), code: (p + m[2] + '-' + m[3]), game: bandaiGame(p, m[2], m[3]) };
    }
    if ((m = new RegExp('^([A-Z0-9]{3,5})-(' + LANGS + ')([A-Z]?\\d{2,3})\\b').exec(n)) || (m = /^([A-Z]{3,4}\d?)-()(\d{3})\b/.exec(n)))
      return { key: 'Y:' + m[1] + '-' + m[3], code: m[1] + '-' + m[2] + m[3], game: 'yugioh', lang: m[2] };
    if ((m = /^(?:(?:SWSH|S&V|S&M|XY|SV|SM|BW|McDonald)\d{0,2}[A-Z]?\s+|SM(?=\d))?((?:TG|GG|SV|RC)?\d{1,3}[a-z]?)\s?\/\s?((?:TG|GG|SV|RC)?\d{2,3})\b/i.exec(n)))
      return { key: pkKey(m[1], m[2]), code: m[1] + '/' + m[2], game: 'pokemon' };
    if ((m = /^(?:SWSH |S&V |S&M )?(SWSH|SVP|SM|XY|BW)\s?(\d{2,3})\b/.exec(n)))
      return { key: 'K:' + m[1] + int(m[2]), code: m[1] + m[2], game: 'pokemon' };
    if ((m = /^([A-Z0-9]{3,4})(?:\s*-\s*|\s+)(\d{3,4})(?:\/\d{3})?(?:\s*-|\s)/.exec(n)) && /[A-Z]/.test(m[1]))
      return { key: 'M:' + m[1] + '-' + int(m[2]), code: m[1] + ' ' + m[2], game: 'magic' };
    return null;
  }
  function pkKey(a, b) {
    function k(x) { var m = /^([A-Z]*)0*(\d+)/i.exec(x); return m[1].toUpperCase() + m[2]; }
    return 'K:' + k(a) + '/' + k(b);
  }

  /* Índice de fichas: clave del código -> fichas. */
  function buildIndex(items) {
    var by = {}, sets = {}, n = 0;
    items.forEach(function (it) {
      var c = parseName(it.nombre);
      if (!c) return;
      it.code = c.code; it.game = c.game; it.lang = c.lang; it.key = c.key;
      (by[c.key] = by[c.key] || []).push(it); n++;
      if (c.game === 'magic') sets['M:' + c.key.slice(2).split('-')[0]] = 1;
      if (c.game === 'yugioh') sets['Y:' + c.key.slice(2).split('-')[0]] = 1;
    });
    return { by: by, sets: sets, count: n, items: items };
  }

  /* Fichas de Bsale para un código leído, primero las que calzan exacto (código e idioma). */
  function match(index, c) {
    var list = (index.by[c.key] || []).filter(function (it) { return !c.game || !it.game || it.game === c.game || c.key.indexOf('B:') !== 0; });
    var code = c.code.toUpperCase();
    return list.slice().sort(function (a, b) { return (b.code.toUpperCase() === code) - (a.code.toUpperCase() === code) || a.nombre.length - b.nombre.length; });
  }

  /* Fichas posibles para un código, usando los nombres de la base de precios para detectar fichas con el código equivocado.
     Devuelve [{it, aviso}]: primero las que calzan, después las que tienen este nombre pero otro código, y al final las que tienen otro nombre. */
  function candidates(index, c, entriesOf) {
    var list = match(index, c), entries = entriesOf(c), ok = [], bad = [], maybe = [], seen = {};
    list.forEach(function (it) {
      seen[it.sku] = 1;
      if (!entries.length || priceOptions(entries, it.nombre)[0].mismo) ok.push({ it: it, aviso: '' }); else bad.push({ it: it, aviso: 'otro' });
    });
    if (entries.length && !ok.length) {
      var names = {};
      entries.forEach(function (e) { var w = words(e[0].replace(/\([^)]*\)/g, ' ').replace(/\s-\s.*$/, ' ')); if (w.length) names[w.join(' ')] = w; });
      index.items.forEach(function (it) {
        if (!it.key || seen[it.sku] || (c.game && it.game !== c.game)) return;
        var h = it.fold || (it.fold = fold(it.nombre + ' ' + it.sku));
        if (!Object.keys(names).some(function (n) { return names[n].every(function (w) { return h.indexOf(w) >= 0; }); })) return;
        var own = entriesOf(it);
        if (own.length && !priceOptions(own, it.nombre)[0].mismo) maybe.push({ it: it, aviso: 'codigo' });
      });
    }
    return ok.concat(maybe.slice(0, 6), bad);
  }

  /* Precios: opción de precio que mejor calza con la ficha elegida (foil, arte alternativo...).
     entry = [nombre, edición, rareza, {tipo: usd}, productId] */
  function traits(s) {
    s = fold(s);
    return { foil: /foil|holo|etched|reverse/.test(s), alt: /alternat|parallel|full art|manga|extended|borderless|showcase|box topper|special/.test(s), jolly: /jolly/.test(s), textured: /textur/.test(s), manga: /manga/.test(s), etched: /etched/.test(s), reverse: /reverse/.test(s) };
  }
  function words(t) { return fold(t).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !/^(ingles|espanol|japones|portugues|foil|holo|reverse|promo|rare|art|alternate|alternative|full|the|of)$/.test(w); }); }
  function priceOptions(entries, nombre) {
    var c = parseName(nombre), txt = String(nombre || '');
    if (c) txt = txt.replace(/^\W*(?:(?:SWSH|S&V|S&M|XY|SV|SM|BW)\s+)?[A-Z0-9&]+(?:[\s\/-]+[A-Z]*\d+[a-z]?)*/, ' ');
    var f = traits(txt), w = words(txt), pre = c ? fold(c.code).split('-')[0] : '', out = [];
    (entries || []).forEach(function (e) {
      var ps = e[3] || {}, kinds = Object.keys(ps), base = words(e[0].replace(/\([^)]*\)/g, ' ')), par = words((e[0].match(/\([^)]*\)/g) || []).join(' ')).filter(function (x) { return !/\d{2}/.test(x) || w.indexOf(x) >= 0; }), set = words(e[1]);
      if (!kinds.length) kinds = [''];
      kinds.forEach(function (k) {
        var a = traits(e[0] + ' ' + k), sc = k ? 0 : -2;
        ['alt', 'jolly', 'textured', 'manga', 'etched', 'reverse'].forEach(function (t) { if (a[t] !== f[t]) sc -= 4; });
        if (!f.alt && !f.jolly && !f.textured && a.foil !== f.foil) sc -= 2; // las especiales siempre son foil
        w.forEach(function (x) { if (base.indexOf(x) >= 0) sc += 2; else if (par.indexOf(x) >= 0 || set.indexOf(x) >= 0) sc += 2; });
        par.forEach(function (x) { if (w.indexOf(x) < 0) sc -= 1; });
        if (pre && set.indexOf(pre) >= 0 && !(f.alt && /prb|st\d/.test(fold(txt)))) sc += 1;
        out.push({ nombre: e[0], set: e[1], rareza: e[2], tipo: k, usd: k ? ps[k] : null, id: e[4], score: sc, mismo: !w.length || w.some(function (x) { return base.concat(par).some(function (y) { return x.slice(0, 4) === y.slice(0, 4); }); }) });
      });
    });
    return out.sort(function (a, b) { return b.score - a.score || (a.usd == null) - (b.usd == null) || (a.usd || 0) - (b.usd || 0); });
  }
  // Rareza: [sigla, nombre]. Los datos traen la sigla en unos juegos y el nombre en otros.
  var RARE = {
    onepiece: { C: 'Common', UC: 'Uncommon', R: 'Rare', SR: 'Super Rare', PR: 'Promo', L: 'Leader', SEC: 'Secret Rare', TR: 'Treasure Rare' },
    dragonball: { C: 'Common', UC: 'Uncommon', R: 'Rare', SR: 'Super Rare', L: 'Leader', PR: 'Promo', SCR: 'Secret Rare' },
    magic: { C: 'Common', U: 'Uncommon', R: 'Rare', M: 'Mythic', T: 'Token', S: 'Special', L: 'Land', P: 'Promo' },
    digimon: { U: 'Uncommon', SEC: 'Secret Rare', SP: 'Special Rare', UR: 'Ultimate Rare' },
    gundam: { U: 'Uncommon', LR: 'Legend Rare' },
    pokemon: { U: 'Uncommon', PR: 'Promo', RH: 'Holo Rare', SCR: 'Secret Rare', RR: 'Double Rare', SHR: 'Shiny Holo Rare', SSR: 'Shiny Ultra Rare', ACE: 'ACE SPEC Rare', BRK: 'Rare BREAK', RBW: 'Rainbow Rare', RAD: 'Radiant Rare', PRS: 'Prism Rare', PIK: 'Pikachu Rare' },
    yugioh: { ScR: 'Secret Rare', QCSR: 'Quarter Century Secret Rare', PlScR: 'Platinum Secret Rare', PScR: 'Prismatic Secret Rare', UtR: 'Ultimate Rare', StR: 'Starlight Rare', SFR: 'Starfoil Rare', SHR: 'Shatterfoil Rare', PlR: 'Platinum Rare', GScR: 'Gold Secret Rare', GUR: 'Gold Rare' }
  };
  function rarity(game, raw) {
    var t = RARE[game] || {}, r = String(raw || '').trim();
    if (!r || r === 'None' || r === 'Unconfirmed') return ['', ''];
    if (t[r]) return [r, t[r]];
    var k = Object.keys(t).filter(function (x) { return t[x] === r; })[0];
    if (k) return [k, r];
    if (r.length <= 4 && /^[A-Z+]+$/.test(r)) return [r, ''];
    // El resto, con sus iniciales: Super Rare = SR, Common = C.
    return [r === 'Promo' ? 'P' : r.split(/[\s\/]+/).map(function (w) { return w[0]; }).join('').toUpperCase(), r];
  }
  /* Versiones de un código: un producto de TCGplayer (una imagen) con sus precios por terminación. */
  function versions(entries) {
    var by = {}, out = [];
    (entries || []).forEach(function (e) { if (!by[e[4]]) out.push(by[e[4]] = { id: e[4], nombre: e[0], set: e[1], rareza: e[2], sigla: rarity(e[5], e[2]), precios: e[3] || {}, tipos: Object.keys(e[3] || {}) }); });
    return out;
  }
  /* Ordena las fichas de Bsale según cuánto calzan con la versión elegida. auto = índice de la ficha, solo si una calza claramente.
     idioma = hay alguna ficha posible en ese idioma. Dos cartas distintas de Pokémon pueden compartir número (115/189), así que una ficha en inglés debe compartir alguna palabra del nombre. */
  function suggest(entries, cand, id, tipo, idioma) {
    var mine = entries.filter(function (e) { return e[4] === id; })[0], ws = mine ? words(baseName(mine[0])) : [];
    function same(n) { var f = words(n); return !ws.length || langOf(n) !== 'Inglés' || ws.some(function (w) { return f.indexOf(w) >= 0; }); }
    var r = cand.map(function (x, i) {
      var l = langOf(x.it.nombre), lang = !idioma || l === idioma ? 0 : l ? 2 : 1;
      var o = priceOptions(entries, x.it.nombre), me = o.filter(function (p) { return p.id === id && p.tipo === (tipo || ''); })[0] || o.filter(function (p) { return p.id === id; })[0];
      return { i: i, gap: me ? o[0].score - me.score : 99, score: me ? me.score : -99, aviso: x.aviso, lang: lang, same: same(x.it.nombre) };
    });
    r.sort(function (a, b) { return !!a.aviso - !!b.aviso || (a.lang > 1) - (b.lang > 1) || a.gap - b.gap || b.score - a.score || a.lang - b.lang || a.i - b.i; });
    var a = r[0], b = r[1], ok = a && a.same && !a.aviso && a.lang < 2 && a.gap === 0 && !(b && !b.aviso && b.gap === 0 && b.score === a.score && b.lang === a.lang);
    return { order: r.map(function (x) { return x.i; }), auto: ok ? a.i : -1, idioma: r.some(function (x) { return x.lang < 2 && x.same; }) };
  }
  function potential(clp, cfg) {
    if (clp == null) return 'Revisar';
    return clp >= cfg.unidad ? 'Vender por unidad' : clp < cfg.lote ? 'Vender en lote' : 'Revisar';
  }

  // ---------- Búsqueda por nombre ----------
  // Minúsculas, sin tildes ni signos y sin ceros a la izquierda: "OP05-015" y "op5 15" quedan igual.
  function norm(t) { return fold(t).replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(function (w) { return w.replace(/^([a-z]*)0+(?=\d)/, '$1'); }).join(' '); }
  function baseName(n) { return String(n || '').replace(/\s*[([].*$/, '').replace(/\s+-\s.*$/, ''); }
  /* Filas buscables de un juego. pausa() deja respirar a la pantalla mientras se arma. */
  async function buildRows(cat, pausa) {
    var rows = [], keys = Object.keys(cat.cartas), eds = cat.ediciones.map(function (s) { return ' ' + norm(s) + ' '; });
    for (var i = 0; i < keys.length; i++) {
      if (pausa && i % 4000 === 3999) await pausa();
      var k = keys[i], code = norm(k.slice(2));
      cat.cartas[k].forEach(function (e) { rows.push({ game: cat.juego, key: k, id: e[4], e: e, set: cat.ediciones[e[1]], txt: ' ' + norm(e[0]) + ' ' + code + ' ', ed: eds[e[1]] }); });
    }
    return rows;
  }
  // Una palabra vale por su comienzo; un código o número debe ser igual ("bt1" no trae BT10).
  function has(txt, w) { return txt.indexOf(' ' + w + (/\d$/.test(w) ? ' ' : '')) >= 0; }
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return 9;
    var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { var d = p[0], low = p[0] = i; for (j = 1; j <= b.length; j++) { var x = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, d + (a[i - 1] === b[j - 1] ? 0 : 1)); d = x; if (p[j] < low) low = p[j]; } if (low > max) return 9; }
    return p[b.length];
  }
  function tokens(q) { return norm(q).split(' ').filter(Boolean).map(function (w) { return w.replace(/^(?:en|sp|es|fr|de|it|pt|jp)(?=\d{1,3}$)/, '').replace(/^0+(?=\d)/, ''); }); }
  function hasFicha(index, r) { return (index.by[r.key] || []).some(function (it) { return !it.game || it.game === r.game; }); }
  /* Busca en una lista de juegos (listas de filas). Devuelve { rows, fix }: fix es el texto corregido si hubo que adivinar. */
  function search(lists, q, index) {
    var ws = tokens(q), out = find(lists, ws, index), fix = '';
    if (!out.length && ws.length) {
      // Sin resultados: cambia cada palabra desconocida por la más parecida que exista.
      var changed = false;
      ws = ws.map(function (w) {
        var max = w.length >= 7 ? 2 : w.length >= 5 ? 1 : 0, best = null, bd = max + 1, voc = {};
        if (!max || /\d/.test(w)) return w;
        lists.forEach(function (rows) { rows.voc = rows.voc || vocab(rows); for (var v in rows.voc) voc[v] = (voc[v] || 0) + rows.voc[v]; });
        for (var v in voc) { if (v.indexOf(w) === 0) return w; var d = dist(w, v, max); if (d < bd || d === bd && best && voc[v] > voc[best]) { bd = d; best = v; } }
        if (best) { changed = true; return best; } return w;
      });
      if (changed) { out = find(lists, ws, index); fix = out.length ? ws.join(' ') : ''; }
    }
    return { rows: out, fix: fix };
  }
  function vocab(rows) { var v = {}; rows.forEach(function (r) { r.txt.split(' ').forEach(function (w) { if (w.length > 3 && !/\d/.test(w)) v[w] = (v[w] || 0) + 1; }); }); return v; }
  /* Cartas que pueden calzar: busca la palabra más larga en un solo texto con todas las cartas del juego, mucho más rápido que mirar una por una. */
  function near(rows, ws, extra) {
    if (!rows.big) {
      var pos = 0; rows.at = new Int32Array(rows.length); rows.keys = {};
      rows.big = rows.map(function (r, i) { var s = r.txt + r.ed + '\n'; rows.at[i] = pos; pos += s.length; (rows.keys[r.key] = rows.keys[r.key] || []).push(i); return s; }).join('');
    }
    var w = ' ' + ws.slice().sort(function (a, b) { return b.length - a.length; })[0], hit = {}, i = 0, p = rows.big.indexOf(w);
    while (p >= 0) { while (i + 1 < rows.length && rows.at[i + 1] <= p) i++; hit[i] = 1; p = i + 1 < rows.length ? rows.big.indexOf(w, rows.at[i + 1]) : -1; }
    for (var k in extra) (rows.keys[k.split('|')[0]] || []).forEach(function (n) { hit[n] = 1; });
    return Object.keys(hit).map(function (n) { return rows[n]; });
  }
  function find(lists, ws, index) {
    if (!ws.length) return [];
    var out = [], full = ws.join(' '), extra = {};
    // Los nombres de Bsale también sirven (por ejemplo, cartas en español).
    index.items.forEach(function (it) { if (it.key) { it.txt = it.txt || ' ' + norm(it.nombre) + ' '; if (ws.every(function (w) { return has(it.txt, w); })) extra[it.key + '|' + it.game] = 1; } });
    lists.forEach(function (rows) {
      near(rows, ws, extra).forEach(function (r) {
        var own = false, all = true;
        for (var j = 0; j < ws.length; j++) { if (has(r.txt, ws[j])) own = true; else if (!has(r.ed, ws[j])) { all = false; break; } }
        if (!(all && own) && !extra[r.key + '|' + r.game] && !extra[r.key + '|']) return;
        r.b = r.b || norm(baseName(r.e[0])); r.rank = !(all && own) ? 2 : r.b === full ? 0 : 1; out.push(r);
      });
    });
    // Primero el nombre exacto; después, los nombres con más cartas ("luffy" trae antes a Monkey.D.Luffy).
    var n = {}; out.forEach(function (r) { r.fic = hasFicha(index, r); n[r.b] = (n[r.b] || 0) + 1; });
    return out.sort(function (a, b) { return a.rank - b.rank || n[b.b] - n[a.b] || (a.b < b.b ? -1 : a.b > b.b ? 1 : 0) || b.fic - a.fic || b.id - a.id; });
  }

  // ---------- Fichas nuevas e idioma ----------
  var LANG = ['Inglés', 'Español', 'Japonés', 'Portugués'];
  function langOf(name) { var m = /(ingl|espa|japon|portug)[a-zéñ]*\s*$/i.exec(String(name || '')); return m ? LANG[['ingl', 'espa', 'japon', 'portug'].indexOf(m[1].toLowerCase())] : ''; }
  /* Código como se escribe en Bsale. num = número impreso según TCGplayer. */
  function printed(game, key, num) {
    var k = key.slice(2);
    if (game === 'magic' || game === 'riftbound') return k.replace(/-[^-]*$/, '') + (game === 'magic' ? ' ' : '-') + (num || k.split('-').pop());
    return String(num || k).split(' ')[0]; // Digimon trae la rareza pegada: "BT7-107 U"
  }
  // Tipo de producto que ya usa la tienda en Bsale para cada juego.
  var TIPO = { digimon: 'Digimon Card Game', onepiece: 'One Piece Card Game', yugioh: 'Yu-Gi-Oh', magic: 'Magic The Gathering', pokemon: 'Pokémon', dragonball: 'Dragon Ball Super Card Game: Fusion World', gundam: 'Gundam Card Game', riftbound: 'Riftbound' };
  var LETRA = { 'Normal': 'N', 'Foil': 'F', 'Holofoil': 'H', 'Reverse Holofoil': 'R', '1st Edition': '1', '1st Edition Holofoil': '2', 'Unlimited': 'U', 'Unlimited Holofoil': 'V', 'Limited': 'L' };
  /* Datos para crear en Bsale una carta sin ficha. El SKU (máx. 13) sale siempre igual para la misma carta, terminación e idioma. */
  function nueva(e) {
    var n = String(e.version || e.nombre || '').replace(/\s*\((?:[A-Z0-9]+-)?\d+\)/g, ''), idioma = e.idioma || 'Inglés', num = String(e.code || '').split(' ').pop();
    n = n.split(' - ').filter(function (x) { var y = x.trim().split(' ')[0]; return norm(y) !== norm(e.code) && norm(y) !== norm(num); }).join(' - ');
    var rest = /( - (?:\S*\d\S*))( \(.*)$/.exec(e.version || ''); if (rest && n.indexOf(rest[2].trim()) < 0) n += rest[2];
    var fin = e.unico || !e.tipoPrecio || e.tipoPrecio === 'Normal' ? '' : ' (' + e.tipoPrecio + ')';
    return { sku: e.idTcg ? 'TCG' + e.idTcg + (LETRA[e.tipoPrecio] || 'X') + idioma[0] : '', nombre: (e.code + ' ' + n.trim() + fin).trim(), variante: idioma, tipo: TIPO[e.game] || '' };
  }

  /* Lee la plantilla de Toma de inventario de Bsale (columnas SKU y Variante) o la planilla de Stock actual. */
  function cell(v) { var s = v == null ? '' : typeof v === 'number' ? v.toLocaleString('fullwide', { useGrouping: false }) : String(v).trim(); var m = /^="(.*)"$/.exec(s); return m ? m[1] : s; }
  function parseTemplate(rows) {
    for (var r = 0; r < rows.length && r < 40; r++) {
      var h = (rows[r] || []).map(function (c) { return cell(c).toLowerCase(); }), s = h.indexOf('sku'), v = h.indexOf('variante'), p = h.indexOf('producto');
      if (s < 0 || v < 0) continue;
      var out = [], seen = {};
      for (var i = r + 1; i < rows.length; i++) {
        var x = rows[i] || [], sku = cell(x[s]); if (!sku || seen[sku]) continue; seen[sku] = 1;
        out.push({ sku: sku, nombre: ((p >= 0 ? cell(x[p]) + ' ' : '') + cell(x[v])).trim() });
      }
      if (out.length) return out;
    }
    throw new Error('No encontré las columnas "SKU" y "Variante". ¿Es la plantilla de Toma de inventario de Bsale?');
  }

  /* Suma los registros vigentes por ficha (o por código, si no tiene ficha). */
  /* Los registros nunca se modifican: cada cambio es otro registro, así los respaldos de varios equipos se pueden juntar.
       { anula: id }                  quita un registro
       { ficha: id, sku, nombre }     le cambia la ficha de Bsale
       { mueve: id, caja }            lo cambia de caja
       { saca: id, cantidad }         descuenta unidades (venta, o traslado parcial si trae mov)
       { cargadas: [ids] }            ya se cargaron en Bsale: no se exportan de nuevo
       { defCaja: caja, nombre, terminada, borrada }
     En ficha, mueve y defCaja vale el más reciente. origen: registro del que salió una parte trasladada.
     Devuelve live (cartas vigentes, con .cargada), list (agrupadas, solo las que faltan por cargar), cajas y retiros. */
  function totals(events, porCaja) {
    var dead = {}, fic = {}, mov = {}, out = {}, ok = {}, def = {}, live = [], base = {}, retiros = [];
    function last(m, k, e) { if (!(m[k] && m[k].ts > e.ts)) m[k] = e; }
    events.forEach(function (e) { if (e.anula) dead[e.anula] = 1; });
    events.forEach(function (e) {
      if (e.anula || dead[e.id]) return;
      if (e.ficha) last(fic, e.ficha, e);
      else if (e.mueve) last(mov, e.mueve, e);
      else if (e.defCaja) last(def, e.defCaja, e);
      else if (e.cargadas) e.cargadas.forEach(function (i) { ok[i] = 1; });
      else if (e.saca) { out[e.saca] = (out[e.saca] || 0) + e.cantidad; if (!e.mov) retiros.push(e); }
      else live.push(e);
    });
    var cajas = Object.keys(def).filter(function (k) { return !def[k].borrada; }).map(function (k) { return { id: k, nombre: def[k].nombre, terminada: !!def[k].terminada }; })
      .sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es', { numeric: true }); }), hay = {};
    cajas.forEach(function (x) { hay[x.id] = 1; });
    live = live.map(function (e) {
      var f = fic[e.id], k = mov[e.id] ? mov[e.id].caja : e.caja;
      e = Object.assign({}, e, { cantidad: e.cantidad - (out[e.id] || 0), caja: hay[k] ? k : '', cargada: !!(ok[e.id] || ok[e.origen]) });
      if (f) Object.assign(e, { sku: f.sku, nombre: f.nombre, nota: f.nota, descartadas: f.descartadas });
      return base[e.id] = e;
    }).filter(function (e) { return e.cantidad > 0; });
    return { live: live, list: group(live.filter(function (e) { return !e.cargada; }), porCaja), cajas: cajas, retiros: retiros.map(function (x) { return { id: x.id, ts: x.ts, cantidad: x.cantidad, e: base[x.saca] }; }).filter(function (x) { return x.e; }) };
  }
  /* Junta los registros de la misma carta y versión. porCaja: una fila por cada caja. */
  function group(live, porCaja) {
    var by = {}, order = [];
    live.forEach(function (e) {
      var k = (porCaja ? e.caja + '#' : '') + (e.sku ? ['S' + e.sku, e.idTcg || '', e.tipoPrecio || '', e.nota || ''].join('|') : 'N' + [e.code, e.nombre || '', e.nota || '', e.edicion || '', e.tipoPrecio || '', e.idioma || ''].join('|'));
      if (!by[k]) { by[k] = Object.assign({}, e, { cantidad: 0, cargadas: 0, ids: [], partes: [] }); order.push(by[k]); }
      by[k].cantidad += e.cantidad; if (e.cargada) by[k].cargadas += e.cantidad; by[k].ids.push(e.id); by[k].partes.push(e);
      ['usd', 'rareza', 'tipoPrecio', 'edicion'].forEach(function (f) { if (e[f] != null && e[f] !== '') by[k][f] = e[f]; });
    });
    return order;
  }

  var api = { GAMES: GAMES, LANG: LANG, fold: fold, norm: norm, parseName: parseName, buildIndex: buildIndex, buildRows: buildRows, search: search, langOf: langOf, printed: printed, nueva: nueva, match: match, candidates: candidates, priceOptions: priceOptions, versions: versions, rarity: rarity, suggest: suggest, potential: potential, parseTemplate: parseTemplate, totals: totals, group: group };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Cards = api;
})(this);
