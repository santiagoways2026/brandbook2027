/* ============================================================
   Radar de blogs · Santiago Ways
   Lee los cuatro archivos de datos/ y pinta el panel.
   No toca red ni guarda nada: todo lo que ves sale de datos/.
   ============================================================ */

// ── Carga ──────────────────────────────────────────────────
// En el repositorio los datos se piden a datos/*.json.
// En el HTML de una sola pieza (tools/empaquetar.mjs) vienen
// ya incrustados en window.__RADAR__.

const ARCHIVOS = ['paginas', 'metricas', 'metricas-diarias', 'deals', 'rankings', 'config']

async function cargar () {
  if (window.__RADAR__) return window.__RADAR__
  const pares = await Promise.all(ARCHIVOS.map(async (n) => {
    try {
      const r = await fetch('datos/' + n + '.json', { cache: 'no-store' })
      return [n, r.ok ? await r.json() : null]
    } catch { return [n, null] }
  }))
  return Object.fromEntries(pares)
}

// ── Formato ────────────────────────────────────────────────

const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const nfEuro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

const num = (v) => nf0.format(Math.round(v || 0))
const dec = (v) => (v >= 10 || v === 0 ? nf0.format(Math.round(v)) : nf1.format(v))
const euro = (v) => nfEuro.format(Math.round(v || 0))
const pct = (v) => nf1.format((v || 0) * 100) + ' %'

function compacto (v) {
  const a = Math.abs(v)
  if (a >= 1000000) return nf1.format(v / 1000000) + ' M'
  if (a >= 10000) return nf0.format(v / 1000) + ' k'
  if (a >= 1000) return nf1.format(v / 1000) + ' k'
  return nf0.format(v)
}

function duracion (seg) {
  if (!seg) return '0:00'
  const m = Math.floor(seg / 60)
  const s = Math.round(seg % 60)
  return m + ':' + String(s).padStart(2, '0')
}

const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const mesCorto = (clave) => MESES_CORTO[Number(clave.slice(5, 7)) - 1] || clave
const fechaLarga = (iso) => {
  const d = new Date(iso + 'T12:00:00')
  return d.getDate() + ' ' + MESES_CORTO[d.getMonth()] + ' ' + d.getFullYear()
}
const diaCorto = (iso) => Number(iso.slice(8, 10)) + ' ' + MESES_CORTO[Number(iso.slice(5, 7)) - 1]

function escapar (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// ── Estado ─────────────────────────────────────────────────

const D = {}                  // los datos crudos
const estado = {
  seccion: 'todas',
  idioma: 'todos',
  periodo: 'anio',
  buscar: '',
  pais: 'todos',
  orden: { campo: 'usuarios', sentido: -1 },
  abiertas: new Set(),
  vista: 'resumen'
}

const COLOR = {
  usuarios: 'var(--serie-1)',
  sesiones: 'var(--serie-2)',
  deals: 'var(--serie-2)',
  dealsNuevos: 'var(--serie-3)',
  ingresos: 'var(--serie-1)',
  dispositivo: ['var(--serie-1)', 'var(--serie-2)', 'var(--serie-3)']
}

// ── Índice de métricas ─────────────────────────────────────
// Las filas vienen en formato columnar: [pagina, idioma, mes, ...valores].
// Montamos un índice por página para no recorrer todo en cada repintado.

let MET = null

function indexar (m) {
  if (!m || !m.filas) return null
  const claves = m.claves
  const porPagina = new Map()

  for (const fila of m.filas) {
    const idPagina = m.paginas[fila[0]]
    const v = {}
    claves.forEach((c, i) => { v[c] = fila[3 + i] || 0 })

    if (!porPagina.has(idPagina)) porPagina.set(idPagina, [])
    porPagina.get(idPagina).push({ pagina: idPagina, idioma: m.idiomas[fila[1]], mes: m.meses[fila[2]], ...v })
  }
  return { ...m, porPagina }
}

// ── Índice de deals ────────────────────────────────────────
// Solo deals confirmados: los que Zoho marca como ganados, colgados de la
// página de su campo URL. Aquí no se estima nada. Si no hay datos de deals, el
// panel lo dice y deja las columnas de dinero vacías, en vez de inventarlas.

let DEALS = null        // «pagina|idioma|mes» -> {ganados, ingresos}, para los totales
let DEALS_DIA = null    // «pagina» -> [{idioma, fecha, ganados, ingresos}], para «desde X»
let DEALS_DESDE = null  // primer dia con datos de deals
let HAY_DEALS = false
// Los meses con datos de deals. Fuera de ellos no se pinta un cero, que se
// leería como «no vendió nada»: se deja fuera del gráfico.
let MESES_DEALS = null

function indexarDeals () {
  DEALS = new Map()
  DEALS_DIA = new Map()
  MESES_DEALS = new Set()
  DEALS_DESDE = null
  HAY_DEALS = false

  const d = D.deals
  if (!d || d.fuente !== 'zoho' || !Array.isArray(d.filas)) return

  HAY_DEALS = true
  DEALS_DESDE = d.desdeFecha || (d.fechas && d.fechas[0]) || null

  for (const f of d.filas) {
    const pagina = d.paginas[f[0]]
    const idioma = d.idiomas[f[1]]
    const fecha = d.fechas[f[2]]
    const ganados = f[4]
    const ingresos = f[5]

    const nuevos = f[3]   // todos los deals que entraron, ganados o no

    const mes = fecha.slice(0, 7)
    MESES_DEALS.add(mes)
    const k = pagina + '|' + idioma + '|' + mes
    const c = DEALS.get(k) || { nuevos: 0, ganados: 0, ingresos: 0 }
    c.nuevos += nuevos
    c.ganados += ganados
    c.ingresos += ingresos
    DEALS.set(k, c)

    if (!DEALS_DIA.has(pagina)) DEALS_DIA.set(pagina, [])
    DEALS_DIA.get(pagina).push({ idioma, fecha, nuevos, ganados, ingresos })
  }
}

const VACIO_DEAL = { nuevos: 0, ganados: 0, ingresos: 0 }

function monetizar (registro) {
  return DEALS.get(registro.pagina + '|' + registro.idioma + '|' + registro.mes) || VACIO_DEAL
}

// Deals ganados e ingresos de una página desde un día concreto. Es lo que
// contesta «cuánto ha dado este post desde que se curó».
function dealsDesde (idPagina, desde, idioma) {
  const filas = DEALS_DIA.get(idPagina)
  const acc = { nuevos: 0, ganados: 0, ingresos: 0, desdeReal: desde, recortado: false }
  if (DEALS_DESDE && desde < DEALS_DESDE) {
    acc.desdeReal = DEALS_DESDE
    acc.recortado = true
  }
  if (!filas) return acc
  for (const f of filas) {
    if (f.fecha < acc.desdeReal) continue
    if (idioma !== 'todos' && f.idioma !== idioma) continue
    acc.nuevos += f.nuevos
    acc.ganados += f.ganados
    acc.ingresos += f.ingresos
  }
  return acc
}

// Deals ganados e ingresos entre dos días, para la comparativa antes/después.
function dealsEntre (idPagina, desde, hasta, idioma) {
  const filas = DEALS_DIA.get(idPagina)
  const acc = { nuevos: 0, ganados: 0, ingresos: 0, fiable: !DEALS_DESDE || desde >= DEALS_DESDE }
  if (!filas) return acc
  for (const f of filas) {
    if (f.fecha < desde || f.fecha >= hasta) continue
    if (idioma !== 'todos' && f.idioma !== idioma) continue
    acc.nuevos += f.nuevos
    acc.ganados += f.ganados
    acc.ingresos += f.ingresos
  }
  return acc
}

// ── Agregación ─────────────────────────────────────────────

const VACIO = () => ({
  usuarios: 0, sesiones: 0, segundos: 0, conversiones: 0,
  dealsNuevos: 0, dealsGanados: 0, ingresos: 0,
  movil: 0, escritorio: 0, tablet: 0
})

function sumar (acc, r) {
  acc.usuarios += r.usuarios || 0
  acc.sesiones += r.sesiones || 0
  acc.segundos += (r.duracion || 0) * (r.sesiones || 0)
  acc.conversiones += r.conversiones || 0
  acc.movil += r.movil || 0
  acc.escritorio += r.escritorio || 0
  acc.tablet += r.tablet || 0
  const m = r.dealsPropios || monetizar(r)
  acc.dealsNuevos += m.nuevos
  acc.dealsGanados += m.ganados
  acc.ingresos += m.ingresos
  return acc
}

const duracionMedia = (acc) => (acc.sesiones ? acc.segundos / acc.sesiones : 0)
const conversion = (acc) => (acc.sesiones ? acc.conversiones / acc.sesiones : 0)

// ── El periodo «desde el cambio de cada página» ────────────
// Sumar el año entero de un post curado en octubre le apunta nueve meses de
// tráfico que no son suyos. En este modo cada página cuenta solo desde su
// propia fecha de curación o rediseño, y eso exige el dato diario: las fechas
// caen a mitad de mes.

const DESDE_CAMBIO = 'desde-cambio'
const modoDesdeCambio = () => estado.periodo === DESDE_CAMBIO

let DIARIAS = null          // «pagina» -> [{idioma, fecha, usuarios, sesiones, conversiones}]
let PAGINA_POR_ID = null

function indexarDiariasGA4 () {
  DIARIAS = new Map()
  const d = D['metricas-diarias']
  if (!d || !Array.isArray(d.filas)) return
  for (const f of d.filas) {
    const id = d.paginas[f[0]]
    if (!DIARIAS.has(id)) DIARIAS.set(id, [])
    DIARIAS.get(id).push({
      idioma: d.idiomas[f[1]], fecha: d.fechas[f[2]],
      usuarios: f[3], sesiones: f[4], conversiones: f[5]
    })
  }
}

function mesesDelPeriodo () {
  const todos = MET.meses
  if (estado.periodo === 'anio' || modoDesdeCambio()) return todos
  if (estado.periodo === 'trimestre') return todos.slice(-3)
  if (estado.periodo === 'mes') return todos.slice(-1)
  return todos.filter((m) => m === estado.periodo)
}

function registrosDe (idPagina, meses, idioma) {
  if (modoDesdeCambio()) return registrosDesdeCambio(idPagina, meses, idioma)
  const todos = MET.porPagina.get(idPagina) || []
  return todos.filter((r) => meses.includes(r.mes) && (idioma === 'todos' || r.idioma === idioma))
}

// Registros mensuales reconstruidos desde el día del cambio. Traen sus propios
// deals, porque los del índice mensual incluirían los días anteriores al cambio
// dentro del mes en que ocurrió.
function registrosDesdeCambio (idPagina, meses, idioma) {
  const p = PAGINA_POR_ID.get(idPagina)
  const ref = p && referenciaDe(p)
  if (!ref || !DIARIAS) return []

  const porClave = new Map()
  const toma = (mes, l) => {
    const k = mes + '|' + l
    let r = porClave.get(k)
    if (!r) {
      r = {
        pagina: idPagina, idioma: l, mes,
        usuarios: 0, sesiones: 0, duracion: 0, conversiones: 0,
        movil: 0, escritorio: 0, tablet: 0,
        dealsPropios: { nuevos: 0, ganados: 0, ingresos: 0 }
      }
      porClave.set(k, r)
    }
    return r
  }
  const vale = (f) => f.fecha >= ref.fecha && (idioma === 'todos' || f.idioma === idioma)

  for (const f of DIARIAS.get(idPagina) || []) {
    if (!vale(f)) continue
    const r = toma(f.fecha.slice(0, 7), f.idioma)
    r.usuarios += f.usuarios
    r.sesiones += f.sesiones
    r.conversiones += f.conversiones
  }
  for (const f of DEALS_DIA.get(idPagina) || []) {
    if (!vale(f)) continue
    const d = toma(f.fecha.slice(0, 7), f.idioma).dealsPropios
    d.nuevos += f.nuevos
    d.ganados += f.ganados
    d.ingresos += f.ingresos
  }

  const salida = [...porClave.values()]
  return meses ? salida.filter((r) => meses.includes(r.mes)) : salida
}

// «blogs» no es una sección del catálogo: es el atajo para ver los tres grupos
// de blog juntos, que es como se mira casi siempre.
const TODOS_LOS_BLOGS = 'blogs'
const SECCIONES_BLOG = ['blogs-justine', 'blogs-samuel', 'blogs-resto']

// Las secciones que cubre un valor de grupo, lo use el filtro de arriba o el
// selector de un bloque del resumen.
function seccionesDeGrupo (valor) {
  if (valor === 'todas') return D.paginas.secciones.map((s) => s.id)
  if (valor === TODOS_LOS_BLOGS) return SECCIONES_BLOG.slice()
  return [valor]
}

function nombreDeGrupo (valor) {
  if (valor === 'todas') return 'Todas las secciones'
  if (valor === TODOS_LOS_BLOGS) return 'Todos los blogs'
  const s = D.paginas.secciones.find((x) => x.id === valor)
  return s ? s.nombre : valor
}

function paginasDeGrupo (valor) {
  const secciones = seccionesDeGrupo(valor)
  return D.paginas.paginas.filter((p) => secciones.includes(p.seccion))
}

function seccionEncaja (idSeccion) {
  if (estado.seccion === 'todas') return true
  if (estado.seccion === TODOS_LOS_BLOGS) return idSeccion.startsWith('blogs')
  return idSeccion === estado.seccion
}

function paginasFiltradas () {
  const busca = estado.buscar.trim().toLowerCase()
  return D.paginas.paginas.filter((p) => {
    if (!seccionEncaja(p.seccion)) return false
    // En este modo solo caben las páginas que tienen una fecha desde la que medir.
    if (modoDesdeCambio() && !(referenciaDe(p) && DIARIAS.has(p.id))) return false
    if (!busca) return true
    const enUrl = Object.values(p.urls).some((u) => u.toLowerCase().includes(busca))
    return p.titulo.toLowerCase().includes(busca) || p.id.toLowerCase().includes(busca) || enUrl
  })
}

function filasTabla () {
  const meses = mesesDelPeriodo()
  const mesesPrevios = periodoAnterior(meses)
  return paginasFiltradas().map((p) => {
    const acc = registrosDe(p.id, meses, estado.idioma).reduce(sumar, VACIO())
    const prev = registrosDe(p.id, mesesPrevios, estado.idioma).reduce(sumar, VACIO())
    return {
      pagina: p,
      ...acc,
      duracion: duracionMedia(acc),
      conversionPct: conversion(acc),
      usuariosPrevios: prev.usuarios,
      ingresosPrevios: prev.ingresos
    }
  })
}

function periodoAnterior (meses) {
  // Desde el cambio no hay «periodo anterior» con el que comparar: cada página
  // arranca en una fecha distinta. Para eso está la pestaña de antes y después.
  if (modoDesdeCambio() || !meses.length) return []
  const i = MET.meses.indexOf(meses[0])
  const desde = Math.max(0, i - meses.length)
  return MET.meses.slice(desde, i)
}

// ── Gráfico de líneas ──────────────────────────────────────

const ANCHO = 560
const ALTO = 180
const MARGEN = { arriba: 14, derecha: 12, abajo: 26, izquierda: 44 }

function grLinea (opciones) {
  const { etiquetas, series, formato = compacto, etiquetaX = (s) => s, hito = null, titulo = '' } = opciones
  const n = etiquetas.length
  if (!n) return '<p class="vacio">Sin datos en este periodo.</p>'

  const w = ANCHO - MARGEN.izquierda - MARGEN.derecha
  const h = ALTO - MARGEN.arriba - MARGEN.abajo
  const maximo = Math.max(1, ...series.flatMap((s) => s.valores))
  const tope = escalaBonita(maximo)
  const x = (i) => MARGEN.izquierda + (n === 1 ? w / 2 : (w * i) / (n - 1))
  const y = (v) => MARGEN.arriba + h - (h * v) / tope

  let svg = '<svg class="gr" viewBox="0 0 ' + ANCHO + ' ' + ALTO + '" role="img" aria-label="' + escapar(titulo) + '">'

  // Rejilla y eje Y: tres referencias, sin líneas discontinuas.
  for (const frac of [0, 0.5, 1]) {
    const v = tope * frac
    svg += '<line class="gr__rejilla" x1="' + MARGEN.izquierda + '" y1="' + y(v).toFixed(1) +
           '" x2="' + (ANCHO - MARGEN.derecha) + '" y2="' + y(v).toFixed(1) + '"/>'
    svg += '<text class="gr__eje" x="' + (MARGEN.izquierda - 7) + '" y="' + (y(v) + 3.5).toFixed(1) +
           '" text-anchor="end">' + escapar(formato(v)) + '</text>'
  }

  // Hito (fecha de rediseño): línea vertical continua con su etiqueta.
  if (hito && hito.indice >= 0) {
    const hx = x(hito.indice)
    svg += '<line class="gr__hito" x1="' + hx.toFixed(1) + '" y1="' + MARGEN.arriba +
           '" x2="' + hx.toFixed(1) + '" y2="' + (MARGEN.arriba + h) + '"/>'
    const anclaje = hito.indice > n * 0.7 ? 'end' : 'start'
    const dx = anclaje === 'end' ? -5 : 5
    svg += '<text class="gr__hito-texto" x="' + (hx + dx).toFixed(1) + '" y="' + (MARGEN.arriba + 9) +
           '" text-anchor="' + anclaje + '">' + escapar(hito.texto) + '</text>'
  }

  // Etiquetas del eje X: como mucho seis, para que no se pisen.
  const paso = Math.max(1, Math.ceil(n / 6))
  for (let i = 0; i < n; i += paso) {
    svg += '<text class="gr__eje" x="' + x(i).toFixed(1) + '" y="' + (ALTO - 8) +
           '" text-anchor="middle">' + escapar(etiquetaX(etiquetas[i])) + '</text>'
  }

  for (const s of series) {
    const d = s.valores.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ')
    const base = MARGEN.arriba + h
    svg += '<path class="gr__area" d="' + d + ' L' + x(n - 1).toFixed(1) + ' ' + base +
           ' L' + x(0).toFixed(1) + ' ' + base + ' Z" fill="' + s.color + '"/>'
    svg += '<path class="gr__linea" d="' + d + '" stroke="' + s.color + '"/>'
    if (n === 1) svg += '<circle class="gr__punto" cx="' + x(0) + '" cy="' + y(s.valores[0]).toFixed(1) + '" r="5" fill="' + s.color + '"/>'
  }

  // Capa de interacción: cruz y globo. El valor también está en la tabla.
  svg += '<g class="gr__activo" hidden></g>'
  svg += '<rect class="gr__zona" x="' + MARGEN.izquierda + '" y="' + MARGEN.arriba +
         '" width="' + w + '" height="' + h + '"/>'
  svg += '</svg>'

  const datos = {
    etiquetas, series: series.map((s) => ({ nombre: s.nombre, color: s.color, valores: s.valores })),
    formato: opciones.formatoGlobo ? 'euro' : 'num', etiquetaX: opciones.claseX || 'mes',
    x0: MARGEN.izquierda, x1: ANCHO - MARGEN.derecha, yArriba: MARGEN.arriba, yAbajo: MARGEN.arriba + h, tope
  }
  return '<div class="gr-caja" data-grafico="' + escapar(JSON.stringify(datos)) + '">' + svg + '</div>'
}

function escalaBonita (maximo) {
  const exp = Math.pow(10, Math.floor(Math.log10(maximo)))
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10]) {
    if (maximo <= m * exp) return m * exp
  }
  return 10 * exp
}

// ── Barras horizontales ────────────────────────────────────

function grBarras (filas, { formato = num, color = 'var(--serie-1)' } = {}) {
  const maximo = Math.max(1, ...filas.map((f) => f.valor))
  return '<div class="gr-barras">' + filas.map((f) => {
    const ancho = Math.max(0.5, (f.valor / maximo) * 100)
    const c = f.color || color
    return '<div class="barra-fila">' +
      '<span class="barra-fila__nombre" title="' + escapar(f.nombre) + '">' + escapar(f.nombre) + '</span>' +
      '<span class="barra-fila__pista"><span class="barra-fila__valor" style="width:' + ancho.toFixed(1) + '%;background:' + c + '"></span></span>' +
      '<span class="barra-fila__cifra">' + escapar(formato(f.valor)) + '</span>' +
      '</div>'
  }).join('') + '</div>'
}

function leyenda (items) {
  return '<div class="leyenda">' + items.map((i) =>
    '<span class="leyenda__item"><span class="leyenda__marca" style="background:' + i.color + '"></span>' +
    escapar(i.nombre) + '</span>').join('') + '</div>'
}

// ── Delta ──────────────────────────────────────────────────

function delta (actual, previo) {
  if (!previo) return '<span class="delta delta--plano">sin referencia</span>'
  const v = (actual - previo) / previo
  const clase = Math.abs(v) < 0.005 ? 'plano' : v > 0 ? 'sube' : 'baja'
  const signo = v > 0 ? '+' : ''
  return '<span class="delta delta--' + clase + '">' + signo + nf1.format(v * 100) + ' %</span>'
}

// ── Pintado: KPIs ──────────────────────────────────────────

// Si el periodo elegido se sale de los meses con datos de deals, el delta
// compararía contra meses en los que no había nada que medir. Mejor decirlo.
function pieDeals (meses, previo, actual) {
  const conDatos = meses.filter((m) => MESES_DEALS.has(m))
  if (!conDatos.length) return 'sin datos de deals en este periodo'
  if (conDatos.length < meses.length) {
    return 'solo ' + mesCorto(conDatos[0]) + ' – ' + mesCorto(conDatos[conDatos.length - 1]) +
      ': antes no se guardaba la URL'
  }
  return delta(actual, previo)
}

function pintarKpis () {
  const meses = mesesDelPeriodo()
  const previos = periodoAnterior(meses)
  const ids = paginasFiltradas().map((p) => p.id)
  const acc = ids.flatMap((id) => registrosDe(id, meses, estado.idioma)).reduce(sumar, VACIO())
  const prev = ids.flatMap((id) => registrosDe(id, previos, estado.idioma)).reduce(sumar, VACIO())

  const tarjetas = [
    { etiqueta: 'Usuarios', cifra: num(acc.usuarios), pie: delta(acc.usuarios, prev.usuarios) },
    { etiqueta: 'Sesiones', cifra: num(acc.sesiones), pie: delta(acc.sesiones, prev.sesiones) },
    modoDesdeCambio()
      ? { etiqueta: 'Duración media', cifra: '—', pie: 'el dato diario de GA4 no trae duración' }
      : { etiqueta: 'Duración media', cifra: duracion(duracionMedia(acc)), pie: 'minutos por sesión' },
    { etiqueta: 'Conversión', cifra: pct(conversion(acc)), pie: num(acc.conversiones) + ' conversiones en GA4' },
    { etiqueta: 'Deals nuevos', cifra: num(acc.dealsNuevos), pie: pieDeals(meses, prev.dealsNuevos, acc.dealsNuevos) },
    { etiqueta: 'Deals ganados', cifra: num(acc.dealsGanados), pie: pieDeals(meses, prev.dealsGanados, acc.dealsGanados) },
    { etiqueta: 'Ingresos', cifra: euro(acc.ingresos), pie: pieDeals(meses, prev.ingresos, acc.ingresos) }
  ]

  // Cuanto más larga la cifra, más pequeña: si no, los millones de euros se
  // salen de la caja.
  const tamano = (cifra) => cifra.length >= 11 ? ' kpi__cifra--larga'
    : cifra.length >= 9 ? ' kpi__cifra--media' : ''

  document.getElementById('kpis').innerHTML = tarjetas.map((t) =>
    '<div class="kpi"><p class="kpi__etiqueta">' + escapar(t.etiqueta) + '</p>' +
    '<div class="kpi__cifra' + tamano(t.cifra) + '">' + escapar(t.cifra) + '</div>' +
    '<p class="kpi__pie">' + t.pie + '</p></div>').join('')
}

// ── Pintado: tarjetas de sección ───────────────────────────

function pintarSecciones () {
  const meses = mesesDelPeriodo()
  // Un solo bloque, el de la sección elegida arriba. «Todas las secciones» y
  // «Todos los blogs» agrupan varias; una sección concreta va sola.
  const secciones = [{
    nombre: nombreDeGrupo(estado.seccion),
    secciones: seccionesDeGrupo(estado.seccion)
  }]

  const caja = document.getElementById('evolucion')
  caja.innerHTML = secciones.map((s) => {
    const ids = D.paginas.paginas
      .filter((p) => s.secciones.includes(p.seccion) &&
        (!modoDesdeCambio() || (referenciaDe(p) && DIARIAS.has(p.id))))
      .map((p) => p.id)
    if (!ids.length) return ''
    const porMes = meses.map((m) => ids.flatMap((id) => registrosDe(id, [m], estado.idioma)).reduce(sumar, VACIO()))
    const total = porMes.reduce((a, b) => {
      a.usuarios += b.usuarios; a.ingresos += b.ingresos
      a.dealsNuevos += b.dealsNuevos; a.dealsGanados += b.dealsGanados
      a.sesiones += b.sesiones; a.conversiones += b.conversiones
      return a
    }, { usuarios: 0, dealsNuevos: 0, dealsGanados: 0, ingresos: 0, sesiones: 0, conversiones: 0 })

    // Tres gráficos, no uno con tres series: los deals nuevos son veinte veces
    // más que los ganados, así que en el mismo eje la línea de ganados sería
    // una raya pegada al cero.
    const mesesConDeals = meses.filter((m) => MESES_DEALS.has(m))
    const serieDeals = (clave) => mesesConDeals.map((m) => porMes[meses.indexOf(m)][clave])

    const grUsuarios = grLinea({
      etiquetas: meses, etiquetaX: mesCorto, titulo: 'Usuarios de ' + s.nombre,
      series: [{ nombre: 'Usuarios', color: COLOR.usuarios, valores: porMes.map((m) => m.usuarios) }]
    })
    const grNuevos = grLinea({
      etiquetas: mesesConDeals, etiquetaX: mesCorto, titulo: 'Deals nuevos de ' + s.nombre,
      series: [{ nombre: 'Deals nuevos', color: COLOR.dealsNuevos, valores: serieDeals('dealsNuevos') }]
    })
    const grGanados = grLinea({
      etiquetas: mesesConDeals, etiquetaX: mesCorto, titulo: 'Deals ganados de ' + s.nombre,
      series: [{ nombre: 'Deals ganados', color: COLOR.deals, valores: serieDeals('dealsGanados') }]
    })

    return '<article class="tarjeta tarjeta-seccion">' +
      '<div class="tarjeta-seccion__alto">' +
        '<span class="tarjeta-seccion__nombre">' + escapar(s.nombre) + '</span>' +
        '<span class="dato-pie">' + ids.length + ' páginas</span>' +
      '</div>' +
      avisoDeFechas(s.secciones) +
      '<div class="tarjeta-seccion__cifras">' +
        minicifra('Usuarios', num(total.usuarios)) +
        minicifra('Conversión', pct(total.sesiones ? total.conversiones / total.sesiones : 0)) +
        minicifra('Deals nuevos', num(total.dealsNuevos)) +
        minicifra('Ganados', num(total.dealsGanados)) +
        minicifra('Ingresos', euro(total.ingresos)) +
      '</div>' +
      // Ahora es una sola tarjeta a todo lo ancho, así que los tres gráficos
      // caben en fila en pantalla grande y se apilan en móvil.
      '<div class="detalle__rejilla">' +
        '<div>' + leyenda([{ nombre: 'Usuarios', color: COLOR.usuarios }]) + grUsuarios + '</div>' +
        '<div>' + leyenda([{ nombre: 'Deals nuevos', color: COLOR.dealsNuevos }]) + grNuevos + '</div>' +
        '<div>' + leyenda([{ nombre: 'Deals ganados', color: COLOR.deals }]) + grGanados + '</div>' +
      '</div>' +
      '</article>'
  }).join('')
}

// Una sección cuyas páginas tienen fecha de cambio no se puede leer sin saber
// cuándo empezó el trabajo: si el primer post de alguien es de octubre, los
// meses anteriores del gráfico no son suyos.
function avisoDeFechas (idsSeccion) {
  const ids = [].concat(idsSeccion)
  const fechas = D.paginas.paginas
    .filter((p) => ids.includes(p.seccion))
    .map((p) => referenciaDe(p))
    .filter(Boolean)
    .map((r) => r.fecha)
    .sort()
  if (!fechas.length) return ''

  const primera = fechaLarga(fechas[0])
  const ultima = fechaLarga(fechas[fechas.length - 1])
  const rango = fechas[0] === fechas[fechas.length - 1] ? 'el ' + primera : 'entre el ' + primera + ' y el ' + ultima

  return '<p class="dato-pie aviso-nota">' + escapar(modoDesdeCambio()
    ? 'Cada página cuenta desde su propia fecha de cambio, ' + rango + '. Por eso los primeros meses salen bajos: ' +
      'todavía no había páginas que contar.'
    : 'Cuidado al leer esto: estas páginas se cambiaron ' + rango + ', así que lo anterior a esas fechas es lo que ' +
      'esas URLs ya hacían, no el resultado del trabajo. En el filtro de periodo tienes «Desde el cambio de cada página».'
  ) + '</p>'
}

const minicifra = (etiqueta, valor) =>
  '<div class="minicifra"><div class="minicifra__etiqueta">' + escapar(etiqueta) + '</div>' +
  '<div class="minicifra__valor">' + escapar(valor) + '</div></div>'

// ── Pintado: cuánto se ha tocado ───────────────────────────
// Una página cuenta como trabajada si tiene fecha de curación o rediseño, o si
// está marcada a mano en catalogo-base.json para las que se tocaron sin dejar
// fecha. Lo que se mide es el avance, no quién lo hizo.

const estaTrabajada = (p) => !!(referenciaDe(p) || p.trabajada)

// Los tres grupos de blog van juntos: la pregunta es cuánto blog se ha tocado,
// no cuánto ha tocado cada uno.
// News no está: es una sección nueva, no hay nada que curar ahí, y una barra
// a cero que nunca va a moverse solo añade ruido.
const GRUPOS_PROGRESO = [
  { nombre: 'Blogs', secciones: SECCIONES_BLOG },
  { nombre: 'Páginas comerciales', secciones: ['comerciales'] },
  { nombre: 'Páginas distributivas', secciones: ['distributivas'] },
  { nombre: 'Etapas', secciones: ['etapas'] }
]

function pintarProgreso () {
  const caja = document.getElementById('progreso')
  if (!caja) return

  const grupos = GRUPOS_PROGRESO
    .map((g) => {
      const paginas = D.paginas.paginas.filter((p) => g.secciones.includes(p.seccion))
      const hechas = paginas.filter(estaTrabajada).length
      return { ...g, total: paginas.length, hechas }
    })
    .filter((g) => g.total)

  if (!grupos.length) { caja.innerHTML = '<p class="vacio">Sin páginas que contar.</p>'; return }

  const totales = grupos.reduce((a, g) => ({ t: a.t + g.total, h: a.h + g.hechas }), { t: 0, h: 0 })

  caja.innerHTML = '<div class="progreso">' + grupos.map((g) => {
    const pct = g.total ? (g.hechas / g.total) * 100 : 0
    return '<div class="progreso__fila">' +
      '<span class="progreso__nombre">' + escapar(g.nombre) + '</span>' +
      '<span class="progreso__pista">' +
        (g.hechas ? '<span class="progreso__hecho" style="width:' + Math.max(pct, 0.8).toFixed(1) + '%"></span>' : '') +
      '</span>' +
      '<span class="progreso__cifra">' + num(g.hechas) + ' de ' + num(g.total) + '</span>' +
      '<span class="progreso__pct">' + nf0.format(Math.round(pct)) + ' %</span>' +
      '</div>'
  }).join('') + '</div>' +
  '<p class="dato-pie dato-pie--bajo">En total, ' + num(totales.h) + ' de ' + num(totales.t) +
  ' páginas de estos grupos llevan trabajo encima (' + nf0.format(Math.round((totales.h / totales.t) * 100)) +
  ' %). Las comerciales marcadas se trabajaron sin dejar fecha, así que cuentan aquí pero no salen en ' +
  '«Antes y después», donde hace falta saber desde cuándo medir.</p>'
}

// ── Pintado: repartos ──────────────────────────────────────

function pintarRepartoIdioma () {
  const meses = mesesDelPeriodo()
  const ids = paginasFiltradas().map((p) => p.id)

  const porIdioma = D.paginas.idiomas.map((l) => {
    const acc = ids.flatMap((id) => registrosDe(id, meses, l)).reduce(sumar, VACIO())
    return { nombre: D.paginas.nombresIdioma[l] || l, usuarios: acc.usuarios, ingresos: acc.ingresos }
  }).sort((a, b) => b.usuarios - a.usuarios)

  document.getElementById('reparto-idioma').innerHTML =
    '<div class="detalle__rejilla">' +
      '<div>' + leyenda([{ nombre: 'Usuarios', color: COLOR.usuarios }]) +
        grBarras(porIdioma.map((i) => ({ nombre: i.nombre, valor: i.usuarios })), { color: COLOR.usuarios }) + '</div>' +
      '<div>' + leyenda([{ nombre: 'Ingresos confirmados', color: COLOR.sesiones }]) +
        grBarras(porIdioma.map((i) => ({ nombre: i.nombre, valor: i.ingresos })), { formato: euro, color: COLOR.sesiones }) + '</div>' +
    '</div>'
}

function pintarRepartoDispositivo () {
  const caja = document.getElementById('reparto-dispositivo')
  if (modoDesdeCambio()) {
    caja.innerHTML = '<p class="vacio">El reparto por dispositivo sale del dato mensual de GA4, que no se puede ' +
      'cortar por el día del cambio. Vuelve a «Todo el año» para verlo.</p>'
    return
  }

  const meses = mesesDelPeriodo()
  const ids = paginasFiltradas().map((p) => p.id)
  const acc = ids.flatMap((id) => registrosDe(id, meses, estado.idioma)).reduce(sumar, VACIO())
  const dispositivos = [
    { nombre: 'Móvil', valor: acc.movil, color: COLOR.dispositivo[0] },
    { nombre: 'Escritorio', valor: acc.escritorio, color: COLOR.dispositivo[1] },
    { nombre: 'Tablet', valor: acc.tablet, color: COLOR.dispositivo[2] }
  ]
  // En reparto, no en absoluto: cruzar página de destino con dispositivo vuelve
  // a dividir sesiones en GA4, así que la suma no cuadra con el KPI de sesiones.
  // La proporción sí es buena.
  const totalDisp = dispositivos.reduce((a, d) => a + d.valor, 0) || 1
  caja.innerHTML =
    leyenda(dispositivos.map((d) => ({ nombre: d.nombre, color: d.color }))) +
    grBarras(dispositivos.map((d) => ({ ...d, valor: (d.valor / totalDisp) * 100 })),
      { formato: (v) => nf1.format(v) + ' %' }) +
    '<p class="dato-pie dato-pie--bajo">Se da en porcentaje a propósito: GA4 reparte una ' +
    'misma sesión entre varias combinaciones de página y dispositivo, así que el total absoluto no ' +
    'cuadraría con el de sesiones. La proporción sí es fiable.</p>'
}

// ── Pintado: tabla ─────────────────────────────────────────

const COLUMNAS = [
  { campo: 'titulo', etiqueta: 'Página', texto: true },
  { campo: 'usuarios', etiqueta: 'Usuarios', formato: num },
  { campo: 'sesiones', etiqueta: 'Sesiones', formato: num },
  { campo: 'duracion', etiqueta: 'Duración', formato: (v) => (modoDesdeCambio() ? '—' : duracion(v)) },
  { campo: 'conversionPct', etiqueta: 'Conversión', formato: pct },
  { campo: 'dealsNuevos', etiqueta: 'Deals nuevos', formato: num },
  { campo: 'dealsGanados', etiqueta: 'Deals ganados', formato: num },
  { campo: 'ingresos', etiqueta: 'Ingresos', formato: euro }
]

const COLOR_SECCION = {
  'blogs-justine': 'var(--serie-3)',
  'blogs-samuel': 'var(--serie-2)',
  'blogs-resto': 'var(--tinta-2)',
  news: 'var(--serie-1)',
  comerciales: 'var(--sendero)',
  distributivas: 'var(--verde)'
}

function pintarTabla () {
  const filas = filasTabla()
  const { campo, sentido } = estado.orden
  filas.sort((a, b) => {
    const va = campo === 'titulo' ? a.pagina.titulo.toLowerCase() : a[campo]
    const vb = campo === 'titulo' ? b.pagina.titulo.toLowerCase() : b[campo]
    if (va < vb) return -sentido
    if (va > vb) return sentido
    return 0
  })

  document.getElementById('tabla-cabecera').innerHTML = COLUMNAS.map((c) => {
    const ordenado = campo === c.campo ? (sentido === 1 ? 'ascending' : 'descending') : 'none'
    return '<th scope="col" data-campo="' + c.campo + '" aria-sort="' + ordenado + '" tabindex="0">' +
      escapar(c.etiqueta) + '</th>'
  }).join('') + '<th scope="col"><span class="visualmente-oculto">Detalle</span></th>'

  const nombreSeccion = Object.fromEntries(D.paginas.secciones.map((s) => [s.id, s.nombre]))

  document.getElementById('tabla-cuerpo').innerHTML = filas.map((f) => {
    const p = f.pagina
    const abierta = estado.abiertas.has(p.id)
    const ruta = (p.urls[estado.idioma === 'todos' ? 'es' : estado.idioma] || p.urls.es)
      .replace(D.paginas.dominio, '')
    const celdas = COLUMNAS.map((c) => {
      if (c.texto) {
        return '<td><div class="celda-pagina">' +
          '<span class="marca-seccion" style="background:' + (COLOR_SECCION[p.seccion] || 'var(--tinta-2)') + '"></span>' +
          '<span class="celda-pagina__texto">' +
            '<span class="celda-pagina__titulo">' + escapar(p.titulo) + '</span>' +
            '<span class="celda-pagina__ruta">' + escapar(ruta) + '</span><br>' +
            '<span class="etiqueta-seccion">' + escapar(nombreSeccion[p.seccion] || p.seccion) +
            (referenciaDe(p) ? ' · ' + escapar(referenciaDe(p).motivo + ' ' + fechaLarga(referenciaDe(p).fecha)) : '') +
            '</span>' +
          '</span></div></td>'
      }
      return '<td>' + escapar(c.formato(f[c.campo])) + '</td>'
    }).join('')

    const boton = '<td><button class="desplegar" type="button" data-pagina="' + escapar(p.id) + '" ' +
      'aria-expanded="' + abierta + '" aria-label="Ver la evolución de ' + escapar(p.titulo) + '">' +
      (abierta ? '▲' : '▼') + '</button></td>'

    const fila = '<tr class="fila">' + celdas + boton + '</tr>'
    return fila + (abierta ? detalleDe(p) : '')
  }).join('')

  const total = filas.reduce((a, f) => a + f.usuarios, 0)
  document.getElementById('tabla-resumen').textContent =
    filas.length + ' páginas · ' + num(total) + ' usuarios en el periodo'
  document.getElementById('tabla-pie').textContent =
    'Pulsa una cabecera para ordenar. El triángulo de cada fila despliega la evolución mes a mes.'
}

function detalleDe (p) {
  const meses = MET.meses
  const porMes = meses.map((m) => registrosDe(p.id, [m], estado.idioma).reduce(sumar, VACIO()))

  const ref = referenciaDe(p)
  const hito = ref ? hitoEnMeses(meses, ref.fecha, ref.motivo) : null
  const grUsuarios = grLinea({
    etiquetas: meses, etiquetaX: mesCorto, titulo: 'Usuarios de ' + p.titulo,
    series: [{ nombre: 'Usuarios', color: COLOR.usuarios, valores: porMes.map((m) => m.usuarios) }],
    hito
  })
  const mesesConDeals = meses.filter((m) => MESES_DEALS.has(m))
  const hitoDeals = hito && hitoEnMeses(mesesConDeals, ref.fecha, ref.motivo)
  const serieDeals = (clave) => mesesConDeals.map((m) => porMes[meses.indexOf(m)][clave])
  const grNuevos = grLinea({
    etiquetas: mesesConDeals, etiquetaX: mesCorto, titulo: 'Deals nuevos de ' + p.titulo,
    series: [{ nombre: 'Deals nuevos', color: COLOR.dealsNuevos, valores: serieDeals('dealsNuevos') }],
    hito: hitoDeals
  })
  const grGanados = grLinea({
    etiquetas: mesesConDeals, etiquetaX: mesCorto, titulo: 'Deals ganados de ' + p.titulo,
    series: [{ nombre: 'Deals ganados', color: COLOR.deals, valores: serieDeals('dealsGanados') }],
    hito: hitoDeals
  })

  const porIdioma = D.paginas.idiomas.map((l) => {
    const acc = registrosDe(p.id, mesesDelPeriodo(), l).reduce(sumar, VACIO())
    return { nombre: D.paginas.nombresIdioma[l] || l, valor: acc.usuarios }
  }).sort((a, b) => b.valor - a.valor)

  const enlaces = D.paginas.idiomas.map((l) =>
    '<a class="enlace-idioma" href="' + escapar(p.urls[l] || p.urls.es) + '" target="_blank" rel="noopener">' +
    escapar(l) + '</a>').join('')

  return '<tr class="detalle"><td colspan="' + (COLUMNAS.length + 1) + '"><div class="detalle__caja">' +
    '<div class="detalle__rejilla">' +
      '<div>' + leyenda([{ nombre: 'Usuarios por mes', color: COLOR.usuarios }]) + grUsuarios + '</div>' +
      '<div>' + leyenda([{ nombre: 'Deals nuevos por mes', color: COLOR.dealsNuevos }]) + grNuevos + '</div>' +
      '<div>' + leyenda([{ nombre: 'Deals ganados por mes', color: COLOR.deals }]) + grGanados + '</div>' +
      '<div>' + leyenda([{ nombre: 'Usuarios por idioma', color: COLOR.usuarios }]) +
        grBarras(porIdioma, { color: COLOR.usuarios }) + '</div>' +
    '</div>' +
    bloqueGoogle(p) +
    '<div class="detalle__enlaces"><span class="dato-pie">Abrir la página:</span>' + enlaces + '</div>' +
    '</div></td></tr>'
}

// ── Search Console ─────────────────────────────────────────
// Posicionamiento de cada URL en Google. Es otra cosa que el tráfico de GA4:
// aquí solo hay búsqueda orgánica, así que los clics no se pueden comparar con
// los usuarios del resto del panel. El bloque lo dice.

let RANKINGS = null   // «pagina|idioma» -> {clics, impresiones, posicion, previo, celda}

// Los mismos seis que fija el script de descarga: así el selector enseña
// siempre los mercados que se miran, aunque esa página venda poco allí.
const PAISES_FIJOS = ['esp', 'gbr', 'usa', 'deu', 'prt', 'ita']
const PAISES_EN_SELECTOR = 10

function indexarRankings () {
  RANKINGS = new Map()
  const r = D.rankings
  if (!r || !Array.isArray(r.filas)) return
  for (const f of r.filas) {
    const k = r.paginas[f[0]] + '|' + r.idiomas[f[1]]
    RANKINGS.set(k, {
      clics: f[2],
      impresiones: f[3],
      posicion: f[4],
      previo: f[5] < 0 ? null : { clics: f[5], impresiones: f[6], posicion: f[7] },
      // Desglose por país, con la clave «todos» para la suma. Solo lo tienen
      // las URLs que pasaron el umbral de impresiones.
      celda: (r.celdas || {})[f[0] + '|' + f[1]] || null
    })
  }
}

// Suma de los idiomas que toque. La posición media se pondera por impresiones:
// promediar posiciones a pelo daría el mismo peso a una URL con tres
// impresiones que a una con tres mil.
function rankingDe (idPagina, idioma, pais) {
  if (!RANKINGS || !RANKINGS.size) return null
  const idiomas = idioma === 'todos' ? D.paginas.idiomas : [idioma]
  const todosLosPaises = !pais || pais === 'todos'

  const acc = {
    clics: 0, impresiones: 0, posicionPeso: 0,
    previo: { clics: 0, impresiones: 0, posicionPeso: 0, hay: false },
    reparto: [0, 0, 0, 0, 0], hayReparto: false,
    consultas: null, idiomaConsultas: null, mejorImpresiones: -1,
    paises: new Map(), sinDesglosePais: false
  }
  let hay = false

  for (const l of idiomas) {
    const c = RANKINGS.get(idPagina + '|' + l)
    if (!c) continue
    const celda = c.celda
    // Qué cifras se usan: las del país elegido si las hay, o las de la URL
    // entera cuando el filtro está en «todos».
    const trozo = celda ? celda[todosLosPaises ? 'todos' : pais] : null

    if (todosLosPaises) {
      hay = true
      acc.clics += c.clics
      acc.impresiones += c.impresiones
      acc.posicionPeso += c.posicion * c.impresiones
      if (c.previo) {
        acc.previo.hay = true
        acc.previo.clics += c.previo.clics
        acc.previo.impresiones += c.previo.impresiones
        acc.previo.posicionPeso += c.previo.posicion * c.previo.impresiones
      }
    } else if (trozo) {
      hay = true
      acc.clics += trozo.t[0]
      acc.impresiones += trozo.t[1]
      acc.posicionPeso += trozo.t[2] * trozo.t[1]
    }

    if (trozo && trozo.r) {
      acc.hayReparto = true
      trozo.r.forEach((v, i) => { acc.reparto[i] += v })
    }
    // Las consultas no se mezclan entre idiomas: se enseñan las del idioma que
    // más impresiones trae, y se dice cuál es.
    const impr = trozo ? trozo.t[1] : c.impresiones
    if (trozo && trozo.q && impr > acc.mejorImpresiones) {
      acc.mejorImpresiones = impr
      acc.consultas = trozo.q
      acc.idiomaConsultas = l
    }
    if (!todosLosPaises && celda && !trozo) acc.sinDesglosePais = true

    // La lista del selector: los países que esta página tiene en algún idioma.
    if (celda) {
      for (const [p, v] of Object.entries(celda)) {
        if (p === 'todos') continue
        acc.paises.set(p, (acc.paises.get(p) || 0) + v.t[1])
      }
    }
  }
  if (!hay) return null

  // Cada idioma trae su propio top 10, así que juntando los cinco salen más de
  // veinte. Se recorta otra vez a diez: los fijos que tengan datos y, con los
  // huecos que queden, los de más impresiones.
  const ordenados = [...acc.paises.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)
  const paises = ordenados.filter((p) => PAISES_FIJOS.includes(p))
  for (const p of ordenados) {
    if (paises.length >= PAISES_EN_SELECTOR) break
    if (!paises.includes(p)) paises.push(p)
  }
  paises.sort((a, b) => acc.paises.get(b) - acc.paises.get(a))

  return {
    clics: acc.clics,
    impresiones: acc.impresiones,
    posicion: acc.impresiones ? acc.posicionPeso / acc.impresiones : 0,
    ctr: acc.impresiones ? acc.clics / acc.impresiones : 0,
    previo: todosLosPaises && acc.previo.hay
      ? {
          clics: acc.previo.clics,
          impresiones: acc.previo.impresiones,
          posicion: acc.previo.impresiones ? acc.previo.posicionPeso / acc.previo.impresiones : 0,
          ctr: acc.previo.impresiones ? acc.previo.clics / acc.previo.impresiones : 0
        }
      : null,
    reparto: acc.hayReparto ? acc.reparto : null,
    consultas: acc.consultas,
    idiomaConsultas: acc.idiomaConsultas,
    variosIdiomas: idiomas.length > 1,
    paises,
    sinDesglosePais: acc.sinDesglosePais
  }
}

const TRAMOS_POSICION = [
  { etiqueta: 'Top 3', color: 'var(--pos-1)' },
  { etiqueta: '4 a 10', color: 'var(--pos-2)' },
  { etiqueta: '11 a 20', color: 'var(--pos-3)' },
  { etiqueta: 'Más abajo', color: 'var(--pos-4)' }
]

// Para la posición, bajar es mejorar: el delta se da la vuelta.
function deltaPosicion (actual, previo) {
  if (!previo) return '<span class="delta delta--plano">sin referencia</span>'
  const d = previo - actual
  if (Math.abs(d) < 0.1) return '<span class="delta delta--plano">igual</span>'
  const clase = d > 0 ? 'sube' : 'baja'
  const verbo = d > 0 ? 'mejora ' : 'empeora '
  return '<span class="delta delta--' + clase + '">' + verbo + nf1.format(Math.abs(d)) + '</span>'
}

function tablaConsultas (titulo, filas, nota) {
  if (!filas || !filas.length) return ''
  return '<div class="consultas">' +
    '<p class="consultas__titulo">' + escapar(titulo) + '</p>' +
    (nota ? '<p class="dato-pie">' + escapar(nota) + '</p>' : '') +
    '<table class="consultas__tabla"><thead><tr>' +
      '<th scope="col">Consulta</th><th scope="col">Clics</th>' +
      '<th scope="col">Impr.</th><th scope="col">Pos.</th>' +
    '</tr></thead><tbody>' +
    filas.map((f) => '<tr>' +
      '<td>' + escapar(f[0]) + '</td>' +
      '<td>' + num(f[1]) + '</td>' +
      '<td>' + num(f[2]) + '</td>' +
      '<td>' + nf1.format(f[3]) + '</td>' +
    '</tr>').join('') +
    '</tbody></table></div>'
}

function bloqueGoogle (p) {
  const meta = D.rankings || {}
  const v = meta.ventana
  const nombresPais = meta.nombresPais || {}

  // Si el país elegido no existe en esta página, se cae a «todos» en vez de
  // enseñar un bloque vacío: el filtro es global y las páginas no coinciden.
  const disponible = rankingDe(p.id, estado.idioma, 'todos')
  const pais = disponible && disponible.paises.includes(estado.pais) ? estado.pais : 'todos'
  const r = rankingDe(p.id, estado.idioma, pais)

  if (!r) {
    return '<div class="google"><p class="google__titulo">En Google</p>' +
      '<p class="vacio">Esta URL no tuvo impresiones en Search Console en la ventana medida.</p></div>'
  }

  const selector = r.paises.length
    ? '<label class="google__pais">País' +
        '<select class="campo__control" data-pais aria-label="Filtrar los datos de Google por país">' +
          '<option value="todos"' + (pais === 'todos' ? ' selected' : '') + '>Todos los países</option>' +
          r.paises.map((c) => '<option value="' + escapar(c) + '"' + (c === pais ? ' selected' : '') + '>' +
            escapar(nombresPais[c] || c.toUpperCase()) + '</option>').join('') +
        '</select>' +
      '</label>'
    : ''

  const avisoPais = estado.pais !== 'todos' && pais === 'todos'
    ? '<p class="dato-pie">Esta página no tiene suficientes datos de ' +
      escapar(nombresPais[estado.pais] || estado.pais.toUpperCase()) + ', así que se enseña el total.</p>'
    : ''

  const cifras =
    '<div class="google__cifras">' +
      minicifra('Clics', num(r.clics)) +
      minicifra('Impresiones', num(r.impresiones)) +
      minicifra('CTR', pct(r.ctr)) +
      minicifra('Posición media', nf1.format(r.posicion)) +
    '</div>' +
    (r.previo
      ? '<div class="google__deltas">' +
          '<span>Clics ' + delta(r.clics, r.previo.clics) + '</span>' +
          '<span>Impresiones ' + delta(r.impresiones, r.previo.impresiones) + '</span>' +
          '<span>Posición ' + deltaPosicion(r.posicion, r.previo.posicion) + '</span>' +
        '</div>'
      : '')

  let barra = ''
  if (r.reparto) {
    const [total, ...tramos] = r.reparto
    const suma = tramos.reduce((a, b) => a + b, 0) || 1
    barra =
      '<p class="dato-pie">' + num(total) + ' consultas distintas la encuentran.</p>' +
      '<div class="tramos">' + tramos.map((n, i) => n
        ? '<span class="tramos__parte" style="flex:' + n + ';background:' + TRAMOS_POSICION[i].color + '"></span>'
        : '').join('') + '</div>' +
      '<div class="leyenda">' + tramos.map((n, i) =>
        '<span class="leyenda__item"><span class="leyenda__marca" style="background:' +
        TRAMOS_POSICION[i].color + '"></span>' + escapar(TRAMOS_POSICION[i].etiqueta) + ' · ' +
        num(n) + ' (' + nf0.format(Math.round((n / suma) * 100)) + ' %)</span>').join('') + '</div>'
  }

  const nombreIdioma = r.idiomaConsultas ? (D.paginas.nombresIdioma[r.idiomaConsultas] || r.idiomaConsultas) : ''
  const notaIdioma = r.variosIdiomas && r.idiomaConsultas
    ? 'Del idioma que más impresiones trae: ' + nombreIdioma + '.'
    : null

  const consultas = r.consultas
    ? tablaConsultas('Lo que más trae', r.consultas.top, notaIdioma) +
      tablaConsultas('A un paso', r.consultas.cerca,
        'Ya sales entre los puestos 4 y 15, pero casi nadie pulsa. Aquí es donde hay trabajo.')
    : (meta.consultas && Object.keys(meta.consultas).length
        ? '<p class="dato-pie">Pocas impresiones para desglosar consultas' +
          (meta.minImpresiones ? ': hacen falta ' + meta.minImpresiones + ' en la ventana' : '') + '.</p>'
        : '<p class="dato-pie">El desglose de consultas no está descargado. Se consigue lanzando ' +
          'scripts/gsc.py sin la opción --sin-consultas.</p>')

  return '<div class="google">' +
    '<div class="google__alto">' +
      '<p class="google__titulo">En Google' +
        (v ? ' · ' + escapar(fechaLarga(v.desde) + ' a ' + fechaLarga(v.hasta)) : '') +
        (pais !== 'todos' ? ' · ' + escapar(nombresPais[pais] || pais.toUpperCase()) : '') + '</p>' +
      selector +
    '</div>' +
    avisoPais + cifras + barra + consultas +
    '<p class="dato-pie dato-pie--bajo">Solo búsqueda orgánica de Google. Estos clics no son ' +
    'los usuarios del resto del panel, que incluyen pago, directo y referencia: no se restan.</p>' +
    '</div>'
}

function hitoEnMeses (meses, iso, texto) {
  const i = meses.indexOf(iso.slice(0, 7))
  return i < 0 ? null : { indice: i, texto }
}

// ── Pintado: rediseños ─────────────────────────────────────

// Las secciones cuyo «antes» y «después» se cuenta desde la última fecha de
// publicación, no desde un rediseño.
const SECCIONES_CURADAS = ['blogs-justine', 'blogs-samuel']

// A partir de qué día tiene sentido medir esta página, y por qué.
//
// Para un post curado la fecha buena es la de publicación, no la de última
// modificación: al republicar un post curado se le pone fecha nueva, mientras
// que la de modificación la mueve cualquier retoque posterior. De los 48 posts
// curados, 46 tienen las dos fechas distintas, así que la diferencia importa.
function referenciaDe (p) {
  if (p.rediseno) {
    return { fecha: p.rediseno, motivo: 'rediseño', verbo: 'Rediseñada', desde: 'el rediseño' }
  }
  if (SECCIONES_CURADAS.includes(p.seccion)) {
    const fecha = p.curacion || p.publicado
    if (fecha) return { fecha, motivo: 'curación', verbo: 'Publicada', desde: 'la curación' }
  }
  // Una fecha puesta a mano en cualquier otra sección: comerciales que se han
  // actualizado, por ejemplo. Ahí «curación» no es la palabra.
  if (p.curacion) {
    return { fecha: p.curacion, motivo: 'actualización', verbo: 'Actualizada', desde: 'la actualización' }
  }
  return null
}

// Más allá de tres meses a cada lado, la estacionalidad del Camino pesa más que
// el cambio que se quiere medir.
const VENTANA_MAXIMA = 90

// Por debajo de esto la tasa de conversión es ruido, no señal.
const MUESTRA_MINIMA = 30

// Si la ventana de antes no llega a estos usuarios, esa URL no existía: lo que
// hay no es una curación de un post con historia, es un post nuevo. Mezclarlos
// infla el resultado, porque un post nuevo siempre «mejora» desde cero.
const UMBRAL_SIN_HISTORIA = 30

function pintarCambios () {
  const diarias = D['metricas-diarias']
  const caja = document.getElementById('cambios')
  const nota = document.getElementById('cambios-nota')

  if (!diarias || !diarias.fechas) {
    nota.textContent = 'Hace falta datos/metricas-diarias.json para comparar antes y después.'
    caja.innerHTML = '<p class="vacio">Sin datos diarios cargados.</p>'
    return
  }

  nota.innerHTML = 'Se comparan dos ventanas del mismo largo: los días transcurridos desde el cambio, y los mismos ' +
    'días justo antes, hasta un máximo de ' + VENTANA_MAXIMA + ' a cada lado. Datos diarios del ' +
    escapar(fechaLarga(diarias.fechas[0])) + ' al ' + escapar(fechaLarga(diarias.fechas[diarias.fechas.length - 1])) + '.' +
    '<br>Dos avisos antes de sacar conclusiones. El Camino tiene temporada, y eso mueve los números en los dos ' +
    'sentidos: un post curado en primavera compara el invierno contra el verano y sale favorecido; uno rediseñado ' +
    'en octubre compara el verano contra el otoño y sale perjudicado. La tasa de conversión aguanta mejor esa ' +
    'distorsión que el número de usuarios, así que es el dato al que hacer más caso. ' +
    'Y en un blog las conversiones son pocas, así que la tasa salta por nada; las comparaciones con menos de ' +
    MUESTRA_MINIMA + ' conversiones a un lado van marcadas.'

  const idx = indexarDiarias(diarias)
  const conDatos = new Set(diarias.paginas)

  const grupos = [
    { id: 'distributivas', nombre: 'Distributivas rediseñadas' },
    { id: 'comerciales', nombre: 'Comerciales actualizadas' },
    { id: 'blogs-justine', nombre: 'Blogs de Justine' },
    { id: 'blogs-samuel', nombre: 'Blogs de Samuel' }
  ].filter((g) => seccionEncaja(g.id))

  const html = grupos.map((g) => {
    const paginas = D.paginas.paginas
      .filter((p) => p.seccion === g.id && conDatos.has(p.id) && referenciaDe(p))
      .sort((a, b) => referenciaDe(b).fecha.localeCompare(referenciaDe(a).fecha))
    if (!paginas.length) return ''

    const tarjetas = paginas.map((p) => tarjetaCambio(p, idx.get(p.id), diarias))
    const medibles = tarjetas.filter((t) => t.medible)
    const mejoran = medibles.filter((t) => t.mejoraConversion).length

    let resumen
    if (!medibles.length) {
      resumen = '<p class="bloque__nota">Ninguna tiene todavía datos suficientes a los dos lados del cambio.</p>'
    } else {
      // Dos agregados, no uno. El recuento de páginas que mejoran engaña (en un
      // post con 300 sesiones y dos conversiones la tasa salta por nada), y
      // mezclar URLs nuevas con curaciones engaña más todavía: una URL nueva
      // siempre «mejora», porque parte de cero.
      const conHistoria = medibles.filter((m) => !m.esNueva)
      const nuevas = medibles.filter((m) => m.esNueva)

      const suma = (lista) => lista.reduce((a, m) => {
        a.ses += m.antes.sesiones; a.sesD += m.despues.sesiones
        a.conv += m.antes.conversiones; a.convD += m.despues.conversiones
        a.usu += m.antes.usuarios; a.usuD += m.despues.usuarios
        return a
      }, { ses: 0, sesD: 0, conv: 0, convD: 0, usu: 0, usuD: 0 })

      const linea = (lista) => {
        const t = suma(lista)
        return 'usuarios ' + num(t.usu) + ' → ' + num(t.usuD) +
          ', conversiones ' + num(t.conv) + ' → ' + num(t.convD) +
          ', conversión ' + pct(t.ses ? t.conv / t.ses : 0) + ' → ' + pct(t.sesD ? t.convD / t.sesD : 0)
      }

      resumen = '<p class="bloque__nota">' + medibles.length + ' de ' + paginas.length +
        ' ya tienen datos suficientes. Página a página mejora la conversión en ' + mejoran +
        ' y empeora en ' + (medibles.length - mejoran) + '.</p>'

      if (conHistoria.length) {
        resumen += '<p class="bloque__nota"><strong>Curaciones de verdad (' + conHistoria.length +
          '):</strong> ' + escapar(linea(conHistoria)) + '. Son las que tenían tráfico antes del cambio, ' +
          'así que el antes y el después comparan algo.</p>'
      }
      if (nuevas.length) {
        resumen += '<p class="bloque__nota"><strong>URLs nuevas (' + nuevas.length + '):</strong> ' +
          escapar(linea(nuevas)) + '. Estas no tenían tráfico antes, así que su mejora es que existen: ' +
          'van aparte para no inflar lo de arriba.</p>'
      }
    }

    return '<section class="bloque">' +
      '<div class="bloque__cabecera">' +
        '<h3 class="bloque__titulo">' + escapar(g.nombre) + '</h3>' + resumen +
      '</div>' + tarjetas.map((t) => t.html).join('') + '</section>'
  }).join('')

  caja.innerHTML = html || '<p class="vacio">Ninguna página de este filtro tiene fecha de cambio.</p>'
}

function tarjetaCambio (p, serie, diarias) {
  const ref = referenciaDe(p)
  let comparativa = ''
  let medible = false
  let mejoraConversion = false
  let iRef = -1
  let antes = null
  let despues = null
  let esNueva = false

  if (!serie) {
    comparativa = '<p class="vacio">Sin datos diarios para esta página.</p>'
  } else {
    iRef = diarias.fechas.findIndex((f) => f >= ref.fecha)
    const diasDespues = iRef < 0 ? 0 : diarias.fechas.length - iRef
    const ventana = Math.min(diasDespues, iRef, VENTANA_MAXIMA)

    if (ventana < 7) {
      comparativa = '<p class="vacio">' + escapar(ref.verbo) +
        ' el ' + escapar(fechaLarga(ref.fecha)) + '. Con ' + diasDespues + ' día' + (diasDespues === 1 ? '' : 's') +
        ' de datos todavía no se puede comparar: hacen falta siete a cada lado.</p>'
    } else {
      medible = true
      despues = acumulaDiario(serie, iRef, iRef + ventana)
      antes = acumulaDiario(serie, iRef - ventana, iRef)
      const convAntes = antes.sesiones ? antes.conversiones / antes.sesiones : 0
      const convDespues = despues.sesiones ? despues.conversiones / despues.sesiones : 0
      mejoraConversion = convDespues > convAntes

      esNueva = antes.usuarios < UMBRAL_SIN_HISTORIA
      const pocaMuestra = Math.min(antes.conversiones, despues.conversiones) < MUESTRA_MINIMA

      // Los mismos días, pero en euros. Las fechas salen del propio eje diario
      // para que las dos ventanas sean exactamente las mismas.
      const fIni = diarias.fechas[Math.max(0, iRef - ventana)]
      const fRef = diarias.fechas[iRef]
      const fFin = diarias.fechas[iRef + ventana] || '9999-12-31'
      const eurAntes = dealsEntre(p.id, fIni, fRef, estado.idioma)
      const eurDespues = dealsEntre(p.id, fRef, fFin, estado.idioma)
      const dineroFiable = HAY_DEALS && eurAntes.fiable

      comparativa =
        '<p class="dato-pie">Ventana de ' + ventana + ' días a cada lado del ' + escapar(fechaLarga(ref.fecha)) + '.' +
        (esNueva ? ' <span class="sello sello--aviso">URL nueva</span>' : '') +
        (pocaMuestra ? ' <span class="sello sello--aviso">Muestra pequeña</span>' : '') + '</p>' +
        (esNueva
          ? '<p class="dato-pie dato-pie--bajo">Antes del cambio esta URL casi no tenía tráfico, así que no hay ' +
            'curación que medir: lo que se ve es un post nuevo arrancando.</p>'
          : '') +
        '<div class="comparativa">' +
          '<div class="comparativa__linea"><span class="comparativa__que"></span>' +
            '<span class="comparativa__valor dato-pie">antes</span>' +
            '<span class="comparativa__valor dato-pie">después</span>' +
            '<span class="comparativa__delta"></span></div>' +
          lineaComparativa('Usuarios', antes.usuarios, despues.usuarios, num) +
          lineaComparativa('Sesiones', antes.sesiones, despues.sesiones, num) +
          lineaComparativa('Conversiones', antes.conversiones, despues.conversiones, dec) +
          lineaComparativa('Conversión', convAntes, convDespues, pct) +
          (dineroFiable
            ? lineaComparativa('Deals nuevos', eurAntes.nuevos, eurDespues.nuevos, num) +
              lineaComparativa('Deals ganados', eurAntes.ganados, eurDespues.ganados, num) +
              lineaComparativa('Ingresos', eurAntes.ingresos, eurDespues.ingresos, euro)
            : '') +
        '</div>' +
        (HAY_DEALS && !dineroFiable
          ? '<p class="dato-pie dato-pie--bajo">Sin comparación en euros: la ventana de antes empieza antes de ' +
            escapar(fechaLarga(DEALS_DESDE)) + ', que es cuando el CRM empezó a guardar la URL.</p>'
          : '')
    }
  }

  // Lo que ha dado la página desde el cambio, sin cortar por ventana: la
  // pregunta de «cuánto dinero ha traído este post desde que se curó».
  let desdeElCambio = ''
  if (HAY_DEALS && !DEALS_DIA.has(p.id)) {
    // Ni un solo deal en todo el periodo: no es que no venda desde el cambio,
    // es que en esta página no se cierra nunca. Decirlo evita leer un cero como
    // un fracaso.
    desdeElCambio = '<div class="acumulado">' +
      '<p class="acumulado__titulo">Sin ventas cerradas en esta página</p>' +
      '<p class="dato-pie">Ningún deal del CRM apunta a esta URL en todo el periodo: el formulario está en las ' +
      'páginas a las que manda, no aquí. Su trabajo se mide en usuarios y conversión.</p>' +
      '</div>'
  } else if (HAY_DEALS) {
    const acumulado = dealsDesde(p.id, ref.fecha, estado.idioma)
    desdeElCambio = '<div class="acumulado">' +
      '<p class="acumulado__titulo">Desde ' + escapar(ref.desde) +
      (acumulado.recortado ? ', contando desde ' + escapar(fechaLarga(acumulado.desdeReal)) : '') + '</p>' +
      '<div class="acumulado__cifras">' +
        minicifra('Deals nuevos', num(acumulado.nuevos)) +
        minicifra('Deals ganados', num(acumulado.ganados)) +
        minicifra('Ingresos', euro(acumulado.ingresos)) +
      '</div>' +
      (acumulado.recortado
        ? '<p class="dato-pie">El CRM no guardaba la URL antes de esa fecha, así que lo anterior no se puede contar.</p>'
        : '') +
      '</div>'
  }

  const grafico = serie
    ? leyenda([{ nombre: 'Usuarios al día', color: COLOR.usuarios }]) + grLinea({
      etiquetas: diarias.fechas, etiquetaX: diaCorto, titulo: 'Usuarios diarios de ' + p.titulo,
      series: [{ nombre: 'Usuarios', color: COLOR.usuarios, valores: serie.map((d) => d.usuarios) }],
      hito: iRef >= 0 ? { indice: iRef, texto: ref.motivo } : null,
      claseX: 'dia'
    })
    : ''

  const html = '<article class="tarjeta rediseno">' +
    '<div class="rediseno__alto">' +
      '<span class="rediseno__nombre">' + escapar(p.titulo) + '</span>' +
      '<span class="dato-pie">' + escapar(ref.verbo) + ' el ' + escapar(fechaLarga(ref.fecha)) +
      (p.actualizado && p.actualizado !== ref.fecha
        ? ' · retocada el ' + escapar(fechaLarga(p.actualizado)) : '') +
      '</span>' +
    '</div>' +
    (p.nota ? '<p class="dato-pie aviso-nota">' + escapar(p.nota) + '</p>' : '') +
    desdeElCambio +
    '<div class="rediseno__rejilla"><div>' + comparativa + '</div><div>' + grafico + '</div></div>' +
    '</article>'

  return { html, medible, mejoraConversion, esNueva, antes, despues }
}

function lineaComparativa (que, antes, despues, formato) {
  return '<div class="comparativa__linea">' +
    '<span class="comparativa__que">' + escapar(que) + '</span>' +
    '<span class="comparativa__valor">' + escapar(formato(antes)) + '</span>' +
    '<span class="comparativa__valor">' + escapar(formato(despues)) + '</span>' +
    '<span class="comparativa__delta">' + delta(despues, antes) + '</span>' +
    '</div>'
}

function indexarDiarias (d) {
  const mapa = new Map()
  const claves = d.claves
  for (const fila of d.filas) {
    const id = d.paginas[fila[0]]
    const iIdioma = fila[1]
    if (estado.idioma !== 'todos' && d.idiomas[iIdioma] !== estado.idioma) continue
    if (!mapa.has(id)) mapa.set(id, d.fechas.map(() => ({ usuarios: 0, sesiones: 0, conversiones: 0 })))
    const destino = mapa.get(id)[fila[2]]
    claves.forEach((c, i) => { destino[c] = (destino[c] || 0) + (fila[3 + i] || 0) })
  }
  return mapa
}

function acumulaDiario (serie, desde, hasta) {
  const acc = { usuarios: 0, sesiones: 0, conversiones: 0 }
  for (let i = Math.max(0, desde); i < Math.min(serie.length, hasta); i++) {
    acc.usuarios += serie[i].usuarios
    acc.sesiones += serie[i].sesiones
    acc.conversiones += serie[i].conversiones
  }
  return acc
}

// ── Pintado: cabecera y metodología ────────────────────────

function pintarEstado () {
  const m = D.metricas || {}
  const esDemo = m.fuente === 'demo'
  const sello = esDemo
    ? '<span class="sello sello--aviso">Datos de ejemplo</span>'
    : '<span class="sello sello--real">GA4 · ' + escapar(m.propiedad || 'conectado') + '</span>'
  const selloDeals = HAY_DEALS
    ? '<span class="sello sello--real">Deals confirmados de Zoho</span>'
    : '<span class="sello sello--aviso">Sin datos de deals</span>'
  const periodo = m.meses ? mesCorto(m.meses[0]) + ' – ' + mesCorto(m.meses[m.meses.length - 1]) + ' ' + m.meses[0].slice(0, 4) : ''
  document.getElementById('estado').innerHTML = sello + selloDeals +
    '<p class="dato-pie">' + escapar(periodo) + ' · ' + D.paginas.paginas.length + ' páginas · 5 idiomas</p>' +
    '<p class="dato-pie">Actualizado el ' + escapar(fechaLarga(m.actualizado || D.paginas.generado)) + '</p>'
}

function pintarMetodologia () {
  const deals = D.deals || {}
  const m = D.metricas || {}
  const c = m.cobertura

  const cobertura = c
    ? 'De los ' + num(c.leads_totales) + ' «' + (m.eventoClave || 'leads') + '» que registró el sitio, ' +
      'estas ' + D.paginas.paginas.length + ' páginas recogen ' + num(c.leads_catalogo) + ': el ' +
      nf1.format((c.leads_catalogo / c.leads_totales) * 100) + ' %. ' +
      'En sesiones cubren el ' + nf1.format((c.sesiones_catalogo / c.sesiones_landing) * 100) + ' %. ' +
      'Un ' + nf1.format((c.sesiones_sin_pagina / c.sesiones_landing) * 100) + ' % de las sesiones llega a GA4 sin ' +
      'página de destino («(not set)») y no se puede atribuir a nada.'
    : 'Sin datos de cobertura.'

  const items = [
    ['Usuarios, sesiones, duración y dispositivo',
     'Google Analytics 4, dimensión «página de destino». Un usuario cuenta en la página por la que entró, no en todas las que vio. ' +
     'Ojo al sumar: GA4 reparte sesiones entre varias páginas de destino, así que el total del desglose es mayor que el de la propiedad.'],
    ['Conversiones',
     'El evento «' + (m.eventoClave || '—') + '» de GA4 sobre esa misma página de destino. No se usa la métrica keyEvents, ' +
     'porque en esta propiedad está marcada sobre session_start y blog_pageview, que no son conversiones de nada.'],
    ['Qué parte del sitio cubre esto', cobertura],
    ['Deals e ingresos', HAY_DEALS
      ? 'Solo deals confirmados: los que Zoho marca como ganados. Aquí no se estima nada, y un deal que sigue abierto ' +
        'no cuenta hasta que se gane. Cada uno va a la página de su campo URL, y se apunta en el día en que entró, no ' +
        'en el que se cerró, que es lo que lo hace comparable con el tráfico de ese momento' +
        (deals.cobertura ? '. De ' + num(deals.cobertura.total) + ' deals exportados, ' +
          num(deals.cobertura.ganados) + ' están ganados y ' + num(deals.cobertura.atribuidos) +
          ' se han podido colgar de una página del catálogo' : '') + '.'
      : 'No hay datos de deals cargados, así que las columnas de dinero salen vacías. Se cargan importando el export ' +
        'de Zoho con tools/importar-deals.mjs.'],
    ['Por qué los blogs salen con tan poco dinero',
     'Porque las dos columnas no miden lo mismo. La URL del deal es la página donde se rellenó el formulario, que ' +
     'casi siempre es una ficha de producto. Las conversiones de GA4 cuentan las sesiones que empezaron en esa ' +
     'página y acabaron dejando un lead. Un blog que trae a alguien que después pide presupuesto en la ficha del ' +
     'Camino Francés aparece en la columna de conversiones, no en la de ingresos. Así que la conversión es el ' +
     'mérito del blog y los ingresos son el mérito de la página del formulario: para juzgar un post, mira primero ' +
     'usuarios y conversión.'],
    ['Desde cuándo se mide el dinero',
     'El CRM no guardaba la URL de origen hasta abril de 2026, así que de enero a marzo no hay nada que atribuir. ' +
     'Esos meses quedan fuera de los gráficos de deals en vez de pintarse como cero, que se leería como que no se ' +
     'vendió nada. Desde mayo la URL viene rellena en el 85-88 % de los deals; el resto entra en el CRM por ' +
     'teléfono o correo y no trae página de origen, así que el dinero atribuido es un suelo, no el total.'],
    ['Posición en Google', D.rankings && D.rankings.filas
      ? 'Search Console, ventana de ' + (D.rankings.ventana ? D.rankings.ventana.dias : 28) + ' días, en el ' +
        'desplegable de cada página. Son clics de búsqueda orgánica de Google y no se pueden comparar con los ' +
        'usuarios del panel, que incluyen pago y directo. Google reporta aparte las URLs con ancla ' +
        '(«…/pagina/#Una_seccion»), que aquí son el 4 % de los clics pero el 22 % de las impresiones: se dejan ' +
        'fuera, porque incluirlas hundiría el CTR de media web sin medir la misma superficie. La posición media ' +
        'va ponderada por impresiones, y conviene mirarla junto al reparto por tramos: una página puede tener ' +
        'posición 7 y casi ningún clic si sus buenos puestos están en consultas minúsculas.'
      : 'No hay datos de Search Console cargados. Se consiguen con scripts/gsc.py.'],
    ['Idiomas',
     'Cada página se sigue en sus cinco URLs. El mapa de traducciones sale del selector de idioma de la web y se ' +
     'regenera con tools/descubrir-urls.mjs. El idioma de un deal sale de su propia URL, así que el corte por idioma ' +
     'es tan real como el resto.'],
    ['Antes y después, y actualización',
     'Las páginas con fecha de cambio llevan además datos diarios: con datos de mes no se vería un cambio del día 22. ' +
     'Nada se actualiza solo: se pide desde Claude siguiendo ACTUALIZAR.md. ' +
     (deals.actualizado ? 'Deals al ' + fechaLarga(deals.actualizado) + '.' : '')]
  ]
  document.getElementById('metodologia').innerHTML = items.map(([t, p]) =>
    '<div class="pie__item"><h3>' + escapar(t) + '</h3><p>' + escapar(p) + '</p></div>').join('')
}

// ── Controles ──────────────────────────────────────────────

function montarFiltros () {
  const sel = (id) => document.getElementById(id)

  sel('f-seccion').innerHTML = '<option value="todas">Todas las secciones</option>' +
    '<option value="' + TODOS_LOS_BLOGS + '">Todos los blogs</option>' +
    D.paginas.secciones.map((s) => '<option value="' + s.id + '">' + escapar(s.nombre) + '</option>').join('')

  sel('f-idioma').innerHTML = '<option value="todos">Todos los idiomas</option>' +
    D.paginas.idiomas.map((l) => '<option value="' + l + '">' + escapar(D.paginas.nombresIdioma[l] || l) + '</option>').join('')

  const meses = MET.meses
  sel('f-periodo').innerHTML =
    '<option value="anio">Todo el año</option>' +
    '<option value="' + DESDE_CAMBIO + '">Desde el cambio de cada página</option>' +
    '<option value="trimestre">Últimos 3 meses</option>' +
    '<option value="mes">Último mes</option>' +
    meses.slice().reverse().map((m) => '<option value="' + m + '">' + escapar(mesCorto(m) + ' ' + m.slice(0, 4)) + '</option>').join('')

  sel('f-seccion').addEventListener('change', (e) => { estado.seccion = e.target.value; pintar() })
  sel('f-idioma').addEventListener('change', (e) => { estado.idioma = e.target.value; pintar() })
  sel('f-periodo').addEventListener('change', (e) => { estado.periodo = e.target.value; pintar() })

  let temporizador
  sel('f-buscar').addEventListener('input', (e) => {
    clearTimeout(temporizador)
    temporizador = setTimeout(() => { estado.buscar = e.target.value; pintar() }, 160)
  })

  const botonTema = sel('f-tema')
  const aplicarTema = (t) => {
    document.documentElement.setAttribute('data-theme', t)
    botonTema.textContent = t === 'dark' ? 'Oscuro' : 'Claro'
    botonTema.setAttribute('aria-pressed', String(t === 'dark'))
    try { localStorage.setItem('radar-tema', t) } catch { /* modo privado */ }
  }
  let inicial = 'light'
  try {
    inicial = localStorage.getItem('radar-tema') ||
      (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  } catch { /* modo privado */ }
  aplicarTema(inicial)
  botonTema.addEventListener('click', () => {
    aplicarTema(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark')
    pintar()
  })
}

function montarPestanas () {
  const pestanas = [...document.querySelectorAll('.pestana')]
  pestanas.forEach((b) => b.addEventListener('click', () => {
    pestanas.forEach((o) => {
      const activa = o === b
      o.setAttribute('aria-selected', String(activa))
      document.getElementById(o.getAttribute('aria-controls')).classList.toggle('vista--oculta', !activa)
    })
    estado.vista = b.id.slice(2)
    pintar()
  }))
}

function montarTabla () {
  document.getElementById('tabla-cabecera').addEventListener('click', (e) => {
    const th = e.target.closest('th[data-campo]')
    if (!th) return
    const campo = th.dataset.campo
    estado.orden = estado.orden.campo === campo
      ? { campo, sentido: -estado.orden.sentido }
      : { campo, sentido: campo === 'titulo' ? 1 : -1 }
    pintarTabla()
  })

  // El país vive en el bloque de Google, no en la barra de filtros, porque solo
  // afecta a ese bloque. Pero se recuerda: así se puede ir mirando página por
  // página desde el mismo país sin volver a elegirlo.
  document.getElementById('tabla-cuerpo').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-pais]')
    if (!sel) return
    estado.pais = sel.value
    pintarTabla()
  })

  document.getElementById('tabla-cuerpo').addEventListener('click', (e) => {
    const boton = e.target.closest('.desplegar')
    if (!boton) return
    const id = boton.dataset.pagina
    if (estado.abiertas.has(id)) estado.abiertas.delete(id)
    else estado.abiertas.add(id)
    pintarTabla()
  })

  const boton = document.getElementById('descargar-csv')
  boton.addEventListener('click', () => descargarCsv(boton))
}

function avisar (boton, texto) {
  const original = boton.dataset.original || boton.textContent
  boton.dataset.original = original
  boton.textContent = texto
  clearTimeout(Number(boton.dataset.temporizador))
  boton.dataset.temporizador = String(setTimeout(() => { boton.textContent = original }, 2600))
}

async function descargarCsv (boton) {
  const filas = filasTabla()
  const cabecera = ['pagina', 'url', 'seccion', 'fecha_cambio', 'motivo_cambio',
    'usuarios', 'sesiones', 'duracion_seg', 'conversiones', 'conversion_pct',
    'deals_nuevos', 'deals_ganados', 'ingresos']
  const cuerpo = filas.map((f) => {
    const ref = referenciaDe(f.pagina)
    return [
      f.pagina.titulo, f.pagina.urls.es, f.pagina.seccion,
      ref ? ref.fecha : '', ref ? ref.motivo : '',
      Math.round(f.usuarios), Math.round(f.sesiones), Math.round(f.duracion),
      Math.round(f.conversiones), (f.conversionPct * 100).toFixed(2),
      f.dealsNuevos, f.dealsGanados, Math.round(f.ingresos)
    ]
  })
  const csv = [cabecera, ...cuerpo]
    .map((f) => f.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(';'))
    .join('\r\n')
  const nombre = 'radar-blogs-' + estado.seccion + '-' + estado.idioma + '.csv'
  const contenido = '﻿' + csv

  // Dentro de un artefacto publicado el visor bloquea las descargas normales
  // del navegador: hay que pedirlas por la capacidad «downloads». Servido desde
  // el repositorio esa capacidad no existe y vale el enlace de siempre.
  let descargas = null
  try {
    if (window.claude && typeof window.claude.use === 'function') {
      descargas = await window.claude.use('downloads')
    }
  } catch { descargas = null }

  if (descargas) {
    try {
      await descargas.save({ filename: nombre, data: contenido })
    } catch (e) {
      avisar(boton, e && e.code === 'declined' ? 'Descarga cancelada' : 'No se ha podido descargar')
    }
    return
  }

  if (window.claude) { avisar(boton, 'Aquí no se puede descargar'); return }

  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }))
  enlace.download = nombre
  enlace.click()
  URL.revokeObjectURL(enlace.href)
}

// ── Globo de los gráficos ──────────────────────────────────

function montarGlobo () {
  const globo = document.getElementById('globo')

  document.addEventListener('pointermove', (e) => {
    const caja = e.target.closest ? e.target.closest('.gr-caja') : null
    const zona = e.target.closest ? e.target.closest('.gr__zona') : null
    if (!caja || !zona) { ocultar(); return }

    const datos = JSON.parse(caja.dataset.grafico)
    const svg = caja.querySelector('svg')
    const r = svg.getBoundingClientRect()
    const escala = r.width / ANCHO
    const xSvg = (e.clientX - r.left) / escala
    const n = datos.etiquetas.length
    const paso = n > 1 ? (datos.x1 - datos.x0) / (n - 1) : 0
    const i = Math.max(0, Math.min(n - 1, paso ? Math.round((xSvg - datos.x0) / paso) : 0))

    const x = datos.x0 + paso * i
    const activo = caja.querySelector('.gr__activo')
    activo.removeAttribute('hidden')
    activo.innerHTML = '<line class="gr__cruz" x1="' + x.toFixed(1) + '" y1="' + datos.yArriba +
      '" x2="' + x.toFixed(1) + '" y2="' + datos.yAbajo + '"/>' +
      datos.series.map((s) => {
        const y = datos.yArriba + (datos.yAbajo - datos.yArriba) * (1 - s.valores[i] / datos.tope)
        return '<circle class="gr__punto" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="' + s.color + '"/>'
      }).join('')

    const etiqueta = datos.etiquetaX === 'dia' ? fechaLarga(datos.etiquetas[i]) : mesCorto(datos.etiquetas[i]) + ' ' + datos.etiquetas[i].slice(0, 4)
    globo.innerHTML = '<p class="globo__titulo">' + escapar(etiqueta) + '</p>' +
      datos.series.map((s) => '<div class="globo__fila">' +
        '<span class="globo__nombre"><span class="leyenda__marca" style="background:' + s.color + '"></span>' +
        escapar(s.nombre) + '</span><span class="globo__cifra">' +
        escapar(s.nombre === 'Deals' ? dec(s.valores[i]) : num(s.valores[i])) + '</span></div>').join('')
    globo.hidden = false
    const ancho = globo.offsetWidth
    globo.style.left = Math.min(window.innerWidth - ancho - 12, Math.max(12, e.clientX - ancho / 2)) + 'px'
    globo.style.top = Math.max(12, e.clientY - globo.offsetHeight - 14) + 'px'
  })

  document.addEventListener('pointerleave', ocultar)
  window.addEventListener('scroll', ocultar, { passive: true })

  function ocultar () {
    globo.hidden = true
    document.querySelectorAll('.gr__activo').forEach((g) => { g.setAttribute('hidden', ''); g.innerHTML = '' })
  }
}

// ── Pintado general ────────────────────────────────────────

function pintar () {
  if (estado.vista === 'resumen') {
    pintarKpis()
    pintarProgreso()
    pintarSecciones()
    pintarRepartoIdioma()
    pintarRepartoDispositivo()
  }
  else if (estado.vista === 'paginas') pintarTabla()
  else pintarCambios()
}

// ── Arranque ───────────────────────────────────────────────

cargar().then((datos) => {
  Object.assign(D, datos)
  if (!D.paginas) {
    document.querySelector('main').innerHTML =
      '<p class="vacio">No se ha podido leer datos/paginas.json. Si has abierto el archivo con doble clic, ' +
      'sírvelo con <code>python tools/servidor.py</code> o usa el HTML de una sola pieza de salidas/.</p>'
    return
  }
  MET = indexar(D.metricas)
  if (!MET) {
    document.querySelector('main').innerHTML =
      '<p class="vacio">Falta datos/metricas.json. Genera los de ejemplo con ' +
      '<code>node radar-blogs/tools/generar-demo.mjs</code> o carga los reales siguiendo ACTUALIZAR.md.</p>'
    return
  }
  PAGINA_POR_ID = new Map(D.paginas.paginas.map((p) => [p.id, p]))
  indexarDeals()
  indexarDiariasGA4()
  indexarRankings()
  montarFiltros()
  montarPestanas()
  montarTabla()
  montarGlobo()
  pintarEstado()
  pintarMetodologia()
  pintar()
})
