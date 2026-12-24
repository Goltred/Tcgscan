/* Códigos de cartas: reconocerlos en un texto leído y cruzarlos con las fichas de Bsale. Sin DOM (navegador y Node). */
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

  // Letras y números que el lector suele confundir.
  function toDigits(s) { return s.replace(/[OQDU]/g, '0').replace(/[IL|!]/g, '1').replace(/Z/g, '2').replace(/A/g, '4').replace(/S/g, '5').replace(/G/g, '6').replace(/T/g, '7').replace(/B/g, '8'); }
  function toLetters(s) { return s.replace(/0/g, 'O').replace(/1/g, 'I').replace(/2/g, 'Z').replace(/5/g, 'S').replace(/6/g, 'G').replace(/8/g, 'B'); }

  /* Busca códigos en un texto leído. Devuelve [{key, code, game, sure}]; sure=false si hubo que corregir letras o números.
     known(key) dice si la clave existe (Bsale o precios); knownSet('M:MOM') si existe la edición.  game limita la búsqueda ('' = todos). */
  function parseText(text, opts) {
    opts = opts || {};
    var game = opts.game || '', known = opts.known || function () { return false; }, knownSet = opts.knownSet || function () { return false; };
    var t = String(text || '').toUpperCase().replace(/[—–_~]/g, '-').replace(/[•·*«»“”"]/g, ' ');
    var out = [], seen = {}, m, re;
    function want(g) { return !game || game === g; }
    function add(key, code, g, sure) { if (seen[key]) { if (sure) seen[key].sure = true; return; } out.push(seen[key] = { key: key, code: code, game: g, sure: sure, known: known(key) }); }

    var wantB = !game || ['digimon', 'onepiece', 'dragonball', 'gundam'].indexOf(game) >= 0;
    if (wantB) {
      re = /(^|[^A-Z0-9])([A-Z0-9]{2,5}|P)\s?-\s?([0-9OQDUILZASGTB]{3}|[0-9OQDUILZASGTB]{2}(?![0-9]))/g;
      while ((m = re.exec(t))) {
        re.lastIndex = m.index + 1;
        var raw = m[2], no = toDigits(m[3]), best = null;
        if (raw === 'P') best = { p: 'P', s: '' };
        else for (var L = 2; L <= 3 && !best; L++) {
          var p = toLetters(raw.slice(0, L)).replace(/^0P/, 'OP').replace(/^8T/, 'BT'), s = toDigits(raw.slice(L));
          if (new RegExp('^(' + BANDAI + ')$').test(p) && (s ? /^\d{1,2}$/.test(s) : p === 'LM' || p === 'FP')) best = { p: p, s: s };
        }
        if (!best) continue;
        // Solo los mazos de inicio de Digimon (ST1-01) usan dos dígitos.
        if (no.length < 3 && !(best.p === 'ST' && (!game || game === 'digimon'))) continue;
        if (!+no) continue;
        var g = bandaiGame(best.p, best.s, no);
        if (best.p === 'ST' && game === 'gundam') g = game; // Gundam también numera ST01-001
        if (game && g && g !== game) continue;
        var code = best.p + best.s + '-' + no;
        add(bandai(best.p, best.s, no), code, g || game, code === raw + '-' + m[3]);
      }
    }
    if (want('gundam')) {
      // La letra de Gundam es muy cuadrada: "GD02" suele leerse "6002".
      re = /[GS568][D0O]([0O][0-9OISB]|[1I][0-9OISB])\s?-\s?([0-9OILSB]{3})/g;
      while ((m = re.exec(t))) { var gk = bandai('GD', toDigits(m[1]), toDigits(m[2])); if (known(gk)) add(gk, 'GD' + toDigits(m[1]) + '-' + toDigits(m[2]), 'gundam', false); }
    }
    if (want('yugioh')) {
      t = t.replace(/([A-Z0-9]{3,5})\s?-?\s?[EF]N([0-9OQDUILZASGTB]{3})(?![0-9A-Z])/g, '$1-EN$2');
      re = /(?:^|[^A-Z0-9])([A-Z0-9]{3,5})\s?-\s?([A-Z]{0,2})([0-9OQDUILZASGTB]{3})(?![0-9])/g;
      while ((m = re.exec(t))) {
        re.lastIndex = m.index + 1;
        var lang = m[2], num = m[3];
        if (lang && !new RegExp('^(' + LANGS + ')$').test(lang)) continue;
        var set = m[1], d = toDigits(num), alts = [set, set.replace(/0/g, 'O'), set.replace(/O/g, '0'), toLetters(set), toLetters(set.slice(0, -1)) + toDigits(set.slice(-1)), set.replace(/I/g, 'T'), set.replace(/T/g, 'I')];
        var hit = alts.filter(function (a) { return knownSet('Y:' + a); })[0];
        if (!hit && (!lang || !/^[A-Z]/.test(set))) continue;
        hit = hit || set;
        add('Y:' + hit + '-' + d, hit + '-' + lang + d, 'yugioh', hit === set && d === num);
      }
    }
    if (want('pokemon')) {
      re = /(^|[^0-9A-Z\/])((?:TG|GG|SV|RC)?[0-9OILSB]{1,3})\s?\/\s?((?:TG|GG|SV|RC)?[0-9OILSB]{2,3})(?![0-9])/g;
      while ((m = re.exec(t))) {
        re.lastIndex = m.index + 1;
        var fix = function (x) { var q = /^(TG|GG|SV|RC)?(.*)$/.exec(x); return (q[1] || '') + toDigits(q[2]); };
        var a = fix(m[2]), b = fix(m[3]);
        if (/^0*$/.test(a.replace(/\D/g, '')) || /^0+$/.test(b)) continue;
        add(pkKey(a, b), a + '/' + b, 'pokemon', a === m[2] && b === m[3] && m[2].length === 3);
      }
      // La barra inclinada suele leerse como 7, 1 o I; solo vale si el código existe.
      re = /(?=([0-9OILSB]{3})[0-9IL|]?[\/7IL1|]?([0-9OILSB]{3}))/g;
      while ((m = re.exec(t))) { re.lastIndex++; var pa = toDigits(m[1]), pb = toDigits(m[2]), pk = pkKey(pa, pb); if (+pa && +pb && known(pk)) add(pk, pa + '/' + pb, 'pokemon', false); }
      re = /(TG|GG|T6|7G|1G|IG)([0-9OILSB]{2})[^A-Z0-9]?(?:[\/7I1]?)(?:TG|GG|T6|7G|1G|IG)([0-9OILSB]{2})/g;
      while ((m = re.exec(t))) { var tp = m[1] === 'GG' ? 'GG' : 'TG', tk = pkKey(tp + toDigits(m[2]), tp + toDigits(m[3])); if (known(tk)) add(tk, tp + toDigits(m[2]) + '/' + tp + toDigits(m[3]), 'pokemon', false); }
      re = /\b(SWSH|SVP|SM|XY|BW)\s?(?:EN|ES|SP)?\s?([0-9OILSB]{2,3})\b/g;
      while ((m = re.exec(t))) add('K:' + m[1] + int(toDigits(m[2])), m[1] + toDigits(m[2]), 'pokemon', /^\d{3}$/.test(m[2]));
    }
    if (want('magic')) {
      // Impreso: "087/275 R" o "R 0087" y debajo "STX • EN".
      var sets = [], nums = [];
      re = /\b([A-Z0-9]{3,4})\b/g;
      while ((m = re.exec(t))) {
        [m[1], toLetters(m[1]), m[1].replace(/O/g, '0'), m[1].slice(0, 1) + toDigits(m[1].slice(1)), toLetters(m[1].slice(0, 2)) + toDigits(m[1].slice(2))].some(function (x) {
          if (/[A-Z]/.test(x) && knownSet('M:' + x)) { if (sets.indexOf(x) < 0) sets.push(x); return true; }
          return false;
        });
      }
      var lm = /\b([A-Z0-9]{3,4})\s*[^A-Z0-9\n]{0,3}\s*(EN|SP|ES|JP|JA|PT|FR|DE|IT)\b/.exec(t);
      if (lm && /[A-Z]/.test(lm[1]) && !sets.length) sets.push(lm[1]);
      re = /(^|[^0-9A-Z\/])([0-9OILSB]{3,4})(?:\s?\/\s?[0-9OILSB]{3})?(?![0-9A-Z])/g;
      while ((m = re.exec(t))) { re.lastIndex = m.index + 1; if (/\d/.test(m[2]) && !/^(19|20)\d\d$/.test(m[2])) nums.push({ n: toDigits(m[2]), sure: /^\d+$/.test(m[2]) }); }
      sets.forEach(function (s) { nums.forEach(function (n) { if (+n.n) add('M:' + s + '-' + int(n.n), s + ' ' + n.n, 'magic', n.sure && knownSet('M:' + s)); }); });
    }
    out.forEach(function (c) { c.score = (c.known ? 4 : 0) + (c.sure ? 2 : 0); });
    return out.sort(function (x, y) { return y.score - x.score; });
  }

  /* Códigos que se diferencian del leído en un solo dígito del número: [{key, code, game}]. */
  function near(c) {
    var at = c.key.indexOf('K:') === 0 ? /^(\D*)(\d+)(.*)$/ : /^(.*?)(\d+)()$/, a = at.exec(c.key.slice(2)), b = at.exec(c.code), out = [];
    if (!a || !b) return out;
    for (var i = 0; i < b[2].length; i++) for (var d = 0; d < 10; d++) {
      var n = b[2].slice(0, i) + d + b[2].slice(i + 1);
      if (n !== b[2] && +n) out.push({ key: c.key.slice(0, 2) + a[1] + int(n) + a[3], code: b[1] + n + b[3], game: c.game });
    }
    return out;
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

  function searchText(items, q, limit) {
    var w = fold(q).split(/\s+/).filter(Boolean), out = [];
    if (!w.length) return out;
    for (var i = 0; i < items.length && out.length < (limit || 40); i++) {
      var h = items[i].fold || (items[i].fold = fold(items[i].nombre + ' ' + items[i].sku));
      if (w.every(function (x) { return h.indexOf(x) >= 0; })) out.push(items[i]);
    }
    return out;
  }

  /* Precios: opción de precio que mejor calza con la ficha elegida (foil, arte alternativo...).
     entry = [nombre, edición, rareza, {tipo: usd}, productId] */
  function traits(s) {
    s = fold(s);
    return { foil: /foil|holo|etched|reverse/.test(s), alt: /alternat|parallel|full art|manga|extended|borderless|showcase|box topper|special/.test(s), jolly: /jolly/.test(s), textured: /textur/.test(s), manga: /manga/.test(s), etched: /etched/.test(s), reverse: /reverse/.test(s) };
  }
  function words(t) { return fold(t).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !/^(ingles|espanol|japones|foil|holo|reverse|promo|rare|art|alternate|alternative|full|the|of)$/.test(w); }); }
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
  /* Ordena las fichas de Bsale según cuánto calzan con la versión elegida. auto = índice de la ficha, solo si una calza claramente. */
  function suggest(entries, cand, id, tipo) {
    var r = cand.map(function (x, i) {
      var o = priceOptions(entries, x.it.nombre), me = o.filter(function (p) { return p.id === id && p.tipo === (tipo || ''); })[0] || o.filter(function (p) { return p.id === id; })[0];
      return { i: i, gap: me ? o[0].score - me.score : 99, score: me ? me.score : -99, aviso: x.aviso };
    });
    r.sort(function (a, b) { return !!a.aviso - !!b.aviso || a.gap - b.gap || b.score - a.score || a.i - b.i; });
    var a = r[0], b = r[1], ok = a && !a.aviso && a.gap === 0 && !(b && !b.aviso && b.gap === 0 && b.score === a.score);
    return { order: r.map(function (x) { return x.i; }), auto: ok ? a.i : -1 };
  }
  function potential(clp, cfg) {
    if (clp == null) return 'Revisar';
    return clp >= cfg.unidad ? 'Vender por unidad' : clp < cfg.lote ? 'Vender en lote' : 'Revisar';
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
  function totals(events) {
    var dead = {}, by = {}, order = [];
    events.forEach(function (e) { if (e.anula) dead[e.anula] = 1; });
    events.forEach(function (e) {
      if (e.anula || dead[e.id]) return;
      var k = e.sku ? 'S' + e.sku : 'N' + [e.code, e.nombre || '', e.nota || '', e.edicion || '', e.tipoPrecio || ''].join('|');
      if (!by[k]) { by[k] = Object.assign({}, e, { cantidad: 0 }); order.push(k); }
      by[k].cantidad += e.cantidad;
      ['usd', 'rareza', 'tipoPrecio', 'edicion'].forEach(function (f) { if (e[f] != null && e[f] !== '') by[k][f] = e[f]; });
    });
    return { list: order.map(function (k) { return by[k]; }), dead: dead };
  }

  var api = { GAMES: GAMES, fold: fold, parseName: parseName, buildIndex: buildIndex, parseText: parseText, match: match, near: near, candidates: candidates, searchText: searchText, priceOptions: priceOptions, versions: versions, rarity: rarity, suggest: suggest, potential: potential, parseTemplate: parseTemplate, totals: totals };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Cards = api;
})(this);
