# Mirador de Posiciones

Cómo ha evolucionado Santiago Ways en los buscadores desde que empezamos a
trabajar en febrero de 2026, en los 6 mercados, por tag y frente a los rivales.

**Entrar:** https://claude.ai/artifact/S3bH7FpM7aR3sggyBF4EWh

Es privado. Para que lo vean los compañeros hay que compartirlo desde el menú
**Share** de la propia página.

---

## 1. El problema que resuelve

Semrush enseña la foto de hoy y la compara con la semana pasada. Lo que no
enseña bien es la película: qué ha pasado desde febrero, por tag, por mercado
y frente a quién. Y en nuestro caso hay una trampa:

> **559 de las 617 keywords se añadieron al Position Tracking después de
> febrero.** Semrush solo guarda datos desde que una keyword entra en
> seguimiento, así que su histórico para ellas está vacío.

Por eso cualquier «hemos duplicado la visibilidad» leído de la gráfica de
Semrush es falso: la visibilidad sube sola cuando añades keywords. De ahí la
segunda fuente.

---

## 2. Las dos fuentes

| | Semrush | Search Console |
|---|---|---|
| Qué da | Posición exacta de un día | Posición media del mes |
| Desde cuándo | Desde que cada keyword entró | 16 meses de cualquier búsqueda con impresiones |
| Rivales | Sí | No, solo nos ve a nosotros |
| Localización | Fija por mercado | Mezcla dispositivos y zonas |
| Coste | 0 créditos (ver abajo) | Gratis |

**Nunca se suman ni se promedian juntas.** La de Search Console sale siempre
algo peor porque pondera por impresiones y mezcla móvil con escritorio. Van en
paneles separados y así deben seguir.

### Por qué Semrush no cuesta créditos

El conector MCP de Semrush devuelve `no_api_units`: la subcuenta no tiene
unidades asignadas y todos los informes `tracking_*` están bloqueados.

`scripts/extraer.js` no usa ese conector. Se ejecuta dentro de una pestaña de
semrush.com con la sesión ya iniciada y lee la API interna que usa la propia
interfaz para pintar sus tablas (`/tracking/web-api/reports/...`). Son las
mismas peticiones que hace la web al cargar, así que no hay nada que pagar.

Es un acuerdo frágil a cambio de que sea gratis: si Semrush cambia su interfaz,
el extractor deja de funcionar y hay que volver a mirar qué pide la página. El
respaldo es exportar el CSV a mano.

---

## 3. Cómo está montado

```
rankings/
├── index.html                 la plataforma (publicada como artifact)
├── AGENTE.md                  el protocolo de actualización
├── datos/
│   ├── crudo/                 los volcados tal cual salen de Semrush
│   ├── plataforma.json        lo que lee la página (Semrush, normalizado)
│   └── gsc-historico.json     el histórico mensual de Search Console
└── scripts/
    ├── extraer.js             lee Semrush desde el navegador
    ├── normalizar.py          crudo -> plataforma.json
    ├── gsc-historico.py       Search Console mes a mes y por país
    ├── receptor.py            recibe los volcados sin pasar por Descargas
    └── fusionar-series.py     apaño para reconstruir series troceadas
```

Los datos **no van dentro del HTML**: se publican al lado y la página los pide
con `fetch`. Así se puede cambiar el diseño sin tocar los datos, y al revés.

`datos/crudo/` es el registro. Nunca se borra: sin él no se puede recalcular ni
comparar con actualizaciones pasadas.

---

## 4. El proyecto de Semrush

Un solo proyecto, `Santiago Ways` (`28607786`), con 6 targets dentro de la
misma campaña de Position Tracking:

| Mercado | Target | Keywords |
|---|---|---:|
| España (Google) · Español | `28607786_4304896` | 225 |
| Reino Unido (Google) · Inglés | `28607786_4449024` | 87 |
| Estados Unidos (Google) · Inglés | `28607786_4449218` | 142 |
| Alemania (Google) · Alemán | `28607786_4449226` | 70 |
| Italia (Google) · Italiano | `28607786_4449242` | 42 |
| Portugal (Google) · Portugués | `28607786_4449259` | 51 |

Rivales vigilados: `pilgrim.es`, `tubuencamino.com`,
`viajecaminodesantiago.com`.

El histórico de Semrush empieza el **25 de febrero de 2026**, que es cuando se
creó la campaña.

---

## 5. Actualizar

```
Actualiza el Mirador de Posiciones siguiendo rankings/AGENTE.md
```

Se lo pides a Claude, en Claude Code o con la extensión de Chrome. El detalle
de cada paso está en [`AGENTE.md`](AGENTE.md).

**La página no tiene botón de actualizar, y no es un olvido.** Una página
publicada no puede entrar en Semrush con tu sesión: el navegador se lo impide
por seguridad. Un botón que lo prometiera estaría mintiendo. Quien entra en
Semrush es el navegador, y a eso hay que pedírselo desde Claude.

---

## 6. Cómo leer la plataforma

**Las cifras de arriba** cuentan el total de los 6 mercados. «Top 10 ganados
desde febrero» usa Semrush, así que infla: muchas de esas keywords no se
seguían en febrero. Está por eso al lado del número de keywords nuevas.

**Visibilidad frente a los rivales** es Semrush. Resume cuánto apareces en el
top 100 de las keywords seguidas, ponderado por volumen. Sube también cuando
se añaden keywords, así que hay que leerla junto a la posición media.

**Posición media mes a mes** es Search Console. Es la serie que de verdad
responde a «cómo íbamos antes y cómo vamos ahora». El eje va invertido, como
una clasificación: cuanto más arriba, mejor posición. La línea vertical marca
febrero de 2026.

**Por tag** usa los tags del proyecto de Semrush. Un tag recién creado sale sin
dato de febrero, y así se indica.

**Keyword a keyword** marca con «alta <mes>» las que entraron después de
febrero: en ellas la columna de salto no significa nada y sale vacía.

La flecha de la izquierda de cada fila despliega **la evolución mes a mes de esa
keyword**, en Semrush: su posición el último día que Semrush rastreó cada mes.
Al ser la foto de un día concreto, un mal día puntual se ve como un pico; los
tramos sin línea son meses en los que la keyword no estaba en seguimiento o no
entraba en el top 100.

Un segundo botón cambia la gráfica a **Search Console**, que llega más atrás y
es más estable por ser una media del mes. Para las keywords que entraron tarde
en el seguimiento, que son la mayoría, es la única que sabe de dónde veníamos;
ahí la plataforma la muestra directamente. Debajo del título van la posición de
hoy, la de febrero, el volumen, el mejor mes y los clics e impresiones.

---

## 7. Lo que no hace

- **No mide a los rivales fuera de Semrush.** Search Console es un espejo de
  nuestro sitio, no del suyo.
- **No separa móvil de escritorio.** Semrush da la configuración del target y
  Search Console los mezcla.
- **No se actualiza solo.** Hace falta una sesión de Semrush abierta, y eso
  requiere una persona o Claude con el navegador.
- **No corrige la estacionalidad.** El Camino se busca en primavera y verano;
  comparar noviembre con febrero mezcla el efecto del trabajo con el de la
  temporada. Para eso está el histórico que llega a antes de febrero.
- **No promete posiciones.** Describe lo que ha pasado.

---

## 8. Estado y primeros hallazgos

Montado el 30 de noviembre de 2026, con datos de Semrush de ese día y de Search
Console desde agosto de 2025.

### Lo que hay que mirar primero

**En España hemos perdido terreno.** Comparando noviembre contra noviembre,
que es la única comparación limpia porque el Camino se busca mucho más en
primavera y verano, la posición media de nuestras 214 keywords pasa de **10,8 a
14,4**. Los clics orgánicos de esas keywords caen de **1.079 a 443**. Parte de
esa caída de clics puede ser que el último mes esté incompleto, pero la
posición no depende de eso.

**Los mercados nuevos son la buena noticia.** Italia pasa de 47,5 a 19,1 y
Portugal de 43,4 a 24,2. Partían de no existir, así que la mejora es real pero
fácil: queda por delante la parte difícil, que es convertirla en clics (8 y 11
en noviembre).

| Mercado | nov 2025 | nov 2026 | |
|---|---:|---:|---|
| España | 10,8 | 14,4 | empeora 3,6 |
| Alemania | 14,2 | 17,3 | empeora 3,1 |
| Estados Unidos | 16,6 | 18,5 | empeora 1,9 |
| Reino Unido | 20,1 | 19,0 | mejora 1,0 |
| Portugal | 43,4 | 24,2 | mejora 19,1 |
| Italia | 47,5 | 19,1 | mejora 28,4 |

**`pilgrim.es` nos adelanta en cuatro de los seis mercados**, y en la portada de
Semrush no se ve porque ahí solo salen tres competidores.

| Mercado | Visibilidad hoy (Semrush) |
|---|---|
| España | pilgrim 17,8% · **nosotros 14,3%** · viajecamino 14,1% · tubuencamino 9,1% |
| Reino Unido | pilgrim 11,8% · **nosotros 10,2%** · viajecamino 1,0% |
| Estados Unidos | pilgrim 10,0% · **nosotros 9,2%** · viajecamino 2,0% |
| Alemania | **nosotros 6,1%** · viajecamino 4,3% · pilgrim 4,0% |
| Italia | pilgrim 21,9% · viajecamino 10,7% · tubuencamino 5,5% · **nosotros 5,2%** |
| Portugal | tubuencamino 6,8% · **nosotros 6,1%** · viajecamino 4,4% |

**El Camino Inglés se ha hundido en España.** `camino ingles santiago` (1.600
de volumen) pasa de posición 2,4 a 25,5, y `camino ingles de santiago` de 8,9 a
30,2. Lo mismo con las bicicletas: `camino de santiago en bicicleta` de 12,8 a
37,2 y `camino de santiago en bici` de 11,5 a 25,9.

**Lo que sí ha funcionado:** el Año Santo. `xacobeo 2027` pasa de la posición 92
a la 8, `año jacobeo` de 23,8 a 9,2 y `camino de la plata` de 30,5 a 12,8.
`que llevar al camino de santiago` sube de 10,8 a 6,4 y multiplica por cinco sus
clics.

### Lo que falta por comprobar

- **Por qué cae España** mientras suben los mercados nuevos. Puede ser
  reparto de esfuerzo, puede ser canibalización (Semrush marca 154 de 218
  keywords afectadas y 90 páginas caníbales) o puede ser pérdida frente a
  `pilgrim.es`. Está sin responder.
- **Si la caída de clics de noviembre es real** o es el mes incompleto.
  Se sabrá en diciembre.
- **Las 58 keywords comparables de Semrush en España** dan 21 que suben, 19 que
  bajan y 18 iguales. Es un empate, y no cuadra del todo con la caída que marca
  Search Console: merece una mirada.
