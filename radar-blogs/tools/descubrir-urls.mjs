// Construye datos/paginas.json: el catalogo de paginas con su seccion y sus
// traducciones. Lee los sitemaps del dominio, clasifica cada URL en espanol y
// despues pide cada pagina para sacar del selector de idioma de WPML la URL
// equivalente en los otros cuatro idiomas.
//
//   node radar-blogs/tools/descubrir-urls.mjs
//   node radar-blogs/tools/descubrir-urls.mjs --sin-resto   (salta los 150+ blogs del resto)
//
// No se ejecuta solo: hay que lanzarlo cuando se publican paginas nuevas o
// cuando cambia la lista de autoria en datos/catalogo-base.json.

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const AQUI = dirname(fileURLToPath(import.meta.url))
const DATOS = join(AQUI, '..', 'datos')
const CONCURRENCIA = 6
const SIN_RESTO = process.argv.includes('--sin-resto')

const base = JSON.parse(await readFile(join(DATOS, 'catalogo-base.json'), 'utf8'))
const { dominio, idiomas } = base

// Normalizadores. Van aqui arriba porque aplicaCorrecciones los usa y el modo
// --solo-correcciones se ejecuta antes de llegar al resto del archivo.
const limpia = (u) => u.replace(/\/+$/, '') + '/'
const sinDominio = (u) => limpia(u).slice(dominio.length)
const idDe = (u) => sinDominio(u).replace(/^\/es\//, '').replace(/\/$/, '') || 'home'

// Aplica las fechas de curacion y las notas escritas a mano sobre una lista de
// paginas ya construida. Se usa en la pasada completa y, con
// --solo-correcciones, sobre el paginas.json que ya existe.
function aplicaCorrecciones (paginas) {
  const fijadas = base.fechasCuracion || {}
  const notas = base.notas || {}
  const trabajadas = new Set((base.trabajadas || []).map(limpia).map(idDe))
  let fechas = 0
  let conNota = 0
  let marcadas = 0
  for (const p of paginas) {
    const fijada = fijadas[p.id]
    if (fijada && /^\d{4}-\d{2}-\d{2}$/.test(fijada)) { p.curacion = fijada; fechas++ } else delete p.curacion
    if (notas[p.id]) { p.nota = notas[p.id]; conNota++ } else delete p.nota
    // Trabajada sin fecha: cuenta para el progreso, pero no da pie a una
    // comparativa de antes y después porque no se sabe desde cuándo medir.
    if (trabajadas.has(p.id)) { p.trabajada = true; marcadas++ } else delete p.trabajada
  }
  return { fechas, conNota, marcadas }
}

// --solo-correcciones: releer catalogo-base.json y volcar sus fechas y notas en
// el paginas.json que ya hay, sin pedir las 259 paginas otra vez. Para cuando
// lo unico que cambia es una fecha puesta a mano.
if (process.argv.includes('--solo-correcciones')) {
  const ruta = join(DATOS, 'paginas.json')
  const doc = JSON.parse(await readFile(ruta, 'utf8'))
  const { fechas, conNota } = aplicaCorrecciones(doc.paginas)
  await writeFile(ruta, JSON.stringify(doc, null, 1) + '\n')
  console.log('Correcciones aplicadas sobre ' + doc.paginas.length + ' paginas.')
  console.log('  fechas de curacion fijadas a mano: ' + fechas)
  console.log('  paginas con nota                 : ' + conNota)
  for (const [id, f] of Object.entries(base.fechasCuracion || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) continue
    const p = doc.paginas.find((x) => x.id === id)
    console.log('  ' + id + ': ' + f + (p ? ' (la pagina dice ' + p.publicado + ')' : '  !! no esta en el catalogo'))
  }
  process.exit(0)
}


async function texto (url) {
  for (let intento = 0; intento < 3; intento++) {
    try {
      const r = await fetch(url, {
        redirect: 'follow',
        headers: { 'user-agent': 'radar-blogs/1.0 (catalogo interno)' }
      })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return await r.text()
    } catch (e) {
      if (intento === 2) { console.warn('  ! fallo ' + url + ': ' + e.message); return '' }
      await new Promise((r) => setTimeout(r, 600 * (intento + 1)))
    }
  }
  return ''
}

async function sitemap (nombre) {
  const xml = await texto(dominio + '/' + nombre + '.xml')
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => limpia(m[1].trim()))
}

// --- 1. Inventario de URLs en espanol -------------------------------------

console.log('Leyendo sitemaps...')
const posts = [...(await sitemap('post-sitemap')), ...(await sitemap('post-sitemap2'))]
const paginasWp = await sitemap('page-sitemap')
const news = await sitemap('news-sitemap')

const esDe = (lista) => lista.filter((u) => u.startsWith(dominio + '/es/'))
const postsEs = esDe(posts)
const paginasEs = esDe(paginasWp)
const newsEs = esDe(news)

// --- 2. Clasificacion ------------------------------------------------------

const excluidas = new Set(base.excluir.map(limpia))
const distributivas = new Map(base.distributivas.map((d) => [limpia(d.url), d]))
const autoria = new Map()
for (const [seccion, urls] of Object.entries(base.autoria)) {
  for (const u of urls) autoria.set(limpia(u), seccion)
}

// Comerciales declaradas a mano: las que no cuelgan de un hub de camino y por
// la ruta pasarian por otra cosa. Camino Ingles, Finisterre y bicicleta venden
// directamente, no reparten trafico hacia otras.
const comercialesFijas = new Set((base.comerciales || []).map(limpia))

// Fichas de etapa: /es/etapa-sarria-portomarin/ y parientes. Son páginas, no
// posts, así que no se confunden con los blogs de Samuel que empiezan igual.
const esEtapa = (u) => /^\/es\/etapas?[-/]/.test(sinDominio(u))

const esComercial = (u) => {
  if (comercialesFijas.has(u)) return true
  const ruta = sinDominio(u)
  return (ruta.startsWith('/es/camino-de-santiago/') || ruta.startsWith('/es/camino-primitivo/')) &&
    !distributivas.has(u)
}

const catalogo = new Map()
const anade = (url, seccion, extra = {}) => {
  const u = limpia(url)
  if (excluidas.has(u) || catalogo.has(u)) return
  catalogo.set(u, { id: idDe(u), seccion, urls: { es: u }, ...extra })
}

for (const [url, d] of distributivas) anade(url, 'distributivas', { titulo: d.titulo, rediseno: d.rediseno })
for (const u of newsEs) anade(u, 'news')
for (const u of paginasEs) if (esComercial(u)) anade(u, 'comerciales')
for (const [url, seccion] of autoria) anade(url, seccion)
// Las etapas van despues de autoria: hay posts del blog que se llaman
// «etapas-camino-...» y son de Samuel, no fichas de etapa.
for (const u of paginasEs) if (esEtapa(u)) anade(u, 'etapas')
for (const u of postsEs) if (!catalogo.has(u) && !SIN_RESTO) anade(u, 'blogs-resto')

// Las de autoria que viven en page-sitemap y no en post-sitemap (ej. /es/opiniones/)
// ya han entrado arriba. Avisamos de las que no existen en ningun sitemap.
const todas = new Set([...postsEs, ...paginasEs, ...newsEs])
for (const url of autoria.keys()) {
  if (!todas.has(url)) console.warn('  ! en la lista de autoria pero no en el sitemap: ' + url)
}

console.log('Clasificadas ' + catalogo.size + ' paginas en espanol:')
const porSeccion = {}
for (const p of catalogo.values()) porSeccion[p.seccion] = (porSeccion[p.seccion] || 0) + 1
for (const s of base.secciones) console.log('  ' + String(porSeccion[s.id] || 0).padStart(4) + '  ' + s.nombre)

// --- 3. Traducciones y titulo ---------------------------------------------

const mapaIdioma = { 'es-es': 'es', 'en-us': 'en', 'en-gb': 'en', 'de-de': 'de', 'it-it': 'it', 'pt-pt': 'pt', 'pt-br': 'pt' }

function traducciones (html) {
  const salida = {}
  for (const m of html.matchAll(/<a\b([^>]*\bclass="[^"]*wpml-ls-link[^"]*"[^>]*)>/gi)) {
    const attrs = m[1]
    const href = /href="([^"]+)"/.exec(attrs)
    const lang = /hreflang="([^"]+)"/i.exec(attrs)
    if (!href || !lang) continue
    const codigo = mapaIdioma[lang[1].toLowerCase()]
    if (codigo) salida[codigo] = limpia(href[1])
  }
  return salida
}

// Fecha de publicacion y de ultima actualizacion. Para los posts curados la que
// importa es la segunda: es el dia desde el que tiene sentido medir.
function fechas (html) {
  const saca = (prop) => {
    const m = new RegExp('property="article:' + prop + '_time" content="([^"]+)"').exec(html) ||
      new RegExp('"date' + (prop === 'published' ? 'Published' : 'Modified') + '":"([^"]+)"').exec(html)
    return m ? m[1].slice(0, 10) : null
  }
  return { publicado: saca('published'), actualizado: saca('modified') }
}

function titulo (html) {
  const og = /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(html)
  const t = og || /<title[^>]*>([^<]+)<\/title>/i.exec(html)
  if (!t) return null
  return t[1]
    .replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .split(/\s[|·-]\s/)[0].trim().slice(0, 90)
}

const pendientes = [...catalogo.values()]
console.log('\nPidiendo ' + pendientes.length + ' paginas para sacar titulo y traducciones...')
let hechas = 0
await Promise.all(Array.from({ length: CONCURRENCIA }, async () => {
  while (pendientes.length) {
    const p = pendientes.pop()
    const html = await texto(p.urls.es)
    if (html) {
      Object.assign(p.urls, traducciones(html))
      const t = titulo(html)
      if (t && !p.titulo) p.titulo = t
      const f = fechas(html)
      if (f.publicado) p.publicado = f.publicado
      if (f.actualizado) p.actualizado = f.actualizado
    }
    if (!p.titulo) p.titulo = p.id.replace(/-/g, ' ')
    if (++hechas % 25 === 0) console.log('  ' + hechas + '/' + catalogo.size)
  }
}))

// --- 4. Correcciones a mano ------------------------------------------------
// La fecha de curacion sale sola de article:published_time, porque al
// republicar un post curado se le pone fecha nueva. Aqui solo entran las
// excepciones y las notas que escribe una persona en catalogo-base.json.

const { fechas: conFechaFijada } = aplicaCorrecciones([...catalogo.values()])
if (conFechaFijada) console.log('\nFechas de curacion fijadas a mano: ' + conFechaFijada)

// --- 5. Salida -------------------------------------------------------------

const orden = base.secciones.map((s) => s.id)
const paginas = [...catalogo.values()].sort((a, b) =>
  orden.indexOf(a.seccion) - orden.indexOf(b.seccion) || a.id.localeCompare(b.id))

const cobertura = {}
for (const l of idiomas) cobertura[l] = paginas.filter((p) => p.urls[l]).length

const salida = {
  generado: new Date().toISOString().slice(0, 10),
  dominio,
  idiomas,
  nombresIdioma: base.nombresIdioma,
  secciones: base.secciones,
  cobertura,
  paginas
}

await writeFile(join(DATOS, 'paginas.json'), JSON.stringify(salida, null, 1) + '\n')
console.log('\nEscrito datos/paginas.json con ' + paginas.length + ' paginas.')
console.log('Cobertura por idioma: ' + idiomas.map((l) => l + ' ' + cobertura[l]).join(', '))
