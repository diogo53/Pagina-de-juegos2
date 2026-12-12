#!/usr/bin/env python3
"""CloudPlay GPU worker: hardware discovery API only; no game launching yet."""
import json
import os
import shutil
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def gpu_info():
    binary = shutil.which("nvidia-smi")
    if not binary:
        return {"available": False, "vendor": None, "name": None,
                "message": "No se detectó NVIDIA GPU / nvidia-smi en este host."}
    try:
        result = subprocess.run(
            [binary, "--query-gpu=name,memory.total,memory.free,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=4, check=True
        )
        rows = []
        for line in result.stdout.strip().splitlines():
            parts = [p.strip() for p in line.split(",")]
            if len(parts) == 4:
                rows.append({"name": parts[0], "memory_total_mb": parts[1],
                             "memory_free_mb": parts[2], "utilization_percent": parts[3]})
        return {"available": bool(rows), "vendor": "NVIDIA",
                "devices": rows, "message": "GPU detectada." if rows else "NVIDIA-SMI no informó dispositivos."}
    except (subprocess.SubprocessError, OSError) as exc:
        return {"available": False, "vendor": "NVIDIA", "name": None,
                "message": "No se pudo consultar la GPU.", "detail": str(exc)}


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {"ok": True, "service": "cloudplay-gpu-worker"})
        if self.path == "/api/gpu":
            return self.send_json(200, {"ok": True, "gpu": gpu_info(),
                                        "streaming_ready": False,
                                        "note": "La detección de GPU está preparada; falta integrar captura y streaming."})
        return self.send_json(404, {"ok": False, "error": "Ruta no encontrada"})

    def log_message(self, fmt, *args):
        print("CloudPlay:", fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"CloudPlay GPU worker listening on :{port}")
    server.serve_forever()
