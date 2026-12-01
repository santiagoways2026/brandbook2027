#!/usr/bin/env python3
"""Reconstruye el volcado de series mensuales desde los trozos de texto.

Apaño para cuando Chrome bloquea la descarga del extractor y hay que traer los
datos por otra vía: cada mercado llega como una línea de posiciones separadas
por «,» y registros separados por «;», con las keywords ordenadas
alfabéticamente. El nombre no viaja, se reconstruye ordenando igual la lista
que ya está en plataforma.json.

Genera el mismo semrush-series-AAAAMMDD.json que produciría el extractor, así
que a partir de ahí todo sigue el camino normal.

    python -I rankings/scripts/fusionar-series.py
"""

import json
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TROZOS = os.path.join(RAIZ, "datos", "crudo", "_trozos")
PLATAFORMA = os.path.join(RAIZ, "datos", "plataforma.json")
SALIDA = os.path.join(RAIZ, "datos", "crudo", "semrush-series-20261130.json")

HITOS = {
    "es": ["20260225", "20260325", "20260429", "20260527", "20260624",
           "20260729", "20260826", "20260930", "20261031", "20261130"],
    "uk": ["20260325", "20260429", "20260527", "20260624", "20260729",
           "20260826", "20260930", "20261031", "20261130"],
}
for c in ("us", "de", "it", "pt"):
    HITOS[c] = HITOS["uk"]

ESPERADO = {"es": 225, "uk": 87, "us": 142, "de": 70, "it": 42, "pt": 51}


def main():
    with open(PLATAFORMA, encoding="utf-8") as fh:
        plat = json.load(fh)
    por_cod = {m["cod"]: m for m in plat["mercados"]}

    salida = {"generado": "2026-11-30", "rango": {"min": "20260225", "max": "20261130"}, "mercados": {}}
    fallos = 0

    for cod, hitos in HITOS.items():
        ruta = os.path.join(TROZOS, cod + ".txt")
        if not os.path.isfile(ruta):
            print(f"falta {ruta}", file=sys.stderr)
            sys.exit(1)
        with open(ruta, encoding="utf-8") as fh:
            crudo = fh.read().strip()

        registros = crudo.split(";")
        # El orden del navegador fue Object.keys(series).sort(), que compara
        # code units UTF-16; para texto del plano basico coincide con el
        # sorted() de Python, asi que las dos listas se alinean.
        nombres = sorted(k["kw"] for k in por_cod[cod]["keywords"])

        if len(registros) != ESPERADO[cod] or len(nombres) != ESPERADO[cod]:
            print(f"{cod}: {len(registros)} registros y {len(nombres)} keywords, "
                  f"esperaba {ESPERADO[cod]}", file=sys.stderr)
            sys.exit(1)

        series = {}
        for nombre, reg in zip(nombres, registros):
            valores = reg.split(",")
            if len(valores) != len(hitos):
                print(f"{cod}/{nombre}: {len(valores)} valores, esperaba {len(hitos)}", file=sys.stderr)
                sys.exit(1)
            s = {}
            for fecha, v in zip(hitos, valores):
                if v:
                    s[fecha] = int(v)
            series[nombre] = s

        # Comprobacion fuerte: la ultima posicion de la serie tiene que ser la
        # misma que ya teniamos para hoy. Si el orden no cuadrara, esto falla.
        casan = choca = 0
        for k in por_cod[cod]["keywords"]:
            ultimo = series.get(k["kw"], {}).get(hitos[-1])
            if k["posFin"] is None and ultimo is None:
                casan += 1
            elif k["posFin"] == ultimo:
                casan += 1
            else:
                choca += 1
        fallos += choca
        print(f"  {cod}: {len(series)} keywords, {len(hitos)} hitos, "
              f"{casan} casan con la posicion de hoy, {choca} no")

        salida["mercados"][cod] = {"hitos": hitos, "series": series}

    with open(SALIDA, "w", encoding="utf-8") as fh:
        json.dump(salida, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"\n{SALIDA}  {os.path.getsize(SALIDA)//1024} KB")
    if fallos:
        print(f"ATENCION: {fallos} keywords no casan. Revisa la alineacion antes de usar esto.",
              file=sys.stderr)
        sys.exit(2)
    print("Todas las keywords casan: el orden es correcto.")


if __name__ == "__main__":
    main()
