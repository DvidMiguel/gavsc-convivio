# 🎄 Convivio GAVSC

Página para que elijamos el Airbnb del convivio (una noche: 16→17 o 17→18 de diciembre)
y armemos el presupuesto. Funciona con **GitHub Pages** (sin servidor) y está pensada para el teléfono.

## Pestañas

| Pestaña | Qué hay |
|---|---|
| 🏡 Airbnb | Las opciones, con foto, precio **total** de la noche y **por persona** (÷`dividirEntre`, hoy 6). Botón "＋ Agregar Airbnb" para agregar desde el teléfono |
| ⭐ Favoritos | Solo los que tienen al menos un ⭐. Ordenados por cantidad de ⭐; si empatan, el más barato primero; luego por nombre. El #1 lleva 🏆 |
| 💰 Presupuesto | El Airbnb #1 de Favoritos + los gastos por categoría (comida, bebidas, transporte, otros) y un resumen con total y por persona |

Botones de cada Airbnb: 🏷️ cambia la etiqueta · ✏️ editar · 🚫/✅ no disponible · ☆/⭐ tu favorito · 🗑️ eliminar.
Los no disponibles salen en gris, al final, y no cuentan para el presupuesto.

## Estructura

```
index.html              ← la página
css/estilos.css         ← colores y diseño
js/app.js               ← la lógica
js/config.js            ← configuración de Firebase (no es secreta)
data/lugares.json       ← ⭐ título, personas, fechas, etiquetas, categorías y Airbnb
img/avatar/<id>.jpg     ← la cara de cada uno
img/lugares/<id>/       ← fotos de cada Airbnb (1.jpg es la portada)
clave.html              ← calcula la "huella" de la palabra secreta
```

## Agregar un Airbnb desde GitHub

Lo más fácil es usar "＋ Agregar Airbnb" en la página. Para dejarlo fijo en `data/lugares.json`:

```json
{
  "id": "villa-el-tunco",
  "etiqueta": "Playa",
  "nombre": "Villa en El Tunco",
  "link": "https://www.airbnb.com/rooms/...?check_in=2026-12-16&check_out=2026-12-17&guests=6&adults=6",
  "precio": 180,
  "fechas": "16→17",
  "notas": "3 cuartos\nPiscina",
  "fotos": ["img/lugares/villa-el-tunco/1.jpg"]
}
```

- `precio`: **número**, el total de la noche para todo el grupo (sin `$`).
- `"noDisponible": true` (opcional) lo marca como no disponible.
- `dividirEntre` (arriba en el JSON) es el divisor de "por persona" (hoy 6: somos 6 aunque salgan 7 caras).

## Palabra secreta (Firebase)

Usa el mismo proyecto de Firebase que *descanso-navideno*, pero con **otra palabra secreta**
(la huella se calcula con otro prefijo, así que los datos quedan separados).

1. Elijan la palabra. Abran `https://dvidmiguel.github.io/gavsc-convivio/clave.html`, escríbanla,
   **Calcular** y **Copiar**.
2. En https://console.firebase.google.com → proyecto `descanso-navideno` → Firestore → **Reglas**,
   cambien la línea `allow read, write` para que acepte las dos huellas y toquen **Publicar**:

```
match /espacios/{clave}/{document=**} {
  allow read, write: if clave == 'HUELLA_DESCANSO' || clave == 'HUELLA_CONVIVIO';
}
```

   (`HUELLA_DESCANSO` es la que ya está ahí; `HUELLA_CONVIVIO` es la nueva.)
3. Abran la página, escriban la palabra y toquen su cara.

> Si `js/config.js` tiene `export const FIREBASE = null;`, todo se guarda solo en el teléfono (modo local).
