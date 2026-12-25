/* Descarga precios y rareza desde TCGCSV (datos de TCGplayer) y arma un archivo por juego para la app.
   Uso: node armar_precios.js <carpeta de cards.js> <carpeta de salida> [juegos...]
   TCGCSV pide no sincronizar más de una vez al día y esperar 100 ms entre consultas. */
'use strict';
const fs = require('fs'), path = require('path');
const [, , appDir, outDir, ...only] = process.argv;
const C = require(path.resolve(appDir, 'cards.js'));
const CATS = { digimon: 63, onepiece: 68, yugioh: 2, pokemon: 3, magic: 1, dragonball: 80, gundam: 86, riftbound: 89 };
const cache = path.join(outDir, 'cache');
fs.mkdirSync(cache, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  const f = path.join(cache, url.replace(/\//g, '_') + '.json');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f));
  for (let i = 0; ; i++) {
    await wait(100);
    try {
      const r = await fetch('https://tcgcsv.com/tcgplayer/' + url, { headers: { 'User-Agent': 'CardInventory/0.1.0' } });
      if (r.status === 404 || r.status === 403) { console.error(r.status, url); return []; }
      if (!r.ok) throw new Error(r.status);
      const j = (await r.json()).results; fs.writeFileSync(f, JSON.stringify(j)); return j;
    } catch (e) { if (i >= 3) throw e; await wait(3000 * (i + 1)); }
  }
}
(async () => {
  for (const g of only.length ? only : Object.keys(CATS)) {
    const groups = await get(CATS[g] + '/groups'), cartas = {}, sets = {}; let n = 0, sin = 0; const bad = [];
    for (const gr of groups) {
      const prods = await get(CATS[g] + '/' + gr.groupId + '/products'), pr = {};
      for (const p of await get(CATS[g] + '/' + gr.groupId + '/prices')) {
        const v = p.marketPrice ?? p.midPrice ?? p.lowPrice;
        if (v != null) (pr[p.productId] = pr[p.productId] || {})[p.subTypeName] = v;
      }
      for (const p of prods) {
        const x = {}; (p.extendedData || []).forEach(d => { x[d.name] = d.value; });
        if (!x.Number) continue;
        const num = x.Number.trim(), ab = (gr.abbreviation || '').toUpperCase(); let key;
        if (g === 'magic') { const m = /^\d+/.exec(num); if (m && ab) key = 'M:' + ab + '-' + parseInt(m[0], 10); }
        else { const c = g === 'riftbound' ? null : C.parseName(num + ' x'); if (c) key = c.key; else if (g === 'riftbound') { const m = /(\d+[a-z*]*)(?:\/|$)/i.exec(num); if (m && ab) key = 'R:' + ab + '-' + m[1].replace(/^0+(?=\d)/, ''); } else if (g === 'pokemon' && /^\d+$/.test(num) && ab) key = 'K:' + ab + parseInt(num, 10); }
        if (!key) { sin++; if (bad.length < 12) bad.push(num + ' [' + ab + '] ' + p.name); key = 'X:' + num; } // no se cruza con Bsale, pero se puede buscar
        if (g === 'magic' || g === 'yugioh') sets[key.split('-')[0]] = 1;
        (cartas[key] = cartas[key] || []).push([p.name, gr.name, x.Rarity || '', pr[p.productId] || {}, p.productId, num]); n++;
      }
    }
    const out = path.join(outDir, 'precios_' + g + '.json');
    fs.writeFileSync(out, JSON.stringify({ tipo: 'gd-precios', juego: g, fecha: new Date().toISOString().slice(0, 10), fuente: 'TCGplayer vía tcgcsv.com', sets, cartas }));
    console.log(g, 'ediciones', groups.length, 'cartas', n, 'códigos', Object.keys(cartas).length, 'sin código', sin, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB', bad);
  }
})().catch(e => { console.error(e); process.exit(1); });
