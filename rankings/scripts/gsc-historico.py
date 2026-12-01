#!/usr/bin/env python3
"""Histórico de posiciones en Search Console, mes a mes y por país.

Existe porque Semrush no puede dar la evolución desde febrero: casi todas las
keywords se añadieron al Position Tracking después, así que su serie histórica
está vacía para ellas. Search Console sí guarda 16 meses de cualquier consulta
con impresiones, independientemente de cuándo se empezara a vigilar.

La posición de Search Console es una media ponderada por impresiones y mezcla
dispositivos y localizaciones, así que NO coincide con la de Semrush. Son dos
series distintas y en la plataforma se muestran como tales, nunca sumadas.

Credenciales: ~/.config/claude-seo/ (las mismas de magical-seo).
Propiedad: https://santiagoways.com/

Uso:
    python rankings/scripts/gsc-historico.py
    python rankings/scripts/gsc-historico.py --desde 2026-02 --hasta 2026-11
"""

import argparse
import calendar
import json
import os
import sys
from datetime import date

SCRIPTS = os.path.expanduser(r"~/.claude/skills/seo/scripts")
SITIO = "https://santiagoways.com/"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATAFORMA = os.path.join(RAIZ, "datos", "plataforma.json")
SALIDA = os.path.join(RAIZ, "datos", "gsc-historico.json")

# Los 6 mercados de Semrush, con el código ISO-3 que usa Search Console.
PAISES = {"es": "esp", "uk": "gbr", "us": "usa", "de": "deu", "it": "ita", "pt": "prt"}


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


def meses(desde, hasta):
    a1, m1 = (int(x) for x in desde.split("-"))
    a2, m2 = (int(x) for x in hasta.split("-"))
    out = []
    a, m = a1, m1
    while (a, m) <= (a2, m2):
        ult = calendar.monthrange(a, m)[1]
        ini = date(a, m, 1)
        fin = min(date(a, m, ult), date.today())
        if ini <= fin:
            out.append((f"{a}-{m:02d}", ini.isoformat(), fin.isoformat()))
        m += 1
        if m == 13:
            a, m = a + 1, 1
    return out


def consulta(svc, ini, fin, pais, limite=25000):
    """Todas las filas query de un país en un rango, paginando."""
    filas, inicio = [], 0
    while True:
        cuerpo = {
            "startDate": ini, "endDate": fin,
            "dimensions": ["query"],
            "dimensionFilterGroups": [{"filters": [
                {"dimension": "country", "operator": "equals", "expression": pais}
            ]}],
            "rowLimit": limite, "startRow": inicio, "dataState": "final",
        }
        r = svc.searchanalytics().query(siteUrl=SITIO, body=cuerpo).execute()
        lote = r.get("rows", [])
        filas.extend(lote)
        if len(lote) < limite or inicio >= 100000:
            break
        inicio += limite
    return filas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--desde", default="2026-02")
    ap.add_argument("--hasta", default=date.today().strftime("%Y-%m"))
    ap.add_argument("--salida", default=SALIDA)
    args = ap.parse_args()

    if not os.path.isfile(PLATAFORMA):
        print("Falta plataforma.json: ejecuta antes normalizar.py", file=sys.stderr)
        sys.exit(1)
    with open(PLATAFORMA, encoding="utf-8") as fh:
        plat = json.load(fh)

    # Las keywords que nos interesan, por mercado, para no arrastrar todo GSC.
    quiere = {}
    for m in plat["mercados"]:
        pais = PAISES.get(m["cod"])
        if pais:
            quiere.setdefault(pais, set()).update(k["kw"].strip().lower() for k in m["keywords"])

    svc = api()
    lista = meses(args.desde, args.hasta)
    datos, vistas = {}, 0

    for pais, kws in quiere.items():
        for etiqueta, ini, fin in lista:
            try:
                filas = consulta(svc, ini, fin, pais)
            except Exception as e:                      # noqa: BLE001
                print(f"  {pais} {etiqueta}: error {e}", file=sys.stderr)
                continue
            encontradas = 0
            for f in filas:
                kw = f["keys"][0].strip().lower()
                if kw not in kws:
                    continue
                encontradas += 1
                datos.setdefault(kw, {}).setdefault(pais.upper(), {})[etiqueta] = [
                    round(f.get("position", 0), 2),
                    int(f.get("impressions", 0)),
                    int(f.get("clicks", 0)),
                ]
            vistas += encontradas
            print(f"  {pais} {etiqueta}: {len(filas)} consultas, {encontradas} nuestras")

    salida = {
        "generado": date.today().isoformat(),
        "propiedad": SITIO,
        "meses": [m[0] for m in lista],
        "paises": {k.upper(): v for v, k in PAISES.items()},
        "nota": "Posicion media ponderada por impresiones de Search Console. No comparable con Semrush.",
        "datos": datos,
    }
    os.makedirs(os.path.dirname(args.salida), exist_ok=True)
    with open(args.salida, "w", encoding="utf-8") as fh:
        json.dump(salida, fh, ensure_ascii=False, separators=(",", ":"))

    print(f"\n{args.salida}  {os.path.getsize(args.salida)//1024} KB")
    print(f"{len(datos)} keywords con histórico, {vistas} puntos mes-país")


if __name__ == "__main__":
    main()
