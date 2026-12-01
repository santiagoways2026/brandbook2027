#!/usr/bin/env python3
"""Baja de Search Console cómo está posicionada cada página del catálogo.

Escribe datos/rankings.json, que es lo que alimenta el bloque «En Google» del
desplegable de cada página. Credenciales: las mismas OAuth de ga4.py.

Uso:
    python radar-blogs/scripts/gsc.py
    python radar-blogs/scripts/gsc.py --dias 28 --min-impresiones 50
    python radar-blogs/scripts/gsc.py --sin-consultas     (solo los totales, rápido)

Qué guarda, y por qué tan poco. Una URL de blog sale en más de cien consultas
distintas; guardarlas todas serían ciento cuarenta mil filas y el panel no se
podría ni compartir. Por cada URL se queda con los totales, el reparto de
posiciones y un puñado de consultas: las que más clics traen y las que están a
un paso del top.

Ojo al leerlo junto al resto del panel: los clics de aquí son solo búsqueda
orgánica de Google, mientras que los usuarios de GA4 incluyen pago, directo y
referencia. No son la misma cosa y no se restan.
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

# Cuántas consultas se guardan por URL.
TOP_CONSULTAS = 4
CERCA_CONSULTAS = 3
# «A un paso»: ya sales en la primera o segunda página pero casi nadie te pulsa.
CERCA_DESDE, CERCA_HASTA = 4.0, 15.0


def api():
    sys.path.insert(0, SCRIPTS_SEO)
    try:
        from google_auth import get_oauth_credentials, SCOPES
    except ImportError:
        sys.exit(f"No encuentro google_auth.py en {SCRIPTS_SEO}")
    from googleapiclient.discovery import build
    cred = get_oauth_credentials([SCOPES["gsc_readonly"]])
    if not cred:
        sys.exit("Sin credenciales. Revisa ~/.config/claude-seo/ o vuelve a "
                 "autorizar con google_auth.py --auth")
    return build("searchconsole", "v1", credentials=cred)


def lee_json(nombre):
    with open(os.path.join(DATOS, nombre), encoding="utf-8") as f:
        return json.load(f)


def normaliza(ruta):
    ruta = str(ruta or "").split("?")[0].split("#")[0]
    if ruta.startswith("http"):
        ruta = "/" + ruta.split("/", 3)[3] if ruta.count("/") > 2 else "/"
    return ruta.rstrip("/").lower() or "/"


def consulta(cliente, sitio, cuerpo, tope=200000):
    """Search Analytics pagina de 25.000 en 25.000."""
    filas = []
    inicio = 0
    while len(filas) < tope:
        cuerpo = dict(cuerpo, rowLimit=25000, startRow=inicio)
        r = cliente.searchanalytics().query(siteUrl=sitio, body=cuerpo).execute()
        trozo = r.get("rows", [])
        filas.extend(trozo)
        if len(trozo) < 25000:
            break
        inicio += len(trozo)
    return filas


def totales_por_pagina(cliente, sitio, ini, fin):
    """Totales por URL, sumando variantes y dejando fuera los anclajes.

    Dos cosas que hay que hacer con cuidado:

    Google reporta aparte las URLs con ancla (…/pagina/#Una_seccion), que son
    los enlaces a secciones que a veces enseña bajo un resultado. En este sitio
    son el 4 % de los clics pero el 22 % de las impresiones: meterlas hundiría
    el CTR de media web y no miden la misma superficie. Fuera.

    Lo que sí hay que sumar son las variantes de la misma URL: con barra final
    y sin ella, o con parámetros de campaña pegados. Si en vez de sumarlas se
    machacan, la última gana y puede ser la que trae cero clics.
    """
    acumulado = {}
    anclajes = 0
    for x in consulta(cliente, sitio, {
            "startDate": ini, "endDate": fin, "dimensions": ["page"]}):
        url = x["keys"][0]
        if "#" in url:
            anclajes += 1
            continue
        clave = normaliza(url)
        celda = acumulado.setdefault(clave, {"clics": 0, "impresiones": 0, "peso": 0.0})
        celda["clics"] += int(x["clicks"])
        celda["impresiones"] += int(x["impressions"])
        celda["peso"] += float(x["position"]) * int(x["impressions"])

    salida = {}
    for clave, c in acumulado.items():
        salida[clave] = {
            "clics": c["clics"],
            "impresiones": c["impresiones"],
            # Ponderada por impresiones: promediar posiciones a pelo daría el
            # mismo peso a una variante con tres impresiones que a una con mil.
            "posicion": c["peso"] / c["impresiones"] if c["impresiones"] else 0.0,
        }
    return salida, anclajes


def consultas_de(cliente, sitio, url, ini, fin):
    return consulta(cliente, sitio, {
        "startDate": ini, "endDate": fin, "dimensions": ["query"],
        "dimensionFilterGroups": [{"filters": [
            {"dimension": "page", "operator": "equals", "expression": url}]}],
    }, tope=25000)


def main():
    p = argparse.ArgumentParser(description="Search Console para el radar de blogs")
    p.add_argument("--dias", type=int, default=None, help="largo de la ventana (por defecto 28)")
    p.add_argument("--min-impresiones", type=int, default=None, dest="min_impresiones",
                   help="por debajo de esto no se piden las consultas de una URL")
    p.add_argument("--sin-consultas", action="store_true", dest="sin_consultas",
                   help="solo totales y reparto de posiciones")
    p.add_argument("--solo-totales", action="store_true", dest="solo_totales",
                   help="rehace los totales y conserva las consultas ya descargadas")
    a = p.parse_args()

    cfg = lee_json("config.json")
    g = cfg.get("gsc") or {}
    sitio = g.get("sitio")
    if not sitio:
        sys.exit('Falta el bloque "gsc" con "sitio" en datos/config.json.')
    dias = a.dias or g.get("dias", 28)
    minimo = a.min_impresiones if a.min_impresiones is not None else g.get("minImpresiones", 50)

    paginas_doc = lee_json("paginas.json")
    dominio = paginas_doc["dominio"]
    idiomas = paginas_doc["idiomas"]

    # ruta normalizada -> (índice de página, índice de idioma, url completa)
    mapa = {}
    for i, pg in enumerate(paginas_doc["paginas"]):
        for idioma, url in pg["urls"].items():
            if idioma in idiomas:
                mapa[normaliza(url.replace(dominio, ""))] = (i, idiomas.index(idioma), url)

    # GSC va con dos o tres días de retraso: se descarta lo más reciente.
    fin = date.today() - timedelta(days=3)
    ini = fin - timedelta(days=dias - 1)
    fin_prev = ini - timedelta(days=1)
    ini_prev = fin_prev - timedelta(days=dias - 1)

    cliente = api()
    print(f"Search Console · {sitio}")
    print(f"  ventana  : {ini} a {fin}")
    print(f"  anterior : {ini_prev} a {fin_prev}\n")

    print("Totales por página...")
    ahora, anclajes = totales_por_pagina(cliente, sitio, ini.isoformat(), fin.isoformat())
    antes, _ = totales_por_pagina(cliente, sitio, ini_prev.isoformat(), fin_prev.isoformat())
    print(f"  URLs con datos en el sitio: {len(ahora)} (antes {len(antes)})")
    print(f"  filas de anclaje descartadas: {anclajes}")

    delCatalogo = {r: v for r, v in ahora.items() if r in mapa}
    print(f"  de ellas, del catálogo    : {len(delCatalogo)}")

    # ── Consultas, solo donde hay volumen que merezca la pena ──────────────
    consultas_por_celda = {}
    reparto = {}
    candidatas = sorted(
        (r for r, v in delCatalogo.items() if v["impresiones"] >= minimo),
        key=lambda r: -delCatalogo[r]["impresiones"])

    if a.solo_totales:
        # Los totales son dos peticiones; las consultas, casi mil. Si solo hay
        # que rehacer lo primero, se reaprovecha lo segundo del archivo que ya
        # existe en vez de volver a pedirlo todo.
        try:
            viejo = lee_json("rankings.json")
            consultas_por_celda = viejo.get("consultas", {})
            reparto = viejo.get("reparto", {})
            print(f"\nConservando {len(consultas_por_celda)} desgloses de consultas ya descargados.")
        except FileNotFoundError:
            sys.exit("No hay rankings.json previo del que conservar las consultas.")
    elif a.sin_consultas:
        print("\nSaltando las consultas (--sin-consultas).")
    else:
        print(f"\nConsultas de {len(candidatas)} URLs con {minimo}+ impresiones...")
        for n, ruta in enumerate(candidatas, 1):
            i_pag, i_idioma, url = mapa[ruta]
            try:
                filas = consultas_de(cliente, sitio, url, ini.isoformat(), fin.isoformat())
            except Exception as e:
                print(f"  ! {url}: {e}")
                continue

            tramos = [0, 0, 0, 0]
            for x in filas:
                pos = x["position"]
                tramos[0 if pos <= 3 else 1 if pos <= 10 else 2 if pos <= 20 else 3] += 1
            reparto[f"{i_pag}|{i_idioma}"] = [len(filas)] + tramos

            porClics = sorted(filas, key=lambda z: (-z["clicks"], -z["impressions"]))[:TOP_CONSULTAS]
            cerca = sorted(
                (x for x in filas if CERCA_DESDE <= x["position"] <= CERCA_HASTA),
                key=lambda z: -z["impressions"])
            # Que no se repita arriba y abajo.
            yaEstan = {x["keys"][0] for x in porClics}
            cerca = [x for x in cerca if x["keys"][0] not in yaEstan][:CERCA_CONSULTAS]

            fila = lambda x: [x["keys"][0][:90], int(x["clicks"]), int(x["impressions"]),
                              round(x["position"], 1)]
            consultas_por_celda[f"{i_pag}|{i_idioma}"] = {
                "top": [fila(x) for x in porClics],
                "cerca": [fila(x) for x in cerca],
            }
            if n % 50 == 0:
                print(f"  {n}/{len(candidatas)}")

    # ── Salida ─────────────────────────────────────────────────────────────
    filas = []
    for ruta, v in delCatalogo.items():
        i_pag, i_idioma, _ = mapa[ruta]
        prev = antes.get(ruta)
        filas.append([
            i_pag, i_idioma,
            v["clics"], v["impresiones"], round(v["posicion"], 1),
            prev["clics"] if prev else -1,
            prev["impresiones"] if prev else -1,
            round(prev["posicion"], 1) if prev else -1,
        ])
    filas.sort()

    salida = {
        "fuente": "gsc",
        "actualizado": date.today().isoformat(),
        "sitio": sitio,
        "ventana": {"desde": ini.isoformat(), "hasta": fin.isoformat(), "dias": dias},
        "ventanaPrevia": {"desde": ini_prev.isoformat(), "hasta": fin_prev.isoformat()},
        "minImpresiones": minimo,
        "nota": ("Solo búsqueda orgánica de Google. No se puede comparar con los usuarios "
                 "de GA4, que incluyen pago, directo y referencia."),
        "anclajesDescartados": anclajes,
        "claves": ["clics", "impresiones", "posicion", "clicsPrev", "impresionesPrev", "posicionPrev"],
        "idiomas": idiomas,
        "paginas": [pg["id"] for pg in paginas_doc["paginas"]],
        "reparto": reparto,
        "consultas": consultas_por_celda,
        "filas": filas,
    }

    ruta_salida = os.path.join(DATOS, "rankings.json")
    with open(ruta_salida, "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")

    peso = os.path.getsize(ruta_salida) / 1024
    clics = sum(f[2] for f in filas)
    impresiones = sum(f[3] for f in filas)
    print(f"\nrankings.json: {len(filas)} filas, {len(consultas_por_celda)} con consultas, "
          f"{peso:.0f} KB")
    print(f"El catálogo suma {clics:,} clics y {impresiones:,} impresiones en la ventana."
          .replace(",", "."))


if __name__ == "__main__":
    main()
