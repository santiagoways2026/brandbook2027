# Radar de blogs

Seguimiento de qué rinde cada página de santiagoways.com: tráfico de Google
Analytics y deals ganados de Zoho, cruzados para saber
cuánto dinero hay detrás de cada blog.

387 páginas, siete secciones, cinco idiomas, mes a mes.

```powershell
python tools/servidor.py
```

y abrir http://localhost:8899/radar-blogs/ . Para compartirlo sin servidor está
[`salidas/radar-blogs.html`](../salidas/radar-blogs.html): el panel entero en un
archivo.

## Las seis secciones

| Sección | Qué es | Páginas |
|---|---|---:|
| Blogs de Justine | Posts curados o creados por la nueva copywriter | 6 |
| Blogs de Samuel | Posts curados o creados por Samuel | 42 |
| Resto de blogs | El resto del blog, aparte | 156 |
| News | La sección de actualidad | 13 |
| Páginas comerciales | Fichas de itinerario: lo que se vende | 33 |
| Páginas distributivas | Home y hubs de camino | 7 |
| Etapas | Las fichas de cada etapa del camino | 130 |

El Camino Lebaniego y la Vía Francigena no están: no se venden, así que su tráfico no dice nada que seguir aquí. El Camino Inglés, el de Finisterre y el de bicicleta cuentan como comerciales y no como distributivas, porque tienen su propio formulario y cierran ventas: de las doce distributivas originales, eran las únicas tres que lo hacían.

Cinco distributivas se rediseñaron entre octubre y noviembre de 2026. Esas llevan
además datos **diarios**, porque con datos mensuales no se vería un cambio del
día 22. La pestaña **Rediseños** compara dos ventanas del mismo largo a cada lado
de la fecha.

## Las tres pestañas

**Resumen** · los totales del filtro activo y, debajo, **cuánto se ha tocado**:
por grupo, las páginas curadas, creadas o rediseñadas sobre el total. Salen
blogs, comerciales, distributivas y etapas; News no, porque es una sección nueva
y no hay nada que curar ahí.

Una página cuenta como trabajada si tiene fecha de curación o rediseño, o si
está marcada en `trabajadas` dentro de `catalogo-base.json`. Esa lista es para
las que se trabajaron sin dejar fecha: cuentan en el progreso pero no salen en
«Antes y después», donde hace falta saber desde cuándo medir. Hoy está vacía,
porque las seis comerciales trabajadas acabaron teniendo fecha.

Después va un único bloque de **evolución** con tres gráficos: usuarios, deals
nuevos y deals ganados. Van en tres y no en uno porque los deals nuevos son unas
veinte veces más que los ganados, así que compartiendo eje la línea de ganados
sería una raya pegada al cero. Ese bloque, el reparto por idioma y el de
dispositivo siguen al filtro de sección de arriba: no tienen control propio.

En el desplegable de cada página hay además un bloque **En Google**, con datos de
Search Console de los últimos 28 días: clics, impresiones, CTR y posición media
con su comparación contra los 28 anteriores, el reparto de sus consultas por
tramo de posición, las que más clics traen y las que están **a un paso** (ya
sales entre los puestos 4 y 15, pero casi nadie pulsa). Ahí es donde hay trabajo
concreto.

> **Esos clics no son los usuarios del resto del panel.** Search Console cuenta
> solo búsqueda orgánica de Google; GA4 cuenta todas las sesiones, incluida la de
> pago, que aquí es la mitad. Están juntos porque se leen juntos, pero no se
> restan ni se suman. El bloque lo repite para que nadie lo intente.

Y cuidado con la posición media, que engaña: una página puede tener posición 7 y
sacar cuatro clics, porque sus buenos puestos están en consultas minúsculas y las
consultas gordas están en la página dos. Por eso al lado va el reparto, que es lo
que de verdad dice dónde estás.

**El bloque se puede filtrar por país.** El selector vive dentro del propio
bloque, no en la barra de filtros de arriba, porque solo afecta a Google: GA4 y
Zoho no se cortan por país y ponerlo arriba daría a entender que sí. Cambia las
cuatro cifras, el reparto y las dos tablas de consultas, y se recuerda al pasar
de una página a otra.

De cada página se guarda un **top 10 de países**. Seis van siempre que tengan
algún dato: España, Reino Unido, Estados Unidos, Alemania, Portugal e Italia.
Son los mercados que se miran, y sin fijarlos una página con mucho tráfico
latinoamericano los dejaría fuera y no se podría comparar con las demás. Los
otros cuatro huecos los ocupan los que más impresiones traen en esa página.

Merece la pena mirarlo: en el post del Apóstol, México tiene más clics que
España, y eso en el total no se ve.

**Las URLs con ancla quedan fuera.** Google reporta por separado los enlaces a
secciones que a veces enseña bajo un resultado, del tipo
`…/apostol-santiago-el-mayor/#Leyendas_de_Santiago_apostol`. En este sitio son
2.396 filas: el 4 % de los clics pero el **22 % de las impresiones**. Si se
suman, el CTR de media web se hunde sin que nada haya cambiado, así que solo
cuenta la URL limpia. Lo que sí se suma son las variantes de la misma URL, con
barra final o con parámetros de campaña pegados: son 16 casos y antes se
machacaban entre ellas, lo que dejaba páginas con cero clics y veinte mil
impresiones.

**Páginas** · la tabla. Deals nuevos y deals ganados van en columnas separadas:
lo primero es lo que la página levanta, lo segundo lo que acaba cerrándose, y la
diferencia entre las dos es lo que de verdad se discute en una reunión. Ordena
por cualquier columna, y el triángulo de cada fila despliega su evolución mes a
mes, su reparto por idioma y los enlaces a sus cinco versiones. Hay botón de
descarga en CSV, con las mismas columnas más la fecha de cambio de cada página.

**Antes y después** · para cada página que cambió en una fecha concreta, dos
ventanas del mismo largo a cada lado de esa fecha. Las distributivas se miden
desde su rediseño; los posts de Justine y de Samuel, desde su fecha de
publicación.

**Publicación, no modificación.** Son dos campos distintos y la diferencia
cambia el resultado. Al republicar un post curado se le pone fecha nueva, así
que `article:published_time` *es* la fecha de curación. `article:modified_time`
la mueve cualquier retoque posterior, y en 46 de los 48 posts las dos fechas no
coinciden. Medir desde la de modificación daba un «después» que era casi todo
noviembre y hacía parecer que la curación empeoraba las cosas. Si algún día un
post se cura sin tocar la fecha de publicación, se fija a mano en
`fechasCuracion` dentro de `catalogo-base.json`, y lo que se ponga ahí manda
sobre lo detectado. Hoy hay una: `opiniones` se curó el 18 de agosto aunque la
página diga 23 de octubre.

Dos avisos van escritos en esa pestaña, porque sin ellos los números engañan. El
Camino tiene temporada y eso mueve los números en los dos sentidos: un post
curado en primavera compara invierno contra verano y sale favorecido; uno
rediseñado en octubre compara verano contra otoño y sale perjudicado. La tasa de
conversión aguanta mejor esa distorsión que el número de usuarios. Y en un blog
las conversiones son pocas, así que la tasa salta por nada: las comparaciones con
menos de 30 conversiones a un lado van marcadas como muestra pequeña.

El resumen de cada grupo suma todas las páginas, que es lo que de verdad dice si
la curación funciona: contar en cuántas sube la tasa da el mismo peso a un post
con 10.000 sesiones que a uno con 200.

**Y las separa en dos.** Una URL que antes del cambio no tenía tráfico no es una
curación: es un post nuevo, y siempre «mejora» porque parte de cero. Mezclarlos
infla el resultado, así que el resumen da dos líneas, con el corte en 30 usuarios
en toda la ventana de antes. De los 42 posts medibles de Samuel, 18 son
curaciones con historia y 24 son URLs nuevas; la cifra que vale para juzgar el
trabajo de curación es la de las 18.

Encima de cada tarjeta va lo acumulado **desde el cambio**: deals ganados e
ingresos desde ese día hasta hoy, sin cortar por ventana. Es la respuesta a
«cuánto ha traído este post desde que se curó», separada de la comparación.
Cuando una página no recibe ninguna venta en todo el periodo, lo dice en vez de
enseñar un cero: las distributivas rediseñadas están en ese caso, porque el
formulario vive en las fichas de producto a las que mandan.

Una página puede llevar además una nota escrita a mano en `notas`, para avisar de
algo que los datos no cuentan: por ejemplo que `opiniones` se viene revisando
desde mayo, así que su antes y su después no separan nada limpio.

Arriba, cuatro filtros que afectan a todo: sección, idioma, periodo y búsqueda.

En el de sección, **«Todos los blogs»** junta los tres grupos de blog (Justine,
Samuel y el resto) sin mezclarlos con comerciales ni distributivas, que es como
se mira casi siempre. No es una sección del catálogo: es un atajo.

**«Desde el cambio de cada página»**, en el filtro de periodo, es el que contesta
«¿qué ha producido este trabajo?». Cada página cuenta solo desde su fecha de
curación o rediseño, no desde enero. Importa más de lo que parece: el primer post
de Justine es del 9 de octubre, así que en la vista de todo el año su sección
arrastra nueve meses de tráfico que no son suyos. En la otra vista, esos nueve
meses no se cuentan.

Se apoya en el dato diario, porque las fechas caen a mitad de mes. A cambio, en
ese modo no hay duración media ni reparto por dispositivo: GA4 solo los da en el
corte mensual. Y solo salen las 53 páginas que tienen fecha de cambio.

En la vista de todo el año, las secciones con fecha de cambio llevan un aviso
recordando desde cuándo cuenta el trabajo.

## De dónde sale cada número

**Usuarios, sesiones, duración y dispositivo** · GA4, dimensión «página de
destino». Un usuario cuenta en la página por la que entró, no en todas las que
vio.

**Conversiones** · el evento `generate_lead` de GA4 sobre esa misma página. No se
usa la métrica `keyEvents` de GA4: en esta propiedad está marcada sobre
`session_start` y `blog_pageview`, que no son conversiones de nada, y daría casi
dos millones de «conversiones» al año en vez de 117.232.

**Deals e ingresos** · de Zoho, que guarda en cada deal la URL y el stage. Cada
venta se cuelga de su página, el dinero solo cuenta cuando el stage dice `Won`, y
el deal se apunta en el mes en que entró, no en el que se cerró: así es
comparable con el tráfico de ese mes. Sin repartos y sin estimaciones.

GA4 no sirve para esto: en esta propiedad no hay ecommerce y `totalRevenue` es 0.

**Desde abril de 2026, y no antes.** El CRM no guardaba la URL hasta ese mes, así
que de enero a marzo no hay nada que atribuir. Esos meses quedan fuera de los
gráficos de deals en lugar de pintarse como cero, que se leería como que no se
vendió nada. Desde mayo la URL viene rellena en el 85-88 % de los deals; el resto
entra por teléfono o correo y no trae página, así que el dinero atribuido es un
suelo, no el total.

**Solo deals confirmados.** Un deal abierto no cuenta hasta que se gane, y aquí
no se estima nada: si no hay datos de deals cargados, las columnas de dinero
salen vacías y la cabecera lo dice. El reparto proporcional que hubo al principio
(repartir los deals de Way Ops según los leads) está fuera del panel.

Los deals se guardan **por día**, no por mes, porque las fechas de curación caen
a mitad de mes y hay que poder sumar «desde el 14 de mayo».

### Por qué los blogs salen con tan poco dinero

Es la pregunta que va a hacer todo el mundo al abrir el panel, así que conviene
tenerla clara: **las dos columnas no miden lo mismo.**

La URL del deal es la página **donde se rellenó el formulario**, que casi siempre
es una ficha de producto. Las conversiones de GA4 cuentan las sesiones que
**empezaron** en esa página y acabaron dejando un lead. Un blog que trae a alguien
que después pide presupuesto en la ficha del Camino Francés aparece en la columna
de conversiones, no en la de ingresos.

De ahí que los 259 páginas repartan así los 10,56 M€ atribuidos de abril a
noviembre: comerciales 9,71 M€, distributivas 677 k€, y los blogs 180 k€ entre
los tres grupos. Eso no significa que el blog aporte el 1,7 % del negocio;
significa que casi nadie cierra desde un post.

**Para juzgar un post, mira usuarios y conversión.** Los ingresos de su fila son
el mérito de la página del formulario, no suyo.

## Lo que hay que saber antes de usarlo

- **Un 25 % de las sesiones llega a GA4 sin página de destino** (`(not set)`) y no
  se puede atribuir a nada. No es un fallo del panel.
- **No sumes páginas esperando el total del sitio.** GA4 reparte una misma sesión
  entre varias páginas de destino, así que la suma del desglose (7,8 M) es mayor
  que el total real de la propiedad (5,7 M). Cada página por separado está bien;
  el total no.
- **El reparto por dispositivo se da en porcentaje** por lo mismo.
- **Un deal abierto no cuenta.** Solo entra el dinero de los que Zoho marca como
  ganados, así que los meses más recientes siempre van a crecer según se cierren
  los que siguen vivos.
- **Un deal solo se atribuye si su URL está en el catálogo.** El importador dice
  en cada pasada cuántos se han quedado fuera y qué URLs son; si alguna importa,
  se añade al catálogo.

## Actualizarlo

Una vez al mes, siguiendo [`ACTUALIZAR.md`](ACTUALIZAR.md). La versión corta:
abrir Claude Code aquí y pedirle que lo actualice siguiendo ese archivo. GA4 va
por script; los deals, importando el export de Zoho.

## Los archivos

```
index.html  radar.css  radar.js     el panel
datos/
  catalogo-base.json                lo único que se edita a mano: autoría y rediseños
  paginas.json                      las 387 páginas con sus 5 URLs y sus fechas · descubrir-urls
  metricas.json                     GA4 mensual · lo genera ga4.py
  metricas-diarias.json             GA4 diario de las 53 páginas con fecha de cambio · ga4.py
  rankings.json                     Search Console por URL · lo genera gsc.py
  deals.json                        deals ganados e ingresos por dia · importar-deals.mjs
  config.json                       propiedad de GA4, evento de conversión, mapeo de Zoho y sitio de GSC
scripts/
  ga4.py                            baja GA4
  gsc.py                            baja Search Console
tools/
  descubrir-urls.mjs                sitemaps + traducciones + fechas -> paginas.json
  importar-deals.mjs                export CSV de Zoho -> deals.json con atribución real
  empaquetar.mjs                    todo en salidas/radar-blogs.html
  generar-demo.mjs                  datos inventados, por si hace falta ver el panel sin GA4
```

Ninguno de los `datos/*.json` se edita a mano salvo `catalogo-base.json` y
`wayops-crudo.json`.

## Decisiones que ya están tomadas

**Sin Search Console.** Mide impresiones y posiciones, que es otra pregunta. Aquí
solo interesan usuarios, sesiones, conversión y deals. Si algún día hace falta
saber *por qué* una página pierde tráfico, se añade.

**Sin automatizar.** Los datos no cambian tanto como para tener un proceso
corriendo. Una actualización al mes, pedida a mano, cuesta dos minutos y evita
mantener infraestructura.

**Las páginas de etapa quedan fuera.** Son ~140 páginas informativas que no son
ni blog ni comercial. Si interesan, se añaden como séptima sección en
`catalogo-base.json`.

**Colores de los gráficos.** Verde Ways, azul y magenta, validados para daltonismo
y contraste en claro y en oscuro. El verde Ways nunca se usa como texto: para eso
está el verde sendero `#506718`, como manda el brandbook.
