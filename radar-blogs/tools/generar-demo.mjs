// Genera datos de EJEMPLO para que el panel se pueda ver y repartir antes de
// tener la primera descarga de GA4. No son datos reales y el panel lo avisa
// con un sello naranja mientras fuente sea "demo".
//
//   node radar-blogs/tools/generar-demo.mjs
//
// En cuanto entren los datos de verdad (ACTUALIZAR.md), este archivo deja de
// usarse: importar-ga4.mjs sobrescribe metricas.json con fuente "ga4".

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'datos')
const paginasDoc = JSON.parse(await readFile(join(DATOS, 'paginas.json'), 'utf8'))

const MESES = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
const IDIOMAS = paginasDoc.idiomas
const HOY = '2026-11-30'

// Azar reproducible: el mismo id de pagina da siempre el mismo trafico.
function semilla (txt) {
  let h = 2166136261
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619) }
  return () => {
    h += 0x6D2B79F5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// El Camino tiene temporada: primavera y verano arriba, noviembre abajo.
const ESTACION = [0.55, 0.70, 0.95, 1.20, 1.35, 1.30, 1.15, 1.10, 1.25, 1.00, 0.72]
const PESO_IDIOMA = { es: 0.46, en: 0.19, de: 0.15, it: 0.12, pt: 0.08 }

const PERFIL = {
  distributivas: { base: 9000, conv: 0.019, dur: 118 },
  comerciales: { base: 2600, conv: 0.034, dur: 142 },
  'blogs-justine': { base: 1900, conv: 0.006, dur: 196 },
  'blogs-samuel': { base: 2400, conv: 0.007, dur: 188 },
  'blogs-resto': { base: 420, conv: 0.003, dur: 131 },
  news: { base: 240, conv: 0.002, dur: 88 }
}

const paginas = paginasDoc.paginas
const idPaginas = paginas.map((p) => p.id)
const filas = []

for (let iPag = 0; iPag < paginas.length; iPag++) {
  const p = paginas[iPag]
  const perfil = PERFIL[p.seccion] || PERFIL['blogs-resto']
  const azar = semilla(p.id)

  // Cada pagina tiene su tamano: unas pocas se llevan la mayor parte.
  const magnitud = Math.pow(azar(), 2.1) * 3.4 + 0.12
  const tendencia = 0.82 + azar() * 0.55          // crece o se apaga a lo largo del ano
  const convPagina = perfil.conv * (0.55 + azar() * 1.1)

  for (let iIdioma = 0; iIdioma < IDIOMAS.length; iIdioma++) {
    const idioma = IDIOMAS[iIdioma]
    const pesoIdioma = PESO_IDIOMA[idioma] * (0.6 + azar() * 0.9)

    for (let iMes = 0; iMes < MESES.length; iMes++) {
      const progreso = iMes / (MESES.length - 1)
      const impulso = 1 + (tendencia - 1) * progreso
      let usuarios = perfil.base * magnitud * pesoIdioma * ESTACION[iMes] * impulso * (0.85 + azar() * 0.3)

      // El rediseno de las distributivas levanta el trafico y, sobre todo, la conversion.
      let empujeConv = 1
      if (p.rediseno && MESES[iMes] >= p.rediseno.slice(0, 7)) {
        const mesesDesde = iMes - MESES.indexOf(p.rediseno.slice(0, 7))
        usuarios *= 1 + Math.min(0.14, 0.05 + mesesDesde * 0.045)
        empujeConv = 1 + Math.min(0.42, 0.16 + mesesDesde * 0.13)
      }

      usuarios = Math.round(usuarios)
      if (usuarios < 3) continue

      const sesiones = Math.round(usuarios * (1.12 + azar() * 0.22))
      const dur = Math.round(perfil.dur * (0.78 + azar() * 0.45))
      const conversiones = Math.round(sesiones * convPagina * empujeConv * (0.6 + azar() * 0.9))

      // Reparto de dispositivo: el movil manda, mas aun en blog que en comercial.
      const sesgoMovil = p.seccion.startsWith('blogs') || p.seccion === 'news' ? 0.70 : 0.60
      const movil = Math.round(sesiones * (sesgoMovil + azar() * 0.08))
      const tablet = Math.round(sesiones * (0.025 + azar() * 0.025))
      const escritorio = Math.max(0, sesiones - movil - tablet)

      filas.push([iPag, iIdioma, iMes, usuarios, sesiones, dur, conversiones, movil, escritorio, tablet])
    }
  }
}

const metricas = {
  fuente: 'demo',
  actualizado: HOY,
  propiedad: '(sin conectar)',
  grano: 'mensual',
  aviso: 'Datos inventados para poder ver el panel. Se sustituyen con tools/importar-ga4.mjs.',
  claves: ['usuarios', 'sesiones', 'duracion', 'conversiones', 'movil', 'escritorio', 'tablet'],
  meses: MESES,
  idiomas: IDIOMAS,
  paginas: idPaginas,
  filas
}

// ── Datos diarios: solo las paginas con rediseno ──────────────────────────
// Con datos de mes no se puede ver un cambio del dia 22, asi que las paginas
// rediseñadas llevan ademas los ultimos 120 dias al dia.

const DIAS = 120
const fechas = []
const fin = new Date(HOY + 'T12:00:00')
for (let i = DIAS - 1; i >= 0; i--) {
  const d = new Date(fin)
  d.setDate(d.getDate() - i)
  fechas.push(d.toISOString().slice(0, 10))
}

const conRediseno = paginas.filter((p) => p.rediseno)
const filasDia = []

conRediseno.forEach((p, iPag) => {
  const azar = semilla(p.id + '-dia')
  const perfil = PERFIL[p.seccion]
  const magnitud = Math.pow(semilla(p.id)(), 2.1) * 3.4 + 0.12

  IDIOMAS.forEach((idioma, iIdioma) => {
    const pesoIdioma = PESO_IDIOMA[idioma] * (0.6 + azar() * 0.9)
    fechas.forEach((fecha, iFecha) => {
      const dia = new Date(fecha + 'T12:00:00').getDay()
      const finDeSemana = dia === 0 || dia === 6 ? 0.78 : 1.06
      const mes = Number(fecha.slice(5, 7)) - 1
      const estacion = ESTACION[Math.min(mes, ESTACION.length - 1)]

      let usuarios = (perfil.base * magnitud * pesoIdioma * estacion / 30) * finDeSemana * (0.8 + azar() * 0.4)
      let empujeConv = 1
      if (fecha >= p.rediseno) {
        const dias = (new Date(fecha) - new Date(p.rediseno)) / 86400000
        usuarios *= 1 + Math.min(0.16, 0.04 + dias * 0.004)
        empujeConv = 1 + Math.min(0.45, 0.15 + dias * 0.012)
      }

      usuarios = Math.round(usuarios)
      if (usuarios < 1) return
      const sesiones = Math.round(usuarios * (1.12 + azar() * 0.2))
      const conversiones = Math.round(sesiones * perfil.conv * empujeConv * (0.5 + azar() * 1.1) * 10) / 10

      filasDia.push([iPag, iIdioma, iFecha, usuarios, sesiones, conversiones])
    })
  })
})

const diarias = {
  fuente: 'demo',
  actualizado: HOY,
  grano: 'diario',
  claves: ['usuarios', 'sesiones', 'conversiones'],
  fechas,
  idiomas: IDIOMAS,
  paginas: conRediseno.map((p) => p.id),
  filas: filasDia
}

// ── Deals de Way Ops ──────────────────────────────────────────────────────
// Estructura real; cifras de ejemplo hasta la primera consulta a Way Ops.

const mesesDeals = {}
for (let i = 0; i < MESES.length; i++) {
  const azar = semilla('deals-' + MESES[i])
  const dealsMes = Math.round(620 * ESTACION[i] * (0.9 + azar() * 0.2))
  const ticket = Math.round(1180 + azar() * 420)
  const idiomas = {}
  let repartidos = 0
  IDIOMAS.forEach((l, j) => {
    const cuota = j === IDIOMAS.length - 1 ? dealsMes - repartidos : Math.round(dealsMes * PESO_IDIOMA[l])
    repartidos += cuota
    const ticketIdioma = Math.round(ticket * (l === 'es' ? 0.92 : l === 'en' ? 1.18 : 1.05))
    idiomas[l] = { deals: cuota, ingresos: cuota * ticketIdioma }
  })
  const ingresos = IDIOMAS.reduce((a, l) => a + idiomas[l].ingresos, 0)
  mesesDeals[MESES[i]] = { deals: dealsMes, ingresos, ticketMedio: Math.round(ingresos / dealsMes), idiomas }
}

const deals = {
  fuente: 'demo',
  actualizado: HOY,
  nota: 'Cifras de ejemplo con la estructura real de Way Ops. Se sustituyen siguiendo ACTUALIZAR.md.',
  meses: mesesDeals
}

const config = {
  titulo: 'Radar de blogs',
  anio: 2026,
  propiedadGA4: '',
  eventoClave: '',
  modeloIngresos: 'prorrateo-wayops',
  notaModelo: 'Los deals reales de Way Ops se reparten entre las paginas en proporcion a las conversiones de GA4.'
}

await writeFile(join(DATOS, 'metricas.json'), JSON.stringify(metricas) + '\n')
await writeFile(join(DATOS, 'metricas-diarias.json'), JSON.stringify(diarias) + '\n')
await writeFile(join(DATOS, 'deals.json'), JSON.stringify(deals, null, 1) + '\n')
await writeFile(join(DATOS, 'config.json'), JSON.stringify(config, null, 1) + '\n')

console.log('metricas.json        ' + metricas.filas.length + ' filas mensuales')
console.log('metricas-diarias.json ' + diarias.filas.length + ' filas diarias (' + conRediseno.length + ' paginas rediseñadas)')
console.log('deals.json            ' + Object.keys(mesesDeals).length + ' meses')
console.log('config.json           escrito')
