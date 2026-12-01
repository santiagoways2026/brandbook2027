#!/usr/bin/env python3
"""Reproduce los números de DIAGNOSTICO.md a partir de Search Console.

No gasta créditos de Semrush: todo sale de Search Console, que es gratis. Lo que
sí necesita es `plataforma.json`, para saber qué keywords vigilamos en cada
mercado, así que hay que haber pasado antes por normalizar.py.

    python rankings/scripts/diagnostico.py
    python rankings/scripts/diagnostico.py --parte idiomas

Partes:
  cesta     posición media mes a mes con una cesta fija de keywords
  dia       serie diaria del sitio, para localizar escalones
  paginas   qué páginas ganan y pierden entre dos meses
  idiomas   cuánto se comen las páginas de otros idiomas a las del mercado
"""

import argparse
import collections
import json
import os
import sys
from datetime import date, timedelta

SCRIPTS = os.path.expanduser(r"~/.claude/skills/seo/scripts")
SITIO = "https://santiagoways.com/"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATAFORMA = os.path.join(RAIZ, "datos", "plataforma.json")

PAIS = {"es": "esp", "uk": "gbr", "us": "usa", "de": "deu", "it": "ita", "pt": "prt"}
# Idioma que le toca a cada mercado; lo demás que aparezca ahí es canibalizacion.
PROPIO = {"esp": "es", "gbr": "en", "usa": "en", "deu": "de", "ita": "it", "prt": "pt"}


def api():
    sys.path.insert(0, SCRIPTS)
    try:
        from google_auth import get_oauth_credentials, SCOPES
    except ImportError:
        print(f"No encuentro google_auth.py en {SCRIPTS}", file=sys.stderr)
        sys.exit(2)
    from googleapiclient.discovery import build
    cred = get_oauth_credentials([SCOPES["gsc_readonly"]])
    return build("searchconsole", "v1", credentials=cred, cache_discovery=False)


def consulta(svc, ini, fin, dims, pais=None, limite=25000, inicio=0):
    cuerpo = {"startDate": ini, "endDate": fin, "dimensions": dims,
              "rowLimit": limite, "startRow": inicio, "dataState": "final"}
    if pais:
        cuerpo["dimensionFilterGroups"] = [{"filters": [
            {"dimension": "country", "operator": "equals", "expression": pais}]}]
    return svc.searchanalytics().query(siteUrl=SITIO, body=cuerpo).execute().get("rows", [])


def idioma(url):
    p = url.replace("https://santiagoways.com", "").split("/")
    return p[1] if len(p) > 1 and len(p[1]) == 2 else "?"


def plataforma():
    if not os.path.isfile(PLATAFORMA):
        print("Falta plataforma.json: ejecuta antes normalizar.py", file=sys.stderr)
        sys.exit(1)
    with open(PLATAFORMA, encoding="utf-8") as fh:
        return json.load(fh)


def meses_entre(desde, hasta):
    a1, m1 = (int(x) for x in desde.split("-"))
    a2, m2 = (int(x) for x in hasta.split("-"))
    out, a, m = [], a1, m1
    while (a, m) <= (a2, m2):
        out.append(f"{a}-{m:02d}")
        m += 1
        if m == 13:
            a, m = a + 1, 1
    return out


# --- partes ---------------------------------------------------------------

def parte_cesta(svc, args):
    """La comparación honesta: las mismas keywords en todos los meses."""
    plat = plataforma()
    meses = meses_entre(args.desde, args.hasta)
    print("Posición media mes a mes, cesta fija (solo keywords con dato en todos los meses)")
    print(f"{'mercado':<14}" + "".join(f"{m[2:]:>8}" for m in meses))
    for m in plat["mercados"]:
        pa = PAIS[m["cod"]].upper()
        datos = {}
        for mes in meses:
            ini = mes + "-01"
            a, mm = (int(x) for x in mes.split("-"))
            ult = (date(a + (mm == 12), (mm % 12) + 1, 1) - timedelta(days=1))
            fin = min(ult, date.today() - timedelta(days=3)).isoformat()
            if fin < ini:
                continue
            filas = consulta(svc, ini, fin, ["query"], PAIS[m["cod"]])
            datos[mes] = {r["keys"][0].strip().lower(): r["position"] for r in filas}
        suyas = {k["kw"].strip().lower() for k in m["keywords"]}
        fijas = [k for k in suyas if all(k in datos.get(mes, {}) for mes in datos)]
        if len(fijas) < 8:
            print(f"{m['nombre'][:13]:<14}  (solo {len(fijas)} keywords constantes)")
            continue
        fila = [sum(datos[mes][k] for k in fijas) / len(fijas) for mes in meses if mes in datos]
        print(f"{m['nombre'][:13]:<14}" + "".join(f"{x:>8.1f}" for x in fila) + f"   n={len(fijas)}")


def parte_dia(svc, args):
    """Un escalón de un día apunta a algo técnico o a un cambio de algoritmo."""
    print(f"Serie diaria del sitio entero, {args.desde_dia} a {args.hasta_dia}")
    filas = sorted(consulta(svc, args.desde_dia, args.hasta_dia, ["date"]), key=lambda r: r["keys"][0])
    previa = None
    for r in filas:
        salto = ""
        if previa is not None and r["position"] - previa > 0.8:
            salto = f"   <-- salta {r['position'] - previa:+.2f}"
        print(f"  {r['keys'][0]}  clics {r['clicks']:>6}  impr {r['impressions']:>8}  "
              f"pos {r['position']:>6.2f}{salto}")
        previa = r["position"]


def parte_paginas(svc, args):
    print(f"Páginas que más se mueven entre {args.mes_a} y {args.mes_b} ({args.pais})")

    def mes(etq):
        a, m = (int(x) for x in etq.split("-"))
        ult = (date(a + (m == 12), (m % 12) + 1, 1) - timedelta(days=1)).isoformat()
        return {r["keys"][0]: (r["clicks"], r["position"], r["impressions"])
                for r in consulta(svc, f"{etq}-01", ult, ["page"], args.pais)}

    a, b = mes(args.mes_a), mes(args.mes_b)
    mov = []
    for u, (c0, p0, i0) in a.items():
        c1, p1, _ = b.get(u, (0, None, 0))
        if i0 >= 500:
            mov.append((c1 - c0, u, c0, c1, p0, p1))
    mov.sort()
    for etiqueta, trozo in (("pierden", mov[:12]), ("ganan", mov[-6:][::-1])):
        print(f"  -- más {etiqueta} --")
        for d, u, c0, c1, p0, p1 in trozo:
            print(f"  {c0:>5} -> {c1:<5} ({d:>6})  pos {p0:>5.1f} -> {(p1 or 0):>5.1f}  "
                  f"{u.replace('https://santiagoways.com', '')[:66]}")


def parte_idiomas(svc, args):
    """Lo que más mueve: paginas de un idioma apareciendo en otro mercado."""
    print(f"Canibalización entre idiomas, {args.desde_dia} a {args.hasta_dia}\n")
    for pais, propio in PROPIO.items():
        if pais == "usa":
            continue                      # mismo idioma que gbr, no aporta
        filas, inicio = [], 0
        while True:
            lote = consulta(svc, args.desde_dia, args.hasta_dia, ["query", "page"], pais, 25000, inicio)
            filas.extend(lote)
            if len(lote) < 25000 or inicio >= 75000:
                break
            inicio += 25000

        porq = collections.defaultdict(list)
        for r in filas:
            porq[r["keys"][0]].append((idioma(r["keys"][1]), r["impressions"], r["position"], r["keys"][1]))

        mezcladas = {k: v for k, v in porq.items() if len({x[0] for x in v}) > 1}
        imp_ajeno = sum(x[1] for v in mezcladas.values() for x in v if x[0] != propio)
        imp_total = sum(r["impressions"] for r in filas)

        peor = []
        for k, v in mezcladas.items():
            pos_propia = min((x[2] for x in v if x[0] == propio), default=None)
            ajeno = min(((x[2], x[0]) for x in v if x[0] != propio), default=None)
            if pos_propia and ajeno and ajeno[0] < pos_propia:
                peor.append((sum(x[1] for x in v), k, pos_propia, ajeno))

        print(f"### {pais.upper()} (idioma propio /{propio}/)")
        print(f"  {len(porq)} consultas, {len(mezcladas)} con varios idiomas nuestros")
        print(f"  impresiones en idioma ajeno: {imp_ajeno:,} de {imp_total:,} "
              f"({100 * imp_ajeno / imp_total if imp_total else 0:.1f}%)")
        print(f"  consultas donde el idioma ajeno rankea MEJOR: {len(peor)}")
        peor.sort(reverse=True)
        for imp, k, pp, (ap, al) in peor[:6]:
            print(f"    {k[:40]:<42} propio {pp:>5.1f} | /{al}/ {ap:>5.1f}  ({imp:,} impr)")
        print()


PARTES = {"cesta": parte_cesta, "dia": parte_dia, "paginas": parte_paginas, "idiomas": parte_idiomas}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--parte", choices=list(PARTES) + ["todo"], default="todo")
    ap.add_argument("--desde", default="2025-08", help="primer mes para la cesta fija")
    ap.add_argument("--hasta", default=date.today().strftime("%Y-%m"))
    ap.add_argument("--desde-dia", default="2026-04-12")
    ap.add_argument("--hasta-dia", default="2026-05-10")
    ap.add_argument("--mes-a", default="2026-04")
    ap.add_argument("--mes-b", default="2026-06")
    ap.add_argument("--pais", default="esp")
    args = ap.parse_args()

    svc = api()
    for nombre in ([args.parte] if args.parte != "todo" else list(PARTES)):
        print(f"\n{'=' * 70}\n{nombre.upper()}\n{'=' * 70}")
        PARTES[nombre](svc, args)


if __name__ == "__main__":
    main()
