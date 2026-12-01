#!/usr/bin/env python3
"""Convierte los volcados crudos de Semrush en el JSON que lee la plataforma.

Entrada:  rankings/datos/crudo/semrush-AAAAMMDD.json  (uno o varios)
Salida:   rankings/datos/plataforma.json

El crudo lo genera el extractor del navegador (rankings/scripts/extraer.js).
Aqui no se consulta nada: esto solo transforma y agrega, para que el calculo
sea auditable y repetible sin volver a tocar Semrush.

Uso:
    python -I rankings/scripts/normalizar.py
    python -I rankings/scripts/normalizar.py --crudo ruta/al/volcado.json
"""

import argparse
import json
import os
import sys
from datetime import datetime

NUESTRO = "santiagoways.com"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CRUDO = os.path.join(RAIZ, "datos", "crudo")
SALIDA = os.path.join(RAIZ, "datos", "plataforma.json")


def ultimo_crudo():
    """El volcado mas reciente por nombre de archivo."""
    if not os.path.isdir(CRUDO):
        return None
    vols = sorted(f for f in os.listdir(CRUDO)
                  if f.startswith("semrush-") and f.endswith(".json")
                  and not f.startswith("semrush-series-"))
    return os.path.join(CRUDO, vols[-1]) if vols else None


def ultimas_series():
    """El volcado de series mensuales por keyword, si lo hay."""
    if not os.path.isdir(CRUDO):
        return {}
    vols = sorted(f for f in os.listdir(CRUDO)
                  if f.startswith("semrush-series-") and f.endswith(".json"))
    if not vols:
        return {}
    with open(os.path.join(CRUDO, vols[-1]), encoding="utf-8") as fh:
        return json.load(fh).get("mercados", {})


def pos_en(dom, fecha):
    """Posicion de un dominio en una fecha. None si no rankea o no hay dato."""
    for p in dom.get("p", []):
        if p.get("f") == fecha:
            v = p.get("pos")
            return v if v and v > 0 else None
    return None


def dato_en(dom, fecha, campo):
    for p in dom.get("p", []):
        if p.get("f") == fecha:
            return p.get(campo) or 0
    return 0


def media(valores):
    valores = [v for v in valores if v is not None]
    return round(sum(valores) / len(valores), 2) if valores else None


def normaliza_mercado(m, ini, fin, series=None):
    """Un mercado: serie temporal, keywords con su antes y despues, y tags."""
    hitos = (series or {}).get("hitos", [])
    por_kw = (series or {}).get("series", {})
    nuestras = []
    for k in m["keywords"]:
        doms = {d["d"]: d for d in k.get("doms", [])}
        yo = doms.get(NUESTRO, {})
        p_ini, p_fin = pos_en(yo, ini), pos_en(yo, fin)
        # created_at marca si la keyword ya se seguia en febrero. Sin esa marca,
        # una keyword anadida en junio pareceria una mejora de la nada.
        alta = k.get("alta") or ""
        nueva = bool(alta and alta > ini)
        fila = {
            "kw": k["kw"],
            "tags": k.get("tags") or [],
            "vol": k.get("vol") or 0,
            "kd": k.get("kd"),
            "cpc": k.get("cpc"),
            "alta": alta,
            "nueva": nueva,
            "posIni": p_ini,
            "posFin": p_fin,
            "visFin": round(dato_en(yo, fin, "vis"), 5),
            "trFin": round(dato_en(yo, fin, "tr"), 2),
            "url": next((p.get("url") for p in yo.get("p", []) if p.get("f") == fin and p.get("url")), None),
            "rivales": {
                d["d"]: pos_en(d, fin) for d in k.get("doms", []) if d["d"] != NUESTRO
            },
            # Posicion de Semrush en cada hito mensual. None donde no rankeaba
            # o donde la keyword todavia no estaba en seguimiento.
            "hist": [por_kw.get(k["kw"], {}).get(f) for f in hitos] if hitos else None,
        }
        # El salto solo tiene sentido cuando hay dos posiciones que comparar.
        if p_ini and p_fin:
            fila["salto"] = p_ini - p_fin          # positivo = ha subido
            fila["estado"] = "mejora" if p_fin < p_ini else ("baja" if p_fin > p_ini else "igual")
        elif p_fin and not p_ini:
            fila["salto"] = None
            fila["estado"] = "entra"
        elif p_ini and not p_fin:
            fila["salto"] = None
            fila["estado"] = "sale"
        else:
            fila["salto"] = None
            fila["estado"] = "fuera"
        nuestras.append(fila)

    # Serie temporal por dominio, en arrays paralelos a "fechas".
    serie = {"fechas": m["serie"]["fechas"], "doms": {}}
    for d in m["serie"]["doms"]:
        serie["doms"][d["d"]] = {
            "vis": [round(x[1], 4) if x[1] is not None else None for x in d["m"]],
            "pos": [round(x[2], 2) if x[2] is not None else None for x in d["m"]],
            "tr": [round(x[3], 2) if x[3] is not None else None for x in d["m"]],
        }

    # Agregado por tag. La visibilidad se suma (es aportacion al total del
    # mercado) y la posicion se promedia solo sobre las que rankean.
    tags = {}
    for f in nuestras:
        for t in f["tags"]:
            g = tags.setdefault(t, {"tag": t, "kw": 0, "nuevas": 0, "vol": 0,
                                    "ini": [], "fin": [], "vis": 0.0, "tr": 0.0})
            g["kw"] += 1
            g["vol"] += f["vol"]
            g["vis"] += f["visFin"]
            g["tr"] += f["trFin"]
            if f["nueva"]:
                g["nuevas"] += 1
            if f["posIni"]:
                g["ini"].append(f["posIni"])
            if f["posFin"]:
                g["fin"].append(f["posFin"])
    lista_tags = []
    for g in tags.values():
        pi, pf = media(g["ini"]), media(g["fin"])
        lista_tags.append({
            "tag": g["tag"], "kw": g["kw"], "nuevas": g["nuevas"], "vol": g["vol"],
            "posIni": pi, "posFin": pf,
            "salto": round(pi - pf, 2) if pi and pf else None,
            "enTop10": sum(1 for f in nuestras if f["posFin"] and f["posFin"] <= 10 and g["tag"] in f["tags"]),
            "vis": round(g["vis"], 3), "tr": round(g["tr"], 2),
        })
    lista_tags.sort(key=lambda x: -x["vol"])

    nuestra_serie = serie["doms"].get(NUESTRO, {})
    vis, pos = nuestra_serie.get("vis", []), nuestra_serie.get("pos", [])
    resumen = {
        "kw": len(nuestras),
        "nuevas": sum(1 for f in nuestras if f["nueva"]),
        "visIni": vis[0] if vis else None,
        "visFin": vis[-1] if vis else None,
        "posIni": pos[0] if pos else None,
        "posFin": pos[-1] if pos else None,
        "top3": sum(1 for f in nuestras if f["posFin"] and f["posFin"] <= 3),
        "top10": sum(1 for f in nuestras if f["posFin"] and f["posFin"] <= 10),
        "top10Ini": sum(1 for f in nuestras if f["posIni"] and f["posIni"] <= 10),
        "mejora": sum(1 for f in nuestras if f["estado"] == "mejora"),
        "baja": sum(1 for f in nuestras if f["estado"] == "baja"),
        "entra": sum(1 for f in nuestras if f["estado"] == "entra"),
        "fuera": sum(1 for f in nuestras if f["estado"] in ("fuera", "sale")),
    }

    # Cada mercado tiene sus propios competidores en Semrush: comparar España
    # con los rivales de Reino Unido no significa nada.
    rivales = m.get("rivales")
    if rivales is None:
        rivales = [d for d in serie["doms"] if d != NUESTRO]

    return {
        "cod": m["cod"], "nombre": m["nombre"], "id": m["id"], "hitos": hitos,
        "rivales": rivales, "resumen": resumen, "serie": serie,
        "tags": lista_tags, "keywords": nuestras,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--crudo", help="volcado concreto; por defecto el mas reciente")
    ap.add_argument("--salida", default=SALIDA)
    args = ap.parse_args()

    ruta = args.crudo or ultimo_crudo()
    if not ruta or not os.path.isfile(ruta):
        print("No encuentro ningun volcado en rankings/datos/crudo/", file=sys.stderr)
        sys.exit(1)

    with open(ruta, encoding="utf-8") as fh:
        crudo = json.load(fh)

    ini, fin = crudo["rango"]["ini"], crudo["rango"]["fin"]
    series = ultimas_series()
    mercados = [normaliza_mercado(m, ini, fin, series.get(m["cod"])) for m in crudo["mercados"]]

    rivales = sorted({d for m in mercados for d in m["rivales"]})
    plataforma = {
        "generado": crudo.get("generado") or datetime.utcnow().isoformat() + "Z",
        "origen": os.path.basename(ruta),
        "rango": {"ini": ini, "fin": fin},
        "nuestro": NUESTRO,
        "rivales": rivales,
        "mercados": mercados,
        "total": {
            "kw": sum(m["resumen"]["kw"] for m in mercados),
            "top10": sum(m["resumen"]["top10"] for m in mercados),
            "top10Ini": sum(m["resumen"]["top10Ini"] for m in mercados),
            "nuevas": sum(m["resumen"]["nuevas"] for m in mercados),
        },
    }

    os.makedirs(os.path.dirname(args.salida), exist_ok=True)
    with open(args.salida, "w", encoding="utf-8") as fh:
        json.dump(plataforma, fh, ensure_ascii=False, separators=(",", ":"))

    kb = os.path.getsize(args.salida) // 1024
    print(f"{args.salida}  {kb} KB")
    print(f"{plataforma['total']['kw']} keywords en {len(mercados)} mercados, {len(rivales)} rivales")
    for m in mercados:
        r = m["resumen"]
        print(f"  {m['nombre']:<16} {r['kw']:>4} kw  vis {r['visIni']}% -> {r['visFin']}%  "
              f"pos {r['posIni']} -> {r['posFin']}  top10 {r['top10Ini']} -> {r['top10']}  "
              f"({r['nuevas']} altas nuevas)")


if __name__ == "__main__":
    main()
