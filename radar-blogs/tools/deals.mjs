// Convierte datos/wayops-crudo.json (lo que se lee de Way Ops por MCP) en
// datos/deals.json, que es lo que consume el panel.
//
//   node radar-blogs/tools/deals.mjs
//
// El ticket medio sale de los tramos de precio: cada tramo aporta su punto
// medio por el número de viajes que caen dentro. Es una estimación, y por eso
// deals.json lo marca como tal.

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const DATOS = join(dirname(fileURLToPath(import.meta.url)), '..', 'datos')
const crudo = JSON.parse(await readFile(join(DATOS, 'wayops-crudo.json'), 'utf8'))

// ── Ticket medio a partir de los tramos ───────────────────────────────────

function ticketMedio (tramos) {
  const { acumulados, total, colaSuperior } = tramos
  let anterior = { menorQue: 0, viajes: 0 }
  let suma = 0
  let contados = 0

  for (const t of acumulados) {
    const viajes = t.viajes - anterior.viajes
    const medio = (anterior.menorQue + t.menorQue) / 2
    suma += viajes * medio
    contados += viajes
    anterior = t
  }
  // La cola: los que quedan por encima del último corte.
  const cola = total - contados
  if (cola > 0) suma += cola * ((anterior.menorQue + colaSuperior) / 2)

  return { ticket: suma / total, facturacionPeriodo: suma }
}

const { ticket, facturacionPeriodo } = ticketMedio(crudo.tramosPrecio)

// ── Meses ─────────────────────────────────────────────────────────────────

const meses = {}
for (const [mes, deals] of Object.entries(crudo.deals)) {
  meses[mes] = {
    deals,
    ingresos: Math.round(deals * ticket),
    ticketMedio: Math.round(ticket)
  }
}

const totalDeals = Object.values(crudo.deals).reduce((a, b) => a + b, 0)

const salida = {
  fuente: 'wayops',
  actualizado: crudo.actualizado,
  marca: crudo.marca,
  ticketMedio: Math.round(ticket),
  ticketOrigen: 'estimado a partir de los tramos de precio del año',
  totalDeals,
  nota: crudo.nota,
  sinIdioma: crudo.sinIdioma,
  meses
}

await writeFile(join(DATOS, 'deals.json'), JSON.stringify(salida, null, 1) + '\n')

console.log('Ticket medio estimado: ' + Math.round(ticket).toLocaleString('es-ES') + ' EUR')
console.log('Deals ' + Object.keys(meses).length + ' meses: ' + totalDeals.toLocaleString('es-ES'))
console.log('Facturacion del periodo: ' + Math.round(facturacionPeriodo).toLocaleString('es-ES') + ' EUR')
console.log('Escrito datos/deals.json')
