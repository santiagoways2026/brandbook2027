// Mete el panel entero (HTML + CSS + JS + los cinco JSON de datos) en un solo
// archivo. Saca dos versiones:
//
//   salidas/radar-blogs.html            documento completo, se abre con doble clic
//   salidas/radar-blogs.artefacto.html  sin <html>/<head>/<body>, para publicar
//                                       como artefacto (el publicador pone esa
//                                       envoltura por su cuenta)
//
//   node radar-blogs/tools/empaquetar.mjs
//
// El panel ya sabe leer window.__RADAR__ cuando existe, asi que el archivo
// suelto funciona igual que la version servida. Hay que volver a lanzarlo cada
// vez que cambien los datos o el codigo.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const SALIDAS = join(RAIZ, '..', 'salidas')

const lee = (...p) => readFile(join(RAIZ, ...p), 'utf8')

const [html, css, js] = await Promise.all([lee('index.html'), lee('radar.css'), lee('radar.js')])

const nombres = ['paginas', 'metricas', 'metricas-diarias', 'deals', 'rankings', 'config']
const datos = {}
for (const n of nombres) datos[n] = JSON.parse(await lee('datos', n + '.json'))

// Una pagina no puede llevar la cadena de cierre de script dentro de un string:
// el navegador cerraria el bloque ahi mismo. U+2028 y U+2029 son saltos de
// linea para el parser de JavaScript, asi que tambien hay que escaparlos.
const SALTOS = new RegExp(String.fromCharCode(91, 0x2028, 0x2029, 93), 'g')
const CIERRE_SCRIPT = new RegExp(String.fromCharCode(60, 47) + 'script' + String.fromCharCode(62), 'gi')
const BARRA = String.fromCharCode(92)

const seguro = (txt) => txt
  .replace(CIERRE_SCRIPT, String.fromCharCode(60) + BARRA + String.fromCharCode(47) + 'script' + String.fromCharCode(62))
  .replace(SALTOS, (c) => BARRA + 'u' + c.charCodeAt(0).toString(16))

const bloqueDatos = '<script>window.__RADAR__ = ' + seguro(JSON.stringify(datos)) + ';</script>'
const bloqueJs = '<script type="module">\n' + js + '\n</script>'
const bloqueCss = '<style>\n' + css + '\n</style>'

// ── Version completa ───────────────────────────────────────────────────────

const completo = html
  .replace('<link rel="stylesheet" href="radar.css">', bloqueCss)
  .replace('<script type="module" src="radar.js"></script>', bloqueDatos + '\n' + bloqueJs)

if (completo.includes('href="radar.css"') || completo.includes('src="radar.js"')) {
  console.error('No se han podido sustituir las referencias a radar.css o radar.js.')
  process.exit(1)
}

// ── Version para artefacto ─────────────────────────────────────────────────
// Sin doctype, <html>, <head> ni <body>: el publicador de artefactos envuelve
// el archivo y pone el charset y el viewport. El <title> si se queda, porque de
// ahi sale el nombre del artefacto.

const trozo = (etiqueta) => {
  const m = new RegExp('<' + etiqueta + '[^>]*>([\\s\\S]*)</' + etiqueta + '>').exec(completo)
  if (!m) { console.error('No encuentro <' + etiqueta + '> en index.html.'); process.exit(1) }
  return m[1]
}

const cabeza = trozo('head')
  .replace(/<meta charset[^>]*>\s*/i, '')
  .replace(/<meta name="viewport"[^>]*>\s*/i, '')
  .trim()

const artefacto = cabeza.replace('</title>',
  '</title>\n<meta name="claude:viewport-fit-sides" content="cover">') +
  '\n\n' + trozo('body').trim() + '\n'

// ── Escritura ──────────────────────────────────────────────────────────────

await mkdir(SALIDAS, { recursive: true })
await writeFile(join(SALIDAS, 'radar-blogs.html'), completo)
await writeFile(join(SALIDAS, 'radar-blogs.artefacto.html'), artefacto)

const mb = (t) => (Buffer.byteLength(t) / 1048576).toFixed(2) + ' MB'
console.log('salidas/radar-blogs.html            ' + mb(completo))
console.log('salidas/radar-blogs.artefacto.html  ' + mb(artefacto))
console.log('Paginas: ' + datos.paginas.paginas.length +
  ' · filas mensuales: ' + datos.metricas.filas.length +
  ' · fuente: ' + datos.metricas.fuente)
