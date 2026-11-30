#!/usr/bin/env python3
"""Recibe los volcados del extractor directamente desde el navegador.

Existe porque Chrome bloquea las descargas automáticas repetidas de una misma
página: la primera pasa y las siguientes se pierden en silencio, que es la peor
forma de fallar. En vez de descargar un archivo, el extractor hace un POST aquí
y el volcado aterriza directamente en rankings/datos/crudo/.

    python rankings/scripts/receptor.py

Escucha en http://localhost:8901 y solo acepta POST a /volcado?nombre=<archivo>.
El nombre se limpia: solo letras, dígitos, guiones y puntos, y siempre acaba en
.json. Nada de rutas: todo cae en datos/crudo/ y en ningún otro sitio.

Es un servidor de desarrollo, para una máquina y un rato. No se expone fuera de
localhost ni se queda encendido.
"""

import http.server
import json
import os
import re
import socketserver
import sys

PUERTO = 8901
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, "datos", "crudo")
LIMITE = 64 * 1024 * 1024          # 64 MB, de sobra para cualquier volcado


def nombre_seguro(propuesto):
    """Solo el nombre del archivo, sin rutas ni sorpresas."""
    base = os.path.basename(propuesto or "")
    base = re.sub(r"[^A-Za-z0-9._-]", "", base)
    if not base or base.startswith("."):
        base = "volcado.json"
    if not base.endswith(".json"):
        base += ".json"
    return base


class Receptor(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        # El POST llega desde https://www.semrush.com, así que hace falta CORS.
        # Y Chrome trata localhost como red privada: sin la cabecera de
        # private-network el preflight falla y no se entera nadie.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")

    def _responde(self, codigo, cuerpo):
        datos = json.dumps(cuerpo).encode("utf-8")
        self.send_response(codigo)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        self.end_headers()
        self.wfile.write(datos)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self._responde(200, {"estado": "escuchando", "destino": DESTINO})

    def do_POST(self):
        if not self.path.startswith("/volcado"):
            self._responde(404, {"error": "solo /volcado"})
            return

        largo = int(self.headers.get("Content-Length") or 0)
        if largo <= 0 or largo > LIMITE:
            self._responde(413, {"error": f"tamaño no válido: {largo}"})
            return

        crudo = self.rfile.read(largo)
        try:
            datos = json.loads(crudo.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as e:
            self._responde(400, {"error": f"no es JSON válido: {e}"})
            return

        nombre = "volcado.json"
        if "nombre=" in self.path:
            nombre = self.path.split("nombre=", 1)[1].split("&", 1)[0]
        nombre = nombre_seguro(nombre)

        os.makedirs(DESTINO, exist_ok=True)
        ruta = os.path.join(DESTINO, nombre)
        with open(ruta, "w", encoding="utf-8") as fh:
            json.dump(datos, fh, ensure_ascii=False, separators=(",", ":"))

        print(f"  recibido {nombre}  {os.path.getsize(ruta)} bytes", flush=True)
        self._responde(200, {"guardado": nombre, "bytes": os.path.getsize(ruta)})

    def log_message(self, *args):
        pass                        # el print de arriba ya dice lo que importa


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PUERTO), Receptor) as srv:
        print(f"Receptor escuchando en http://localhost:{PUERTO}", flush=True)
        print(f"Los volcados se guardan en {DESTINO}", flush=True)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            print("\nReceptor parado.")
            sys.exit(0)
