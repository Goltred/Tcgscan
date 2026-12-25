/* Arma datos/<juego>.json (nombre, edición, rareza, imagen y precio en US$ por terminación) desde los archivos precios_*.json.
   Uso: node herramientas/armar_catalogo.js <carpeta con precios_*.json> */
'use strict';
const fs = require('fs'), path = require('path'), out = path.join(__dirname, '..', 'datos');
for (const f of fs.readdirSync(process.argv[2]).filter(f => /^precios_\w+\.json$/.test(f))) {
  const j = JSON.parse(fs.readFileSync(path.join(process.argv[2], f))), ed = [], pos = {}, cartas = {};
  for (const k in j.cartas) cartas[k] = j.cartas[k].map(e => { if (!(e[1] in pos)) { pos[e[1]] = ed.length; ed.push(e[1]); } return [e[0], pos[e[1]], e[2], Object.keys(e[3]).map(t => e[3][t] == null ? t : t + '=' + e[3][t]).join('|'), e[4], e[5] || '']; });
  fs.writeFileSync(path.join(out, j.juego + '.json'), JSON.stringify({ tipo: 'gd-catalogo', juego: j.juego, fecha: j.fecha, sets: j.sets || {}, ediciones: ed, cartas }));
}
