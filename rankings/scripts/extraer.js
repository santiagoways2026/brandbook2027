/* Extractor de Position Tracking · Santiago Ways
 *
 * Se ejecuta DENTRO de una pestaña de semrush.com con la sesión iniciada.
 * Lee la API interna que usa la propia interfaz de Position Tracking, así que
 * no gasta unidades de API: son las mismas peticiones que hace la web al
 * pintar sus tablas. Por eso funciona aunque la subcuenta tenga 0 créditos.
 *
 * Cómo se usa:
 *   1. Abrir https://www.semrush.com/tracking/landscape/28607786_4304896.html
 *   2. Pegar este archivo entero en la consola del navegador, o dejar que
 *      Claude lo ejecute con la extensión de Chrome.
 *   3. Deja un semrush-AAAAMMDD.json en Descargas.
 *   4. Mover ese archivo a rankings/datos/crudo/ y lanzar normalizar.py
 *
 * Si Semrush cambia su API interna, esto deja de funcionar y hay que volver a
 * mirar qué pide la página en la pestaña de red. El respaldo es exportar el
 * CSV a mano desde la propia interfaz.
 */
(async function () {
  "use strict";

  // Los 6 targets del proyecto. Salen de la petición multi_overview que hace
  // la pestaña «Devices & Locations»; si se añade un mercado, aparecerá allí.
  const MERCADOS = [
    ["28607786_4304896", "España", "es"],
    ["28607786_4449024", "Reino Unido", "uk"],
    ["28607786_4449218", "Estados Unidos", "us"],
    ["28607786_4449226", "Alemania", "de"],
    ["28607786_4449242", "Italia", "it"],
    ["28607786_4449259", "Portugal", "pt"],
  ];

  // Cada mercado tiene SUS competidores en Semrush, no los mismos. Salen de la
  // URL de la vista Overview de cada target (los parámetros domain_2, domain_3…).
  // Si se añade o se quita un rival en Semrush, hay que actualizarlo aquí.
  const RIVALES = {
    es: ["pilgrim.es", "tubuencamino.com", "viajecaminodesantiago.com"],
    uk: ["caminoways.com", "followthecamino.com"],
    us: ["caminoways.com", "followthecamino.com"],
    de: ["tubuencamino.com"],
    it: ["viajecaminodesantiago.com"],
    pt: [],
  };
  const NOSOTROS = "*.santiagoways.com/*";

  const BASE = "https://www.semrush.com/tracking/web-api/";
  const PROYECTO = "28607786";
  const FILTRO = "!job&!geo&!hot&!aio";

  const get = async (url) => {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error(r.status + " en " + url.slice(0, 110));
    return (await r.json()).data;
  };

  // El rango disponible lo dice Semrush: empieza el día que se creó la
  // campaña. Pedir antes de esa fecha no da error, simplemente no hay datos.
  const rango = await get(BASE + "management/project/" + PROYECTO + "/max_range");
  const INI = rango.min, FIN = rango.max;
  console.log("Rango disponible en Semrush:", INI, "→", FIN);

  const salida = { generado: new Date().toISOString(), rango: { ini: INI, fin: FIN }, mercados: [] };

  for (const [id, nombre, cod] of MERCADOS) {
    const m = { id, nombre, cod, rivales: RIVALES[cod], keywords: [], serie: null };
    const DOMINIOS = [NOSOTROS].concat(RIVALES[cod].map((d) => "*." + d + "/*"));

    // 1. Keywords con sus tags y la posición de cada dominio en las dos fechas
    //    extremas. Pedir ini y fin a la vez da el «antes y después» en una
    //    sola petición, que es justo el resumen que interesa.
    let off = 0, total = 1;
    while (off < total) {
      const q = new URLSearchParams({
        type: "organic", campaign_id: id, volume_level: "national",
        date_begin: INI, date_end: FIN, limit: "100", offset: String(off),
        filter_linktype: FILTRO,
      });
      DOMINIOS.forEach((d) => q.append("competitors[]", d));
      q.append("sort[field]", "position"); q.append("sort[order]", "asc");
      q.append("sort[date]", "end"); q.append("sort[competitor]", "0");

      const d = await get(BASE + "overview?" + q);
      total = d.total;
      for (const k of d.keywords || []) {
        m.keywords.push({
          kw: k.keyword, tags: k.tags || [], vol: k.volume, kd: k.keyword_difficulty,
          cpc: k.cpc, intents: k.intents, alta: k.created_at,
          doms: (k.competitors || []).map((c) => ({
            d: c.mask.replace(/^\*\.|\/\*$/g, ""),
            p: (c.positions || []).map((p) => ({
              f: p.date, pos: p.position, vis: p.visibility,
              tr: p.estimated_traffic, url: p.url,
            })),
          })),
        });
      }
      off += 100;
      if (off > 2000) break;   // tope de seguridad
    }

    // 2. Serie temporal completa de visibilidad, posición media y tráfico.
    //    Semrush la devuelve semanal hasta hace unos meses y diaria después.
    const qt = new URLSearchParams({
      campaign_id: id, type: "organic", date_begin: INI, date_end: FIN,
      volume_level: "national", filter_linktype: FILTRO,
    });
    DOMINIOS.forEach((d) => qt.append("competitors[]", d));
    const t = await get(BASE + "overview_trend?" + qt);
    m.serie = {
      fechas: t.dates,
      doms: (t.competitors || []).map((c) => ({
        d: c.competitor.replace(/^\*\.|\/\*$/g, ""),
        m: (c.metrics || []).map((x) => [
          x.date, x.visibility, x.average_position, x.traffic, x.absolute_visibility,
        ]),
      })),
    };

    salida.mercados.push(m);
    console.log(`  ${nombre}: ${m.keywords.length} keywords, ${m.serie.fechas.length} puntos`);
  }

  const blob = new Blob([JSON.stringify(salida)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "semrush-" + FIN + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();

  const resumen = {
    archivo: "semrush-" + FIN + ".json",
    bytes: blob.size,
    mercados: salida.mercados.map((m) => ({ n: m.nombre, kw: m.keywords.length, pts: m.serie.fechas.length })),
  };
  console.log(resumen);
  return JSON.stringify(resumen);
})();
