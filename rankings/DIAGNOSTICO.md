# Por qué cae España

Investigación del 30 de noviembre de 2026, a partir de Search Console (16 meses)
y del Position Tracking de Semrush.

La pregunta de partida: el [Mirador de Posiciones](README.md) mostraba que
España pierde posiciones mientras Italia y Portugal mejoran, y no se sabía por
qué.

---

## 1. La caída es real

Comparando noviembre con noviembre, que neutraliza la estacionalidad del Camino,
y midiendo siempre la **misma cesta de keywords** para que el resultado no
dependa de cuáles se seguían en cada fecha:

| Mercado | nov 2025 | nov 2026 | | keywords |
|---|---:|---:|---|---:|
| España | 10,8 | 14,4 | empeora 3,6 | 214 |
| Alemania | 14,2 | 17,3 | empeora 3,1 | 67 |
| Estados Unidos | 16,6 | 18,5 | empeora 1,9 | 125 |
| Reino Unido | 20,1 | 19,0 | mejora 1,0 | 77 |
| Portugal | 43,4 | 24,2 | mejora 19,1 | 33 |
| Italia | 47,5 | 19,1 | mejora 28,4 | 19 |

Los clics orgánicos de esas 214 keywords en España caen de **1.079 a 443**.

## 2. No es solo España, y el trabajo de febrero sí funcionó

Con cesta fija, mes a mes:

| Mercado | ago 25 | ene 26 | **mar 26** | abr | **may** | jun | nov |
|---|---:|---:|---:|---:|---:|---:|---:|
| España | 11,6 | 10,6 | **7,6** | 8,3 | **11,7** | 12,2 | 14,4 |
| Reino Unido | 20,1 | 14,4 | **13,8** | 13,4 | **17,1** | 20,1 | 18,2 |
| Estados Unidos | 18,7 | 14,6 | **12,4** | 11,9 | **17,3** | 20,9 | 17,8 |
| Alemania | 16,5 | 13,3 | **12,0** | 11,5 | **14,6** | 16,8 | 17,4 |
| Portugal | 61,2 | 31,5 | **15,8** | 12,3 | **19,0** | 21,4 | 24,7 |

Dos cosas que conviene no perder de vista:

**El trabajo desde febrero funcionó.** España pasa de 10,5 en noviembre de 2025
a 7,6 en marzo de 2026, su mejor marca de los 16 meses. Lo mismo en todos los
mercados. Lo que vino después no borra eso.

**Los seis mercados se tuercen a la vez entre abril y mayo.** Eso descarta que
sea un rival concreto o un problema de una sección: algo que pasa en los seis
países a la vez es del sitio o del buscador.

## 3. Lo que sí está medido

### Las páginas en otros idiomas se comen a las españolas

Impresiones en España, según el idioma de la página nuestra que aparece:

| Semana | páginas `/es/` | otro idioma | % ajeno |
|---|---:|---:|---:|
| 23 mar | 178.149 | 12.115 | 6,4% |
| 6 abr | 200.289 | 17.566 | 8,1% |
| 20 abr | 162.415 | 18.094 | 10,0% |
| 4 may | 187.018 | 21.832 | 10,5% |
| 25 may | 128.967 | 20.283 | 13,6% |

El porcentaje **se dobla en dos meses** y sigue subiendo. El grueso es `/en/`:
13.596 impresiones de las 18.094 ajenas en la semana del 20 de abril.

En los últimos tres meses hay **1.716 consultas en España** en las que una
página nuestra en otro idioma rankea **mejor** que la española. Algunos casos:

| Consulta | Nuestra `/es/` | La que gana | Impresiones |
|---|---:|---|---:|
| xacobeo 2027 | 7,2 | `/de/` en 3,0 | 21.842 |
| santiago apostol | 3,0 | `/en/` en 2,0 | 5.872 |
| ultreia | 3,6 | `/en/` en 1,0 | 5.640 |
| camino santiago portugues | 2,8 | `/en/` en 2,0 | 3.262 |

No es solo España:

| Mercado | Consultas donde gana otro idioma | Impresiones ajenas |
|---|---:|---:|
| España | 1.716 | 4,8% |
| Alemania | 395 | 4,9% |
| Portugal | 302 | **13,7%** |
| Italia | 287 | 4,6% |
| Reino Unido | 151 | 2,7% |

En Portugal, `camino de santiago` tiene la página portuguesa en la posición 8 y
la inglesa en la **1**, con 4.281 impresiones.

Semrush ya lo venía marcando por su cuenta: **154 de 218 keywords afectadas por
canibalización y 90 páginas caníbales** en la campaña de España.

### La página cabecera perdió su consulta principal

`/es/camino-de-santiago/` pasa de 1.154 a 219 clics entre abril y junio, y de la
posición 6,4 a la 14,1. Casi todo viene de una sola consulta:

| Consulta | abril | junio | posición |
|---|---:|---:|---|
| camino de santiago | 850 clics | 74 | 4,1 → 8,8 |
| camino santiago | 81 | 4 | 4,3 → 23,3 |
| el camino de santiago | 64 | 5 | 5,6 → 14,6 |

Y hoy, para esas mismas consultas en español desde España, compiten a la vez
`/es/camino-de-santiago/`, `/en/camino-de-santiago-routes/` y `/en/`.

### El hreflang está en el sitemap, no en el HTML

Las páginas que se revisaron (`/es/`, `/es/camino-de-santiago/`,
`/en/camino-de-santiago-routes/`) **no llevan ninguna etiqueta
`link rel="alternate" hreflang`**. El `canonical`, el `lang` del html y el
`robots` son correctos.

El `page-sitemap.xml` **sí** las lleva: declara el espacio de nombres `xhtml` y
usa `xhtml:link` en sus 879 URLs.

Declararlo solo en el sitemap es válido para Google, así que **esto no es un
error**. Pero es la vía más lenta y frágil de las dos: depende de cuándo se
reprocese el sitemap y no acompaña a la página cuando se rastrea. Tenerlo
también en el HTML es barato y refuerza la señal justo donde falla.

### Varias páginas cambiaron de dirección

`/es/etapas-del-camino-ingles/` redirige hoy a `/es/etapas-camino-ingles/`.
Pasa lo mismo con `/es/hacer-el-camino-de-santiago-en-cinco-dias/` y
`/es/zapatillas-botas-sandalias-camino-santiago/`, que figuran con cero
impresiones desde junio.

Coincide con el hundimiento del Camino Inglés: `camino ingles santiago` (1.600
de volumen) pasa de la posición 2,4 a la 25,5.

## 4. Lo que NO está demostrado

Conviene ser explícito, porque es fácil quedarse con la primera explicación que
encaja.

**No sabemos si la canibalización es la causa o un síntoma.** Crece a la vez que
empeoran las posiciones, pero eso es correlación. Podría ser que ambas vengan de
un tercer cambio.

**El escalón del 20 de abril no está explicado.** Mirando el sitio entero y
todos los países, la posición media salta de 7,12 a 8,41 **en un solo día**, el
20 de abril de 2026, y se queda ahí. Pero al filtrar solo España la caída es
progresiva desde finales de marzo, sin escalón. Las dos cosas no encajan del
todo todavía.

**No fue Google.** El core update de marzo de 2026 terminó el 8 de abril y el
siguiente empezó el 21 de mayo. El 20 de abril no hay ninguna actualización
anunciada.

**Los cambios de URL no están cuantificados.** Se sabe que ocurrieron, no cuánto
costaron ni si las redirecciones se hicieron bien.

## 5. Qué haría a continuación, por orden

1. **Averiguar qué se tocó en el sitio entre el 20 de marzo y el 20 de abril.**
   Es la ventana donde empieza todo y es lo único que puede explicar un salto de
   un día en seis mercados. Historial de despliegues, actualizaciones de plugins
   y cambios de WPML.
2. **Añadir el hreflang al HTML**, además del sitemap. Es barato, no rompe nada
   y ataca directamente el problema que más impresiones mueve.
3. **Revisar los casos concretos de la tabla de arriba.** Que la página alemana
   rankee por encima de la española para `xacobeo 2027` en España, con 21.842
   impresiones, no se sostiene por mucho hreflang que haya: ahí hay algo más.
4. **Comprobar las redirecciones** de las páginas que cambiaron de slug, y si la
   nueva URL recuperó lo que tenía la antigua.
5. **Volver a medir en enero**, cuando noviembre esté cerrado y haya un mes
   completo más. Parte de la caída de clics de noviembre puede ser que el mes
   esté incompleto.

---

## Cómo reproducir esto

Los números salen de `scripts/diagnostico.py`, que consulta Search Console y no
gasta créditos de Semrush:

```
python rankings/scripts/diagnostico.py
```
