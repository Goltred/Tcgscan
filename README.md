# Escáner de cartas

App web instalable (PWA) para inventariar cartas sueltas con la cámara del celular. Lee el código impreso, busca la ficha de Bsale con ese código, muestra rareza y precio de referencia, y arma un Excel con las cantidades. La lectura se hace en el teléfono: las fotos no se envían a ninguna parte.

**Este repositorio es público: solo lleva código y el catálogo público de cartas.** No subas la plantilla de Bsale ni los respaldos (el `.gitignore` bloquea .xls, .xlsx, .csv y .json, salvo `datos/`).

## Publicar
1. El código va en la raíz de la rama principal de este repositorio.
2. Settings → Pages → "Deploy from a branch" → esa rama / `(root)` → Save. Cada cambio en la rama se publica solo.
3. Abre `https://goltred.github.io/Tcgscan/` en el celular. La cámara solo funciona con https.
4. Android: menú ⋮ → Instalar app. iPhone: Compartir → Agregar a inicio, y úsala desde el ícono.

## Preparar cada celular
1. Ajustes → Cargar plantilla: la plantilla de Toma de inventario de Bsale.
2. Revisa el valor del dólar y los montos de "por unidad" y "en lote".

## Usar
1. Elige el juego. "Todos" también funciona, pero es más lento y se equivoca más.
2. Pon la carta completa dentro del marco, con buena luz y sin reflejos, y toca "Tomar foto". Se usa una sola foto para todos los intentos: apenas vibra, ya puedes mover el celular. Si no la lee, usa "Acercar al código".
3. Tu foto aparece junto a las imágenes de cada versión, con la más parecida primero. Toca la que sea igual a tu carta; toca la imagen grande para ampliarla.
4. Elige la terminación (Normal, Foil, Reverse…) mirando el brillo: por la imagen no se distingue. Revisa la ficha de Bsale propuesta y la cantidad, y toca Agregar.
5. Lista → Descargar Excel. Trae las cartas con ficha, las fichas por crear y el registro.

La app no modifica Bsale. Las imágenes necesitan internet (se bajan de TCGplayer; tu foto no sale del teléfono); lo demás funciona sin conexión después de escanear la primera carta.

## Archivos
- `cards.js`: códigos de cada juego, cruce con Bsale y precios. `reader.js`: recorte y lectura. `match.js`: parecido entre la foto y las imágenes. `app.js`: pantallas.
- `datos/`: nombre, edición, rareza, imagen y precio de TCGplayer de las cartas de cada juego. Se rehace con `herramientas/armar_catalogo.js`; al subirlo, los celulares toman los precios nuevos solos.
- `vendor/`: SheetJS 0.18.5 y Tesseract.js 7.0.0 (Apache-2.0).
- Al cambiar el código, cambia `CACHE` en `sw.js` para que los celulares bajen la versión nueva.
