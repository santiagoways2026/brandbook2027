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

## 1b. Search Console · automático

Alimenta el bloque «En Google» del desplegable de cada página. Mismo script que
GA4 en espíritu, mismas credenciales:

```powershell
python radar-blogs/scripts/gsc.py
```

Escribe `datos/rankings.json`. Tarda unos minutos: primero baja los totales de
todas las URLs en dos peticiones, y después pide las consultas una a una, pero
solo de las URLs que pasan de 50 impresiones en la ventana. Con
`--sin-consultas` se queda en los totales y acaba en segundos.

La ventana son 28 días acabando hace tres, porque Search Console va con ese
retraso. Se compara contra los 28 anteriores. Ambas cosas se cambian con
`--dias` o en el bloque `gsc` de `datos/config.json`.

**Por qué no se guarda todo.** Una URL de blog sale en más de cien consultas
distintas y en más de cien países; guardarlo entero serían cientos de miles de
filas. Por cada URL se queda con los totales, el reparto por tramo de posición y
siete consultas: las cuatro que más clics traen y tres que están a un paso.

**Países.** Un top 10 por página. Los seis de `PAISES_FIJOS` en el script
(España, Reino Unido, Estados Unidos, Alemania, Portugal e Italia) entran
siempre que tengan algún dato; los otros cuatro huecos van por impresiones. El
desglose de consultas solo para los seis con más volumen de esa página, y a
partir de 30 impresiones. Si quieres cambiar la lista fija o el tamaño del top,
están los dos arriba del todo del script.

**Dos cosas que hace el script y conviene no deshacer.** Deja fuera las URLs con
ancla, que Google reporta aparte y aquí son el 22 % de las impresiones con el
4 % de los clics. Y suma las variantes de una misma URL (barra final,
parámetros) en vez de quedarse con la última, que es lo que dejaba páginas con
cero clics y veinte mil impresiones.

**Semrush no se usa.** Da estimaciones de mercado, no datos propios, y la cuenta
está sin unidades de API: todos sus informes responden que la cuenta corporativa
no tiene unidades. Si algún día las hay, sirve para investigar un hueco o un
rival a mano, no para alimentar el panel.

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
`article:published_time` de la propia página, porque al republicar un post curado
se le pone fecha nueva, así que vuelve a leerse sola en cada pasada. Solo las
fechas de rediseño de las distributivas se escriben en `catalogo-base.json`,
porque un rediseño no cambia ninguna fecha.

### Corregir una fecha de curación a mano

Cuando la fecha de publicación no es la de la curación, se fija en
`fechasCuracion` y lo que se ponga ahí manda. Conviene dejar también una línea en
`notas` explicando por qué, que sale en la tarjeta de esa página.

```json
"fechasCuracion": { "apostol-santiago-el-mayor": "2026-05-26" },
"notas": { "apostol-santiago-el-mayor": "La pagina dice 16 de febrero, pero la curacion fue el 26 de mayo." }
```

Para que eso entre en el panel no hace falta volver a descargar las 259 páginas:

```powershell
node radar-blogs/tools/descubrir-urls.mjs --solo-correcciones
```

Relee `catalogo-base.json`, vuelca las fechas y las notas en el `paginas.json`
que ya existe y lista lo que ha fijado. Tarda un segundo. La pasada completa solo
hace falta cuando cambian las URLs o las listas de autoría.

> No busques el historial de revisiones de WordPress para deducir estas fechas:
> en este sitio está vacío. Comprobado contra la API con sesión de administrador,
> las entradas devuelven cero revisiones, así que la única pista automática es la
> fecha de publicación.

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
| Los ingresos se disparan | El export de Zoho trae meses repetidos, o se importó dos veces |
| La cabecera dice «Sin datos de deals» | `deals.json` no viene de Zoho: vuelve al paso 2 |
| El panel no carga abierto con doble clic | `fetch` no funciona en `file://`: usa `salidas/radar-blogs.html` o el servidor |
