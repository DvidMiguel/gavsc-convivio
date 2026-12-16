/*
 * Convivio GAVSC
 *
 * - Los Airbnb base vienen de data/lugares.json (se editan en GitHub).
 * - Encima de eso se guardan: cambios (editar, no disponible, borrar), Airbnb
 *   agregados desde el teléfono, fotos extra, los favoritos de cada uno y los
 *   gastos del presupuesto.
 * - Si js/config.js tiene la configuración de Firebase, todo eso se comparte entre
 *   todos en tiempo real (con palabra secreta). Si no, se guarda solo en este
 *   teléfono (modo local).
 */
import { FIREBASE } from "./config.js";

/* Identificador del proyecto: de aquí salen las claves de localStorage y la "sal" de
   la huella. Si copias este proyecto a otro, cambia APP aquí y en clave.html. */
const APP = "gavsc-convivio";
const KEY = APP + "-datos";
const KEY_QUIEN = APP + "-quien";
const KEY_CLAVE = APP + "-clave";

const TABS = [
  { id: "airbnb", icono: "🏡", nombre: "Airbnb" },
  { id: "fav", icono: "⭐", nombre: "Favoritos" },
  { id: "presupuesto", icono: "💰", nombre: "Presupuesto" }
];

let DATA = { personas: [], etiquetas: [], fechas: [], categorias: [], lugares: [] };
let PERSONAS = {};
let DIV = 7;
let S = { cambios: {}, propios: {}, fotos: {}, gastos: {}, favs: {} };
let store = null, quien = null, salir = null;
let cur = "airbnb", tagF = "", pendiente = false, arrastrando = false;

/* ---------- utilidades ---------- */
function el(t, p, k) { const e = document.createElement(t); Object.assign(e, p || {}); (k || []).forEach(x => e.append(x)); return e; }
function conId(id, e) { e.dataset.id = id; return e; }
function safeUrl(u) { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; } }
function shrink(file, cb) {
  const r = new FileReader();
  r.onload = () => { const im = new Image(); im.onload = () => {
    const m = 640, k = Math.min(1, m / Math.max(im.width, im.height));
    const c = el("canvas"); c.width = im.width * k; c.height = im.height * k;
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL("image/jpeg", .7));
  }; im.src = r.result; };
  r.readAsDataURL(file);
}
/* Precio/monto a número: acepta 160, "160", "$160.50", "1,200" */
function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  const t = String(v == null ? "" : v).replace(/,/g, "").match(/\d+(\.\d+)?/);
  return t ? parseFloat(t[0]) : null;
}
function dinero(n) {
  if (n == null) return "—";
  const r = Math.round(n * 100) / 100;
  return "$" + r.toLocaleString("en-US", { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
function cu(n) { return n == null ? "—" : "$" + (n / DIV).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function main() { return document.getElementById("main"); }
function aviso(e) { console.error(e); alert("No se pudo guardar 😿\n" + (e && e.message || e)); }
function caritas(ids) {
  return ids.map(q => el("img", { src: PERSONAS[q].foto, alt: PERSONAS[q].nombre, title: PERSONAS[q].nombre }));
}
function boton(txt, title, fn, extra) {
  const b = el("button", { className: "ic" + (extra ? " " + extra : ""), textContent: txt, title, type: "button" });
  b.setAttribute("aria-label", title); b.onclick = fn; return b;
}

/* No redibujar mientras alguien escribe o arrastra; se redibuja al terminar */
function renderSoon() {
  if (arrastrando || document.querySelector("form.open, dialog[open]")) { pendiente = true; return; }
  render();
}
function alTerminar() { if (pendiente) { pendiente = false; render(); } }

/* ---------- nieve ---------- */
for (let i = 0; i < 22; i++) {
  const s = el("span", { className: "snow", textContent: "❄" });
  s.style.left = Math.random() * 100 + "vw"; s.style.fontSize = (10 + Math.random() * 14) + "px";
  s.style.animationDuration = (8 + Math.random() * 10) + "s"; s.style.animationDelay = (-Math.random() * 14) + "s";
  document.body.append(s);
}

/* ---------- almacenamiento: modo local ---------- */
function storeLocal() {
  try { const r = localStorage.getItem(KEY); if (r) S = Object.assign(S, JSON.parse(r)); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { alert("No pude guardar. Quizá la foto es muy pesada."); } renderSoon(); };
  return {
    setCambio: async (id, o) => { S.cambios[id] = { ...S.cambios[id], ...o }; save(); },
    guardarPropio: async p => { S.propios[p.id] = { ...S.propios[p.id], ...p }; save(); },
    borrarPropio: async id => { delete S.propios[id]; save(); },
    addFoto: async (lugar, data) => { S.fotos["f" + Date.now()] = { lugar, data, t: Date.now() }; save(); },
    setFav: async (id, q, v) => { (S.favs[id] = S.favs[id] || {})[q] = v; save(); },
    guardarGasto: async g => { S.gastos[g.id] = { ...S.gastos[g.id], ...g }; save(); },
    borrarGasto: async id => { delete S.gastos[id]; save(); }
  };
}

/* ---------- almacenamiento: Firebase (compartido) ---------- */
async function storeFirebase() {
  const base = "https://www.gstatic.com/firebasejs/10.12.2/";
  const { initializeApp } = await import(base + "firebase-app.js");
  const F = await import(base + "firebase-firestore.js");
  const db = F.getFirestore(initializeApp(FIREBASE));

  /* 1. Palabra secreta: se guarda solo su huella (hash), nunca la palabra */
  let clave = localStorage.getItem(KEY_CLAVE);
  while (true) {
    if (clave) {
      try { await F.getDoc(F.doc(db, "espacios", clave)); break; }
      catch (e) {
        localStorage.removeItem(KEY_CLAVE);
        if (e.code !== "permission-denied") { pantallaError("No pude conectar con Firebase 😿 (" + e.code + ")"); throw e; }
        clave = await pedirClave("Esa no es la palabra 😿 Intenta de nuevo");
        continue;
      }
    }
    clave = await pedirClave();
  }
  localStorage.setItem(KEY_CLAVE, clave);

  /* 2. ¿Quién eres? (se recuerda en este teléfono) */
  quien = localStorage.getItem(KEY_QUIEN);
  if (!PERSONAS[quien]) { quien = await elegirQuien(); localStorage.setItem(KEY_QUIEN, quien); }
  salir = () => { localStorage.removeItem(KEY_CLAVE); localStorage.removeItem(KEY_QUIEN); location.reload(); };

  /* 3. Datos compartidos en tiempo real: espacios/<huella>/... */
  const ruta = (...p) => [db, "espacios", clave, ...p];
  const favDoc = F.doc(...ruta("compartido", "favoritos"));
  const coleccion = nombre => F.onSnapshot(F.collection(...ruta(nombre)), s => {
    const o = {}; s.forEach(d => { o[d.id] = d.data(); }); S[nombre] = o; renderSoon();
  }, e => console.error(e));
  ["cambios", "propios", "fotos", "gastos"].forEach(coleccion);
  F.onSnapshot(favDoc, d => { S.favs = (d.exists() && d.data().favs) || {}; renderSoon(); }, e => console.error(e));

  return {
    setCambio: (id, o) => F.setDoc(F.doc(...ruta("cambios", id)), o, { merge: true }).catch(aviso),
    guardarPropio: p => F.setDoc(F.doc(...ruta("propios", p.id)), p, { merge: true }).catch(aviso),
    borrarPropio: id => F.deleteDoc(F.doc(...ruta("propios", id))).catch(aviso),
    addFoto: (lugar, data) => F.addDoc(F.collection(...ruta("fotos")), { lugar, data, t: Date.now() }).catch(aviso),
    setFav: (id, q, v) => F.setDoc(favDoc, { favs: { [id]: { [q]: v } } }, { merge: true }).catch(aviso),
    guardarGasto: g => F.setDoc(F.doc(...ruta("gastos", g.id)), g, { merge: true }).catch(aviso),
    borrarGasto: id => F.deleteDoc(F.doc(...ruta("gastos", id))).catch(aviso)
  };
}

/* Huella de la palabra: minúsculas, sin espacios extra, SHA-256 en hexadecimal */
async function huella(palabra) {
  const t = palabra.trim().toLowerCase().replace(/\s+/g, " ");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(APP + ":" + t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}

function pedirClave(error) {
  return new Promise(ok => {
    const inp = el("input", { type: "password", placeholder: "Palabra secreta", required: true, autocomplete: "current-password" });
    const f = el("form", { className: "open" }, [inp, el("button", { className: "btn", type: "submit", textContent: "Entrar 🎄" })]);
    f.style.cssText = "display:grid;gap:10px;width:100%;max-width:320px;border:0;padding:0;background:transparent";
    f.onsubmit = async e => { e.preventDefault(); ok(await huella(inp.value)); };
    pantalla(el("div", { className: "login" }, [
      el("p", { textContent: "Escribe la palabra secreta del convivio 🤫" }),
      ...(error ? [el("p", { textContent: error, style: "color:var(--red);margin:0" })] : []),
      f
    ]));
    inp.focus();
  });
}
function pantallaError(t) { pantalla(el("p", { className: "cargando", textContent: t })); }

/* ---------- ¿quién eres? ---------- */
function elegirQuien() {
  return new Promise(ok => {
    const caja = el("div", { className: "quien" });
    Object.entries(PERSONAS).forEach(([k, p]) => {
      const b = el("button", { type: "button" }, [el("img", { src: p.foto, alt: p.nombre }), el("span", { textContent: p.nombre })]);
      b.onclick = () => ok(k); caja.append(b);
    });
    pantalla(el("div", { className: "login" }, [el("p", { textContent: "¿Quién eres? Toca tu cara 👇" }), caja]));
  });
}
function pantalla(nodo) { document.getElementById("nav").innerHTML = ""; const m = main(); m.innerHTML = ""; m.append(nodo); }
function pie() {
  const p = document.getElementById("pie"); p.innerHTML = "";
  if (!quien) return;
  p.append(document.createTextNode((FIREBASE ? "Compartido · " : "Solo en este teléfono · ") + "Entraste como " + PERSONAS[quien].nombre + " · "));
  const b = el("button", { textContent: "Cambiar" });
  b.onclick = () => { if (FIREBASE) salir(); else { localStorage.removeItem(KEY_QUIEN); location.reload(); } };
  p.append(b);
}

/* ---------- datos combinados ---------- */
function items() {
  const base = DATA.lugares.map(x => ({ ...x, propio: false }));
  /* Los agregados sin nombre son registros incompletos (p. ej. un botón tocado justo después de borrar): no se muestran */
  const prop = Object.entries(S.propios).filter(([, x]) => String(x.nombre || "").trim()).map(([id, x]) => ({ ...x, id, propio: true }));
  return base.concat(prop).map(x => {
    const y = { ...x, ...(S.cambios[x.id] || {}) };
    const extra = Object.values(S.fotos).filter(f => f.lugar === x.id).sort((a, b) => a.t - b.t).map(f => f.data);
    y.fotos = (x.fotos || []).concat(extra);
    y.precioN = num(y.precio);
    const v = S.favs[x.id] || {};
    y.de = Object.keys(PERSONAS).filter(k => v[k]);
    y.mio = !!v[quien];
    return y;
  }).filter(y => !y.oculto);
}

/* Ranking: más favoritos → más barato → nombre. Los no disponibles van al final. */
function ranking() {
  const p = i => i.precioN == null ? Infinity : i.precioN;
  return items().filter(i => i.de.length).sort((a, b) =>
    (a.noDisponible ? 1 : 0) - (b.noDisponible ? 1 : 0) || b.de.length - a.de.length || p(a) - p(b) ||
    String(a.nombre).localeCompare(String(b.nombre), "es"));
}
function ganador() { return ranking().find(i => !i.noDisponible) || null; }

/* ---------- pantalla ---------- */
function renderNav() {
  const n = document.getElementById("nav"); n.innerHTML = "";
  TABS.forEach(s => {
    const b = el("button", { textContent: s.icono + " " + s.nombre, className: s.id === cur ? "on" : "" });
    b.onclick = () => { cur = s.id; history.replaceState(null, "", "#" + s.id); render(); window.scrollTo(0, 0); };
    n.append(b);
  });
}

function render() {
  if (!quien) return;
  renderNav();
  const m = main(); m.innerHTML = "";
  if (cur === "presupuesto") return renderPresupuesto(m);
  if (cur === "fav") return renderFavoritos(m);

  m.append(...formAgregar());
  if (DATA.etiquetas.length) {
    const fb = el("div", { className: "chips" });
    ["", ...DATA.etiquetas].forEach(o => {
      const b = el("button", { className: "chip" + (o === tagF ? " on" : ""), textContent: o || "Todos", type: "button" });
      b.onclick = () => { tagF = o; render(); }; fb.append(b);
    });
    m.append(fb);
  }
  let list = items().filter(i => !tagF || i.etiqueta === tagF);
  list = list.filter(i => !i.noDisponible).concat(list.filter(i => i.noDisponible));
  if (!list.length) { m.append(el("div", { className: "empty", textContent: "Todavía no hay Airbnb aquí. ¡Agrega el primero! 🎁" })); return; }
  list.forEach(i => m.append(card(i)));
}

function renderFavoritos(m) {
  const list = ranking();
  if (!list.length) { m.append(el("div", { className: "empty", textContent: "Aún no hay favoritos. Toca ☆ en un Airbnb." })); return; }
  m.append(el("p", { className: "hint", textContent: "Ordenados por cantidad de ⭐; si empatan, gana el más barato" }));
  let n = 0;
  list.forEach(i => m.append(filaFav(i, i.noDisponible ? null : ++n)));
}

/* Fila compacta para la pestaña Favoritos */
/* Notas en 3 bloques: ★ y "Favorito…" · huéspedes y camas · descripción */
function notaRica(txt) {
  const lineas = txt.split("\n");
  const partes = lineas[0].split(" · ");
  const esSello = t => /^★|Favorito entre huéspedes|Superanfitri/i.test(t.trim());
  const sellos = partes.filter(esSello), desc = partes.filter(t => !esSello(t)).join(" · ");
  const resto = lineas.slice(1);
  const ci = resto.findIndex(l => /^Hasta \d+ huéspedes/i.test(l));
  const cap = ci >= 0 ? resto.splice(ci, 1)[0] : "";
  const p = el("div", { className: "note" });
  if (sellos.length) p.append(el("div", { className: "sellos" }, sellos.map(t => el("span", { textContent: t.trim() }))));
  if (cap) {
    const d = el("div", { className: "cap" });
    cap.split(/(\d+ huéspedes|\d+ camas)/i).forEach((t, k) => d.append(k % 2 ? el("b", { textContent: t }) : document.createTextNode(t)));
    p.append(d);
  }
  const cuerpo = [desc, ...resto].filter(t => t.trim()).join("\n");
  if (cuerpo) p.append(el("div", { className: "desc", textContent: cuerpo }));
  return p;
}

function filaFav(i, pos) {
  const foto = (i.fotos || [])[0];
  const datos = [i.noDisponible && "🚫 No disponible", i.etiqueta && "🏷️ " + i.etiqueta, i.fechas && "📅 " + i.fechas].filter(Boolean).join(" · ");
  const u = safeUrl(i.link);
  const c = el("div", { className: "fila" + (i.noDisponible ? " off" : "") + (pos >= 1 && pos <= 3 ? " p" + pos : "") }, [
    el("span", { className: "num", textContent: pos || "–" }),
    foto ? el("img", { className: "mini", src: foto, alt: "", loading: "lazy" }) : el("div", { className: "mini", textContent: "🏡" }),
    el("div", { className: "info" }, [
      el("strong", { textContent: (pos === 1 ? "🏆 " : "") + i.nombre }),
      el("small", { className: "precio", textContent: i.precioN != null ? dinero(i.precioN) + " total · " + cu(i.precioN) + " c/u" : "Sin precio" }),
      datos ? el("small", { textContent: datos }) : "",
      el("div", { className: "likes" }, [
        el("b", { className: "cuenta", textContent: "⭐ " + i.de.length }), ...caritas(i.de),
        ...(u ? [el("a", { href: u, target: "_blank", rel: "noopener noreferrer", textContent: "Ver ↗" })] : [])])
    ]),
    boton(i.mio ? "⭐" : "☆", i.mio ? "Quitar de mis favoritos" : "Agregar a mis favoritos", () => store.setFav(i.id, quien, !i.mio))
  ]);
  c.dataset.id = i.id;
  return c;
}

function formAgregar() {
  const f = el("form");
  const nm = el("input", { placeholder: "Nombre del Airbnb", required: true }),
    lk = el("input", { placeholder: "Link de Airbnb", type: "url" }),
    pr = el("input", { placeholder: "Precio total de la noche (ej. 180)", type: "number", min: "0", step: "0.01", inputMode: "decimal" }),
    dt = el("input", { placeholder: "Fechas (ej. 16→17)" });
  dt.setAttribute("list", "fechas-sug");
  const nt = el("textarea", { placeholder: "Notas: camas, piscina, parqueo…", rows: 3 }),
    ph = el("input", { type: "file", accept: "image/*" });
  const tg = el("select"); DATA.etiquetas.forEach(o => tg.append(el("option", { textContent: o })));
  const go = el("button", { className: "btn", textContent: "Guardar Airbnb", type: "submit" });
  f.append(nm, lk, pr, dt, ...(DATA.etiquetas.length ? [el("label", { textContent: "Etiqueta" }), tg] : []), nt,
    el("label", { textContent: "Foto (opcional)" }), ph, go);
  f.onsubmit = e => {
    e.preventDefault();
    if (!nm.value.trim()) { alert("Ponle nombre al Airbnb 🙂"); nm.focus(); return; }
    const add = p => {
      f.classList.remove("open");
      store.guardarPropio({ id: "u" + Date.now(), etiqueta: DATA.etiquetas.length ? tg.value : "",
        nombre: nm.value.trim(), link: safeUrl(lk.value.trim()), precio: num(pr.value), fechas: dt.value.trim(),
        notas: nt.value.trim(), fotos: p ? [p] : [], creadoPor: quien });
      alTerminar(); render();
    };
    ph.files[0] ? shrink(ph.files[0], add) : add("");
  };
  const ab = el("button", { className: "add", textContent: "＋ Agregar Airbnb" });
  ab.onclick = () => { f.classList.toggle("open"); if (!f.classList.contains("open")) alTerminar(); };
  return [ab, f];
}

function card(i) {
  const ph = el("div", { className: "ph" });
  const pk = i.fotos || [];
  const pick = el("input", { type: "file", accept: "image/*", hidden: true });
  pick.onchange = () => pick.files[0] && shrink(pick.files[0], d => store.addFoto(i.id, d));
  if (pk.length) {
    if (pk.length > 1) ph.classList.add("g");
    const g = el("div", { className: "gal" });
    pk.forEach(q => g.append(el("img", { src: q, alt: i.nombre, loading: "lazy" })));
    ph.append(g);
    const n = el("span", { className: "cnt", textContent: "1/" + pk.length });
    g.onscroll = () => { n.textContent = (Math.round(g.scrollLeft / g.clientWidth) + 1) + "/" + pk.length; };
    ph.append(n);
    if (pk.length > 1) {
      /* Flechas para computadora (con mouse); en el teléfono se ocultan por CSS y se desliza con el dedo */
      let dest = null, t = 0;
      const mover = d => {
        const k = dest != null ? dest : Math.round(g.scrollLeft / g.clientWidth);
        dest = (k + d + pk.length) % pk.length;
        g.scrollTo({ left: dest * g.clientWidth, behavior: "smooth" });
        clearTimeout(t); t = setTimeout(() => { dest = null; }, 700);
      };
      ph.append(el("button", { className: "flecha izq", type: "button", textContent: "‹", title: "Foto anterior", onclick: () => mover(-1) }),
        el("button", { className: "flecha der", type: "button", textContent: "›", title: "Foto siguiente", onclick: () => mover(1) }));
    }
    const c = el("span", { className: "ch", textContent: "＋ Foto" }); c.onclick = () => pick.click(); ph.append(c);
  } else {
    const l = el("label", { textContent: "📷 Agregar foto" }); l.onclick = () => pick.click(); ph.append(l);
  }
  ph.append(pick);

  const precio = i.precioN != null
    ? el("div", { className: "precio-box" }, [
        el("div", {}, [el("small", { textContent: "Total" }), el("strong", { textContent: dinero(i.precioN) })]),
        el("div", {}, [el("small", { textContent: "Por persona (÷" + DIV + ")" }), el("strong", { textContent: cu(i.precioN) })])])
    : el("div", { className: "precio-box vacio", textContent: "💰 Sin precio todavía (tócale ✏️)" });

  const chips = el("div", { className: "chips" });
  [i.noDisponible && "🚫 No disponible", i.etiqueta && "🏷️ " + i.etiqueta, i.fechas && "📅 " + i.fechas]
    .filter(Boolean).forEach(t => chips.append(el("span", { className: "chip", textContent: t })));

  const favs = i.de.length ? el("div", { className: "likes" }, [
    el("b", { className: "cuenta", textContent: "⭐ " + i.de.length }), document.createTextNode(" Favorito de "), ...caritas(i.de)
  ]) : "";

  const row = el("div", { className: "row" });
  const u = safeUrl(i.link);
  if (u) row.append(el("a", { className: "btn", href: u, target: "_blank", rel: "noopener noreferrer", textContent: "Ver en Airbnb" }));
  const guardar = o => i.propio ? (S.propios[i.id] && store.guardarPropio({ id: i.id, ...o })) : store.setCambio(i.id, o);
  if (DATA.etiquetas.length) row.append(boton("🏷️", "Cambiar etiqueta", () => {
    const t = DATA.etiquetas; guardar({ etiqueta: t[(t.indexOf(i.etiqueta) + 1) % t.length] });
  }));
  row.append(
    boton("✏️", "Editar", () => editar(i)),
    boton(i.noDisponible ? "✅" : "🚫", i.noDisponible ? "Marcar como disponible" : "Marcar como no disponible", () => guardar({ noDisponible: !i.noDisponible })),
    boton(i.mio ? "⭐" : "☆", i.mio ? "Quitar de mis favoritos" : "Agregar a mis favoritos", () => store.setFav(i.id, quien, !i.mio)),
    boton("🗑️", "Eliminar", () => {
      if (!confirm("¿Eliminar \"" + i.nombre + "\" para todos?")) return;
      i.propio ? store.borrarPropio(i.id) : store.setCambio(i.id, { oculto: true });
    })
  );

  const c = el("div", { className: "card" + (i.noDisponible ? " off" : "") }, [ph, el("div", { className: "body" }, [
    el("h3", { textContent: i.nombre }), precio, chips, favs,
    i.notas ? notaRica(i.notas) : "", row])]);
  c.dataset.id = i.id;
  return c;
}

/* ---------- diálogos ---------- */
function dialogo(titulo, construir, alGuardar) {
  const d = el("dialog", { className: "dlg" });
  const f = el("form");
  const campo = (label, valor, extra) => { const x = el("input", { value: valor == null ? "" : valor, ...(extra || {}) }); f.append(el("label", { textContent: label }), x); return x; };
  f.append(el("h2", { textContent: titulo }));
  const leer = construir(f, campo);
  const cancelar = el("button", { className: "btn sec", type: "button", textContent: "Cancelar", onclick: () => d.close() });
  f.append(el("div", { className: "acciones" }, [cancelar, el("button", { className: "btn", type: "submit", textContent: "Guardar" })]));
  f.onsubmit = e => { e.preventDefault(); alGuardar(leer()); d.close(); };
  d.append(f);
  d.addEventListener("close", () => { d.remove(); alTerminar(); });
  document.body.append(d);
  d.showModal();
}

function editar(i) {
  dialogo("✏️ Editar Airbnb", (f, campo) => {
    const nm = campo("Nombre", i.nombre, { required: true });
    const pr = campo("Precio total de la noche ($)", i.precioN, { type: "number", min: "0", step: "0.01", inputMode: "decimal" });
    const dt = campo("Fechas", i.fechas, { placeholder: "16→17" }); dt.setAttribute("list", "fechas-sug");
    f.append(el("label", { textContent: "Notas" }));
    const nt = el("textarea", { rows: 6, value: i.notas || "" }); f.append(nt);
    const lk = campo("Link", i.link, { type: "url", placeholder: "https://…" });
    let tg = null;
    if (DATA.etiquetas.length) {
      f.append(el("label", { textContent: "Etiqueta" }));
      tg = el("select"); ["", ...DATA.etiquetas].forEach(o => tg.append(el("option", { value: o, textContent: o || "—", selected: o === (i.etiqueta || "") }))); f.append(tg);
    }
    return () => ({ nombre: nm.value.trim(), precio: num(pr.value), fechas: dt.value.trim(), notas: nt.value.trim(),
      link: safeUrl(lk.value.trim()), ...(tg ? { etiqueta: tg.value } : {}) });
  }, nuevo => {
    const o = {};
    Object.keys(nuevo).forEach(k => {
      const antes = k === "precio" ? i.precioN : (i[k] || "");
      if (antes !== nuevo[k]) o[k] = nuevo[k];
    });
    if (!Object.keys(o).length) return;
    if (i.propio) { if (S.propios[i.id]) store.guardarPropio({ id: i.id, ...o }); }
    else store.setCambio(i.id, o);
  });
}

/* ---------- presupuesto ---------- */
function gastos() { return Object.entries(S.gastos).map(([id, g]) => ({ ...g, id, montoN: num(g.monto) || 0 })).sort((a, b) => (a.orden ?? Infinity) - (b.orden ?? Infinity) || (a.t || 0) - (b.t || 0)); }

function editarGasto(g) {
  dialogo(g ? "✏️ Editar gasto" : "＋ Nuevo gasto", (f, campo) => {
    f.append(el("label", { textContent: "Categoría" }));
    const ct = el("select"); DATA.categorias.forEach(c => ct.append(el("option", { value: c.id, textContent: c.icono + " " + c.nombre, selected: !!g && c.id === g.categoria }))); f.append(ct);
    const cp = campo("Concepto", g && g.concepto, { required: true, placeholder: "Ej. Desayuno, gaseosas, gasolina…" });
    const mo = campo("Monto total para el grupo ($)", g && g.montoN, { type: "number", min: "0", step: "0.01", inputMode: "decimal", required: true });
    return () => ({ categoria: ct.value, concepto: cp.value.trim(), monto: num(mo.value) || 0 });
  }, o => store.guardarGasto(g ? { id: g.id, ...o } : { id: "g" + Date.now(), ...o, t: Date.now(), por: quien }));
}

const abiertos = new Set(); /* categorías desplegadas en el Resumen (se mantiene al redibujar) */
function renderPresupuesto(m) {
  m.append(el("p", { className: "hint", textContent: "Pongan el monto total de cada gasto para todo el grupo; se divide entre " + DIV + "." }));

  /* Airbnb: el #1 de Favoritos */
  const top = ganador();
  const airbnb = top ? top.precioN : null;
  m.append(el("div", { className: "caja" }, [
    el("h3", { textContent: "🏡 Airbnb" }),
    top ? el("div", { className: "gasto" }, [
      el("span", { className: "concepto" }, [el("strong", { textContent: "🏆 " + top.nombre }), el("small", { textContent: "El #1 de Favoritos (⭐ " + top.de.length + ")" })]),
      el("span", { className: "monto", textContent: airbnb != null ? dinero(airbnb) : "Sin precio" })])
      : el("p", { className: "vacio", textContent: "Todavía no hay favorito. Marquen ⭐ en la pestaña Airbnb." })
  ]));

  /* Gastos por categoría (los de una categoría que ya no existe van a la última) */
  const gs = gastos();
  const cats = DATA.categorias;
  const catDe = g => cats.some(c => c.id === g.categoria) ? g.categoria : cats[cats.length - 1].id;
  const nuevo = el("button", { className: "add", textContent: "＋ Agregar gasto" });
  nuevo.onclick = () => editarGasto(null);
  m.append(nuevo);
  const totales = [];
  cats.forEach(c => {
    const lista = gs.filter(g => catDe(g) === c.id);
    if (!lista.length) return;
    const sub = lista.reduce((s, g) => s + g.montoN, 0);
    totales.push([c.icono + " " + c.nombre, sub, c.id, lista]);
    const caja = el("div", { className: "caja" }, [el("h3", { textContent: c.icono + " " + c.nombre })]);
    const filas = el("div", { className: "filas" });
    lista.forEach(g => filas.append(conId(g.id, el("div", { className: "gasto" }, [
      ...(lista.length > 1 ? [el("span", { className: "asa", textContent: "☰", title: "Arrastrar para ordenar" })] : []),
      el("span", { className: "concepto" }, [el("strong", { textContent: g.concepto }), ...(PERSONAS[g.por] ? [el("small", { textContent: "Lo agregó " + PERSONAS[g.por].nombre })] : [])]),
      el("span", { className: "monto" }, [el("b", { textContent: dinero(g.montoN) }), el("small", { textContent: cu(g.montoN) + " c/u" })]),
      boton("✏️", "Editar gasto", () => editarGasto(g), "sm"),
      boton("🗑️", "Eliminar gasto", () => { if (confirm("¿Eliminar \"" + g.concepto + "\"?")) store.borrarGasto(g.id); }, "sm")
    ]))));
    caja.append(filas);
    if (lista.length > 1 && window.Sortable) Sortable.create(filas, {
      handle: ".asa", animation: 160, forceFallback: true, fallbackTolerance: 3, ghostClass: "sortable-ghost", chosenClass: "sortable-chosen",
      onStart: () => { arrastrando = true; },
      onEnd: () => {
        arrastrando = false;
        [...filas.children].forEach((f, k) => { const g = S.gastos[f.dataset.id]; if (g && g.orden !== k) store.guardarGasto({ id: f.dataset.id, orden: k }); });
        pendiente = false; render();
      }
    });
    caja.append(el("div", { className: "subtotal" }, [el("span", { textContent: "Subtotal" }), el("span", { textContent: dinero(sub) + " · " + cu(sub) + " c/u" })]));
    m.append(caja);
  });
  if (!gs.length) m.append(el("div", { className: "empty", textContent: "Aún no hay gastos. Agreguen comida, bebidas, transporte… 🍗🥤" }));

  /* Resumen */
  const otros = totales.reduce((s, t) => s + t[1], 0);
  const general = otros + (airbnb || 0);
  const fila = (nombre, total, clase) => el("tr", { className: clase || "" }, [
    el("td", { textContent: nombre }), el("td", { textContent: dinero(total) }), el("td", { textContent: cu(total) })]);
  const tbody = el("tbody");
  const filasCat = [];
  totales.forEach(([nombre, sub, id, lista]) => {
    const f = fila("", sub, "cat");
    const flecha = el("span", { className: "flechita", textContent: "▸" });
    f.firstChild.append(flecha, document.createTextNode(" " + nombre + " "), el("small", { textContent: "(" + lista.length + ")" }));
    const det = lista.map(g => fila(g.concepto, g.montoN, "det"));
    const pintar = () => { const ab = abiertos.has(id); flecha.textContent = ab ? "▾" : "▸"; f.classList.toggle("abierta", ab); det.forEach(d => d.hidden = !ab); };
    f.onclick = () => { abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); pintar(); pintarBtn(); };
    f.title = "Ver detalle";
    pintar(); filasCat.push([id, pintar]);
    tbody.append(f, ...det);
  });
  if (totales.length > 1) tbody.append(fila("Total gastos", otros, "parcial"));
  tbody.append(fila("🏡 Airbnb", airbnb || 0), fila("🎄 Total general", general, "general"));
  const btn = el("button", { className: "detalle", type: "button" });
  const todos = () => totales.length && totales.every(t => abiertos.has(t[2]));
  const pintarBtn = () => { btn.textContent = todos() ? "▴ Contraer" : "▾ Expandir"; };
  btn.onclick = () => { const cerrar = todos(); totales.forEach(t => cerrar ? abiertos.delete(t[2]) : abiertos.add(t[2])); filasCat.forEach(x => x[1]()); pintarBtn(); };
  pintarBtn();
  m.append(el("div", { className: "caja resumen" }, [
    el("div", { className: "cab" }, [el("h3", { textContent: "🧾 Resumen" }), ...(totales.length ? [btn] : [])]),
    el("table", {}, [
      el("thead", {}, [el("tr", {}, [el("th"), el("th", { textContent: "Total" }), el("th", { textContent: "Por persona" })])]),
      tbody
    ])
  ]));
}

/* ---------- arranque ---------- */
async function iniciar() {
  try {
    const r = await fetch("data/lugares.json", { cache: "no-cache" });
    DATA = Object.assign(DATA, await r.json());
  } catch (e) {
    main().innerHTML = '<p class="cargando">No pude cargar data/lugares.json 😿</p>';
    return;
  }
  DATA.personas.forEach(p => { PERSONAS[p.id] = p; });
  DIV = DATA.dividirEntre || DATA.personas.length || 1;
  const dl = el("datalist", { id: "fechas-sug" }); (DATA.fechas || []).forEach(v => dl.append(el("option", { value: v }))); document.body.append(dl);
  if (DATA.titulo) { document.getElementById("titulo").textContent = "🎄 " + DATA.titulo + " 🎄"; document.title = DATA.titulo; }
  if (DATA.subtitulo) document.getElementById("subtitulo").textContent = DATA.subtitulo;
  const caras = document.getElementById("caras"); caras.innerHTML = "";
  DATA.personas.forEach(p => caras.append(el("img", { src: p.foto, alt: p.nombre, title: p.nombre })));
  const h = location.hash.slice(1);
  if (TABS.some(s => s.id === h)) cur = h;

  if (FIREBASE) {
    try { store = await storeFirebase(); }
    catch (e) { console.error(e); if (!main().textContent.includes("😿")) pantallaError("No pude conectar con Firebase 😿 Revisa js/config.js"); return; }
    pie(); render();
    return;
  }
  store = storeLocal();
  quien = localStorage.getItem(KEY_QUIEN);
  if (!PERSONAS[quien]) { quien = await elegirQuien(); localStorage.setItem(KEY_QUIEN, quien); }
  pie();
  render();
}
iniciar();
