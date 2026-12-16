# Contexto del proyecto (para Claude)

Sitio estático en **GitHub Pages** para que el grupo elija el Airbnb del convivio navideño y armen
el presupuesto. Copia adaptada de `DvidMiguel/descanso-navideno`. **Primero móvil**. Interfaz en **español**.

- URL: https://dvidmiguel.github.io/gavsc-convivio/
- Deploy: GitHub Pages desde `main` / raíz. Sin build, sin npm: HTML + CSS + JS (módulo ES).
- Caché: GitHub Pages manda `max-age=600`. Al cambiar `js/app.js` o `css/estilos.css`, subir el `?v=` en `index.html` para que los teléfonos tomen la versión nueva.
- Una sola noche: **16→17 o 17→18 de diciembre de 2026**.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Cabecera con las 7 caras (`#caras`, se llena desde el JSON), `nav`, `main`, `footer#pie` |
| `css/estilos.css` | Tema navideño (crema/rojo/verde; modo oscuro verde bosque), nieve; al final, estilos del convivio |
| `js/app.js` | Toda la lógica |
| `js/config.js` | `FIREBASE` (mismo proyecto que descanso-navideno) o `null` = modo local |
| `data/lugares.json` | `titulo, subtitulo, personas[{id,nombre,foto}], dividirEntre, fechas, etiquetas, categorias[{id,icono,nombre}], lugares` |
| `img/avatar/<id>.jpg` | Caras recortadas de la foto del grupo (240 px) |
| `clave.html` | Huella de la palabra secreta (usa el mismo `APP` que `app.js`) |

Personas (izq→der en la foto): carlitos, deivid, robert, rodris, jose, juank, benja.

## Modelo

Cada lugar: `id`, `etiqueta`, `nombre`, `link`, `precio` (**número**, total de la noche; `num()` también
lee textos tipo "$150"), `fechas`, `notas`, `fotos`, opcional `noDisponible`. No hay secciones: todo es Airbnb.

Estado compartido `S` (Firestore en `espacios/<huella>/...` o `localStorage`):
- `cambios/{id}`, `propios/{id}`, `fotos/{auto}`: igual que en descanso-navideno.
- `gastos/{id}` → `{categoria, concepto, monto (número, total del grupo), t, por}`.
- `compartido/favoritos` → `{ favs: {lugarId: {persona: bool}} }`.

`APP = "gavsc-convivio"` genera `KEY*` y la sal de la huella (`APP + ":" + palabra`).

## Reglas de negocio

- Solo se dice **favorito** (no "like"). Favoritos = lugares con ≥1 ⭐; orden: no disponibles al final,
  más ⭐, más barato, nombre (`ranking()`). `ganador()` = primero disponible.
- Presupuesto: Airbnb = precio del `ganador()`; gastos agrupados por categoría con subtotal;
  resumen: cada categoría, "Total gastos", Airbnb, Total general; cada uno con total y ÷`dividirEntre` (hoy **7**).
- Tarjeta Airbnb: caja "Total" y "Por persona (÷dividirEntre)".

## Flujo para agregar un Airbnb (Claude)

Con el entorno "Descanso y convivio (Airbnb)" (permite www.airbnb.com.sv, www.airbnb.com, a0.muscache.com,
dvidmiguel.github.io) se puede leer el anuncio: `curl` de la página → JSON en `<script id="data-deferred-state-0">`
(título, descripción, reglas, comodidades, fotos `a0.muscache.com/im/pictures/...`). El precio no viene en ese
HTML: abrir con Playwright, esperar ~12 s y buscar "$… USD Por 1 noche". Fotos de Airbnb: bajar con `?im_w=1200`,
elegir 4–7 con hojas de contacto, `thumbnail((1000,1000))`, JPEG 82 (no necesitan recorte). Si el usuario manda
capturas en vez de link:

Igual que en descanso-navideno: recortar capturas (primer píxel no blanco + 5 % por lado,
`thumbnail((1000,1000))`, JPEG 82) en `img/lugares/<id>/`, agregar al final de `lugares`
(`ensure_ascii=False, indent=2`), `precio` como número, link sin rastreo con `check_in`/`check_out`
de la noche elegida (diciembre 2026) y `guests=7&adults=7` (somos 7), notas solo de lo visible + "Confirmar
disponibilidad y precio final en Airbnb." Probar con Playwright en móvil (`config.js` → `null`
interceptando la ruta). Commit en español y push a `main`.

Nunca pedir ni escribir la palabra secreta ni la huella.
