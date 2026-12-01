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

# Cuántas consultas se guardan por URL y país.
TOP_CONSULTAS = 4
CERCA_CONSULTAS = 3
# «A un paso»: ya sales en la primera o segunda página pero casi nadie te pulsa.
CERCA_DESDE, CERCA_HASTA = 4.0, 15.0

# Hay 229 países en los datos y 34 concentran el 95 % de los clics, así que no
# tiene sentido guardarlos todos por URL: se guarda un top 10 por página.
#
# Seis van siempre, aunque esa página concreta venda poco allí: son los mercados
# que se miran. Sin esto, una página con mucho tráfico latinoamericano dejaría
# fuera a Reino Unido o Portugal y no se podría comparar entre páginas.
PAISES_TOTALES = 10
PAISES_FIJOS = ("esp", "gbr", "usa", "deu", "prt", "ita")
# El desglose de consultas es lo que ocupa, así que solo para los países con
# volumen suficiente como para que la lista diga algo.
PAISES_CONSULTAS = 6
MIN_IMPRESIONES_CONSULTAS = 30

NOMBRES_PAIS = {
    "esp": "España", "usa": "Estados Unidos", "deu": "Alemania", "ita": "Italia",
    "prt": "Portugal", "gbr": "Reino Unido", "mex": "México", "bra": "Brasil",
    "can": "Canadá", "arg": "Argentina", "aus": "Australia", "irl": "Irlanda",
    "fra": "Francia", "nld": "Países Bajos", "che": "Suiza", "aut": "Austria",
    "bel": "Bélgica", "col": "Colombia", "chl": "Chile", "per": "Perú",
    "ury": "Uruguay", "ven": "Venezuela", "ecu": "Ecuador", "cri": "Costa Rica",
    "pan": "Panamá", "dom": "Rep. Dominicana", "gtm": "Guatemala", "pry": "Paraguay",
    "bol": "Bolivia", "cub": "Cuba", "pol": "Polonia", "swe": "Suecia",
    "nor": "Noruega", "dnk": "Dinamarca", "fin": "Finlandia", "cze": "Chequia",
    "hun": "Hungría", "rou": "Rumanía", "grc": "Grecia", "tur": "Turquía",
    "isr": "Israel", "zaf": "Sudáfrica", "nzl": "Nueva Zelanda", "jpn": "Japón",
    "kor": "Corea del Sur", "chn": "China", "ind": "India", "rus": "Rusia",
    "ukr": "Ucrania", "mar": "Marruecos", "sgp": "Singapur", "phl": "Filipinas",
    "hrv": "Croacia", "pri": "Puerto Rico", "ago": "Angola", "lux": "Luxemburgo",
    "bgd": "Bangladés", "mys": "Malasia", "moz": "Mozambique", "mlt": "Malta",
    "idn": "Indonesia", "tha": "Tailandia", "est": "Estonia", "and": "Andorra",
    "svk": "Eslovaquia", "vnm": "Vietnam", "alb": "Albania", "svn": "Eslovenia",
    "are": "Emiratos Árabes", "pak": "Pakistán", "egy": "Egipto", "tun": "Túnez",
    "ltu": "Lituania", "bgr": "Bulgaria", "slv": "El Salvador", "smr": "San Marino",
    "hnd": "Honduras", "sau": "Arabia Saudí", "aze": "Azerbaiyán", "cpv": "Cabo Verde",
    "irn": "Irán", "hkg": "Hong Kong", "cyp": "Chipre", "bfa": "Burkina Faso",
    "dza": "Argelia", "blr": "Bielorrusia", "bih": "Bosnia", "arm": "Armenia",
    "jor": "Jordania", "cuw": "Curazao", "srb": "Serbia", "ken": "Kenia",
    "nic": "Nicaragua", "lva": "Letonia", "isl": "Islandia", "qat": "Catar",
    "mlt2": "Malta", "geo": "Georgia", "lka": "Sri Lanka", "npl": "Nepal",
    "nga": "Nigeria", "gha": "Ghana", "tza": "Tanzania", "uga": "Uganda",
    "mkd": "Macedonia del Norte", "mne": "Montenegro", "mda": "Moldavia",
    "kaz": "Kazajistán", "uzb": "Uzbekistán", "twn": "Taiwán", "mac": "Macao",
    "guy": "Guyana", "blz": "Belice", "jam": "Jamaica", "tto": "Trinidad y Tobago",
    "bhs": "Bahamas", "brb": "Barbados", "guf": "Guayana Francesa",
    "glp": "Guadalupe", "mtq": "Martinica", "reu": "Reunión", "myt": "Mayotte",
    "ncl": "Nueva Caledonia", "pyf": "Polinesia Francesa", "mco": "Mónaco",
    "lie": "Liechtenstein", "gib": "Gibraltar", "gum": "Guam", "vir": "Islas Vírgenes",
    "cmr": "Camerún", "tgo": "Togo", "irq": "Irak", "caf": "Rep. Centroafricana",
    "mdv": "Maldivas", "mdg": "Madagascar", "som": "Somalia", "gnb": "Guinea-Bisáu",
    "lbn": "Líbano",
    # Google agrupa aquí lo que no sabe situar. No es un país.
    "zzz": "Región desconocida",
}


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
    """Consultas de una URL, cruzadas por país.

    Pedir «consulta y país» en vez de solo «consulta» no cuesta ninguna
    petición más, solo el doble de filas, y es lo que permite responder «¿qué
    me buscan en México?» además de «¿qué me buscan?».
    """
    return consulta(cliente, sitio, {
        "startDate": ini, "endDate": fin, "dimensions": ["query", "country"],
        "dimensionFilterGroups": [{"filters": [
            {"dimension": "page", "operator": "equals", "expression": url}]}],
    }, tope=50000)


def resume(filas_consulta):
    """De las filas «consulta × país» de una URL saca lo que se guarda.

    Devuelve un diccionario país -> {totales, reparto, consultas}, con la clave
    especial «todos» que suma los países. Cada consulta aparece una vez por
    país, así que para «todos» hay que volver a juntarlas por texto.
    """
    por_pais = defaultdict(list)
    for x in filas_consulta:
        por_pais[x["keys"][1]].append(x)

    # «todos»: la misma consulta sumada entre países.
    juntas = {}
    for x in filas_consulta:
        q = x["keys"][0]
        c = juntas.setdefault(q, {"keys": [q], "clicks": 0, "impressions": 0, "peso": 0.0})
        c["clicks"] += x["clicks"]
        c["impressions"] += x["impressions"]
        c["peso"] += x["position"] * x["impressions"]
    for c in juntas.values():
        c["position"] = c["peso"] / c["impressions"] if c["impressions"] else 0.0
    por_pais["todos"] = list(juntas.values())

    salida = {}
    for pais, filas in por_pais.items():
        clics = sum(x["clicks"] for x in filas)
        impresiones = sum(x["impressions"] for x in filas)
        peso = sum(x["position"] * x["impressions"] for x in filas)
        tramos = [0, 0, 0, 0]
        for x in filas:
            pos = x["position"]
            tramos[0 if pos <= 3 else 1 if pos <= 10 else 2 if pos <= 20 else 3] += 1
        salida[pais] = {
            "t": [clics, impresiones, round(peso / impresiones if impresiones else 0, 1)],
            "r": [len(filas)] + tramos,
            "filas": filas,
        }
    return salida


def elige_consultas(filas):
    """Las cuatro que más clics traen y tres que están a un paso, sin repetir."""
    fila = lambda x: [x["keys"][0][:90], int(x["clicks"]), int(x["impressions"]),
                      round(x["position"], 1)]
    top = sorted(filas, key=lambda z: (-z["clicks"], -z["impressions"]))[:TOP_CONSULTAS]
    ya = {x["keys"][0] for x in top}
    cerca = [x for x in sorted(
        (x for x in filas if CERCA_DESDE <= x["position"] <= CERCA_HASTA),
        key=lambda z: -z["impressions"]) if x["keys"][0] not in ya][:CERCA_CONSULTAS]
    return {"top": [fila(x) for x in top], "cerca": [fila(x) for x in cerca]}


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

    # ── Consultas y países, solo donde hay volumen que merezca la pena ─────
    celdas = {}
    candidatas = sorted(
        (r for r, v in delCatalogo.items() if v["impresiones"] >= minimo),
        key=lambda r: -delCatalogo[r]["impresiones"])

    if a.solo_totales:
        # Los totales son dos peticiones; las consultas, casi mil. Si solo hay
        # que rehacer lo primero, se reaprovecha lo segundo del archivo que ya
        # existe en vez de volver a pedirlo todo.
        try:
            viejo = lee_json("rankings.json")
            celdas = viejo.get("celdas", {})
            print(f"\nConservando el desglose de {len(celdas)} URLs ya descargado.")
        except FileNotFoundError:
            sys.exit("No hay rankings.json previo del que conservar el desglose.")
    elif a.sin_consultas:
        print("\nSaltando el desglose (--sin-consultas).")
    else:
        print(f"\nConsultas y países de {len(candidatas)} URLs con {minimo}+ impresiones...")
        for n, ruta in enumerate(candidatas, 1):
            i_pag, i_idioma, url = mapa[ruta]
            try:
                filas = consultas_de(cliente, sitio, url, ini.isoformat(), fin.isoformat())
            except Exception as e:
                print(f"  ! {url}: {e}")
                continue
            if not filas:
                continue

            resumen = resume(filas)

            # Top 10 por página: primero los seis fijos que tengan algún dato,
            # después los que más impresiones traen hasta completar.
            ordenados = sorted(
                ((p, v) for p, v in resumen.items() if p != "todos"),
                key=lambda kv: -kv[1]["t"][1])
            elegidos = [(p, v) for p, v in ordenados if p in PAISES_FIJOS]
            for p, v in ordenados:
                if len(elegidos) >= PAISES_TOTALES:
                    break
                if p not in PAISES_FIJOS:
                    elegidos.append((p, v))
            elegidos.sort(key=lambda kv: -kv[1]["t"][1])

            celda = {"todos": {"t": resumen["todos"]["t"], "r": resumen["todos"]["r"],
                               "q": elige_consultas(resumen["todos"]["filas"])}}
            conConsultas = 0
            for pais, v in elegidos:
                entrada = {"t": v["t"], "r": v["r"]}
                if conConsultas < PAISES_CONSULTAS and v["t"][1] >= MIN_IMPRESIONES_CONSULTAS:
                    entrada["q"] = elige_consultas(v["filas"])
                    conConsultas += 1
                celda[pais] = entrada

            celdas[f"{i_pag}|{i_idioma}"] = celda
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
        "nombresPais": {p: NOMBRES_PAIS.get(p, p.upper())
                        for celda in celdas.values() for p in celda if p != "todos"},
        "celdas": celdas,
        "filas": filas,
    }

    ruta_salida = os.path.join(DATOS, "rankings.json")
    with open(ruta_salida, "w", encoding="utf-8") as f:
        json.dump(salida, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")

    peso = os.path.getsize(ruta_salida) / 1024
    clics = sum(f[2] for f in filas)
    impresiones = sum(f[3] for f in filas)
    print(f"\nrankings.json: {len(filas)} filas, {len(celdas)} con desglose, "
          f"{peso:.0f} KB")
    print(f"El catálogo suma {clics:,} clics y {impresiones:,} impresiones en la ventana."
          .replace(",", "."))


if __name__ == "__main__":
    main()
