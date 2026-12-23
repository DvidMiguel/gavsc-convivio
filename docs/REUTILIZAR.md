# Base reutilizable: cómo están hechas `descanso-navideno` y `gavsc-convivio`

> **Para Claude Code:** este documento describe a fondo dos micro‑apps que ya funcionan, para que
> reutilices su arquitectura, código, diseño y aprendizajes en un proyecto **nuevo** (en otro repositorio).
> No describe la app nueva; el usuario te la explicará. Toma de aquí lo que sirva.
> Código de referencia (léelo con `gh api` o clonándolo si te dan acceso):
> - `DvidMiguel/gavsc-convivio`, la versión más completa y reciente → https://dvidmiguel.github.io/gavsc-convivio/
> - `DvidMiguel/descanso-navideno`, la original para una pareja → https://dvidmiguel.github.io/descanso-navideno/
>
> Regla de oro del usuario: **nunca pedir ni escribir la palabra secreta ni su huella** (ni en chat, ni en
> commits, ni en código). El usuario las genera y las pega él en Firebase.

---

## 1. Qué son

| | descanso-navideno | gavsc-convivio |
|---|---|---|
| Para qué | Una pareja ("Ella" y "Yo") elige dónde pasar el descanso navideño | 7 amigos eligen el Airbnb del convivio y arman el presupuesto |
| Personas | 2 (Ella / Yo) | 7, elegidas tocando su cara |
| Pestañas | Secciones del JSON (Airbnb, Montaña, Playa) + ⭐ Favoritos | 🏡 Airbnb · ⭐ Favoritos · 💰 Presupuesto |
| Favoritos | Likes de cada uno + **orden manual arrastrando** | ⭐ de cada uno; **ranking automático** (más ⭐ → más barato → nombre) |
| Extra | — | Presupuesto por categorías ÷ N, resumen expandible, podio oro/plata/bronce |

Ambas nacieron de un artefacto HTML de Claude y se convirtieron en sitios estáticos. Las dos funcionan
en tiempo real entre teléfonos **sin servidor propio y sin login de Google**: basta el link y la palabra secreta.

---

## 2. Principios de diseño (mantenerlos)

- **Sitio estático en GitHub Pages**, desde `main` / raíz. Cada push se publica en ~1–2 min.
- **Sin build, sin npm, sin frameworks**: HTML + CSS + un solo `js/app.js` como **módulo ES**, escrito a mano.
  Librerías externas solo si hacen falta y **copiadas localmente** en `js/vendor/` (los CDN pueden fallar);
  la excepción es el SDK de Firebase, que se importa dinámicamente desde gstatic.
- **Móvil primero** (se usa casi siempre desde el iPhone del usuario). En PC también funciona.
- **Toda la interfaz en español**, tono cercano y con emojis 🎄🙂.
- **Datos base en un JSON** del repo (`data/*.json`), y encima un **estado compartido** editable desde el
  teléfono que **tiene prioridad** sobre el JSON.
- **Dos modos de almacenamiento con la misma interfaz** (`store`): local (`localStorage`) o compartido
  (Firestore). Se cambia con una línea en `js/config.js`.
- Archivo `.nojekyll` en la raíz (para que Pages sirva todo tal cual).
- `<meta name="robots" content="noindex">` en las páginas.

---

## 3. Estructura de archivos (convivio)

```
index.html              ← esqueleto: header (caras + título), nav, main, footer#pie; carga Sortable y app.js?v=…
css/estilos.css         ← tema navideño claro/oscuro, nieve, tarjetas, diálogos, presupuesto, podio
js/app.js               ← TODA la lógica (~570 líneas)
js/config.js            ← export const FIREBASE = {...} | null
js/vendor/Sortable.min.js ← SortableJS 1.15.2 local
data/lugares.json       ← título, personas, divisor, fechas sugeridas, etiquetas, categorías y lugares
img/avatar/<id>.jpg     ← cara de cada persona (240 px, recortada de una foto de grupo)
img/lugares/<id>/1.jpg… ← fotos de cada lugar (1 = portada), ≤1000 px, JPEG 82
clave.html              ← calcula la huella de la palabra secreta (en el teléfono, no envía nada)
extras/itinerario.html  ← plantilla de imagen "Guía Navideña" (línea de tiempo) + extras/itinerario-png.js
README.md               ← guía para humanos (agregar datos, activar Firebase)
CLAUDE.md               ← contexto para Claude
.nojekyll
```

`index.html` (completo, es así de corto):

```html
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#c62828">
<meta name="robots" content="noindex">
<title>Convivio GAVSC</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎄</text></svg>">
<link rel="stylesheet" href="css/estilos.css?v=20261216b">
</head>
<body>
<header>
  <div class="caras" id="caras"></div>
  <h1 id="titulo">🎄 Convivio GAVSC 🎄</h1>
</header>
<nav id="nav"></nav>
<main id="main"><p class="cargando">Cargando…</p></main>
<footer id="pie"></footer>
<script src="js/vendor/Sortable.min.js"></script>
<script type="module" src="js/app.js?v=20261216b"></script>
</body>
</html>
```

---

## 4. Acceso con palabra secreta + tiempo real (lo más valioso para reutilizar)

### 4.1 Idea

- No hay cuentas ni login de Google (el usuario **prefiere palabra secreta**).
- Todos los que tienen **el link + la palabra** ven y editan **los mismos datos en tiempo real**.
- La palabra **nunca se guarda ni se envía**: se calcula su **huella** (SHA‑256) en el navegador y solo
  la huella viaja y se guarda en `localStorage` del teléfono.
- Los datos viven en Firestore bajo `espacios/<huella>/...`. Las **reglas** de Firestore solo permiten
  leer/escribir si la huella del path es una de las autorizadas. Si alguien escribe otra palabra, Firestore
  responde `permission-denied` y la app le pide la palabra de nuevo.

### 4.2 Huella (idéntica en `app.js` y `clave.html`)

```js
const APP = "gavsc-convivio";      // ← CAMBIAR en cada proyecto nuevo (app.js Y clave.html)
async function huella(palabra) {
  const t = palabra.trim().toLowerCase().replace(/\s+/g, " ");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(APP + ":" + t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
```

- Normaliza: sin espacios extra y en minúsculas (así "Feliz Navidad " = "feliz navidad").
- La **sal** es `APP + ":"`, así la misma palabra da otra huella en otro proyecto → datos separados.
  (En descanso la sal es el texto fijo `"descanso-navideno:"`, con la misma normalización.)
- `clave.html` es una página mínima: input password → **Calcular** → textarea con la huella → **Copiar**.
  El usuario la abre en el sitio publicado y pega la huella en las reglas.

### 4.3 Reglas de Firestore (un solo proyecto Firebase para varias apps)

Las dos apps comparten el **mismo proyecto Firebase** (`descanso-navideno`). Cada app tiene su palabra, y las
reglas aceptan una lista de huellas:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /espacios/{clave}/{document=**} {
      allow read, write: if clave == 'HUELLA_DESCANSO' || clave == 'HUELLA_CONVIVIO';
    }
  }
}
```

Para una app nueva en el mismo proyecto: el usuario genera la huella con el `clave.html` de la nueva app y
**agrega** `|| clave == 'HUELLA_NUEVA'` (Firebase Console → Firestore → Reglas → Publicar). No hace falta
crear otro proyecto ni tocar `config.js` (la config es la misma; **la apiKey web no es secreta**, lo que
protege los datos son las reglas).

### 4.4 Flujo de arranque (Firebase)

1. `fetch("data/lugares.json", {cache:"no-cache"})`, llena `DATA`, `PERSONAS`, divisor, caras del header.
2. Si `FIREBASE` existe, se carga el SDK 10.12.2 con **import dinámico**:
   ```js
   const base = "https://www.gstatic.com/firebasejs/10.12.2/";
   const { initializeApp } = await import(base + "firebase-app.js");
   const F = await import(base + "firebase-firestore.js");
   const db = F.getFirestore(initializeApp(FIREBASE));
   ```
3. **Palabra**: si hay huella guardada (`KEY_CLAVE`), se valida con `getDoc(doc(db,"espacios",clave))`.
   `permission-denied` → se borra y se pide de nuevo con el mensaje "Esa no es la palabra 😿". Otro error →
   pantalla de error. Pantalla de login: tarjeta centrada, input password, botón "Entrar 🎄".
4. **¿Quién eres?**: si no hay `KEY_QUIEN` válido, se muestra la cuadrícula de caras ("¿Quién eres? Toca tu
   cara 👇"); se guarda **por dispositivo**.
5. **Suscripciones en tiempo real** (`onSnapshot`) a cada colección; cada cambio actualiza `S[nombre]` y
   llama `renderSoon()`.
6. Pie: "Compartido · Entraste como Deivid · **Cambiar**" (Cambiar borra clave y quién, y recarga).

Sin Firebase (`FIREBASE = null`): todo va a `localStorage[KEY]` y el pie dice "Solo en este teléfono".

### 4.5 El adaptador `store` (mismo contrato en los dos modos)

```js
// Firestore
const ruta = (...p) => [db, "espacios", clave, ...p];
const favDoc = F.doc(...ruta("compartido", "favoritos"));
const coleccion = nombre => F.onSnapshot(F.collection(...ruta(nombre)), s => {
  const o = {}; s.forEach(d => { o[d.id] = d.data(); }); S[nombre] = o; renderSoon();
}, e => console.error(e));
["cambios", "propios", "fotos", "gastos"].forEach(coleccion);
F.onSnapshot(favDoc, d => { S.favs = (d.exists() && d.data().favs) || {}; renderSoon(); });

return {
  setCambio:     (id, o) => F.setDoc(F.doc(...ruta("cambios", id)), o, { merge: true }).catch(aviso),
  guardarPropio: p => F.setDoc(F.doc(...ruta("propios", p.id)), p, { merge: true }).catch(aviso),
  borrarPropio:  id => F.deleteDoc(F.doc(...ruta("propios", id))).catch(aviso),
  addFoto: (lugar, data) => F.addDoc(F.collection(...ruta("fotos")), { lugar, data, t: Date.now() }).catch(aviso),
  setFav: (id, q, v) => F.setDoc(favDoc, { favs: { [id]: { [q]: v } } }, { merge: true }).catch(aviso),
  guardarGasto:  g => F.setDoc(F.doc(...ruta("gastos", g.id)), g, { merge: true }).catch(aviso),
  borrarGasto:   id => F.deleteDoc(F.doc(...ruta("gastos", id))).catch(aviso)
};
// Local: mismas funciones que mutan S, guardan JSON en localStorage[KEY] y llaman renderSoon()
```

- `aviso(e)` = `alert("No se pudo guardar 😿\n" + mensaje)`.
- Cada **elemento editable es un documento** (`merge:true`) → dos personas editando cosas distintas no se pisan.
- Los favoritos de todos van en **un solo documento** con mapa anidado `{favs:{lugarId:{persona:true}}}`,
  escrito con merge para no borrar los de otros.

### 4.6 No redibujar mientras alguien interactúa

```js
let pendiente = false, arrastrando = false;
function renderSoon() {
  if (arrastrando || document.querySelector("form.open, dialog[open]")) { pendiente = true; return; }
  render();
}
function alTerminar() { if (pendiente) { pendiente = false; render(); } }   // al cerrar form/diálogo/arrastre
```

Así un cambio que llega de otro teléfono no te borra lo que estás escribiendo.

### 4.7 Claves de `localStorage` (¡ojo con colisiones!)

Todo lo publicado en `dvidmiguel.github.io/*` **comparte el mismo localStorage**. Cada app usa su prefijo:

```js
const KEY = APP + "-datos", KEY_QUIEN = APP + "-quien", KEY_CLAVE = APP + "-clave";
```

Claves ya usadas (no repetir): `descanso-navidad-gh-v2`, `descanso-navidad-gh-v1`, `descanso-navidad-quien`,
`descanso-navidad-clave`, `gavsc-convivio-datos`, `gavsc-convivio-quien`, `gavsc-convivio-clave`.

### 4.8 Límites honestos del modelo de seguridad

- Protege contra quien **no tiene la palabra**; no hay permisos por persona (cualquiera con la palabra puede
  editar o borrar todo, y "¿quién eres?" es confianza, no autenticación).
- Si alguien obtiene la huella (p. ej. de su localStorage) puede entrar sin la palabra.
- Una palabra fácil de adivinar es débil. Para una lista de pareja/amigos es más que suficiente.
- Documentos de Firestore máx. ~1 MiB: por eso las fotos subidas se reducen (ver 6.6).

---

## 5. Modelo de datos

### 5.1 JSON base (convivio)

```json
{
  "titulo": "Convivio GAVSC",
  "personas": [{ "id": "carlitos", "nombre": "Carlitos", "foto": "img/avatar/carlitos.jpg" }, "..."],
  "dividirEntre": 7,
  "fechas": ["Sáb 26→Dom 27", "16→17", "17→18"],          // sugerencias (<datalist>)
  "etiquetas": ["Ciudad", "Montaña", "Playa", "Otro"],     // filtro por chips + rotar con 🏷️
  "categorias": [{ "id": "comida", "icono": "🍗", "nombre": "Comida" }, "..."],
  "lugares": [{
    "id": "casa-a-juayua", "etiqueta": "Montaña", "nombre": "Casa A · Juayúa",
    "link": "https://www.airbnb.com.sv/rooms/…?check_in=…&check_out=…&guests=7&adults=7",
    "precio": 140, "fechas": "17→18",
    "notas": "Línea 1 · ★ 5.0 · Favorito entre huéspedes\nHasta 8 huéspedes · 3 habitaciones · 7 camas…\n…",
    "fotos": ["img/lugares/casa-a-juayua/1.jpg", "…"],
    "noDisponible": false
  }]
}
```

descanso usa además `secciones:[{id,icono,nombre}]` y cada lugar tiene `seccion` (las pestañas salen de ahí).

### 5.2 Estado compartido `S` (encima del JSON)

| Ruta Firestore (`espacios/<huella>/…`) | Contenido | Uso |
|---|---|---|
| `cambios/{id}` | campos editados de un item del JSON, `noDisponible`, `oculto` (borrado), `etiqueta` | **Pisan al JSON** |
| `propios/{id}` | items creados desde el teléfono (`id: "u"+Date.now()`, `creadoPor`) | Se suman a la lista |
| `fotos/{auto}` | `{lugar, data (base64 JPEG ≤640 px), t}` | Fotos extra por item |
| `gastos/{id}` | `{categoria, concepto, monto, t, por, orden?}` | Presupuesto |
| `compartido/favoritos` | `{favs: {id: {persona: bool}}}` (descanso: `{likes:{…}, orden:[ids]}`) | Favoritos/likes |

Combinación (patrón clave, función `items()`):

```js
const base = DATA.lugares.map(x => ({ ...x, propio: false }));
const prop = Object.entries(S.propios).filter(([, x]) => String(x.nombre || "").trim())
  .map(([id, x]) => ({ ...x, id, propio: true }));
return base.concat(prop).map(x => {
  const y = { ...x, ...(S.cambios[x.id] || {}) };                       // cambios pisan
  y.fotos = (x.fotos || []).concat(fotosExtraOrdenadasPor_t(x.id));
  y.precioN = num(y.precio);
  y.de = Object.keys(PERSONAS).filter(k => (S.favs[x.id] || {})[k]);    // quiénes lo marcaron
  y.mio = !!(S.favs[x.id] || {})[quien];
  return y;
}).filter(y => !y.oculto);
```

Consecuencia importante: lo editado con ✏️ desde la web **manda sobre el JSON**, y Claude no puede verlo ni
cambiarlo (no tiene la palabra). Si el usuario ve un dato distinto al del JSON, es por eso.

Editar guarda **solo los campos que cambiaron**. Borrar un item del JSON = `setCambio(id,{oculto:true})`;
borrar un propio = `deleteDoc`.

---

## 6. Interfaz y funciones (qué hay y cómo se ve)

### 6.1 Cabecera
- **Caras superpuestas** (`.caras img`: círculo, borde dorado 3px, `margin-left:-12px`, sombra) generadas
  desde `DATA.personas`. En descanso, fotos de los dos con **gorros navideños en SVG** encima.
- Título rojo serif con 🎄 a los lados. (Se quitó el subtítulo a pedido del usuario.)

### 6.2 Navegación
- `nav` **sticky** con botones píldora (borde verde; activa = fondo rojo, texto blanco), scroll horizontal,
  borde inferior punteado. La pestaña activa va en el **`#hash`** (`history.replaceState`) para que al
  recargar o compartir el link se abra la misma.

### 6.3 Tarjeta (card)
- **Galería deslizable**: `display:flex; overflow-x:auto; scroll-snap-type:x mandatory`, imágenes `flex:0 0 100%`,
  aspecto **3/2** (las fotos horizontales no se recortan), contador "1/N" abajo a la izquierda, botón
  "＋ Foto" abajo a la derecha (sube foto desde el teléfono). Sin fotos: "📷 Agregar foto".
- **Flechas ‹ › solo en PC**: ocultas por CSS salvo `@media (hover:hover) and (pointer:fine)`. Usan una
  variable `dest` para que varios clics rápidos no se pierdan:
  ```js
  let dest = null, t = 0;
  const mover = d => {
    const k = dest != null ? dest : Math.round(g.scrollLeft / g.clientWidth);
    dest = (k + d + n) % n;
    g.scrollTo({ left: dest * g.clientWidth, behavior: "smooth" });
    clearTimeout(t); t = setTimeout(() => { dest = null; }, 700);
  };
  ```
- Título verde; **caja de precio** con dos recuadros: "Total" (rojo) y "Por persona (÷N)" (verde).
- **Chips**: 🚫 No disponible · 🏷️ etiqueta · 📅 fechas.
- "⭐ N Favorito de" + **caritas** de quienes lo marcaron (24 px, borde dorado).
- **Notas enriquecidas** (`notaRica`), sin cambiar el texto guardado: de la 1.ª línea saca "★ 4.9",
  "Favorito entre huéspedes", "Superanfitrión" como **pastillas doradas**; la línea "Hasta N huéspedes…" va
  en un **recuadro** con borde verde resaltando huéspedes y camas en negrita; el resto es la descripción
  (`white-space:pre-wrap`, `\n` = salto).
- **Botones**: "Ver en Airbnb" (link seguro con `safeUrl`, `target=_blank rel=noopener noreferrer`) ·
  🏷️ rota etiqueta · ✏️ editar (diálogo) · 🚫/✅ disponible · ☆/⭐ mi favorito · 🗑️ eliminar (con `confirm`).
- No disponibles: en **gris** (`filter:grayscale(1); opacity:.55`) y **al final**.
- Filtro por etiqueta con chips arriba ("Todos", "Montaña", …).

### 6.4 Agregar desde el teléfono
- Botón ancho con borde dorado punteado "＋ Agregar …" que despliega un `form` (nombre*, link, precio,
  fechas con `<datalist>`, etiqueta `<select>`, notas, foto opcional). Valida nombre no vacío.

### 6.5 Diálogos
- Helper `dialogo(titulo, construir(f, campo), alGuardar(valores))` con `<dialog>` nativo + `showModal()`,
  tarjeta redondeada, backdrop oscuro, botones Cancelar / Guardar. Al cerrarse llama `alTerminar()`.

### 6.6 Fotos subidas
- `shrink(file, cb)`: FileReader → Image → canvas máx. **640 px** → `toDataURL("image/jpeg", .7)` → se guarda
  base64 en `fotos/` (cabe en un documento de Firestore).

### 6.7 Favoritos
- convivio: **lista compacta** (`.fila`: número, miniatura 64 px, nombre, "$X total · $Y c/u", chips en texto,
  ⭐N + caritas, "Ver ↗", botón ☆/⭐). **Ranking**:
  ```js
  items().filter(i => i.de.length).sort((a, b) =>
    (a.noDisponible?1:0) - (b.noDisponible?1:0) || b.de.length - a.de.length || precio(a) - precio(b) ||
    String(a.nombre).localeCompare(String(b.nombre), "es"));
  ```
  **Podio**: #1 dorado y más grande (número 42 px con degradado oro, foto 84 px, borde y brillo dorado, 🏆),
  #2 plata, #3 bronce (`.fila.p1/.p2/.p3`). No disponibles sin número ("–").
- descanso: misma fila, pero el orden es **manual arrastrando ☰** (SortableJS) y se guarda en `orden:[ids]`.

### 6.8 Ordenar arrastrando (SortableJS, funciona bien en iPhone)

```js
Sortable.create(contenedor, {
  handle: ".asa", animation: 160, forceFallback: true, fallbackTolerance: 3,
  ghostClass: "sortable-ghost", chosenClass: "sortable-chosen",
  onStart: () => { arrastrando = true; },
  onEnd: () => {
    arrastrando = false;
    [...contenedor.children].forEach((f, k) => { /* guardar orden k de f.dataset.id si cambió */ });
    pendiente = false; render();
  }
});
```
CSS de la asa: `cursor:grab; touch-action:none; user-select:none; -webkit-user-select:none`.
Orden al leer: `(a.orden ?? Infinity) - (b.orden ?? Infinity) || a.t - b.t` (los nuevos van al final).

### 6.9 Presupuesto (convivio)
- Caja "🏡 Airbnb" con el **#1 del ranking** y su precio.
- "＋ Agregar gasto" → diálogo (categoría, concepto, monto total del grupo).
- Una **caja por categoría** (solo las que tienen gastos): cada gasto con ☰ (ordenar), concepto, "Lo agregó X",
  **monto total y debajo "$Y c/u"**, ✏️ y 🗑️; **Subtotal** "$total · $c/u".
- **Resumen** (caja con borde dorado): tabla Total / Por persona; cada categoría es una fila **desplegable**
  (▸/▾, cantidad de gastos) que muestra el detalle en el mismo orden; botón "▾ Expandir / ▴ Contraer" para
  todas; "Total gastos" (si hay >1 categoría), Airbnb y **Total general** (rojo, negrita, borde dorado).
  Lo desplegado se guarda en un `Set` de módulo para sobrevivir a los redibujos en tiempo real.
- Dinero: `num()` acepta `160`, `"$160.50"`, `"1,200"`; `dinero()` → `$1,234` o `$12.50`; `cu(n)` = n ÷ N
  con 2 decimales.

### 6.10 Detalles móviles
- `viewport-fit=cover` + `env(safe-area-inset-*)` en `:root` y nav sticky.
- Botones grandes, `inputMode:"decimal"` en montos, imágenes `loading="lazy"`.
- "¿Quién eres?" en **flex-wrap** con botones de 74 px y fotos de 66 px (una grilla fija se cortaba).

---

## 7. Diseño visual (tema navideño)

Variables (claro / oscuro automático con `prefers-color-scheme`, y forzable con `data-theme`):

```css
:root{--bg:#fff8ee;--card:#ffffff;--ink:#2b2b2b;--red:#c62828;--green:#1b5e3b;--gold:#c99a10;--mut:#6b6b6b;--line:#eadfc8}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0f2a1d;--card:#16392a;--ink:#f6efe0;--red:#ef5350;--green:#8fd3a8;--gold:#f2c94c;--mut:#b9c9bd;--line:#2a5440}}
```

- Claro: crema, rojo navideño, verde pino, dorado. Oscuro: **verde bosque** con verde menta y dorado brillante.
- Tipografía **Georgia / serif** en todo (look cálido, de tarjeta navideña).
- Tarjetas blancas/verde oscuro, radio 14–16 px, sombra suave, bordes `--line`. Chips píldora.
- Botón principal verde (`.btn`); en oscuro su texto es verde oscuro (la regla va **dentro** del media query
  oscuro; afuera dejaba texto ilegible en claro).
- **Nieve animada**: 22 spans "❄" fijos, tamaño 5–15 px, `animation: fall` 8–18 s, `pointer-events:none`,
  sombra azulada; se ocultan con `prefers-reduced-motion`.
- Favicon con emoji vía SVG data URI. `theme-color` rojo.

`extras/itinerario.html`: plantilla de imagen 540 px (se exporta a PNG 1080 px con Playwright, dsf 2):
fondo degradado verde, **luces navideñas SVG** arriba, nieve fija con semilla, "pre" en itálica dorada,
título serif grande, píldora de fecha, línea de tiempo con línea dorada punteada, tarjetas crema con borde de
color (rojo/oro/verde), tarjetas "destacadas" rojas, filas de "traslado" en itálica, separadores de día.
Los datos van en un objeto `GUIA` al inicio.

---

## 8. Utilidades de `app.js` que conviene copiar tal cual

```js
function el(t, p, k) { const e = document.createElement(t); Object.assign(e, p || {}); (k || []).forEach(x => e.append(x)); return e; }
function conId(id, e) { e.dataset.id = id; return e; }   // ¡no pasar {dataset:…} a el(): Object.assign falla con dataset!
function safeUrl(u) { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; } }
function boton(txt, title, fn, extra) { const b = el("button", { className: "ic" + (extra ? " " + extra : ""), textContent: txt, title, type: "button" }); b.setAttribute("aria-label", title); b.onclick = fn; return b; }
function pantalla(nodo) { document.getElementById("nav").innerHTML = ""; const m = main(); m.innerHTML = ""; m.append(nodo); }
```

- Todo el DOM se arma con `el()` y `textContent` (nunca `innerHTML` con datos de usuario → sin XSS).
- `render()` redibuja la pestaña actual completa (simple y suficiente para listas de decenas de items).

---

## 9. Despliegue, caché y pruebas

- **Caché**: GitHub Pages manda `cache-control: max-age=600`. Al cambiar `app.js` o `estilos.css`, **subir el
  `?v=`** en `index.html` (p. ej. `?v=20261216b`) o el teléfono seguirá con la versión vieja hasta 10 min.
  Esto confundió al usuario una vez ("no noto el cambio").
- Repo nuevo: el usuario lo crea, lo hace **público** y activa Pages (Settings → Pages → `main` / root);
  desde este entorno la API de Pages no está disponible.
- Verificación tras push: esperar ~80–90 s y `curl` al sitio publicado buscando el cambio.
- **Pruebas con Playwright** (Chromium ya instalado; `require('playwright')`):
  - Servidor local: `python3 -m http.server 8765` en la raíz del repo.
  - Forzar modo local: `page.route('**/js/config.js', r => r.fulfill({contentType:'application/javascript', body:'export const FIREBASE = null;'}))`.
  - Sembrar estado **antes** de cargar: `page.addInitScript(() => { localStorage.setItem(APP+'-quien','deivid'); localStorage.setItem(APP+'-datos', JSON.stringify({...})); })`.
  - Viewport móvil 390×844, probar `colorScheme: 'dark'` y `'light'`, capturar `pageerror`, revisar imágenes
    rotas (`naturalWidth===0`), y mirar capturas.
  - Arrastre con Sortable (`forceFallback`): `mouse.move` a la asa → `down` → varios `move` → `up`.
- Commits en **español**, push directo a `main` (así trabaja el usuario).

---

## 10. Errores que ya se encontraron (no repetirlos)

| Problema | Causa | Solución |
|---|---|---|
| Tarjeta vacía al final | un `setDoc(merge)` de un propio ya borrado lo "revivía" sin nombre | filtrar propios sin `nombre`; actualizar propio solo si `S.propios[id]` existe; validar nombre |
| Error al crear filas | `el("div",{dataset:{…}})`: `dataset` es de solo lectura | helper `conId()` |
| "¿Quién eres?" cortaba una cara | grilla fija | flex‑wrap |
| Fotos horizontales recortadas | galería 4/5 | aspecto 3/2 |
| Texto oscuro sobre botón verde en modo claro | regla de `.btn` fuera del media query | moverla adentro |
| Clics rápidos en flechas se perdían | se calculaba desde `scrollLeft` en plena animación | variable `dest` |
| El test no veía los datos | se sembraba localStorage después de cargar | `addInitScript` |
| "No se nota el cambio" | caché de 10 min | `?v=` en index.html |

---

## 11. Checklist para clonar esta base en un proyecto nuevo

1. Copiar `index.html`, `css/estilos.css`, `js/app.js`, `js/config.js`, `js/vendor/Sortable.min.js`,
   `clave.html`, `.nojekyll` (y lo que sirva de `extras/`).
2. Cambiar **`APP`** en `app.js` **y** `clave.html` (nuevo prefijo = nuevas claves de localStorage y nueva sal).
3. Título, `<title>`, favicon, `theme-color`, textos de login ("Escribe la palabra secreta de … 🤫").
4. Personas (`personas[]` con fotos en `img/avatar/`) o el par Ella/Yo de descanso.
5. Redefinir `TABS`, colecciones de `S`, y los métodos de `store` (local **y** Firebase, mismo contrato).
6. Mantener `config.js` del mismo proyecto Firebase; el usuario genera la huella con el `clave.html` nuevo
   publicado y **agrega** `|| clave == '…'` a las reglas. Nunca escribir la palabra ni la huella.
7. Datos base en `data/*.json` con `fetch(…, {cache:"no-cache"})`.
8. Probar con Playwright en móvil (claro y oscuro), push a `main`, verificar en el sitio, avisar el link.
9. Escribir `README.md` (para humanos) y `CLAUDE.md` (para Claude) del proyecto nuevo, con sus claves.

---

## 12. Herramientas extra que ya existen (por si sirven)

- **Leer anuncios de Airbnb** (con el entorno de Claude Code "Descanso y convivio (Airbnb)" que permite
  airbnb.com.sv, airbnb.com, a0.muscache.com y dvidmiguel.github.io): `curl` con User‑Agent de iPhone →
  JSON en `<script id="data-deferred-state-0">` (título, descripción, reglas, comodidades, URLs de fotos).
  El precio solo aparece al abrir la página con Playwright (~12 s) como "$X USD Por 1 noche"; si no aparece,
  esa noche no está disponible. Las "evaluaciones" de las estadísticas son del anfitrión.
- **Fotos**: elegir con hojas de contacto, `thumbnail((1000,1000))`, JPEG 82. Si vienen como capturas del
  teléfono: recortar bordes blancos/negros (primer píxel no blanco + 5 % por lado).
- **Imagen tipo "Guía Navideña"** con `extras/itinerario.html` (editar `GUIA` y exportar PNG).
