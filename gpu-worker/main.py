#!/usr/bin/env python3
"""CloudPlay GPU Manager: read-only hardware discovery API.

This service reports resources provided by the host. It does not create,
emulate, reserve, or overclock hardware, and it does not launch games.
"""
import json
import os
import platform
import shutil
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def memory_info():
    try:
        page_size = os.sysconf("SC_PAGE_SIZE")
        total_pages = os.sysconf("SC_PHYS_PAGES")
        available_pages = os.sysconf("SC_AVPHYS_PAGES")
        return {
            "total_mb": round(total_pages * page_size / 1048576),
            "available_mb": round(available_pages * page_size / 1048576),
        }
    except (ValueError, OSError, AttributeError):
        return {"total_mb": None, "available_mb": None}


def gpu_info():
    binary = shutil.which("nvidia-smi")
    if not binary:
        return {
            "available": False,
            "vendor": None,
            "devices": [],
            "message": "No se detectó una GPU NVIDIA en este servidor.",
        }

    try:
        result = subprocess.run(
            [
                binary,
                "--query-gpu=name,memory.total,memory.free,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        )
        devices = []
        for index, line in enumerate(result.stdout.strip().splitlines()):
            parts = [part.strip() for part in line.split(",")]
            if len(parts) == 4:
                devices.append({
                    "index": index,
                    "name": parts[0],
                    "memory_total_mb": parts[1],
                    "memory_free_mb": parts[2],
                    "utilization_percent": parts[3],
                })
        return {
            "available": bool(devices),
            "vendor": "NVIDIA",
            "devices": devices,
            "message": "GPU real detectada en el host." if devices
                       else "NVIDIA-SMI no informó dispositivos.",
        }
    except (subprocess.SubprocessError, OSError) as exc:
        return {
            "available": False,
            "vendor": "NVIDIA",
            "devices": [],
            "message": "No se pudo consultar NVIDIA-SMI.",
            "detail": str(exc),
        }


def hardware_info():
    return {
        "host": {
            "platform": platform.platform(),
            "architecture": platform.machine(),
            "cpu_cores_visible": os.cpu_count(),
            "memory": memory_info(),
        },
        "gpu": gpu_info(),
        "streaming_ready": False,
        "game_launch_ready": False,
        "notice": (
            "Los recursos informados pertenecen al servidor anfitrión. "
            "Este administrador solo detecta hardware; no crea ni asigna "
            "CPU, RAM o VRAM y todavía no transmite juegos."
        ),
    }


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Access-Control-Allow-Origin",
            os.environ.get("CLOUDPLAY_ALLOWED_ORIGIN", "*"),
        )
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        return self.send_json(204, {})

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {
                "ok": True,
                "service": "cloudplay-gpu-manager",
            })
        if self.path in ("/api/hardware", "/api/gpu"):
            return self.send_json(200, {
                "ok": True,
                **hardware_info(),
            })
        return self.send_json(404, {
            "ok": False,
            "error": "Ruta no encontrada",
            "available_routes": ["/health", "/api/hardware", "/api/gpu"],
        })

    def log_message(self, fmt, *args):
        print("CloudPlay GPU Manager:", fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"CloudPlay GPU Manager listening on :{port}")
    server.serve_forever()
