# Cómo actualizar el radar

Nada se actualiza solo. El panel lee cuatro archivos de `datos/` y los cuatro se
regeneran a mano, cuando interesa. Lo normal es hacerlo una vez al mes.

La forma corta: abre Claude Code en este repositorio y pégale esto.

```
Actualiza el radar de blogs con los datos de este mes.
Sigue radar-blogs/ACTUALIZAR.md de principio a fin.
```

Lo que sigue es lo que hará, por si lo quieres lanzar tú o comprobar que lo hizo
bien.

---

## 1. Google Analytics · automático

Un script, credenciales ya puestas. Baja usuarios, sesiones, duración,
dispositivo y conversiones de las 259 páginas del catálogo, en sus cinco idiomas.

```powershell
python radar-blogs/scripts/ga4.py todo --dias 120
```

En este portátil `python` no resuelve: hay que usar la ruta completa del
intérprete real (`%LOCALAPPDATA%\Microsoft\WindowsApps\PythonSoftwareFoundation.PythonManager_3847v3x7pw1km\python.exe`).

Escribe `datos/metricas.json` y `datos/metricas-diarias.json`. Tarda un par de
minutos. Al terminar imprime qué parte del sitio recoge el catálogo: si ese
porcentaje de leads baja de golpe, es que hay páginas nuevas que entran fuerte y
toca volver al paso 3.

**Credenciales.** OAuth en `~/.config/claude-seo/`, las mismas de la skill
`seo-google` y de `magical-seo/scripts/gsc.py`. Si caducan:
`python ~/.claude/skills/seo/scripts/google_auth.py --auth`.

**Propiedad y evento** están en `datos/config.json`. La propiedad es
`properties/309135189` y el evento de conversión, `generate_lead`.

> No uses la métrica `keyEvents` de GA4 para medir conversión en esta propiedad.
> Está marcada sobre `session_start`, `blog_pageview` y
> `audience_engaged_Paid_Search_3days`, que no son conversiones de nada: daría
> casi dos millones de «conversiones» al año. Para ver qué eventos hay:
> `python radar-blogs/scripts/ga4.py eventos`.

## 2. Deals · Zoho, con atribución real

Los deals de Zoho llevan el campo de URL y el de stage, así que cada venta se
cuelga de la página que la trajo y el dinero solo cuenta cuando está ganada. Sin
repartos ni estimaciones.

Exporta de Zoho los deals del periodo con, al menos, estas cuatro columnas:
nombre del campo de URL, stage, importe y fecha de cierre. Después:

```powershell
node radar-blogs/tools/importar-deals.mjs ruta\al\export.csv --columnas
```

Eso solo imprime las cabeceras del CSV. Copia los nombres exactos al bloque
`zoho` de `datos/config.json`:

Lo que hay puesto hoy, que es lo que encaja con el export actual:

```json
"zoho": {
  "columnas": { "url": "URL", "stage": "Stage", "importe": "Amount", "fecha": "Created Time" },
  "stagesGanados": ["Won"],
  "desdeMes": "2026-04"
}
```

Tres decisiones ahí dentro, por si hay que cambiarlas:

- **`fecha` es `Created Time`, no `Closing Date`.** El deal se apunta en el mes en
  que entró, que es cuando la página hizo su trabajo. Con la fecha de cierre, una
  venta de octubre aparecería en marzo del año siguiente y no cuadraría con
  ningún tráfico.
- **`stagesGanados` es `Won`.** Los demás stages del CRM son Lost, Sent, Cold,
  Toma de contacto, Stand by, Pending, Hot y Seguimiento.
- **`desdeMes` es abril de 2026**, que es cuando se añadió el campo URL. Los meses
  anteriores no se cuentan.

Y ya con el mapeo puesto:

```powershell
node radar-blogs/tools/importar-deals.mjs ruta\al\export.csv
```

Escribe `datos/deals.json` con fuente `zoho` y el panel deja de estimar: la
cabecera pasa a decir «Deals reales de Zoho».

El importador aguanta punto y coma, coma o tabulador; importes en formato
español o inglés; fechas `aaaa-mm-dd` o `dd/mm/aaaa`; y quita el dominio y los
parámetros de las URLs, así que un `?utm_source=...` no estorba. Al terminar
dice cuántos deals no ha podido colgar de ninguna página y cuáles son las URLs
huérfanas más repetidas: si alguna debería seguirse, se añade al catálogo
(paso 3).

## 2b. Way Ops · solo mientras no haya Zoho

Esto es el plan B, y produce estimaciones. Mientras `deals.json` tenga fuente
`wayops`, el panel avisa con un sello naranja.

Pídeselo a Claude así:

```
Actualiza radar-blogs/datos/wayops-crudo.json con Way Ops:

1. Para cada mes del año en curso, search_trips con count 1 y filtros
   created_date entre el 1 y el último día del mes, y trip_name contiene "SW".
   Apunta el all_count: ese es el número de deals del mes.
   El filtro "SW" deja fuera Orbis Ways, que no se sigue aquí.

2. Para el año entero, el mismo filtro más business_trip_price less_than
   1000, 2000, 3000, 5000, 10000, 15000 y 25000. Apunta los siete all_count
   en tramosPrecio.acumulados, y el total del año en tramosPrecio.total.

3. Actualiza el campo actualizado con la fecha de hoy.

Después lanza: node radar-blogs/tools/deals.mjs
```

`deals.mjs` calcula el ticket medio a partir de los tramos y escribe
`datos/deals.json`.

**Por qué por tramos y no sumando precios.** Sumar los 7.810 precios uno a uno
serían cientos de llamadas. Siete llamadas de conteo dan el ticket medio con un
error de unas pocas decenas de euros, que para repartir atribución sobra.

**Lo que Way Ops no da:** el idioma del viaje. Por eso no hay corte de deals por
idioma y el panel reparte los del mes según el peso de cada idioma en los leads
de GA4.

## 3. El catálogo de páginas · solo cuando cambia

Si se publican blogs nuevos, cambia quién ha curado qué, o se rediseña otra
distributiva:

1. Edita `datos/catalogo-base.json`: las listas de `autoria` y las fechas de
   `rediseno`.
2. Lanza `node radar-blogs/tools/descubrir-urls.mjs`.

Lee los sitemaps, clasifica cada URL en español y pide cada página para sacar su
título, sus cuatro traducciones y sus fechas de publicación y de última
modificación. Son unas 260 peticiones y tarda un minuto largo. Reescribe
`datos/paginas.json`.

**Las fechas no hay que meterlas a mano.** La de curación de cada post sale del
`article:modified_time` de la propia página, así que vuelve a leerse sola en cada
pasada. Solo las fechas de rediseño de las distributivas se escriben en
`catalogo-base.json`, porque un rediseño no cambia la fecha de modificación.

Después hay que volver al paso 1, porque `metricas.json` guarda las páginas por
posición: si cambia el catálogo, los datos viejos apuntan a otra página.

## 4. Volver a empaquetar y publicar

```powershell
node radar-blogs/tools/empaquetar.mjs
```

Deja `salidas/radar-blogs.html`: el panel entero en un archivo, sin servidor.
Es lo que se comparte con el equipo. Si además hay un artefacto publicado, se
vuelve a subir ese mismo archivo para que la URL de siempre muestre los datos
nuevos.

---

## Comprobar que ha salido bien

```powershell
python tools/servidor.py
```

y abrir http://localhost:8899/radar-blogs/ . Mirar que:

- La cabecera dice «GA4», no «Datos de ejemplo».
- La fecha de actualización es la de hoy.
- El último mes tiene datos en los gráficos de las seis secciones.
- En **Rediseños**, las páginas con más de una semana desde el cambio ya
  comparan antes y después.

## Qué pasa si algo falla

| Síntoma | Causa probable |
|---|---|
| «Sin credenciales» | El token de OAuth ha caducado: `google_auth.py --auth` |
| El panel dice «Datos de ejemplo» | `metricas.json` sigue siendo el de `generar-demo.mjs` |
| Una página sale a cero | Cambió su slug: hay que rehacer el paso 3 |
| Los ingresos se disparan | `wayops-crudo.json` tiene un mes contado dos veces |
| El panel no carga abierto con doble clic | `fetch` no funciona en `file://`: usa `salidas/radar-blogs.html` o el servidor |
