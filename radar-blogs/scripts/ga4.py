#!/usr/bin/env python3
"""Baja de Google Analytics 4 los datos que necesita el radar de blogs.

Existe para que la actualización sea una orden fija y acotada, no Python suelto:
el permiso se le da a este script y a nada más. Lee datos/paginas.json para saber
qué URLs importan y escribe datos/metricas.json y datos/metricas-diarias.json.

Credenciales: ~/.config/claude-seo/ (las mismas OAuth de la skill seo-google y de
magical-seo/scripts/gsc.py). Propiedad y evento de conversión: datos/config.json.

Uso:
    python radar-blogs/scripts/ga4.py mensual --desde 2026-01 --hasta 2026-11
    python radar-blogs/scripts/ga4.py diario  --dias 120
    python radar-blogs/scripts/ga4.py todo
    python radar-blogs/scripts/ga4.py eventos          (lista los eventos de la propiedad)

Qué NO hace: no toca Way Ops (eso va por MCP, ver ACTUALIZAR.md) y no inventa
ingresos. GA4 de esta propiedad no lleva ecommerce: totalRevenue es 0.
"""

import argparse
import json
import os
import sys
from collections import defaultdict
from datetime import date, timedelta

AQUI = os.path.dirname(os.path.abspath(__file__))
DATOS = os.path.join(AQUI, "..", "datos")
SCRIPTS_SEO = os.path.expanduser(r"~/.claude/skills/seo/scripts")

IDIOMAS = ["es", "en", "de", "it", "pt"]


# ── Conexión ───────────────────────────────────────────────────────────────

def api():
    sys.path.insert(0, SCRIPTS_SEO)
    try:
        from google_auth import get_oauth_credentials, SCOPES
    except ImportError:
        sys.exit(f"No encuentro google_auth.py en {SCRIPTS_SEO}")
    from googleapiclient.discovery import build
    cred = get_oauth_credentials([SCOPES["ga4"]])
    if not cred:
        sys.exit("Sin credenciales. Revisa ~/.config/claude-seo/ o vuelve a "
                 "autorizar con google_auth.py --auth")
    return build("analyticsdata", "v1beta", credentials=cred)


def lee_json(nombre):
    with open(os.path.join(DATOS, nombre), encoding="utf-8") as f:
        return json.load(f)


def escribe_json(nombre, dato, compacto=True):
    ruta = os.path.join(DATOS, nombre)
    with open(ruta, "w", encoding="utf-8") as f:
        if compacto:
            json.dump(dato, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(dato, f, ensure_ascii=False, indent=1)
        f.write("\n")
    return ruta


def consulta(cliente, propiedad, cuerpo):
    """Una consulta con paginación: GA4 corta en 'limit' filas por petición."""
    filas = []
    desplazamiento = 0
    while True:
        cuerpo = dict(cuerpo, limit=100000, offset=desplazamiento)
        r = cliente.properties().runReport(property=propiedad, body=cuerpo).execute()
        trozo = r.get("rows", [])
        filas.extend(trozo)
        total = int(r.get("rowCount", 0))
        desplazamiento += len(trozo)
        if not trozo or desplazamiento >= total:
            return filas


# ── Mapa de rutas ──────────────────────────────────────────────────────────

def normaliza(ruta):
    """GA4 devuelve /es/calzado sin barra final; el catálogo la lleva."""
    ruta = ruta.split("?")[0].split("#")[0].rstrip("/").lower()
    return ruta or "/"


def mapa_de_rutas(paginas_doc):
    """ruta normalizada -> (índice de página, índice de idioma)."""
    dominio = paginas_doc["dominio"]
    idiomas = paginas_doc["idiomas"]
    mapa = {}
    for i, p in enumerate(paginas_doc["paginas"]):
        for idioma, url in p["urls"].items():
            if idioma not in idiomas:
                continue
            mapa[normaliza(url.replace(dominio, ""))] = (i, idiomas.index(idioma))
    return mapa


def meses_entre(desde, hasta):
    anio, mes = int(desde[:4]), int(desde[5:7])
    fin_anio, fin_mes = int(hasta[:4]), int(hasta[5:7])
    salida = []
    while (anio, mes) <= (fin_anio, fin_mes):
        salida.append(f"{anio:04d}-{mes:02d}")
        mes += 1
        if mes == 13:
            mes, anio = 1, anio + 1
    return salida


def limites_del_mes(clave, tope=None):
    anio, mes = int(clave[:4]), int(clave[5:7])
    primero = date(anio, mes, 1)
    ultimo = date(anio + (mes == 12), (mes % 12) + 1, 1) - timedelta(days=1)
    if tope and ultimo > tope:
        ultimo = tope
    return primero.isoformat(), ultimo.isoformat()


# ── Descarga mensual ───────────────────────────────────────────────────────

def mensual(cliente, cfg, paginas_doc, desde, hasta):
    propiedad = cfg["propiedadGA4"]
    evento = cfg["eventoClave"]
    mapa = mapa_de_rutas(paginas_doc)
    ayer = date.today() - timedelta(days=1)
    meses = [m for m in meses_entre(desde, hasta) if m <= ayer.isoformat()[:7]]

    filas = []
    # Leads de TODO el sitio por mes e idioma, no solo los del catálogo. Es el
    # denominador con el que el panel reparte los deals de Way Ops: si estas
    # páginas recogen el 85 % de los leads, les toca el 85 % de los deals, no
    # el 100 %.
    leads_sitio = {}
    # Dos denominadores distintos, y conviene no confundirlos:
    #  - sesiones_propiedad: el total real de la propiedad, sin dimensiones.
    #  - sesiones_landing: la suma del desglose por página de destino, que sale
    #    más alta porque GA4 reparte sesiones entre varios valores y añade
    #    "(not set)". Comparar el catálogo con este es lo que es justo.
    cobertura = {"sesiones_catalogo": 0, "sesiones_landing": 0,
                 "sesiones_propiedad": 0, "sesiones_sin_pagina": 0,
                 "leads_catalogo": 0, "leads_totales": 0}

    for clave in meses:
        ini, fin = limites_del_mes(clave, ayer)
        rango = [{"startDate": ini, "endDate": fin}]
        print(f"  {clave}  {ini} a {fin}")

        # 0. Total real de la propiedad, para saber cuánto deja fuera el desglose.
        total = cliente.properties().runReport(property=propiedad, body={
            "dateRanges": rango, "metrics": [{"name": "sessions"}]}).execute()
        if total.get("rows"):
            cobertura["sesiones_propiedad"] += int(total["rows"][0]["metricValues"][0]["value"])

        # 1. Usuarios, sesiones y duración media por página de destino.
        base = {}
        for x in consulta(cliente, propiedad, {
                "dateRanges": rango,
                "dimensions": [{"name": "landingPage"}],
                "metrics": [{"name": "totalUsers"}, {"name": "sessions"},
                            {"name": "averageSessionDuration"}]}):
            ruta = normaliza(x["dimensionValues"][0]["value"])
            v = x["metricValues"]
            base[ruta] = {"usuarios": int(v[0]["value"]), "sesiones": int(v[1]["value"]),
                          "duracion": float(v[2]["value"]),
                          "movil": 0, "escritorio": 0, "tablet": 0, "conversiones": 0}
            cobertura["sesiones_landing"] += int(v[1]["value"])
            if ruta in ("(not set)", "/", ""):
                cobertura["sesiones_sin_pagina"] += int(v[1]["value"])

        # 2. Reparto de dispositivo.
        cubos = {"mobile": "movil", "desktop": "escritorio", "tablet": "tablet"}
        for x in consulta(cliente, propiedad, {
                "dateRanges": rango,
                "dimensions": [{"name": "landingPage"}, {"name": "deviceCategory"}],
                "metrics": [{"name": "sessions"}]}):
            ruta = normaliza(x["dimensionValues"][0]["value"])
            cubo = cubos.get(x["dimensionValues"][1]["value"])
            if ruta in base and cubo:
                base[ruta][cubo] += int(x["metricValues"][0]["value"])

        # 3. Conversiones: el evento de datos/config.json, no la métrica keyEvents.
        #    En esta propiedad keyEvents incluye session_start y blog_pageview,
        #    que no son conversiones de nada.
        for x in consulta(cliente, propiedad, {
                "dateRanges": rango,
                "dimensions": [{"name": "landingPage"}],
                "metrics": [{"name": "eventCount"}],
                "dimensionFilter": {"filter": {
                    "fieldName": "eventName",
                    "stringFilter": {"value": evento}}}}):
            ruta = normaliza(x["dimensionValues"][0]["value"])
            n = int(x["metricValues"][0]["value"])
            cobertura["leads_totales"] += n
            if ruta in base:
                base[ruta]["conversiones"] = n

            # El idioma sale del primer tramo de la ruta: /es/..., /en/...
            trozos = ruta.split("/")
            idioma = trozos[1] if len(trozos) > 1 and trozos[1] in IDIOMAS else "otros"
            celda = leads_sitio.setdefault(clave, {"total": 0})
            celda["total"] += n
            celda[idioma] = celda.get(idioma, 0) + n

        i_mes = meses.index(clave)
        for ruta, v in base.items():
            destino = mapa.get(ruta)
            if not destino:
                continue
            i_pag, i_idioma = destino
            cobertura["sesiones_catalogo"] += v["sesiones"]
            cobertura["leads_catalogo"] += v["conversiones"]
            filas.append([i_pag, i_idioma, i_mes, v["usuarios"], v["sesiones"],
                          round(v["duracion"]), v["conversiones"],
                          v["movil"], v["escritorio"], v["tablet"]])

    salida = {
        "fuente": "ga4",
        "actualizado": date.today().isoformat(),
        "propiedad": propiedad.replace("properties/", "GA4 "),
        "eventoClave": evento,
        "grano": "mensual",
        "claves": ["usuarios", "sesiones", "duracion", "conversiones",
                   "movil", "escritorio", "tablet"],
        "meses": meses,
        "idiomas": paginas_doc["idiomas"],
        "paginas": [p["id"] for p in paginas_doc["paginas"]],
        "cobertura": cobertura,
        "leadsSitio": leads_sitio,
        "filas": filas,
    }
    escribe_json("metricas.json", salida)
    pc_s = 100 * cobertura["sesiones_catalogo"] / max(1, cobertura["sesiones_landing"])
    pc_l = 100 * cobertura["leads_catalogo"] / max(1, cobertura["leads_totales"])
    pc_n = 100 * cobertura["sesiones_sin_pagina"] / max(1, cobertura["sesiones_landing"])
    print(f"\nmetricas.json: {len(filas)} filas, {len(meses)} meses")
    print(f"El catálogo recoge el {pc_s:.1f} % del desglose por página de destino "
          f"y el {pc_l:.1f} % de los «{evento}» del sitio.")
    print(f"Un {pc_n:.1f} % de ese desglose llega como «(not set)»: sesiones que GA4 "
          f"no sabe atribuir a ninguna página.")
    print(f"Aviso: la suma del desglose ({cobertura['sesiones_landing']:,}) supera el "
          f"total real de la propiedad ({cobertura['sesiones_propiedad']:,}). Es normal "
          f"en GA4 y por eso el porcentaje se calcula contra el desglose, no contra el total.")


# ── Descarga diaria (solo las páginas rediseñadas) ─────────────────────────

def diario(cliente, cfg, paginas_doc, dias):
    propiedad = cfg["propiedadGA4"]
    evento = cfg["eventoClave"]
    con_rediseno = [p for p in paginas_doc["paginas"] if p.get("rediseno")]
    if not con_rediseno:
        print("Ninguna página tiene fecha de rediseño en catalogo-base.json.")
        return

    dominio = paginas_doc["dominio"]
    interesan = {}
    for i, p in enumerate(con_rediseno):
        for idioma, url in p["urls"].items():
            if idioma in paginas_doc["idiomas"]:
                interesan[normaliza(url.replace(dominio, ""))] = (i, paginas_doc["idiomas"].index(idioma))

    fin = date.today() - timedelta(days=1)
    ini = fin - timedelta(days=dias - 1)
    fechas = [(ini + timedelta(days=d)).isoformat() for d in range((fin - ini).days + 1)]
    i_fecha = {f: i for i, f in enumerate(fechas)}
    rango = [{"startDate": ini.isoformat(), "endDate": fin.isoformat()}]
    en_lista = {"inListFilter": {"values": sorted(interesan)}}
    print(f"  {len(con_rediseno)} páginas · {len(interesan)} URLs · {ini} a {fin}")

    celdas = defaultdict(lambda: [0, 0, 0])

    for x in consulta(cliente, propiedad, {
            "dateRanges": rango,
            "dimensions": [{"name": "date"}, {"name": "landingPage"}],
            "metrics": [{"name": "totalUsers"}, {"name": "sessions"}],
            "dimensionFilter": {"filter": {"fieldName": "landingPage", **en_lista}}}):
        bruto = x["dimensionValues"][0]["value"]
        fecha = f"{bruto[:4]}-{bruto[4:6]}-{bruto[6:]}"
        destino = interesan.get(normaliza(x["dimensionValues"][1]["value"]))
        if not destino or fecha not in i_fecha:
            continue
        c = celdas[(destino[0], destino[1], i_fecha[fecha])]
        c[0] += int(x["metricValues"][0]["value"])
        c[1] += int(x["metricValues"][1]["value"])

    for x in consulta(cliente, propiedad, {
            "dateRanges": rango,
            "dimensions": [{"name": "date"}, {"name": "landingPage"}],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": {"andGroup": {"expressions": [
                {"filter": {"fieldName": "eventName", "stringFilter": {"value": evento}}},
                {"filter": {"fieldName": "landingPage", **en_lista}}]}}}):
        bruto = x["dimensionValues"][0]["value"]
        fecha = f"{bruto[:4]}-{bruto[4:6]}-{bruto[6:]}"
        destino = interesan.get(normaliza(x["dimensionValues"][1]["value"]))
        if not destino or fecha not in i_fecha:
            continue
        celdas[(destino[0], destino[1], i_fecha[fecha])][2] += int(x["metricValues"][0]["value"])

    filas = [[p, l, f, c[0], c[1], c[2]] for (p, l, f), c in sorted(celdas.items())]

    escribe_json("metricas-diarias.json", {
        "fuente": "ga4",
        "actualizado": date.today().isoformat(),
        "eventoClave": evento,
        "grano": "diario",
        "claves": ["usuarios", "sesiones", "conversiones"],
        "fechas": fechas,
        "idiomas": paginas_doc["idiomas"],
        "paginas": [p["id"] for p in con_rediseno],
        "filas": filas,
    })
    print(f"\nmetricas-diarias.json: {len(filas)} filas, {len(fechas)} días")


# ── Eventos de la propiedad ────────────────────────────────────────────────

def eventos(cliente, cfg):
    fin = date.today() - timedelta(days=1)
    ini = fin - timedelta(days=90)
    filas = consulta(cliente, cfg["propiedadGA4"], {
        "dateRanges": [{"startDate": ini.isoformat(), "endDate": fin.isoformat()}],
        "dimensions": [{"name": "eventName"}],
        "metrics": [{"name": "eventCount"}, {"name": "keyEvents"}],
        "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}]})
    print(f"Eventos entre {ini} y {fin}\n")
    print(f"{'evento':<38}{'veces':>12}{'marcados clave':>16}")
    print("-" * 66)
    for x in filas[:30]:
        print(f"{x['dimensionValues'][0]['value']:<38}"
              f"{int(x['metricValues'][0]['value']):>12,}"
              f"{int(x['metricValues'][1]['value']):>16,}")


# ── Entrada ────────────────────────────────────────────────────────────────

def main():
    p = argparse.ArgumentParser(description="GA4 para el radar de blogs")
    p.add_argument("accion", choices=["mensual", "diario", "todo", "eventos"])
    p.add_argument("--desde", default=None, help="mes inicial, AAAA-MM")
    p.add_argument("--hasta", default=None, help="mes final, AAAA-MM")
    p.add_argument("--dias", type=int, default=120, help="días hacia atrás en el modo diario")
    a = p.parse_args()

    cfg = lee_json("config.json")
    if not cfg.get("propiedadGA4") or not cfg.get("eventoClave"):
        sys.exit("Falta propiedadGA4 o eventoClave en datos/config.json.")
    paginas_doc = lee_json("paginas.json")
    cliente = api()

    anio = cfg.get("anio", date.today().year)
    desde = a.desde or f"{anio}-01"
    hasta = a.hasta or date.today().isoformat()[:7]

    if a.accion in ("mensual", "todo"):
        print(f"GA4 mensual · {desde} a {hasta} · evento «{cfg['eventoClave']}»")
        mensual(cliente, cfg, paginas_doc, desde, hasta)
    if a.accion in ("diario", "todo"):
        print(f"\nGA4 diario · últimos {a.dias} días")
        diario(cliente, cfg, paginas_doc, a.dias)
    if a.accion == "eventos":
        eventos(cliente, cfg)


if __name__ == "__main__":
    main()
