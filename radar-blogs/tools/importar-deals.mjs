// Convierte una exportación de deals de Zoho en datos/deals.json con
// atribución REAL: cada deal va a la página de su campo de URL, y el dinero
// solo cuenta si el stage dice que se ganó.
//
//   node radar-blogs/tools/importar-deals.mjs <archivo.csv>
//   node radar-blogs/tools/importar-deals.mjs <archivo.csv> --columnas
//
// Con --columnas no importa nada: solo imprime las cabeceras del CSV, que es lo
// que hace falta para rellenar el bloque "zoho" de datos/config.json.
//
// Sustituye al reparto proporcional de wayops-crudo.json. En cuanto este
// archivo escriba deals.json con fuente "zoho", el panel deja de estimar.

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { basename, dirname, join, resolve } from 'node:path'

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'datos')

const argumentos = process.argv.slice(2)
const soloColumnas = argumentos.includes('--columnas')
const ruta = argumentos.find((a) => !a.startsWith('--'))
if (!ruta) {
  console.error('Falta el CSV. Uso: node radar-blogs/tools/importar-deals.mjs <archivo.csv>')
  process.exit(1)
}

// ── Lectura del CSV ───────────────────────────────────────────────────────
// Un analizador propio y corto: comillas, comillas dobladas dentro del campo y
// saltos de línea dentro de un campo entrecomillado. Zoho exporta así.

function analiza (texto) {
  const filas = []
  let fila = []
  let campo = ''
  let entreComillas = false

  const limpio = texto.replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const separador = detectaSeparador(limpio)

  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]
    if (entreComillas) {
      if (c === '"') {
        if (limpio[i + 1] === '"') { campo += '"'; i++ } else entreComillas = false
      } else campo += c
    } else if (c === '"') entreComillas = true
    else if (c === separador) { fila.push(campo); campo = '' }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = '' }
    else campo += c
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila) }
  return filas.filter((f) => f.some((c) => c.trim() !== ''))
}

function detectaSeparador (texto) {
  const primera = texto.slice(0, texto.indexOf('\n') + 1 || undefined)
  const comas = (primera.match(/,/g) || []).length
  const puntos = (primera.match(/;/g) || []).length
  const tabs = (primera.match(/\t/g) || []).length
  if (tabs > comas && tabs > puntos) return '\t'
  return puntos > comas ? ';' : ','
}

// Dos entradas, misma lógica: un CSV exportado a mano, o un JSON con los deals
// tal como los devuelve el conector de Zoho por MCP (un array de objetos). Lo
// segundo evita la exportación manual cuando el conector está disponible.

const bruto = await readFile(resolve(ruta), 'utf8')
let cabeceras
let filas

if (ruta.toLowerCase().endsWith('.json')) {
  const doc = JSON.parse(bruto)
  const registros = Array.isArray(doc) ? doc : (doc.data || doc.deals || doc.records)
  if (!Array.isArray(registros) || !registros.length) {
    console.error('El JSON tiene que ser un array de deals, o un objeto con "data", "deals" o "records".')
    process.exit(1)
  }
  // La unión de claves: Zoho omite los campos vacíos en unos registros y no en otros.
  cabeceras = [...new Set(registros.flatMap((r) => Object.keys(r)))]
  filas = [cabeceras, ...registros.map((r) => cabeceras.map((c) => {
    const v = r[c]
    if (v === null || v === undefined) return ''
    return typeof v === 'object' ? (v.name ?? v.id ?? JSON.stringify(v)) : String(v)
  }))]
} else {
  filas = analiza(bruto)
  if (!filas.length) { console.error('El archivo está vacío.'); process.exit(1) }
  cabeceras = filas[0].map((c) => c.trim())
}

if (soloColumnas) {
  console.log('Campos encontrados (' + cabeceras.length + '):\n')
  cabeceras.forEach((c, i) => console.log('  ' + String(i).padStart(3) + '  ' + c))
  console.log('\nPon los nombres que toquen en el bloque "zoho" de datos/config.json.')
  process.exit(0)
}

// ── Configuración ─────────────────────────────────────────────────────────

const cfg = JSON.parse(await readFile(join(DATOS, 'config.json'), 'utf8'))
const z = cfg.zoho
if (!z || !z.columnas) {
  console.error('Falta el bloque "zoho" en datos/config.json.\n' +
    'Lanza primero: node radar-blogs/tools/importar-deals.mjs ' + ruta + ' --columnas')
  process.exit(1)
}

const indice = {}
for (const [papel, nombre] of Object.entries(z.columnas)) {
  if (!nombre) continue
  const i = cabeceras.findIndex((c) => c.toLowerCase() === String(nombre).toLowerCase())
  if (i < 0) {
    console.error('No encuentro la columna «' + nombre + '» (para ' + papel + ') en el CSV.')
    console.error('Columnas disponibles: ' + cabeceras.join(' · '))
    process.exit(1)
  }
  indice[papel] = i
}
for (const obligatoria of ['url', 'stage', 'importe', 'fecha']) {
  if (indice[obligatoria] === undefined) {
    console.error('Falta la columna "' + obligatoria + '" en config.json -> zoho.columnas.')
    process.exit(1)
  }
}

const ganados = new Set((z.stagesGanados || ['Won', 'Closed Won', 'Ganado'])
  .map((s) => s.toLowerCase()))

// ── Mapa de URL a página ──────────────────────────────────────────────────

const paginasDoc = JSON.parse(await readFile(join(DATOS, 'paginas.json'), 'utf8'))
const dominio = paginasDoc.dominio
const idiomas = paginasDoc.idiomas

const normaliza = (u) => {
  let s = String(u || '').trim()
  if (!s) return ''
  s = s.split('?')[0].split('#')[0]
  s = s.replace(/^https?:\/\/[^/]+/i, '')          // fuera el dominio, venga el que venga
  return s.replace(/\/+$/, '').toLowerCase() || '/'
}

const mapa = new Map()
paginasDoc.paginas.forEach((p, i) => {
  for (const [idioma, url] of Object.entries(p.urls)) {
    if (idiomas.includes(idioma)) {
      mapa.set(normaliza(url.replace(dominio, '')), [i, idiomas.indexOf(idioma)])
    }
  }
})

// ── Recorrido de los deals ────────────────────────────────────────────────

const importe = (v) => {
  const s = String(v || '').replace(/[^\d,.-]/g, '')
  if (!s) return 0
  // "1.234,56" (es) frente a "1,234.56" (en): manda el último separador.
  const ultimaComa = s.lastIndexOf(',')
  const ultimoPunto = s.lastIndexOf('.')
  const limpio = ultimaComa > ultimoPunto
    ? s.replace(/\./g, '').replace(',', '.')
    : s.replace(/,/g, '')
  const n = Number(limpio)
  return Number.isFinite(n) ? n : 0
}

// Se guarda el dia entero, no el mes: las fechas de curacion caen a mitad de
// mes y el panel tiene que poder sumar «desde el 14 de mayo».
const dia = (v) => {
  const s = String(v || '').trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return m[1] + '-' + m[2] + '-' + m[3]
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s)          // dd/mm/aaaa
  if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0')
  return null
}

// Antes de que existiera el campo de URL en el CRM no hay nada que atribuir, y
// contar esos meses como cero sería peor que no contarlos: parecería que los
// blogs no vendían. Se descartan y el panel dice desde cuándo mide.
const desdeMes = z.desdeMes || null

const celdas = new Map()
const dias = new Set()
const cuenta = {
  total: 0, sinUrl: 0, sinPagina: 0, sinFecha: 0, ganados: 0, atribuidos: 0,
  antesDeLaVentana: 0
}
const urlsHuerfanas = new Map()
const porMes = new Map()

for (const fila of filas.slice(1)) {
  cuenta.total++
  const url = normaliza(fila[indice.url])
  const fecha = dia(fila[indice.fecha])
  const clave = fecha ? fecha.slice(0, 7) : null
  const esGanado = ganados.has(String(fila[indice.stage] || '').trim().toLowerCase())
  if (esGanado) cuenta.ganados++

  if (!fecha) { cuenta.sinFecha++; continue }
  if (desdeMes && clave < desdeMes) { cuenta.antesDeLaVentana++; continue }

  // Cobertura mes a mes: si un mes baja de golpe, es que se dejó de rellenar
  // la URL, no que se dejara de vender.
  const cm = porMes.get(clave) || { deals: 0, conUrl: 0, ganados: 0, ganadosConUrl: 0 }
  cm.deals++
  if (url) cm.conUrl++
  if (esGanado) { cm.ganados++; if (url) cm.ganadosConUrl++ }
  porMes.set(clave, cm)

  if (!url) { cuenta.sinUrl++; continue }

  const destino = mapa.get(url)
  if (!destino) {
    cuenta.sinPagina++
    urlsHuerfanas.set(url, (urlsHuerfanas.get(url) || 0) + 1)
    continue
  }

  dias.add(fecha)
  const k = destino[0] + '|' + destino[1] + '|' + fecha
  const celda = celdas.get(k) || { deals: 0, ganados: 0, ingresos: 0 }
  celda.deals++
  if (esGanado) {
    celda.ganados++
    celda.ingresos += importe(fila[indice.importe])
  }
  celdas.set(k, celda)
  cuenta.atribuidos++
}

const diasOrdenados = [...dias].sort()
const iDia = Object.fromEntries(diasOrdenados.map((d, i) => [d, i]))
const mesesOrdenados = [...new Set(diasOrdenados.map((d) => d.slice(0, 7)))].sort()

const salida = {
  fuente: 'zoho',
  actualizado: new Date().toISOString().slice(0, 10),
  // Solo el nombre del archivo: la ruta completa lleva el usuario de Windows y
  // esto acaba en el repositorio.
  origen: basename(ruta),
  desdeMes: desdeMes || mesesOrdenados[0] || null,
  desdeFecha: (desdeMes ? desdeMes + '-01' : diasOrdenados[0]) || null,
  motivoVentana: z.motivoVentana || null,
  stagesGanados: z.stagesGanados || null,
  columnas: z.columnas,
  grano: 'diario',
  claves: ['deals', 'ganados', 'ingresos'],
  fechas: diasOrdenados,
  meses: mesesOrdenados,
  idiomas,
  paginas: paginasDoc.paginas.map((p) => p.id),
  cobertura: cuenta,
  porMes: Object.fromEntries([...porMes.entries()].sort()),
  filas: [...celdas.entries()].map(([k, v]) => {
    const [p, l, f] = k.split('|')
    return [Number(p), Number(l), iDia[f], v.deals, v.ganados, Math.round(v.ingresos)]
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
}

await writeFile(join(DATOS, 'deals.json'), JSON.stringify(salida) + '\n')

const ingresos = salida.filas.reduce((a, f) => a + f[5], 0)
console.log('deals.json escrito con atribución real.\n')
console.log('  deals en el archivo        ' + cuenta.total)
console.log('  ganados                    ' + cuenta.ganados)
if (desdeMes) console.log('  descartados por ser anteriores a ' + desdeMes + '  ' + cuenta.antesDeLaVentana)
console.log('  atribuidos a una página    ' + cuenta.atribuidos)
console.log('  sin URL                    ' + cuenta.sinUrl)
console.log('  sin fecha utilizable       ' + cuenta.sinFecha)
console.log('  con URL fuera del catálogo ' + cuenta.sinPagina)
console.log('\n  dias: ' + diasOrdenados.length + ' · meses: ' + mesesOrdenados.length +
  ' · filas: ' + salida.filas.length +
  ' · ingresos ganados atribuidos: ' + Math.round(ingresos).toLocaleString('es-ES') + ' EUR')

console.log('\n  Relleno de la URL mes a mes (si cae, es que se dejó de rellenar):')
console.log('    mes       deals  con URL   ganados  con URL')
for (const [m, c] of Object.entries(salida.porMes)) {
  console.log('    ' + m + String(c.deals).padStart(8) +
    (100 * c.conUrl / c.deals).toFixed(0).padStart(8) + '%' +
    String(c.ganados).padStart(10) +
    (c.ganados ? (100 * c.ganadosConUrl / c.ganados).toFixed(0).padStart(8) + '%' : '       —'))
}

if (urlsHuerfanas.size) {
  console.log('\nLas URLs más frecuentes que no están en el catálogo:')
  ;[...urlsHuerfanas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
    .forEach(([u, n]) => console.log('  ' + String(n).padStart(5) + '  ' + u))
  console.log('\nSi alguna debería seguirse, añádela en datos/catalogo-base.json y vuelve a ' +
    'lanzar descubrir-urls.mjs.')
}
