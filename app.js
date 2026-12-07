'use strict';
/* Gastos: app local. Los datos viven en este dispositivo (localStorage) y,
   si la sirve server.js, se sincronizan con el servidor. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const CLAVE = 'gastos.estado.v1', CLAVE_META = 'gastos.meta.v1';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- Fechas y dinero ---------- */
const p2 = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const deIso = (s) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
const hoy = () => iso(new Date());
const masDias = (s, n) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d); };
const diasMes = (a, m) => new Date(a, m, 0).getDate(); // m: 1-12
const claveMes = (a, m) => `${a}-${p2(m)}`;
const mesAnterior = (a, m) => (m === 1 ? [a - 1, 12] : [a, m - 1]);
const fmtDia = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLargo = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtMes = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const nombreMes = (m) => fmtMes.format(new Date(2024, m - 1, 1));
const fmtEur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const fmtEur0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' });
const eur = (c) => fmtEur.format(c / 100);
const eur0 = (c) => fmtEur0.format(c / 100);
const pct = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(n) + ' %';

// "12,50 €", "EUR 12.50", "1.234,56" -> céntimos
function aCentimos(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  let s = String(v || '').replace(/[^\d.,-]/g, '');
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c > p) s = s.replace(/\./g, '').replace(',', '.');
  else if (p > c && c !== -1) s = s.replace(/,/g, '');
  const n = Math.round(Math.abs(parseFloat(s)) * 100);
  return Number.isFinite(n) ? n : 0;
}
const aTexto = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');

/* ---------- Estado ---------- */
const slug = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const S = (t) => t.split('|').map((nombre) => ({ id: slug(nombre), nombre }));
const CATS_BASE = [
  { id: 'bares', nombre: 'Bares y restaurantes', icono: '🍽️', subs: S('Cafés|Desayunos|Meriendas|Comidas|Cenas|Vinos|Comida rápida') },
  { id: 'ocio', nombre: 'Ocio y fiesta', icono: '🎉', subs: S('Pinchos|Cañas|Copas|Discotecas|Conciertos y entradas|Cine|Cultura|Juegos y bolos|Vaper') },
  { id: 'vida', nombre: 'Vida diaria', icono: '🛒', subs: S('Supermercado|Peluquería|Lentillas|Compras Amazon|Cafés oficina') },
  { id: 'coche', nombre: 'Coche y ciudad', icono: '🚗', subs: S('Gasolina|Aparcamiento|Zona naranja|Peajes|Taller|Seguro|Multas|Transporte público|Taxi y Uber') },
  { id: 'viajes', nombre: 'Viajes', icono: '✈️', subs: S('Avión|Tren|Bus|Hotel|Metro|Vacaciones') },
  { id: 'salud', nombre: 'Salud y deporte', icono: '💪', subs: S('Gimnasio|Fútbol|Dentista|Farmacia|Médico') },
  { id: 'suscripciones', nombre: 'Suscripciones', icono: '🔁', subs: S('Música y vídeo|Software|IA|Nube y web|Otras') },
  { id: 'personal', nombre: 'Personal', icono: '🛍️', subs: S('Ropa|Complementos|Libros|Formación|Pesca|Fotografía|Violín|Material de rodaje') },
  { id: 'regalos', nombre: 'Regalos', icono: '🎁', subs: S('Regalos|Bodas') },
  { id: 'casa', nombre: 'Casa', icono: '🏠', subs: S('Alquiler o hipoteca|Suministros|Seguro|Reparaciones') },
  { id: 'impuestos', nombre: 'Impuestos y banco', icono: '🧾', subs: S('IRPF|IVA|Comisiones') },
  { id: 'otros', nombre: 'Otros', icono: '📦', subs: S('Varios') },
  { id: 'ingresos', nombre: 'Ingresos', icono: '💶', ingreso: true, subs: [] },
];
const ETQS_BASE = S('Madrid|Reichel|Trabajo|Familia');
// Categorías de la primera versión que cambian de nombre
const VIEJAS = { super: 'vida', restaurantes: 'bares', transporte: 'coche', compras: 'personal' };
const nuevoEstado = () => ({ v: 2, movs: [], cats: structuredClone(CATS_BASE), etqs: structuredClone(ETQS_BASE), presupuesto: 0, fijos: [], reglas: {} });
// Limpia datos que vienen de fuera (copia importada o servidor) antes de usarlos
function sanear(d) {
  const idOk = (x) => String(x ?? '').replace(/[^\w-]/g, '').slice(0, 40), txt = (x, n = 120) => String(x ?? '').slice(0, n);
  const num = (x) => (Number.isFinite(+x) ? Math.max(0, Math.round(+x)) : 0), fechaOk = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : hoy());
  const e = nuevoEstado();
  const lista = (l, n) => (Array.isArray(l) ? l : []).slice(0, n).map((x) => ({ id: idOk(x.id), nombre: txt(x.nombre, 40) })).filter((x) => x.id && x.nombre);
  const catOk = (x) => VIEJAS[idOk(x)] || idOk(x);
  if (+d.v >= 2 && Array.isArray(d.cats) && d.cats.length) e.cats = d.cats.map((c) => ({ id: idOk(c.id), nombre: txt(c.nombre, 40), icono: txt(c.icono, 8), ...(c.ingreso ? { ingreso: true } : {}), subs: c.ingreso ? [] : lista(c.subs, 60) })).filter((c) => c.id);
  else for (const c of Array.isArray(d.cats) ? d.cats : []) { // versión anterior: se conservan solo las categorías creadas a mano
    const id = idOk(c.id); if (id && !VIEJAS[id] && !e.cats.some((x) => x.id === id)) e.cats.splice(e.cats.length - 1, 0, { id, nombre: txt(c.nombre, 40), icono: txt(c.icono, 8), subs: [{ id: 'general', nombre: 'General' }] });
  }
  if (Array.isArray(d.etqs)) e.etqs = lista(d.etqs, 30);
  e.movs = (Array.isArray(d.movs) ? d.movs : []).map((m) => ({ id: idOk(m.id) || 'm' + uid(), tipo: m.tipo === 'ingreso' ? 'ingreso' : 'gasto', importe: num(m.importe), concepto: txt(m.concepto), cat: catOk(m.cat), sub: idOk(m.sub) || (m.cat === 'super' ? 'supermercado' : ''), tag: idOk(m.tag),
    fecha: fechaOk(m.fecha), comercio: txt(m.comercio), tarjeta: txt(m.tarjeta, 60), origen: idOk(m.origen) || 'manual', pendiente: !!m.pendiente, nota: txt(m.nota, 300), ts: num(m.ts), ...(m.fijo ? { fijo: idOk(m.fijo) } : {}),
    ...(m.reparto && (m.reparto.t === 'pct' || m.reparto.t === 'imp') && Number.isFinite(+m.reparto.v) ? { reparto: { t: m.reparto.t, v: m.reparto.t === 'pct' ? Math.min(100, Math.max(0, +m.reparto.v)) : num(m.reparto.v) } } : {}),
    ...(Array.isArray(m.devs) && m.devs.length ? { devs: m.devs.slice(0, 50).map((d) => ({ id: idOk(d.id) || 'd' + uid(), nombre: txt(d.nombre, 60), importe: num(d.importe), fecha: fechaOk(d.fecha) })) } : {}) }));
  e.fijos = (Array.isArray(d.fijos) ? d.fijos : []).map((f) => ({ id: idOk(f.id) || 'x' + uid(), concepto: txt(f.concepto), importe: num(f.importe), cat: catOk(f.cat), sub: idOk(f.sub), tag: idOk(f.tag), dia: Math.min(31, Math.max(1, num(f.dia) || 1)), ultimo: /^\d{4}-\d{2}$/.test(f.ultimo) ? f.ultimo : hoy().slice(0, 7) }));
  e.presupuesto = num(d.presupuesto);
  for (const [k, r] of Object.entries(d.reglas && typeof d.reglas === 'object' ? d.reglas : {}).slice(0, 2000)) e.reglas[txt(k)] = { concepto: txt(r?.concepto), cat: catOk(r?.cat), sub: idOk(r?.sub), tag: idOk(r?.tag) };
  return e;
}
let E = nuevoEstado();
let meta = { rev: 0, sucio: false, token: '' };
let servidor = false;
const ui = { rango: 'mes', anio: new Date().getFullYear(), mes: new Date().getMonth() + 1, busca: '', cat: '', sub: '', abre: '', limite: 200 };

function cargarMeta() { try { Object.assign(meta, JSON.parse(localStorage.getItem(CLAVE_META)) || {}); } catch {} }
function cargarLocal() {
  try { const e = JSON.parse(localStorage.getItem(CLAVE)); if (e && e.movs) E = sanear(e); } catch {}
}
const guardarMeta = () => localStorage.setItem(CLAVE_META, JSON.stringify(meta));

/* ---------- PIN y cifrado ----------
   Con PIN, los datos se guardan cifrados (AES-GCM) con una clave derivada del PIN (PBKDF2).
   La clave solo existe en memoria mientras la app está desbloqueada. */
const CLAVE_CIF = 'gastos.cifrado.v1', ITER = 600000;
const hayCripto = !!(globalThis.crypto && crypto.subtle);
let clave = null, sal = null, bloqueado = false, colaCif = Promise.resolve();
function b64(buf) { const u = new Uint8Array(buf); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); }
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function derivar(pin, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function cifrar(texto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, new TextEncoder().encode(texto));
  return JSON.stringify({ v: 1, it: ITER, sal: b64(sal), iv: b64(iv), datos: b64(c) });
}
// Lanza un error si el PIN no es correcto
async function descifrar(pin) {
  await colaCif;
  const g = JSON.parse(localStorage.getItem(CLAVE_CIF)), s = deB64(g.sal), k = await derivar(pin, s, g.it || ITER);
  const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(g.iv) }, k, deB64(g.datos));
  return { k, s, texto: new TextDecoder().decode(claro) };
}
async function ponerPin(pin) {
  await colaCif;
  sal = crypto.getRandomValues(new Uint8Array(16)); clave = await derivar(pin, sal);
  localStorage.setItem(CLAVE_CIF, await cifrar(JSON.stringify(E))); localStorage.removeItem(CLAVE);
}
async function quitarPin() {
  await colaCif; clave = null; sal = null;
  localStorage.setItem(CLAVE, JSON.stringify(E)); localStorage.removeItem(CLAVE_CIF);
}
function guardarLocal() {
  if (!clave) return localStorage.setItem(CLAVE, JSON.stringify(E));
  const t = JSON.stringify(E);
  colaCif = colaCif.then(async () => localStorage.setItem(CLAVE_CIF, await cifrar(t))).catch(() => {});
}
function pedirPin() {
  return new Promise((listo) => {
    bloqueado = true; document.body.classList.add('cerrado');
    const c = $('#candado'); let pin = '', fallos = 0, ocupado = false;
    c.hidden = false;
    c.innerHTML = `<div class="c-caja"><img src="icono.svg" alt="" width="56" height="56"><p id="c-msg">Introduce tu PIN</p><div id="c-puntos" aria-live="polite"></div>
      <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}<button data-k="x" aria-label="Borrar">⌫</button><button data-k="0">0</button><button data-k="ok" class="ok">Entrar</button></div>
      <button class="boton pel" data-k="olvido">He olvidado el PIN</button></div>`;
    const msg = $('#c-msg'), puntos = () => { $('#c-puntos').textContent = '●'.repeat(pin.length); };
    const salir = () => { document.removeEventListener('keydown', alTeclado); bloqueado = false; c.hidden = true; c.innerHTML = ''; document.body.classList.remove('cerrado'); listo(); };
    const probar = async () => {
      if (pin.length < 4) return; ocupado = true; msg.textContent = 'Comprobando…';
      try { const r = await descifrar(pin); clave = r.k; sal = r.s; E = sanear(JSON.parse(r.texto)); salir(); }
      catch { fallos++; pin = ''; puntos(); const espera = fallos >= 5 ? 30 : fallos >= 3 ? 5 : 0;
        msg.textContent = espera ? `PIN incorrecto. Espera ${espera} s` : 'PIN incorrecto';
        setTimeout(() => { ocupado = false; if (espera) msg.textContent = 'Introduce tu PIN'; }, espera * 1000); }
    };
    const tecla = (k) => {
      if (ocupado) return;
      if (k === 'ok') return probar();
      if (k === 'olvido') { if (confirm('Sin el PIN no se pueden recuperar los datos. ¿Borrar todos los datos de este dispositivo y empezar de cero?')) { localStorage.removeItem(CLAVE_CIF); E = nuevoEstado(); salir(); } return; }
      if (k === 'x') pin = pin.slice(0, -1); else if (pin.length < 12) pin += k;
      puntos();
    };
    const alTeclado = (e) => { if (/^\d$/.test(e.key)) tecla(e.key); else if (e.key === 'Backspace') tecla('x'); else if (e.key === 'Enter') tecla('ok'); };
    c.onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) tecla(b.dataset.k); };
    document.addEventListener('keydown', alTeclado);
  });
}

let tSubir;
function guardar() {
  guardarLocal();
  meta.sucio = true; guardarMeta();
  clearTimeout(tSubir); tSubir = setTimeout(subir, 500);
}

/* ---------- Servidor (opcional) ---------- */
async function api(ruta, opc = {}) {
  const r = await fetch('api/' + ruta, { ...opc, headers: { 'Content-Type': 'application/json', ...(meta.token ? { Authorization: 'Bearer ' + meta.token } : {}) },
    body: opc.body ? JSON.stringify(opc.body) : undefined });
  if (r.status === 401) {
    const t = prompt('Token del servidor de Gastos');
    if (t) { meta.token = t.trim(); guardarMeta(); return api(ruta, opc); }
    throw new Error('sin token');
  }
  if (!r.ok && r.status !== 409) throw new Error('api ' + r.status);
  return r.json();
}
async function subir() {
  if (!servidor || !meta.sucio) return;
  try { const r = await api('estado', { method: 'PUT', body: { rev: meta.rev, estado: E, forzar: true } }); meta.rev = r.rev; meta.sucio = false; guardarMeta(); } catch {}
}
async function sincronizar() {
  if (bloqueado || !location.protocol.startsWith('http')) return;
  try { const r = await fetch('api/ping'); servidor = r.ok && (await r.json()).servidor === true; } catch { servidor = false; }
  if (!servidor) return;
  try {
    const remoto = await api('estado');
    if (remoto.estado && !meta.sucio && remoto.rev !== meta.rev) {
      E = sanear(remoto.estado); meta.rev = remoto.rev;
      guardarLocal(); guardarMeta(); pintar();
    } else if (!remoto.estado || meta.sucio) { meta.sucio = true; await subir(); }
    const bandeja = await api('bandeja');
    if (bandeja.length) {
      for (const p of bandeja) if (!E.movs.some((m) => m.id === p.id)) E.movs.push(sanear({ movs: [movDeWallet(p)] }).movs[0]);
      guardar(); await subir();
      await api('bandeja/recogidos', { method: 'POST', body: { ids: bandeja.map((p) => p.id) } });
      pintar(); aviso(bandeja.length === 1 ? 'Nuevo pago del wallet' : `${bandeja.length} pagos nuevos del wallet`);
    }
  } catch {}
}

/* ---------- Wallet ---------- */
const claveRegla = (c) => String(c || '').trim().toLowerCase();
function movDeWallet(p) {
  const regla = E.reglas[claveRegla(p.comercio)] || {};
  const d = p.ts ? new Date(p.ts) : new Date();
  // Si el atajo ya trae el concepto, la categoría sale de la última vez que se usó
  const k = (p.concepto || '').trim().toLowerCase();
  const previo = k && [...E.movs].reverse().find((x) => x.cat && (x.concepto || '').toLowerCase() === k);
  const o = p.categoria ? { cat: p.categoria } : previo || regla;
  return { id: p.id || 'w' + uid(), tipo: 'gasto', importe: p.importe, concepto: p.concepto || regla.concepto || '', cat: o.cat || '', sub: o.sub || '', tag: o.tag || '',
    fecha: iso(d), comercio: p.comercio || '', tarjeta: p.tarjeta || '', origen: 'wallet', pendiente: !p.concepto, nota: '', ts: d.getTime() };
}
// El atajo del móvil abre la app con ?importe=12,50&comercio=Mercadona
function pagoEnUrl() {
  let d = null;
  if (location.hash.startsWith('#pago=')) {
    // Formato del atajo: #pago=<texto codificado> con líneas Importe / Comercio / Concepto.
    // Va en el fragmento para que el pago nunca viaje al sitio que aloja la app.
    let t = location.hash.slice(6); try { t = decodeURIComponent(t); } catch {}
    const [importe, comercio = '', concepto = ''] = t.split(/\r?\n|\|/).map((x) => x.trim());
    d = { importe, comercio, concepto };
    history.replaceState(null, '', location.pathname + '#/inicio');
  } else {
    const q = new URLSearchParams(location.search);
    const bruto = q.get('importe') ?? q.get('amount');
    if (bruto === null) return null;
    d = { importe: bruto, comercio: q.get('comercio') || q.get('merchant') || '', concepto: q.get('concepto') || '' };
    history.replaceState(null, '', location.pathname + location.hash);
  }
  d.importe = aCentimos(d.importe);
  if (!d.importe) return null;
  // Evita apuntar dos veces el mismo aviso si el navegador carga la página por duplicado
  const huella = String([...`${d.importe}|${d.comercio}`].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7)), ult = (localStorage.getItem('gastos.ultpago') || '').split('@');
  if (ult[0] === huella && Date.now() - +ult[1] < 10000) return null;
  localStorage.setItem('gastos.ultpago', huella + '@' + Date.now());
  const m = movDeWallet(d);
  m.pendiente = true; // siempre se confirma en pantalla
  E.movs.push(m); guardar();
  return m;
}

/* ---------- Consultas ---------- */
const cat = (id) => E.cats.find((c) => c.id === id) || { id: '', nombre: 'Sin clasificar', icono: '❔', subs: [] };
const subDe = (m) => (cat(m.cat).subs || []).find((s) => s.id === m.sub) || null;
const etq = (id) => E.etqs.find((t) => t.id === id) || null;
// Todo gasto tiene que caer en una subcategoría: si no, queda por clasificar
const falta = (m) => m.pendiente || (m.tipo === 'gasto' && !subDe(m));
function nuevaSub(c, nombre) {
  nombre = nombre.trim().slice(0, 40); const ya = c.subs.find((s) => s.nombre.toLowerCase() === nombre.toLowerCase()); if (ya) return ya.id;
  let id = slug(nombre) || 's' + uid(); while (c.subs.some((s) => s.id === id)) id += '2';
  c.subs.push({ id, nombre }); return id;
}
const gastos = (desde, hasta) => E.movs.filter((m) => m.tipo === 'gasto' && m.fecha >= desde && m.fecha <= hasta);
const ingresos = (desde, hasta) => E.movs.filter((m) => m.tipo === 'ingreso' && m.fecha >= desde && m.fecha <= hasta);
// Gasto real: lo pagado, menos lo que te devuelven, o solo tu parte si el gasto es compartido
const devuelto = (m) => (m.devs || []).reduce((a, d) => a + d.importe, 0);
function parteDe(m) { const r = m.reparto; if (!r) return null; return Math.min(m.importe, r.t === 'pct' ? Math.round((m.importe * r.v) / 100) : r.v); }
function coste(m) {
  if (m.tipo !== 'gasto') return m.importe;
  const p = parteDe(m), resto = Math.max(0, m.importe - devuelto(m));
  return p === null ? resto : Math.min(p, resto);
}
const teDeben = (m) => { const p = m.tipo === 'gasto' ? parteDe(m) : null; return p === null ? 0 : Math.max(0, m.importe - p - devuelto(m)); };
const suma = (l) => l.reduce((a, m) => a + coste(m), 0);
const limitesMes = (a, m) => [`${claveMes(a, m)}-01`, `${claveMes(a, m)}-${p2(diasMes(a, m))}`];
const pendientes = () => E.movs.filter(falta).sort((a, b) => (b.fecha === a.fecha ? b.ts - a.ts : b.fecha > a.fecha ? 1 : -1));
function desglose(lista) {
  const g = new Map();
  for (const m of lista) { const x = g.get(m.cat) || { id: m.cat, total: 0, n: 0 }; x.total += coste(m); x.n++; g.set(m.cat, x); }
  return [...g.values()].sort((a, b) => b.total - a.total);
}
// Gasto acumulado día a día entre dos fechas
function acumulado(desde, hasta) {
  const porDia = new Map();
  for (const m of gastos(desde, hasta)) porDia.set(m.fecha, (porDia.get(m.fecha) || 0) + coste(m));
  const dias = [], vals = []; let t = 0;
  for (let d = desde; d <= hasta; d = masDias(d, 1)) { t += porDia.get(d) || 0; dias.push(d); vals.push(t); }
  return { dias, vals };
}

/* ---------- Gastos fijos ---------- */
function aplicarFijos() {
  const ahora = new Date(), aH = ahora.getFullYear(), mH = ahora.getMonth() + 1; let cambio = false;
  for (const f of E.fijos) {
    let [a, m] = f.ultimo.split('-').map(Number);
    for (;;) {
      m++; if (m > 12) { m = 1; a++; }
      if (a > aH || (a === aH && m > mH)) break;
      const dia = Math.min(f.dia, diasMes(a, m));
      if (a === aH && m === mH && dia > ahora.getDate()) break;
      E.movs.push({ id: 'f' + uid(), tipo: 'gasto', importe: f.importe, concepto: f.concepto, cat: f.cat, sub: f.sub || '', tag: f.tag || '', fecha: `${claveMes(a, m)}-${p2(dia)}`, origen: 'fijo', nota: '', ts: Date.now() });
      f.ultimo = claveMes(a, m); cambio = true;
    }
  }
  if (cambio) guardar();
}

/* ---------- Piezas ---------- */
function filaMov(m) {
  const c = cat(m.cat), ing = m.tipo === 'ingreso';
  const titulo = m.concepto || m.comercio || 'Pago';
  const real = coste(m), deben = teDeben(m);
  const sc = subDe(m), tg = etq(m.tag);
  const sub = [sc ? sc.nombre : c.nombre, tg ? '#' + tg.nombre : '', m.concepto && m.comercio ? m.comercio : '', m.origen === 'wallet' ? 'Wallet' : m.origen === 'fijo' ? 'Fijo' : '', deben ? `te deben ${eur(deben)}` : ''].filter(Boolean).join(' · ');
  return `<button class="fila ${falta(m) ? 'pend' : ''}" data-acc="editar" data-id="${m.id}">
    <span class="ico">${esc(c.icono)}</span>
    <span class="gr"><div class="t">${esc(titulo)}</div><div class="s">${esc(sub)}</div></span>
    <span class="imp num ${ing ? 'ing' : ''}">${ing ? '+' : ''}${eur(real)}${real !== m.importe ? `<small>de ${eur(m.importe)}</small>` : ''}</span></button>`;
}
function filasDesglose(lista, total) {
  const d = desglose(lista), max = d[0]?.total || 1;
  return d.map((x) => { const c = cat(x.id), k = c.id || '?', ab = ui.abre === k && c.id;
    let h = `<button class="fila" data-acc="${c.id ? 'abrecat' : 'vercat'}" data-id="${k}" ${c.id ? `aria-expanded="${!!ab}"` : ''}>
    <span class="ico">${esc(c.icono)}</span>
    <span class="gr"><div class="t">${esc(c.nombre)}</div><div class="s">${x.n} ${x.n === 1 ? 'movimiento' : 'movimientos'}</div><div class="barrita"><b style="width:${(x.total / max) * 100}%"></b></div></span>
    <span class="imp num">${eur(x.total)}<small>${pct((x.total / (total || 1)) * 100)}</small></span></button>`;
    if (ab) {
      const g = new Map();
      for (const m of lista) if (m.cat === x.id) { const s = subDe(m), o = g.get(s ? s.id : '?') || { nombre: s ? s.nombre : 'Sin subcategoría', total: 0, n: 0 }; o.total += coste(m); o.n++; g.set(s ? s.id : '?', o); }
      h += [...g.entries()].sort((a, b) => b[1].total - a[1].total).map(([id, o]) => `<button class="fila subf" data-acc="vercat" data-id="${k}" data-sub="${id}">
        <span class="gr"><div class="t">${esc(o.nombre)}</div><div class="s">${o.n} ${o.n === 1 ? 'movimiento' : 'movimientos'}</div></span>
        <span class="imp num">${eur(o.total)}<small>${pct((o.total / (x.total || 1)) * 100)}</small></span></button>`).join('');
    }
    return h; }).join('');
}
function variacion(actual, previo, etiqueta) {
  if (!previo) return `<span>Sin datos de ${etiqueta} para comparar</span>`;
  const dif = actual - previo, sube = dif > 0;
  if (dif === 0) return `<span>Igual que ${etiqueta}</span>`;
  return `<span class="${sube ? 'sube' : 'baja'}">${sube ? '▲' : '▼'} ${pct(Math.abs(dif / previo) * 100)} · ${sube ? '+' : '−'}${eur(Math.abs(dif))}</span> <span>vs. ${etiqueta}</span>`;
}

/* ---------- Inicio ---------- */
let G = null; // datos de la gráfica visible
function datosInicio() {
  const h = hoy(), d = new Date(), a = d.getFullYear(), m = d.getMonth() + 1;
  if (ui.rango === 'mes') {
    const [ini, fin] = limitesMes(a, m), s = acumulado(ini, h);
    const [pa, pm] = mesAnterior(a, m), [pi, pf] = limitesMes(pa, pm), prev = acumulado(pi, pf);
    const n = diasMes(a, m), comp = prev.vals.slice(0, n);
    const prevHoy = prev.vals[Math.min(d.getDate(), prev.vals.length) - 1] || 0;
    return { ...s, n, comp, desde: ini, hasta: fin, titulo: `Gastado en ${nombreMes(m)}`, var: variacion(s.vals.at(-1), prevHoy, `${nombreMes(pm)} a día ${d.getDate()}`), compNombre: nombreMes(pm) };
  }
  if (ui.rango === 'anio') {
    const ini = `${a}-01-01`, s = acumulado(ini, h), n = (deIso(`${a}-12-31`) - deIso(ini)) / 864e5 + 1;
    const prev = suma(gastos(`${a - 1}-01-01`, `${a - 1}${h.slice(4)}`));
    return { ...s, n: Math.round(n), desde: ini, hasta: h, titulo: `Gastado en ${a}`, var: variacion(s.vals.at(-1), prev, `${a - 1} a estas alturas`) };
  }
  if (ui.rango === 'todo') {
    const ini = E.movs.reduce((x, mv) => (mv.fecha < x ? mv.fecha : x), h), s = acumulado(ini, h);
    return { ...s, n: s.vals.length, desde: ini, hasta: h, titulo: 'Gastado en total', var: `<span>Desde el ${fmtLargo.format(deIso(ini))}</span>` };
  }
  const dias = ui.rango === '3m' ? 90 : 180, ini = masDias(h, -(dias - 1)), s = acumulado(ini, h);
  const prev = suma(gastos(masDias(ini, -dias), masDias(ini, -1)));
  return { ...s, n: s.vals.length, desde: ini, hasta: h, titulo: `Gastado en ${dias} días`, var: variacion(s.vals.at(-1), prev, `los ${dias} días anteriores`) };
}
const yPct = (v, max) => 96 - (v / max) * 86;
function svgLinea(g) {
  const tope = ui.rango === 'mes' && E.presupuesto ? E.presupuesto : 0;
  let max = Math.max(1, ...g.vals, ...(g.comp || []));
  if (tope && tope < max * 1.6) max = Math.max(max, tope);
  g.max = max;
  const x = (i) => (g.n > 1 ? (i / (g.n - 1)) * 1000 : 0), y = (v) => yPct(v, max) * 3;
  const camino = (vs) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const linea = camino(g.vals), fin = x(g.vals.length - 1);
  return `<svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="deg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    ${tope && tope <= max ? `<line class="tope" x1="0" x2="1000" y1="${y(tope)}" y2="${y(tope)}"/>` : ''}
    ${g.comp ? `<path class="comp" d="${camino(g.comp)}"/>` : ''}
    <path d="${linea}L${fin} 300L0 300Z" fill="url(#deg)"/><path class="traza" d="${linea}"/></svg>
    <div class="cursor" hidden></div><div class="punto"></div>`;
}
function vistaInicio() {
  const g = (G = datosInicio()), total = g.vals.at(-1) || 0, lista = gastos(g.desde, g.hasta), pen = pendientes();
  const rangos = [['mes', 'Mes'], ['3m', '3M'], ['6m', '6M'], ['anio', 'Año'], ['todo', 'Todo']];
  let presu = '';
  if (ui.rango === 'mes' && E.presupuesto) {
    const queda = E.presupuesto - total, pasado = queda < 0;
    presu = `<div class="tarjeta"><div class="entre"><span>Presupuesto de ${eur0(E.presupuesto)}</span><span class="${pasado ? 'sube' : ''}">${pasado ? '⚠ Te has pasado ' + eur(-queda) : 'Quedan ' + eur(queda)}</span></div>
      <div class="progreso ${pasado ? 'pasado' : ''}"><b style="width:${Math.min(100, (total / E.presupuesto) * 100)}%"></b></div></div>`;
  }
  const ultimos = [...E.movs].sort((a, b) => (b.fecha + b.ts > a.fecha + a.ts ? 1 : -1)).slice(0, 5);
  if (!E.movs.length) return `<p class="sobre">Gastos</p><p class="cifra num">${eur(0)}</p>
    <div class="vacio">Todavía no hay movimientos.<br>Añade el primero con el botón + o carga datos de ejemplo para ver cómo queda.
    <button class="boton peq" data-acc="ejemplo">Cargar datos de ejemplo</button></div>`;
  return `<p class="sobre" id="sobre">${g.titulo}</p><p class="cifra num" id="cifra">${eur(total)}</p><p class="sub" id="sub">${g.var}</p>
    <div id="grafica" role="img" aria-label="Gasto acumulado: ${eur(total)}">${svgLinea(g)}</div>
    <div class="leyenda">${g.comp ? `<span><i></i>${nombreMes(new Date().getMonth() + 1)}</span><span><i class="c"></i>${g.compNombre}</span>` : ''}${ui.rango === 'mes' && E.presupuesto && E.presupuesto <= g.max ? '<span><i class="t"></i>Presupuesto</span>' : ''}</div>
    <div class="rangos">${rangos.map(([k, t]) => `<button class="${ui.rango === k ? 'on' : ''}" data-acc="rango" data-id="${k}">${t}</button>`).join('')}</div>
    ${pen.length ? `<button class="tarjeta toca" data-acc="pendientes"><span class="punto-aviso"></span><span class="gr"><b>${pen.length === 1 ? '1 movimiento por clasificar' : pen.length + ' movimientos por clasificar'}</b><small>${eur(suma(pen))} sin concepto o sin subcategoría</small></span><span class="flecha">›</span></button>` : ''}
    ${(() => { const d = E.movs.reduce((a, m) => a + teDeben(m), 0); return d ? `<button class="tarjeta toca" data-acc="filtro" data-id="$" data-ir="1"><span class="gr"><b>Te deben ${eur(d)}</b><small>Gastos compartidos pendientes de que te devuelvan</small></span><span class="flecha">›</span></button>` : ''; })()}
    ${presu}
    ${!servidor && E.movs.some((m) => m.origen !== 'ejemplo') && Date.now() - (meta.copia || 0) > 14 * 864e5 ? `<button class="tarjeta toca" data-acc="exportar"><span class="gr"><b>Guarda una copia de seguridad</b><small>Los datos solo están en este móvil. ${meta.copia ? 'Última copia hace ' + Math.floor((Date.now() - meta.copia) / 864e5) + ' días.' : 'Aún no has hecho ninguna.'}</small></span><span class="flecha">›</span></button>` : ''}
    <h2>Categorías</h2>${filasDesglose(lista, total) || '<p class="sub">Sin gastos en este periodo.</p>'}
    <h2>Últimos movimientos <a href="#/movimientos">Ver todos</a></h2>${ultimos.map(filaMov).join('')}`;
}
function activarGrafica() {
  const el = $('#grafica'); if (!el || !G) return;
  const punto = $('.punto', el), cursor = $('.cursor', el), cifra = $('#cifra'), sub = $('#sub'), sobre = $('#sobre');
  const reposo = { cifra: cifra.textContent, sub: sub.innerHTML, sobre: sobre.textContent };
  const poner = (i) => { const x = G.n > 1 ? (i / (G.n - 1)) * 100 : 0; punto.style.left = cursor.style.left = x + '%'; punto.style.top = yPct(G.vals[i], G.max) + '%'; };
  poner(G.vals.length - 1);
  let activo = false;
  const mover = (ev) => {
    const r = el.getBoundingClientRect(), fr = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
    const i = Math.min(G.vals.length - 1, Math.round(fr * (G.n - 1)));
    poner(i); cursor.hidden = false;
    cifra.textContent = eur(G.vals[i]); sobre.textContent = 'Acumulado hasta el'; sub.textContent = fmtLargo.format(deIso(G.dias[i])) + (G.comp && G.comp[i] !== undefined ? ` · ${G.compNombre}: ${eur(G.comp[i])}` : '');
  };
  const soltar = () => { activo = false; cursor.hidden = true; poner(G.vals.length - 1); cifra.textContent = reposo.cifra; sub.innerHTML = reposo.sub; sobre.textContent = reposo.sobre; };
  el.addEventListener('pointerdown', (e) => { activo = true; el.setPointerCapture(e.pointerId); mover(e); });
  el.addEventListener('pointermove', (e) => { if (activo || e.pointerType === 'mouse') mover(e); });
  el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar); el.addEventListener('pointerleave', soltar);
}

/* ---------- Movimientos ---------- */
function listaMovs() {
  const q = ui.busca.trim().toLowerCase();
  const pasa = (m) => ui.cat === '' || (ui.cat === '?' ? falta(m) : ui.cat === '$' ? teDeben(m) > 0 : ui.cat[0] === '#' ? m.tag === ui.cat.slice(1) : m.cat === ui.cat && (!ui.sub || (ui.sub === '?' ? !subDe(m) : m.sub === ui.sub)));
  let l = E.movs.filter((m) => pasa(m) && (!q || `${m.concepto} ${m.comercio} ${m.nota} ${cat(m.cat).nombre} ${subDe(m)?.nombre || ''} ${etq(m.tag)?.nombre || ''}`.toLowerCase().includes(q)));
  l.sort((a, b) => (b.fecha === a.fecha ? b.ts - a.ts : b.fecha > a.fecha ? 1 : -1));
  if (!l.length) return '<div class="vacio">No hay movimientos que coincidan.</div>';
  const totalMes = new Map(), totalDia = new Map();
  for (const m of l) { const s = m.tipo === 'gasto' ? coste(m) : 0; totalMes.set(m.fecha.slice(0, 7), (totalMes.get(m.fecha.slice(0, 7)) || 0) + s); totalDia.set(m.fecha, (totalDia.get(m.fecha) || 0) + s); }
  let h = '', mes = '', dia = '';
  for (const m of l.slice(0, ui.limite)) {
    if (m.fecha.slice(0, 7) !== mes) { mes = m.fecha.slice(0, 7); const [a, mm] = mes.split('-').map(Number); h += `<div class="mes"><span>${nombreMes(mm)} ${a}</span><span class="num">${eur(totalMes.get(mes))}</span></div>`; }
    if (m.fecha !== dia) { dia = m.fecha; h += `<div class="dia"><span>${dia === hoy() ? 'Hoy' : fmtDia.format(deIso(dia))}</span><span class="num">${totalDia.get(dia) ? eur(totalDia.get(dia)) : ''}</span></div>`; }
    h += filaMov(m);
  }
  if (l.length > ui.limite) h += `<button class="boton sec" style="margin-top:20px" data-acc="masfilas">Mostrar más (${l.length - ui.limite})</button>`;
  return h;
}
function chipsFiltro() {
  const usadas = new Set(E.movs.map((m) => m.cat));
  return [['', 'Todas'], ...(pendientes().length ? [['?', 'Sin clasificar']] : []), ...(E.movs.some((m) => teDeben(m) > 0) ? [['$', 'Te deben']] : []), ...E.cats.filter((c) => usadas.has(c.id)).map((c) => [c.id, `${c.icono} ${c.nombre}`]), ...E.etqs.filter((t) => E.movs.some((m) => m.tag === t.id)).map((t) => ['#' + t.id, '#' + t.nombre])]
    .map(([id, t]) => `<button class="chip ${ui.cat === id ? 'on' : ''}" data-acc="filtro" data-id="${id}">${esc(t)}</button>`).join('');
}
function chipsSub() {
  const c = cat(ui.cat); if (!c.id || !c.subs.length) return '';
  const usadas = new Set(E.movs.filter((m) => m.cat === c.id).map((m) => m.sub));
  return `<div class="chips">${c.subs.filter((s) => usadas.has(s.id)).map((s) => `<button class="chip peq ${ui.sub === s.id ? 'on' : ''}" data-acc="subf" data-id="${s.id}">${esc(s.nombre)}</button>`).join('')}</div>`;
}
const vistaMovimientos = () => `<h1>Movimientos</h1>
  <input class="campo" id="busca" type="search" placeholder="Buscar concepto, comercio, categoría" value="${esc(ui.busca)}" autocomplete="off">
  <div class="chips">${chipsFiltro()}</div>${chipsSub()}<div id="lista">${listaMovs()}</div>`;

/* ---------- Análisis ---------- */
function vistaAnalisis() {
  const a = ui.anio, ahora = new Date(), aH = ahora.getFullYear(), mH = ahora.getMonth() + 1;
  const tot = Array.from({ length: 12 }, (_, i) => suma(gastos(...limitesMes(a, i + 1))));
  const gAnio = tot.reduce((x, y) => x + y, 0), iAnio = suma(ingresos(`${a}-01-01`, `${a}-12-31`));
  const meses = a < aH ? 12 : a === aH ? mH : 0, max = Math.max(1, ...tot);
  const m = ui.mes, [ini, fin] = limitesMes(a, m), lista = gastos(ini, fin), gMes = tot[m - 1], iMes = suma(ingresos(ini, fin));
  const [pa, pm] = mesAnterior(a, m), gPrev = suma(gastos(...limitesMes(pa, pm)));
  const diasTrans = a === aH && m === mH ? ahora.getDate() : diasMes(a, m);
  const porDia = new Map(); for (const x of lista) porDia.set(x.fecha, (porDia.get(x.fecha) || 0) + coste(x));
  const peor = [...porDia.entries()].sort((x, y) => y[1] - x[1])[0];
  const porConcepto = new Map(); for (const x of lista) { const k = x.concepto || x.comercio || 'Sin concepto'; const o = porConcepto.get(k) || { total: 0, n: 0, cat: x.cat }; o.total += coste(x); o.n++; porConcepto.set(k, o); }
  const top = [...porConcepto.entries()].sort((x, y) => y[1].total - x[1].total).slice(0, 5);
  const primerAnio = Math.min(aH, ...E.movs.map((x) => +x.fecha.slice(0, 4)));
  const listaAnio = gastos(`${a}-01-01`, `${a}-12-31`);
  return `<div class="anio"><button data-acc="anio" data-id="-1" ${a <= primerAnio ? 'disabled' : ''} aria-label="Año anterior">‹</button><h1>${a}</h1><button data-acc="anio" data-id="1" ${a >= aH ? 'disabled' : ''} aria-label="Año siguiente">›</button></div>
  <div class="cuadros">
    <div><span>Gastos del año</span><b class="num">${eur0(gAnio)}</b></div><div><span>Ingresos del año</span><b class="num">${eur0(iAnio)}</b></div>
    <div><span>Balance</span><b class="num ${iAnio - gAnio < 0 ? 'sube' : 'baja'}">${iAnio - gAnio < 0 ? '−' : '+'}${eur0(Math.abs(iAnio - gAnio))}</b></div><div><span>Media mensual</span><b class="num">${eur0(meses ? gAnio / meses : 0)}</b></div>
  </div>
  <div class="barras" role="group" aria-label="Gasto por mes">${tot.map((t, i) => `<button class="${i + 1 === m ? 'on' : ''} ${a === aH && i + 1 > mH ? 'fut' : ''}" data-acc="mes" data-id="${i + 1}" title="${nombreMes(i + 1)}: ${eur(t)}" aria-label="${nombreMes(i + 1)}: ${eur(t)}"><i style="height:${(t / max) * 82}%"></i><span>${nombreMes(i + 1)[0].toUpperCase()}</span></button>`).join('')}</div>
  <h2 style="text-transform:capitalize">${nombreMes(m)} ${a}</h2>
  <p class="cifra num" style="font-size:32px">${eur(gMes)}</p><p class="sub">${variacion(gMes, gPrev, nombreMes(pm))}</p>
  <div class="cuadros" style="margin-top:16px">
    <div><span>Ingresos</span><b class="num">${eur0(iMes)}</b></div><div><span>Ahorro</span><b class="num ${iMes - gMes < 0 ? 'sube' : ''}">${iMes - gMes < 0 ? '−' : ''}${eur0(Math.abs(iMes - gMes))}</b></div>
    <div><span>Media diaria</span><b class="num">${eur(gMes / diasTrans)}</b></div><div><span>Día más caro</span><b class="num">${peor ? eur0(peor[1]) : '—'}</b>${peor ? `<span>${fmtDia.format(deIso(peor[0]))}</span>` : ''}</div>
  </div>
  <h2>Categorías del mes</h2>${filasDesglose(lista, gMes) || '<p class="sub">Sin gastos este mes.</p>'}
  ${(() => { const t = E.etqs.map((e) => ({ e, l: lista.filter((x) => x.tag === e.id) })).filter((x) => x.l.length).sort((x, y) => suma(y.l) - suma(x.l));
    return t.length ? `<h2>Etiquetas del mes</h2>${t.map(({ e, l }) => `<button class="fila" data-acc="filtro" data-id="#${e.id}" data-ir="1"><span class="ico">🏷️</span><span class="gr"><div class="t">${esc(e.nombre)}</div><div class="s">${l.length} ${l.length === 1 ? 'movimiento' : 'movimientos'}</div></span><span class="imp num">${eur(suma(l))}<small>${pct((suma(l) / (gMes || 1)) * 100)}</small></span></button>`).join('')}` : ''; })()}
  ${top.length ? `<h2>En qué se fue más</h2>${top.map(([k, o]) => `<div class="fila"><span class="ico">${esc(cat(o.cat).icono)}</span><span class="gr"><div class="t">${esc(k)}</div><div class="s">${o.n} ${o.n === 1 ? 'vez' : 'veces'}</div></span><span class="imp num">${eur(o.total)}</span></div>`).join('')}` : ''}
  <h2>Categorías del año</h2>${filasDesglose(listaAnio, gAnio) || '<p class="sub">Sin gastos este año.</p>'}`;
}

/* ---------- Ajustes ---------- */
function vistaAjustes() {
  const ejemplo = E.movs.some((m) => m.origen === 'ejemplo');
  return `<h1>Ajustes</h1>
  <div class="tarjeta" style="margin-top:0"><div class="entre"><span>${servidor ? 'Sincronizado con tu servidor' : 'Datos guardados solo en este dispositivo'}</span><span>${E.movs.length} mov.</span></div></div>
  <h2>Presupuesto mensual</h2>
  <input class="campo num" id="presu" inputmode="decimal" placeholder="Sin presupuesto" value="${aTexto(E.presupuesto)}">
  <h2>Seguridad</h2>
  ${!hayCripto ? '<p class="sub">El PIN solo está disponible cuando la app se abre por una dirección segura (https).</p>'
    : clave ? `<div class="tarjeta" style="margin-top:0"><div class="entre"><span>🔒 Protegida con PIN</span><span>Datos cifrados</span></div></div>
      <button class="boton sec" style="margin-top:10px" data-acc="bloquear">Bloquear ahora</button><button class="boton sec" style="margin-top:10px" data-acc="pin">Cambiar PIN</button><button class="boton pel" style="margin-top:10px" data-acc="quitarpin">Quitar PIN</button>`
    : `<button class="tarjeta toca" style="margin-top:0" data-acc="pin"><span class="gr"><b>Proteger con PIN</b><small>Pide un PIN al abrir y cifra los datos guardados</small></span><span class="flecha">›</span></button>`}
  <h2>Wallet</h2>
  <button class="tarjeta toca" style="margin-top:0" data-acc="wallet"><span class="gr"><b>Conectar los pagos del móvil</b><small>Que cada pago con el wallet llegue aquí solo</small></span><span class="flecha">›</span></button>
  <h2>Gastos fijos <button data-acc="fijo" data-id="">Añadir</button></h2>
  ${E.fijos.map((f) => `<button class="fila" data-acc="fijo" data-id="${f.id}"><span class="ico">${esc(cat(f.cat).icono)}</span><span class="gr"><div class="t">${esc(f.concepto)}</div><div class="s">Cada día ${f.dia}</div></span><span class="imp num">${eur(f.importe)}</span></button>`).join('') || '<p class="sub">Alquiler, suscripciones… se apuntan solos cada mes.</p>'}
  <h2>Categorías <button data-acc="cat" data-id="">Añadir</button></h2>
  ${E.cats.map((c) => `<button class="fila" data-acc="cat" data-id="${c.id}"><span class="ico">${esc(c.icono)}</span><span class="gr"><div class="t">${esc(c.nombre)}</div><div class="s">${esc(c.subs.map((x) => x.nombre).join(', '))}</div></span><span class="flecha">›</span></button>`).join('')}
  <h2>Etiquetas <button data-acc="etq" data-id="">Añadir</button></h2>
  ${E.etqs.map((t) => `<button class="fila" data-acc="etq" data-id="${t.id}"><span class="ico">🏷️</span><span class="gr"><div class="t">${esc(t.nombre)}</div></span><span class="flecha">›</span></button>`).join('') || '<p class="sub">Opcionales: para ver cuánto se va en un viaje, con una persona…</p>'}
  <h2>Datos</h2>
  <button class="boton sec" data-acc="exportar">Exportar copia de seguridad</button>
  <button class="boton sec" style="margin-top:10px" data-acc="csv">Exportar a CSV (Excel)</button>
  <button class="boton sec" style="margin-top:10px" data-acc="importar">Importar copia de seguridad</button>
  <button class="boton sec" style="margin-top:10px" data-acc="sumar">Añadir movimientos desde archivo</button>
  <button class="boton sec" style="margin-top:10px" data-acc="${ejemplo ? 'quitarejemplo' : 'ejemplo'}">${ejemplo ? 'Quitar datos de ejemplo' : 'Cargar datos de ejemplo'}</button>
  <button class="boton pel" style="margin-top:10px" data-acc="borrar">Borrar todos los datos</button>
  <input type="file" id="fichero" accept="application/json,.json" hidden><input type="file" id="fichero2" accept="application/json,.json" hidden>`;
}

/* ---------- Hojas ---------- */
const hoja = $('#hoja'), velo = $('#velo');
// Con una hoja abierta el fondo no se mueve: se fija la página donde estaba
let yFondo = 0;
function fijarFondo(si) {
  if (si === document.body.classList.contains('fijo')) return;
  if (si) { yFondo = scrollY; document.body.style.top = -yFondo + 'px'; document.body.classList.add('fijo'); }
  else { document.body.classList.remove('fijo'); document.body.style.top = ''; scrollTo(0, yFondo); }
}
const soltarHoja = () => { hoja.style.transition = hoja.style.transform = velo.style.opacity = ''; };
function abrirHoja(html) { hoja.onclick = hoja.oninput = null; soltarHoja(); hoja.innerHTML = '<button type="button" class="cerrar" aria-label="Cerrar">✕</button>' + html; hoja.hidden = velo.hidden = false; hoja.scrollTop = 0; fijarFondo(true); }
function cerrarHoja() { if (document.activeElement && hoja.contains(document.activeElement)) document.activeElement.blur(); hoja.hidden = velo.hidden = true; hoja.innerHTML = ''; soltarHoja(); fijarFondo(false); }
velo.addEventListener('click', cerrarHoja);
hoja.addEventListener('click', (e) => { if (e.target.closest('.cerrar')) cerrarHoja(); });
velo.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
// Arrastrar la hoja hacia abajo la cierra (desde el asa, o desde cualquier punto si está arriba del todo)
let arr = null;
hoja.addEventListener('touchstart', (e) => {
  const t = e.touches[0], asa = t.clientY - hoja.getBoundingClientRect().top < 52;
  arr = e.touches.length === 1 && (asa || hoja.scrollTop <= 0) ? { y: t.clientY, t: Date.now(), d: 0, asa, on: false } : null;
}, { passive: true });
hoja.addEventListener('touchmove', (e) => {
  if (!arr) return;
  const d = e.touches[0].clientY - arr.y;
  if (!arr.on) { if (d < -6 || (!arr.asa && hoja.scrollTop > 0)) { arr = null; return; } if (d < 8) return; arr.on = true; if (document.activeElement && hoja.contains(document.activeElement)) document.activeElement.blur(); }
  if (e.cancelable) e.preventDefault();
  arr.d = Math.max(0, d); hoja.style.transition = 'none'; hoja.style.transform = `translateY(${arr.d}px)`; velo.style.opacity = String(Math.max(0.25, 1 - arr.d / 500));
}, { passive: false });
const finArrastre = () => {
  const a = arr; arr = null; if (!a || !a.on) return;
  hoja.style.transition = 'transform .18s ease-out';
  if (a.d > 120 || (a.d > 40 && a.d / (Date.now() - a.t) > 0.5)) { hoja.style.transform = 'translateY(100%)'; velo.style.opacity = '0'; setTimeout(cerrarHoja, 170); }
  else { hoja.style.transform = ''; velo.style.opacity = ''; }
};
hoja.addEventListener('touchend', finArrastre); hoja.addEventListener('touchcancel', finArrastre);
// Con el teclado abierto, la hoja y los avisos se quedan por encima de él
if (window.visualViewport) {
  const ajustar = () => { const vv = visualViewport; document.documentElement.style.setProperty('--tecl', Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) + 'px'); };
  visualViewport.addEventListener('resize', ajustar); visualViewport.addEventListener('scroll', ajustar);
}
const chipsCat = (sel, ingreso) => E.cats.filter((c) => !!c.ingreso === ingreso).map((c) => `<button type="button" class="chip ${c.id === sel ? 'on' : ''}" data-cat="${c.id}">${esc(c.icono)} ${esc(c.nombre)}</button>`).join('');

function hojaMov(m, cola = false) {
  const nuevo = !m; m = m || { tipo: 'gasto', importe: 0, concepto: '', cat: '', fecha: hoy(), nota: '' };
  const wallet = m.pendiente;
  let tipo = m.tipo, selCat = m.cat, selSub = m.sub || '', selTag = m.tag || '', tocada = !!m.cat;
  const conceptos = [...new Set(E.movs.map((x) => x.concepto).filter(Boolean))].slice(-200);
  abrirHoja(`<form id="fmov">
    <h3>${wallet ? '¿Qué concepto es?' : nuevo ? 'Nuevo movimiento' : 'Editar movimiento'}</h3>
    <p class="nota">${wallet ? `Pago con el wallet${m.comercio ? ' en <b>' + esc(m.comercio) + '</b>' : ''} · ${fmtDia.format(deIso(m.fecha))}` : m.comercio ? esc(m.comercio) : ''}</p>
    ${wallet ? '' : `<div class="seg"><button type="button" data-tipo="gasto">Gasto</button><button type="button" data-tipo="ingreso">Ingreso</button>${nuevo ? '<button type="button" data-tipo="dev">Devolución</button>' : ''}</div>`}
    <div class="importe num"><input id="f-imp" inputmode="decimal" placeholder="0,00" value="${aTexto(m.importe)}" autocomplete="off" aria-label="Importe"><span>€</span></div>
    <input class="campo" id="f-con" placeholder="Concepto (p. ej. Compra semanal)" value="${esc(m.concepto)}" list="conceptos" autocomplete="off">
    <datalist id="conceptos">${conceptos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <label>Categoría</label><div class="chips" id="f-cats"></div><div id="f-subs"></div>
    <div class="dos"><div><label for="f-fec">Fecha</label><input class="campo" id="f-fec" type="date" value="${m.fecha}" max="2100-01-01"></div>
    <div><label for="f-not">Nota</label><input class="campo" id="f-not" placeholder="Opcional" value="${esc(m.nota)}"></div></div>
    <div id="f-rec"></div><div id="f-rep"></div>
    <button class="boton">Guardar</button>
    ${wallet ? '<button type="button" class="boton sec" data-h="luego">Más tarde</button>' : ''}
    ${nuevo ? '' : '<button type="button" class="boton pel" data-h="eliminar">Eliminar</button>'}
  </form>`);
  const imp = $('#f-imp'), con = $('#f-con');
  const ancho = () => { imp.style.width = Math.max(3, imp.value.length + 0.5) + 'ch'; };
  // Mi parte (gasto compartido) y devoluciones recibidas
  let reparto = m.reparto ? { ...m.reparto } : null; const devs = (m.devs || []).map((d) => ({ ...d }));
  const modo = () => (!reparto ? 'todo' : reparto.t === 'pct' && reparto.v === 50 ? 'mitad' : reparto.t === 'pct' && Math.abs(reparto.v - 100 / 3) < 0.01 ? 'tercio' : 'otro');
  let otro = modo() === 'otro';
  const leerParte = (t) => { t = t.trim(); if (!t) return null; if (t.includes('%')) { const v = parseFloat(t.replace(',', '.')); return Number.isFinite(v) ? { t: 'pct', v: Math.max(0, Math.min(100, v)) } : null; } return { t: 'imp', v: aCentimos(t) }; };
  const resumen = () => {
    const el = $('#f-res'); if (!el) return;
    const tmp = { tipo: 'gasto', importe: aCentimos(imp.value), reparto, devs }, c = coste(tmp), d = teDeben(tmp);
    el.innerHTML = `Tu gasto real: <b>${eur(c)}</b>${c !== tmp.importe ? ' de ' + eur(tmp.importe) : ''}${d ? ' · Te deben ' + eur(d) : ''}`;
  };
  const pintarRep = () => {
    const caja = $('#f-rep'); if (tipo !== 'gasto') { caja.innerHTML = ''; return; }
    const md = otro ? 'otro' : modo();
    caja.innerHTML = `<label>Mi parte</label><div class="chips">${[['todo', 'Todo'], ['mitad', 'La mitad'], ['tercio', 'Un tercio'], ['otro', 'Otro']].map(([k, t]) => `<button type="button" class="chip ${md === k ? 'on' : ''}" data-parte="${k}">${t}</button>`).join('')}</div>
      ${md === 'otro' ? `<input class="campo num" id="f-otro" inputmode="decimal" autocomplete="off" placeholder="Importe o porcentaje (25,40 o 30%)" value="${reparto ? (reparto.t === 'pct' ? String(+reparto.v.toFixed(2)).replace('.', ',') + '%' : aTexto(reparto.v)) : ''}">` : ''}
      <label>Devoluciones</label>
      ${devs.map((d, i) => `<div class="fila dev"><span class="gr"><div class="t">${esc(d.nombre || 'Devolución')}</div></span><span class="imp num">−${eur(d.importe)}</span><button type="button" class="quita" data-qdev="${i}" aria-label="Quitar devolución">✕</button></div>`).join('')}
      <div class="dos" style="grid-template-columns:1fr 104px"><input class="campo" id="d-nom" autocomplete="off" placeholder="Quién o por qué"><input class="campo num" id="d-imp" inputmode="decimal" autocomplete="off" placeholder="0,00" aria-label="Importe devuelto"></div>
      <button type="button" class="boton sec" data-h="adddev">Añadir devolución</button>
      <p class="nota" id="f-res" style="margin:14px 0 0"></p>`;
    resumen();
  };
  const anadirDev = () => { const di = aCentimos($('#d-imp')?.value || ''); if (!di) return false; devs.push({ id: 'd' + uid(), nombre: $('#d-nom').value.trim(), importe: di, fecha: hoy() }); return true; };
  const pintarSubs = () => {
    const caja = $('#f-subs'); if (tipo !== 'gasto') { caja.innerHTML = ''; return; }
    const c = E.cats.find((x) => x.id === selCat);
    if (c && c.subs.length === 1) selSub = c.subs[0].id;
    caja.innerHTML = `<label>Subcategoría</label>${c ? `<div class="chips">${c.subs.map((x) => `<button type="button" class="chip ${x.id === selSub ? 'on' : ''}" data-sub="${x.id}">${esc(x.nombre)}</button>`).join('')}<button type="button" class="chip nueva" data-sub="+">+ Nueva</button></div>` : '<p class="nota" style="margin:8px 0 0">Elige primero la categoría.</p>'}
      ${E.etqs.length ? `<label>Etiqueta (opcional)</label><div class="chips">${E.etqs.map((x) => `<button type="button" class="chip ${x.id === selTag ? 'on' : ''}" data-tag="${x.id}">${esc(x.nombre)}</button>`).join('')}</div>` : ''}`;
  };
  // Gasto recurrente: crea un gasto fijo que se apunta solo cada mes
  let rec = !!(m.fijo && E.fijos.some((f) => f.id === m.fijo));
  const pintarRec = () => { const d = +($('#f-fec').value || hoy()).slice(8);
    $('#f-rec').innerHTML = tipo === 'gasto' && m.origen !== 'fijo' ? `<label>Gasto recurrente</label><div class="chips"><button type="button" class="chip ${rec ? 'on' : ''}" data-rec="1" aria-pressed="${rec}">🔁 ${rec ? 'Se repite cada mes, el día ' + d : 'Repetir cada mes'}</button></div>` : ''; };
  const pintarTipo = () => { $$('.seg button', hoja).forEach((b) => b.classList.toggle('on', b.dataset.tipo === tipo)); $('#f-cats').innerHTML = chipsCat(selCat, tipo === 'ingreso'); pintarSubs(); pintarRec(); pintarRep(); };
  pintarTipo(); ancho(); imp.addEventListener('input', ancho);
  hoja.oninput = (e) => { if (e.target.id === 'f-otro') { reparto = leerParte(e.target.value); resumen(); } if (e.target.id === 'f-imp') resumen(); if (e.target.id === 'f-fec') pintarRec(); };
  hoja.onclick = (e) => {
    const t = e.target.closest('[data-tipo]'), c = e.target.closest('[data-cat]'), h = e.target.closest('[data-h]'), pa = e.target.closest('[data-parte]'), qd = e.target.closest('[data-qdev]');
    if (t?.dataset.tipo === 'dev') return hojaDev(aCentimos(imp.value));
    if (pa) { const k = pa.dataset.parte; otro = k === 'otro'; reparto = k === 'todo' ? null : k === 'mitad' ? { t: 'pct', v: 50 } : k === 'tercio' ? { t: 'pct', v: 100 / 3 } : reparto; pintarRep(); if (otro) $('#f-otro').focus(); }
    if (qd) { devs.splice(+qd.dataset.qdev, 1); pintarRep(); }
    if (h?.dataset.h === 'adddev') { if (anadirDev()) pintarRep(); else aviso('Pon el importe devuelto'); }
    const sb = e.target.closest('[data-sub]'), tg = e.target.closest('[data-tag]');
    if (t) { tipo = t.dataset.tipo; selCat = tipo === 'ingreso' ? 'ingresos' : ''; selSub = ''; pintarTipo(); }
    if (c) { if (selCat !== c.dataset.cat) selSub = ''; selCat = c.dataset.cat; tocada = true; pintarTipo(); }
    if (sb) { const cc = E.cats.find((x) => x.id === selCat);
      if (sb.dataset.sub !== '+') selSub = sb.dataset.sub; else { const n = (prompt('Nombre de la nueva subcategoría') || '').trim(); if (n && cc) selSub = nuevaSub(cc, n); }
      tocada = true; pintarSubs(); }
    if (tg) { selTag = selTag === tg.dataset.tag ? '' : tg.dataset.tag; pintarSubs(); }
    if (e.target.closest('[data-rec]')) { rec = !rec; pintarRec(); }
    if (h?.dataset.h === 'luego') { cerrarHoja(); pintar(); }
    if (h?.dataset.h === 'eliminar' && confirm('¿Eliminar este movimiento?')) { E.movs = E.movs.filter((x) => x.id !== m.id); guardar(); cerrarHoja(); pintar(); aviso('Eliminado'); }
  };
  // Si el concepto ya se usó antes, propone su categoría
  con.addEventListener('input', () => { if (tocada) return; const k = con.value.trim().toLowerCase(); const ant = k && [...E.movs].reverse().find((x) => x.concepto.toLowerCase() === k && x.cat); if (ant) { selCat = ant.cat; selSub = ant.sub || ''; selTag = ant.tag || selTag; pintarTipo(); } });
  $('#fmov').onsubmit = (e) => {
    e.preventDefault();
    const importe = aCentimos(imp.value);
    if (!importe) { imp.focus(); return aviso('Pon un importe'); }
    if (!con.value.trim() && !m.comercio) { con.focus(); return aviso('Pon un concepto'); }
    if (tipo === 'gasto' && !subDe({ cat: selCat, sub: selSub })) return aviso(cat(selCat).id ? 'Elige la subcategoría' : 'Elige categoría y subcategoría');
    Object.assign(m, { tipo, importe, concepto: con.value.trim(), cat: selCat || 'ingresos', sub: tipo === 'gasto' ? selSub : '', tag: selTag, fecha: $('#f-fec').value || hoy(), nota: $('#f-not').value.trim(), pendiente: false });
    delete m.reparto; delete m.devs;
    if (tipo === 'gasto') { anadirDev(); if (reparto) m.reparto = reparto; if (devs.length) m.devs = devs; }
    if (nuevo) { Object.assign(m, { id: 'm' + uid(), origen: 'manual', ts: Date.now() }); E.movs.push(m); }
    if (m.comercio && m.concepto) E.reglas[claveRegla(m.comercio)] = { concepto: m.concepto, cat: m.cat, sub: m.sub, tag: m.tag };
    if (m.origen !== 'fijo') {
      let f = E.fijos.find((x) => x.id === m.fijo);
      if (rec && tipo === 'gasto') { const datos = { concepto: m.concepto || m.comercio, importe, cat: m.cat, sub: m.sub, tag: m.tag, dia: +m.fecha.slice(8) };
        if (f) Object.assign(f, datos); else { f = { id: 'x' + uid(), ultimo: m.fecha.slice(0, 7), ...datos }; E.fijos.push(f); m.fijo = f.id; } }
      else { if (f) E.fijos = E.fijos.filter((x) => x !== f); delete m.fijo; }
    }
    guardar(); aplicarFijos(); cerrarHoja(); pintar(); aviso(rec && tipo === 'gasto' ? 'Guardado · se repetirá cada mes' : 'Guardado');
    const sig = cola && pendientes()[0]; if (sig) setTimeout(() => hojaMov(sig, true), 250);
  };
  setTimeout(() => (wallet || m.importe ? con : imp).focus(), 80);
}

function hojaDev(importe = 0) {
  const lista = E.movs.filter((m) => m.tipo === 'gasto').sort((a, b) => (b.fecha === a.fecha ? b.ts - a.ts : b.fecha > a.fecha ? 1 : -1)).slice(0, 40);
  if (!lista.length) return aviso('Todavía no hay gastos a los que restarla');
  abrirHoja(`<form id="fdev"><h3>Devolución</h3><p class="nota">Lo que te devuelven (un Bizum, por ejemplo) se resta del gasto que elijas.</p>
    <div class="importe num"><input id="v-imp" inputmode="decimal" placeholder="0,00" value="${aTexto(importe)}" style="width:5ch" autocomplete="off" aria-label="Importe devuelto"><span>€</span></div>
    <input class="campo" id="v-nom" autocomplete="off" placeholder="Quién o por qué (p. ej. Bizum Ana)">
    <label for="v-mov">¿De qué gasto?</label>
    <select class="campo" id="v-mov">${lista.map((m) => `<option value="${m.id}">${esc(fmtDia.format(deIso(m.fecha)))} · ${esc(m.concepto || m.comercio || 'Pago')} · ${eur(m.importe)}</option>`).join('')}</select>
    <button class="boton">Guardar devolución</button></form>`);
  $('#fdev').onsubmit = (e) => {
    e.preventDefault();
    const imp = aCentimos($('#v-imp').value), m = E.movs.find((x) => x.id === $('#v-mov').value);
    if (!imp) return aviso('Pon el importe devuelto');
    if (!m) return;
    (m.devs = m.devs || []).push({ id: 'd' + uid(), nombre: $('#v-nom').value.trim(), importe: imp, fecha: hoy() });
    guardar(); cerrarHoja(); pintar(); aviso('Devolución restada');
  };
  setTimeout(() => $('#v-imp').focus(), 80);
}

function hojaCat(c) {
  const nuevo = !c; c = c || { nombre: '', icono: '🏷️', subs: [] };
  const subs = (c.subs || []).map((x) => ({ ...x }));
  abrirHoja(`<form id="fcat"><h3>${nuevo ? 'Nueva categoría' : 'Editar categoría'}</h3>
    <div class="dos" style="grid-template-columns:80px 1fr"><input class="campo" id="c-ico" value="${esc(c.icono)}" maxlength="4" style="text-align:center" aria-label="Icono"><input class="campo" id="c-nom" placeholder="Nombre" value="${esc(c.nombre)}"></div>
    ${c.ingreso ? '' : `<label>Subcategorías</label><div id="c-subs"></div>
    <div class="dos" style="grid-template-columns:1fr 104px;margin-top:8px"><input class="campo" id="c-nueva" placeholder="Nueva subcategoría" maxlength="40" autocomplete="off"><button type="button" class="boton sec" id="c-add">Añadir</button></div>`}
    <button class="boton">Guardar</button>${nuevo || c.id === 'otros' || c.id === 'ingresos' ? '' : '<button type="button" class="boton pel" id="c-del">Eliminar</button>'}</form>`);
  const leer = () => $$('#c-subs input').forEach((i, n) => { if (i.value.trim()) subs[n].nombre = i.value.trim().slice(0, 40); });
  const pintarSubs = () => { const caja = $('#c-subs'); if (caja) caja.innerHTML = subs.map((x, i) => `<div class="fila dev"><span class="gr"><input class="campo" value="${esc(x.nombre)}" maxlength="40" aria-label="Subcategoría"></span><button type="button" class="quita" data-qs="${i}" aria-label="Quitar ${esc(x.nombre)}">✕</button></div>`).join(''); };
  const anadir = () => { const el = $('#c-nueva'), n = el ? el.value.trim() : ''; if (!n) return; leer(); nuevaSub({ subs }, n); el.value = ''; pintarSubs(); };
  pintarSubs();
  hoja.onclick = (e) => {
    const q = e.target.closest('[data-qs]');
    if (q) { leer(); subs.splice(+q.dataset.qs, 1); pintarSubs(); }
    if (e.target.id === 'c-add') anadir();
    if (e.target.id === 'c-del' && confirm(`¿Eliminar "${c.nombre}"? Sus movimientos pasarán a Otros.`)) {
      const pasa = (x) => { if (x.cat === c.id) { x.cat = 'otros'; x.sub = 'varios'; } };
      E.movs.forEach(pasa); E.fijos.forEach(pasa); E.cats = E.cats.filter((x) => x.id !== c.id); guardar(); cerrarHoja(); pintar();
    }
  };
  $('#fcat').onsubmit = (e) => { e.preventDefault(); const nombre = $('#c-nom').value.trim(); if (!nombre) return aviso('Pon un nombre');
    anadir(); leer(); if (!c.ingreso && !subs.length) return aviso('Añade al menos una subcategoría');
    Object.assign(c, { nombre, icono: $('#c-ico').value.trim() || '🏷️', subs }); if (nuevo) { c.id = 'c' + uid(); E.cats.splice(E.cats.length - 1, 0, c); } guardar(); cerrarHoja(); pintar(); };
}

function hojaEtq(t) {
  const nuevo = !t; t = t || { nombre: '' };
  abrirHoja(`<form id="fetq"><h3>${nuevo ? 'Nueva etiqueta' : 'Editar etiqueta'}</h3><p class="nota">Opcional en cada gasto. Sirve para cruzar categorías: un viaje, una persona, el trabajo…</p>
    <input class="campo" id="t-nom" placeholder="Nombre" maxlength="40" value="${esc(t.nombre)}">
    <button class="boton">Guardar</button>${nuevo ? '' : '<button type="button" class="boton pel" id="t-del">Eliminar</button>'}</form>`);
  $('#fetq').onsubmit = (e) => { e.preventDefault(); const nombre = $('#t-nom').value.trim(); if (!nombre) return aviso('Pon un nombre');
    t.nombre = nombre; if (nuevo) { t.id = 't' + uid(); E.etqs.push(t); } guardar(); cerrarHoja(); pintar(); };
  const del = $('#t-del'); if (del) del.onclick = () => { if (!confirm(`¿Eliminar la etiqueta "${t.nombre}"? Los gastos se quedan, sin etiqueta.`)) return;
    E.movs.forEach((m) => { if (m.tag === t.id) m.tag = ''; }); E.etqs = E.etqs.filter((x) => x.id !== t.id); guardar(); cerrarHoja(); pintar(); };
}

function hojaFijo(f) {
  const nuevo = !f; f = f || { concepto: '', importe: 0, cat: 'casa', sub: '', dia: 1 };
  let selCat = f.cat, selSub = f.sub || '';
  abrirHoja(`<form id="ffij"><h3>${nuevo ? 'Nuevo gasto fijo' : 'Editar gasto fijo'}</h3><p class="nota">Se apunta solo cada mes el día que elijas.</p>
    <div class="importe num"><input id="x-imp" inputmode="decimal" placeholder="0,00" value="${aTexto(f.importe)}" style="width:5ch" aria-label="Importe"><span>€</span></div>
    <input class="campo" id="x-con" placeholder="Concepto (p. ej. Alquiler)" value="${esc(f.concepto)}">
    <label>Categoría</label><div class="chips" id="x-cats"></div><label>Subcategoría</label><div class="chips" id="x-subs"></div>
    <label for="x-dia">Día del mes</label><input class="campo" id="x-dia" type="number" min="1" max="31" value="${f.dia}">
    <button class="boton">Guardar</button>${nuevo ? '' : '<button type="button" class="boton pel" id="x-del">Eliminar</button>'}</form>`);
  const pintarCats = () => { $('#x-cats').innerHTML = chipsCat(selCat, false); const c = cat(selCat); if (c.subs.length === 1) selSub = c.subs[0].id;
    $('#x-subs').innerHTML = c.subs.map((x) => `<button type="button" class="chip ${x.id === selSub ? 'on' : ''}" data-sub="${x.id}">${esc(x.nombre)}</button>`).join(''); }; pintarCats();
  hoja.onclick = (e) => { const c = e.target.closest('[data-cat]'), sb = e.target.closest('[data-sub]'); if (c) { if (selCat !== c.dataset.cat) selSub = ''; selCat = c.dataset.cat; pintarCats(); } if (sb) { selSub = sb.dataset.sub; pintarCats(); } };
  $('#ffij').onsubmit = (e) => { e.preventDefault(); const importe = aCentimos($('#x-imp').value), concepto = $('#x-con').value.trim(); if (!importe || !concepto) return aviso('Falta importe o concepto');
    if (!subDe({ cat: selCat, sub: selSub })) return aviso('Elige categoría y subcategoría');
    Object.assign(f, { importe, concepto, cat: selCat, sub: selSub, dia: Math.max(1, Math.min(31, +$('#x-dia').value || 1)) });
    if (nuevo) { const d = new Date(), [a, m] = mesAnterior(d.getFullYear(), d.getMonth() + 1); f.id = 'x' + uid(); f.ultimo = claveMes(a, m); E.fijos.push(f); }
    guardar(); aplicarFijos(); cerrarHoja(); pintar(); };
  const del = $('#x-del'); if (del) del.onclick = () => { E.fijos = E.fijos.filter((x) => x.id !== f.id); guardar(); cerrarHoja(); pintar(); };
}

function hojaPin(quitar) {
  const campo = (id, texto) => `<input class="campo num" id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="12" autocomplete="off" placeholder="${texto}">`;
  abrirHoja(`<form id="fpin"><h3>${quitar ? 'Quitar PIN' : clave ? 'Cambiar PIN' : 'Proteger con PIN'}</h3>
    <p class="nota">${quitar ? 'Los datos volverán a guardarse sin cifrar en este dispositivo.' : 'De 4 a 12 cifras. Los datos se cifran con él: si lo olvidas no se pueden recuperar, solo restaurar desde una copia de seguridad.'}</p>
    ${clave ? campo('p-act', 'PIN actual') : ''}${quitar ? '' : campo('p-n1', 'PIN nuevo') + campo('p-n2', 'Repite el PIN nuevo')}
    <button class="boton ${quitar ? 'sec' : ''}">${quitar ? 'Quitar PIN' : 'Guardar PIN'}</button></form>`);
  let ocupado = false;
  $('#fpin').onsubmit = async (e) => {
    e.preventDefault(); if (ocupado) return;
    const n1 = $('#p-n1')?.value || '', n2 = $('#p-n2')?.value || '';
    if (!quitar && !/^\d{4,12}$/.test(n1)) return aviso('El PIN debe tener de 4 a 12 cifras');
    if (!quitar && n1 !== n2) return aviso('Los dos PIN no coinciden');
    ocupado = true;
    try {
      if (clave) { try { await descifrar($('#p-act').value); } catch { ocupado = false; return aviso('El PIN actual no es correcto'); } }
      if (quitar) await quitarPin(); else await ponerPin(n1);
      cerrarHoja(); pintar(); aviso(quitar ? 'PIN quitado' : 'PIN guardado');
    } catch { ocupado = false; aviso('No se ha podido guardar el PIN'); }
  };
  setTimeout(() => $('#fpin input')?.focus(), 80);
}

function hojaWallet() {
  const base = location.origin + location.pathname;
  abrirHoja(`<h3>Conectar el wallet</h3><p class="nota">El móvil avisa a esta app en cuanto pagas. Se configura una sola vez.</p>
    <label>iPhone (app Atajos)</label>
    ${servidor ? `<ol class="pasos"><li>En Atajos, crea un atajo y pon arriba el disparador <b>Cartera</b>: «Al usar» tu tarjeta.</li>
    <li>Acción <b>Solicitar entrada</b> (texto), con la pregunta: <i>¿Qué concepto es?</i> seguida del Importe y el Comercio de la variable <b>Transacción</b>.</li>
    <li>Acción <b>Obtener contenido de URL</b>:</li></ol><code>${esc(base)}api/wallet</code>
    <ol class="pasos" start="4"><li>Método <b>POST</b>, cuerpo <b>JSON</b> con tres campos de texto: <code>importe</code> = Importe, <code>comercio</code> = Comercio, <code>concepto</code> = Entrada proporcionada.</li>
    <li>Si el servidor tiene token: cabecera <code>Authorization</code> = <code>Bearer TU_TOKEN</code>.</li></ol>
    <p class="nota">Si dejas el concepto vacío, el pago llega igual y queda pendiente de clasificar aquí.</p>`
    : `<ol class="pasos"><li>En Atajos, crea un atajo y pon arriba el disparador <b>Cartera</b>: «Al usar» tu tarjeta.</li>
    <li>Acción <b>Texto</b> con dos líneas: de la variable <b>Transacción</b>, el <b>Importe</b> y, debajo, el <b>Comercio</b>.</li>
    <li>Acción <b>Codificar URL</b> sobre ese texto.</li><li>Otra acción <b>Texto</b> con esta dirección y, pegado detrás, el texto codificado:</li></ol>
    <code>${esc(base)}#pago=</code><ol class="pasos" start="5"><li>Acción <b>Abrir URL</b> con ese último texto.</li></ol><p class="nota" style="margin-top:8px">Al pagar se abre Safari con esta pantalla preguntando el concepto. Usa la app siempre desde Safari: el icono de «Añadir a pantalla de inicio» guarda sus datos aparte y no vería estos pagos.</p>`}
    <label>Android (MacroDroid o Tasker)</label>
    <ol class="pasos"><li>Disparador: notificación recibida de <b>Google Wallet</b>.</li><li>Acción: ${servidor ? 'petición HTTP POST a la dirección de arriba' : 'abrir la URL de arriba'} con el importe y el comercio sacados del texto de la notificación.</li></ol>
    <button class="boton sec" id="w-prueba">Simular un pago de prueba</button><button class="boton" id="w-ok">Entendido</button>`);
  $('#w-ok').onclick = cerrarHoja;
  $('#w-prueba').onclick = () => { const m = movDeWallet({ importe: 1250, comercio: 'Cafetería de prueba' }); E.movs.push(m); guardar(); pintar(); hojaMov(m); };
}

/* ---------- Datos ---------- */
function descargar(nombre, texto, tipo) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportarCsv() {
  const q = (t) => `"${String(t ?? '').replace(/"/g, '""')}"`;
  const filas = [...E.movs].sort((a, b) => (a.fecha > b.fecha ? 1 : -1)).map((m) => [m.fecha, m.tipo, (coste(m) / 100).toFixed(2).replace('.', ','), (m.importe / 100).toFixed(2).replace('.', ','), (devuelto(m) / 100).toFixed(2).replace('.', ','), q(m.concepto), q(cat(m.cat).nombre), q(subDe(m)?.nombre), q(etq(m.tag)?.nombre), q(m.comercio), q(m.nota)].join(';'));
  descargar(`gastos-${hoy()}.csv`, '﻿Fecha;Tipo;Gasto real;Pagado;Devuelto;Concepto;Categoría;Subcategoría;Etiqueta;Comercio;Nota\n' + filas.join('\n'), 'text/csv');
}
function datosEjemplo() {
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tipos = [['vida', 'supermercado', ['Mercadona', 'Lidl', 'Carrefour'], 'Compra', 1800, 7500, 0.42], ['bares', 'comidas', ['La Tagliatella', 'Bar Manolo', 'Goiko'], 'Comer fuera', 900, 4500, 0.3],
    ['coche', 'gasolina', ['Repsol', 'Cepsa'], 'Gasolina', 2500, 6500, 0.12], ['coche', 'aparcamiento', ['Telpark'], 'Parking', 300, 1500, 0.1], ['ocio', 'copas', ['Bar Central', 'La Terraza'], 'Copas', 800, 4000, 0.1],
    ['personal', 'ropa', ['Zara', 'Decathlon'], 'Ropa', 1500, 9000, 0.08], ['salud', 'farmacia', ['Farmacia'], 'Farmacia', 400, 2500, 0.05]];
  const h = hoy(), movs = [];
  for (let d = masDias(h, -420); d <= h; d = masDias(d, 1)) {
    const dia = +d.slice(8);
    for (const [c, sb, tiendas, concepto, min, max, prob] of tipos) if (r() < prob) movs.push({ tipo: 'gasto', importe: Math.round(min + r() * (max - min)), concepto, cat: c, sub: sb, comercio: tiendas[Math.floor(r() * tiendas.length)], fecha: d, o: 'wallet' });
    if (dia === 1) movs.push({ tipo: 'gasto', importe: 85000, concepto: 'Alquiler', cat: 'casa', sub: 'alquiler-o-hipoteca', fecha: d }, { tipo: 'ingreso', importe: 215000, concepto: 'Nómina', cat: 'ingresos', fecha: d });
    if (dia === 5) movs.push({ tipo: 'gasto', importe: 1299, concepto: 'Spotify', cat: 'suscripciones', sub: 'musica-y-video', fecha: d }, { tipo: 'gasto', importe: Math.round(5500 + r() * 4000), concepto: 'Luz', cat: 'casa', sub: 'suministros', fecha: d });
    if (dia === 15 && r() < 0.25) movs.push({ tipo: 'gasto', importe: Math.round(12000 + r() * 30000), concepto: 'Escapada', cat: 'viajes', sub: 'vacaciones', tag: r() < 0.5 ? 'madrid' : '', fecha: d });
  }
  movs.forEach((m, i) => E.movs.push({ nota: '', comercio: '', sub: '', tag: '', ...m, id: 'e' + i + uid(), origen: 'ejemplo', ts: deIso(m.fecha).getTime() + i }));
  if (!E.presupuesto) E.presupuesto = 200000;
  guardar(); pintar(); aviso('Datos de ejemplo cargados');
}

/* ---------- Navegación y eventos ---------- */
const vista = $('#vista');
const VISTAS = { inicio: vistaInicio, movimientos: vistaMovimientos, analisis: vistaAnalisis, ajustes: vistaAjustes };
const tabActual = () => { const t = location.hash.replace('#/', ''); return VISTAS[t] ? t : 'inicio'; };
function pintar() {
  const t = tabActual();
  // Abierta como app aparte (icono antiguo de la pantalla de inicio): sus datos no son los de Safari
  const aparte = !servidor && (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches);
  vista.innerHTML = (aparte && t === 'inicio' ? '<div class="tarjeta" style="margin:0 0 20px"><b>Estás en la app de la pantalla de inicio</b><small>Guarda sus datos aparte y los pagos de Wallet no llegan aquí. Borra este icono, abre la app en Safari y vuelve a añadirlo.</small></div>' : '') + VISTAS[t]();
  $$('#barra a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
  if (t === 'inicio') activarGrafica();
}
let tAviso;
function aviso(t) { const el = $('#aviso'); el.classList.toggle('alto', !hoja.hidden); el.textContent = t; el.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => (el.hidden = true), 1800); }

addEventListener('hashchange', () => { if (bloqueado) return; if (!hoja.hidden) cerrarHoja(); const p = pagoEnUrl(); pintar(); scrollTo(0, 0); if (p) hojaMov(p, true); });
$('#mas').addEventListener('click', () => { if (!bloqueado) hojaMov(null); });
vista.addEventListener('click', (e) => {
  const b = e.target.closest('[data-acc]'); if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.acc) {
    case 'rango': ui.rango = id; pintar(); break;
    case 'editar': { const m = E.movs.find((x) => x.id === id); if (m) hojaMov(m); break; }
    case 'pendientes': hojaMov(pendientes()[0], true); break;
    case 'abrecat': ui.abre = ui.abre === id ? '' : id; { const y = scrollY; pintar(); scrollTo(0, y); } break;
    case 'subf': ui.sub = ui.sub === id ? '' : id; ui.limite = 200; pintar(); break;
    case 'etq': hojaEtq(E.etqs.find((x) => x.id === id)); break;
    case 'vercat': ui.cat = id; ui.sub = b.dataset.sub || ''; ui.busca = ''; location.hash = '#/movimientos'; if (tabActual() === 'movimientos') pintar(); break;
    case 'filtro': ui.cat = id; ui.sub = ''; ui.limite = 200; if (b.dataset.ir) location.hash = '#/movimientos'; pintar(); break;
    case 'masfilas': ui.limite += 300; $('#lista').innerHTML = listaMovs(); break;
    case 'anio': ui.anio += +id; pintar(); break;
    case 'mes': ui.mes = +id; { const y = scrollY; pintar(); scrollTo(0, y); } break;
    case 'wallet': hojaWallet(); break;
    case 'fijo': hojaFijo(E.fijos.find((x) => x.id === id)); break;
    case 'cat': hojaCat(E.cats.find((x) => x.id === id)); break;
    case 'exportar': descargar(`gastos-copia-${hoy()}.json`, JSON.stringify(E), 'application/json'); meta.copia = Date.now(); guardarMeta(); pintar(); break;
    case 'csv': exportarCsv(); break;
    case 'importar': $('#fichero').click(); break;
    case 'sumar': $('#fichero2').click(); break;
    case 'ejemplo': datosEjemplo(); break;
    case 'quitarejemplo': E.movs = E.movs.filter((m) => m.origen !== 'ejemplo'); guardar(); pintar(); aviso('Datos de ejemplo quitados'); break;
    case 'pin': hojaPin(false); break;
    case 'quitarpin': hojaPin(true); break;
    case 'bloquear': colaCif.then(() => location.reload()); break;
    case 'borrar': if (confirm('¿Borrar TODOS los movimientos, categorías y ajustes? No se puede deshacer.')) { E = nuevoEstado(); guardar(); pintar(); aviso('Todo borrado'); } break;
  }
});
vista.addEventListener('input', (e) => {
  if (e.target.id === 'busca') { ui.busca = e.target.value; ui.limite = 200; $('#lista').innerHTML = listaMovs(); }
});
vista.addEventListener('change', (e) => {
  if (e.target.id === 'presu') { E.presupuesto = aCentimos(e.target.value); guardar(); aviso(E.presupuesto ? 'Presupuesto guardado' : 'Sin presupuesto'); }
  if (e.target.id === 'fichero2' && e.target.files[0]) {
    e.target.files[0].text().then((t) => { const d = JSON.parse(t); if (!Array.isArray(d.movs)) throw 0;
      // El archivo puede traer subcategorías nuevas para categorías que ya existen
      for (const x of Array.isArray(d.subs) ? d.subs.slice(0, 50) : []) { const c = E.cats.find((y) => y.id === x.cat), id = String(x.id ?? '').replace(/[^\w-]/g, '').slice(0, 40), nombre = String(x.nombre ?? '').slice(0, 40);
        if (c && !c.ingreso && id && nombre && !c.subs.some((y) => y.id === id)) c.subs.push({ id, nombre }); }
      const ya = new Map(E.movs.map((m) => [m.id, m])), todos = sanear({ movs: d.movs }).movs, nuevos = todos.filter((m) => !ya.has(m.id)); let puestos = 0;
      // Los que ya estaban y siguen sin clasificar toman la categoría del archivo
      for (const n of todos) { const m = ya.get(n.id); if (m && falta(m) && !falta(n)) { m.cat = n.cat; m.sub = n.sub; if (!m.tag) m.tag = n.tag; if (!m.concepto) m.concepto = n.concepto; m.pendiente = false; puestos++; } }
      E.movs.push(...nuevos); guardar(); pintar(); aviso(nuevos.length || puestos ? [nuevos.length ? `${nuevos.length} añadidos` : '', puestos ? `${puestos} clasificados` : ''].filter(Boolean).join(' · ') : 'Esos movimientos ya estaban'); }).catch(() => aviso('Ese archivo no es válido'));
  }
  if (e.target.id === 'fichero' && e.target.files[0]) {
    e.target.files[0].text().then((t) => { const d = JSON.parse(t); if (!Array.isArray(d.movs)) throw 0;
      if (E.movs.length && !confirm(`La copia tiene ${d.movs.length} movimientos y sustituirá los ${E.movs.length} actuales. ¿Continuar?`)) return;
      E = sanear(d); guardar(); pintar(); aviso('Copia importada'); }).catch(() => aviso('Ese archivo no es una copia válida'));
  }
});
// Con PIN, la app se vuelve a bloquear tras un minuto en segundo plano
let oculto = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { oculto = Date.now(); return; }
  if (bloqueado) return;
  if (clave && oculto && Date.now() - oculto > 60000) return colaCif.then(() => location.reload());
  aplicarFijos(); sincronizar();
});

/* ---------- Arranque ---------- */
(async () => {
  cargarMeta();
  if (localStorage.getItem(CLAVE_CIF)) {
    if (!hayCripto) { vista.innerHTML = '<div class="vacio">Los datos están protegidos con PIN y este navegador no puede abrirlos desde esta dirección.</div>'; return; }
    await pedirPin();
  } else cargarLocal();
  aplicarFijos();
  const pago = pagoEnUrl();
  pintar();
  if (pago) hojaMov(pago, true);
  sincronizar();
})();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
setInterval(() => { if (!document.hidden && hoja.hidden && !bloqueado) sincronizar(); }, 20000);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
