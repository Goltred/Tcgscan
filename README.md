# Inventario de cartas

App web instalable (PWA) para inventariar cartas sueltas. Escribes el nombre de la carta, eliges la versión por su imagen, ingresas la cantidad y al final descargas un Excel para cargar el stock en Bsale.

**Este repositorio es público: solo lleva código y el catálogo público de cartas.** No subas la plantilla de Bsale ni los respaldos (el `.gitignore` bloquea .xls, .xlsx, .csv y .json, salvo `datos/`).

## Publicar
1. El código va en la raíz de la rama principal de este repositorio.
2. Settings → Pages → "Deploy from a branch" → esa rama / `(root)` → Save. Cada cambio en la rama se publica solo.
3. Abre `https://goltred.github.io/Tcgscan/` en el celular.
4. Android: menú ⋮ → Instalar app. iPhone: Compartir → Agregar a inicio, y úsala desde el ícono.

## Preparar cada celular
1. Ajustes → Cargar plantilla: la plantilla de Toma de inventario de Bsale.
2. Revisa el valor del dólar y los montos de "por unidad" y "en lote".

## Usar
1. Escribe el nombre o el código. Puedes elegir un juego y filtrar por rareza, edición o "Solo con ficha en Bsale".
2. Toca la imagen igual a tu carta. Toca la imagen grande para ampliarla.
3. Elige la terminación (Normal, Foil, Reverse…) y el idioma, revisa la ficha de Bsale, ingresa la cantidad y toca Agregar.
4. En Lista puedes corregir cantidades y descargar el Excel.

## Pasar a Bsale
1. Productos → Stock → Importar → "Copiar desde Excel". Pega la hoja **Stock** completa, con títulos.
2. Elige la sucursal y **Recepcionar** (suma). Prueba primero con una carta.
3. Las cartas sin ficha van en **Fichas nuevas**, con las columnas de la planilla de productos de Bsale. Completa precio e impuesto, créalas y después carga **Stock fichas nuevas**. Nunca marques la opción de eliminar productos existentes.
4. Toca "Ya lo cargué en Bsale" para no cargar dos veces lo mismo.

La app no se conecta con Bsale. Las imágenes necesitan internet; lo demás funciona sin conexión después de abrir cada juego una vez.

## Cajas
- "Caja actual", sobre el buscador, define dónde queda lo que vas agregando.
- En la pestaña Cajas ves el contenido de cada una, buscas en todas, mueves cartas, cambias nombres y marcas las terminadas.
- "Sacar" descuenta de la caja lo que se vendió. La app no se entera de las ventas de Bsale.

## Fichas nuevas y limpieza
- Al cargar otra vez la plantilla, la app busca la ficha de las cartas de la lista que no tenían. Asigna las que calzan con seguridad y pregunta por las que tienen varias posibles.
- Ajustes → Limpiar datos locales borra la lista, las fichas o los ajustes de ese equipo. Antes de borrar la lista descarga un respaldo.

## Archivos
- `cards.js`: códigos de cada juego, buscador, cruce con Bsale y precios. `app.js`: pantallas y Excel.
- `datos/`: nombre, edición, rareza, imagen y precio de TCGplayer de las cartas de cada juego. Se rehace con `herramientas/armar_precios.js` y luego `herramientas/armar_catalogo.js`; al subirlo, los celulares toman los precios nuevos solos.
- `vendor/`: SheetJS 0.18.5 (Apache-2.0).
- Al cambiar el código, cambia `CACHE` en `sw.js` para que los celulares bajen la versión nueva.
- La versión anterior, con cámara, está en el commit c175331.
