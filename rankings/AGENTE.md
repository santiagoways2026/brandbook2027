# Protocolo: actualizar el Mirador de Posiciones

Esto no es un programa: es el guion que sigue Claude cuando le pides una
actualización. Cambiar el comportamiento es editar este archivo.

---

## El prompt

Pégale esto a Claude, en Claude Code o en una sesión con la extensión de Chrome:

```
Actualiza el Mirador de Posiciones siguiendo rankings/AGENTE.md
```

Eso es todo. Lo demás lo hace él.

---

## Qué hace Claude, paso a paso

### 1. Extrae de Semrush

Abre en el navegador, con la sesión del usuario ya iniciada:

```
https://www.semrush.com/tracking/landscape/28607786_4304896.html
```

Y ejecuta en esa pestaña el contenido de `rankings/scripts/extraer.js`.

Lee la API interna de Position Tracking, la misma que usa la web para pintar
sus tablas, así que **no gasta unidades de API**. Deja un
`semrush-AAAAMMDD.json` en la carpeta de Descargas.

**No se usa el conector MCP de Semrush para esto.** Sus informes `tracking_*`
devuelven `no_api_units`: la subcuenta no tiene unidades asignadas.

**Si la descarga no aparece en Descargas**, Chrome la ha bloqueado: permite una
descarga automática por carga de página y las siguientes las descarta en
silencio. Tres salidas, en este orden:

1. Recargar la página de Semrush y repetir, para que esa sea la primera
   descarga de la nueva carga.
2. Permitirlas en Chrome: candado de la barra de direcciones → Configuración
   del sitio → Descargas automáticas → Permitir.
3. Si ni con esas, `rankings/scripts/fusionar-series.py` documenta cómo se
   reconstruyó un volcado troceado a mano. Es un apaño, no el camino normal.

**El receptor no funciona para esto.** `rankings/scripts/receptor.py` recibe
volcados por POST, pero Semrush se sirve por HTTPS y Chrome retiene cualquier
petición de una página HTTPS a `http://localhost` hasta que expira. Queda en el
repositorio porque sirve desde una página HTTP, no desde Semrush.

### 1b. Extrae también la serie mensual por keyword

El extractor trae dos fechas por keyword, que es lo que alimenta las columnas
«Pos. feb» y «Pos. hoy». Para la gráfica que se despliega en cada fila hace
falta además un punto por mes, que se consigue repitiendo la consulta `overview`
con pares de fechas: el último rastreo de cada mes, que salen de `overview_trend`.

El resultado es un `semrush-series-AAAAMMDD.json` en `datos/crudo/`, que
`normalizar.py` recoge solo. Pedir `limit=500` en vez de 100 reduce cada mercado
a seis peticiones, y conviene trocear por mercados: más de veinte peticiones
seguidas agotan el tiempo de la consola del navegador.

### 2. Normaliza

```
mv ~/Downloads/semrush-AAAAMMDD.json rankings/datos/crudo/
python rankings/scripts/normalizar.py
```

Genera `rankings/datos/plataforma.json`. El script no consulta nada: solo
transforma y agrega, para que el cálculo sea auditable sin volver a Semrush.

### 3. Actualiza el histórico de Search Console

```
python rankings/scripts/gsc-historico.py
```

Genera `rankings/datos/gsc-historico.json`. Tarda unos minutos: son 6 países
por 10 meses. Es gratis y sin límite de cuota relevante.

Hace falta porque **Semrush no tiene el histórico desde febrero**: 559 de las
617 keywords se añadieron al seguimiento después, así que su serie empieza
tarde. Search Console guarda 16 meses de cualquier búsqueda con impresiones.

### 4. Republica

```
Artifact publish  file_path: rankings/index.html
                  root: rankings
                  url: https://claude.ai/artifact/S3bH7FpM7aR3sggyBF4EWh
                  files: datos/plataforma.json, datos/gsc-historico.json
```

Mantener el `url` es lo que conserva el enlace que tienen los compañeros. Sin
él se crea un artifact nuevo y nadie se entera.

### 5. Cuenta qué ha cambiado

Comparar con el volcado anterior de `rankings/datos/crudo/` y decir en dos o
tres líneas: qué ha subido, qué ha bajado, qué keywords nuevas han entrado en
el top 10 y si algún rival nos ha adelantado. Sin adornos y con cifras.

---

## Reglas

**No inventar la cifra que falta.** Si una keyword no tiene posición en una
fecha, es que no rankeaba o no se seguía. Se queda vacía y se dice por qué.

**No mezclar Semrush y Search Console.** Miden cosas distintas: Semrush da la
posición de un día en una localización fija; Search Console da la media del mes
ponderada por impresiones, mezclando móvil y escritorio. La de Search Console
sale siempre algo peor. En la plataforma van en paneles separados y así deben
seguir.

**Avisar cuando la comparación no sea limpia.** Si una keyword se dio de alta
después de la fecha con la que se compara, su «mejora» no significa nada. El
campo `nueva` de `plataforma.json` lo marca y la tabla lo enseña.

**Guardar siempre el volcado crudo.** `rankings/datos/crudo/` es el registro.
Sin él no se puede recalcular nada ni comparar con actualizaciones pasadas.

---

## Si algo se rompe

| Síntoma | Causa probable | Arreglo |
|---|---|---|
| El extractor devuelve 401 o 403 | La sesión de Semrush ha caducado | Entrar en semrush.com en el navegador y repetir |
| El extractor devuelve 404 | Semrush ha cambiado su API interna | Abrir Position Tracking, mirar la pestaña de red y actualizar las URLs de `extraer.js` |
| `no_api_units` | Se está intentando usar el MCP de Semrush | Usar el extractor del navegador, no el conector |
| Error 401 o 403 en Google | Token caducado | `python ~/.claude/skills/seo/scripts/google_auth.py --auth --creds ~/.config/claude-seo/client_secret.json` |
| `KeyError: 'searchconsole'` | Nombre de scope equivocado | Es `gsc_readonly` |
| La plataforma sale vacía | Los JSON no se publicaron con la página | Republicar pasando `files` con los dos archivos |
| Un compañero no puede abrirla | El artifact es privado | Compartirlo desde el menú Share de la página |

---

## Si algún día hay unidades de API

El propietario de la cuenta de Semrush puede asignar unidades a la subcuenta
(con 10.000 basta para empezar). Entonces el conector MCP serviría para lo
mismo y sin navegador, con `tracking_position_organic` y
`tracking_visibility_organic`. El extractor seguiría funcionando igual, así que
no hay prisa: se gana comodidad, no datos.
