#!/usr/bin/env python3
"""CloudPlay GPU Manager and graphics capability API.

Reports host-provided hardware and graphics APIs. It does not create hardware
or claim games can run before a real renderer and streaming stack are installed.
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


def run_probe(command, args):
    binary = shutil.which(command)
    if not binary:
        return {"installed": False, "detected": False, "details": None}
    try:
        result = subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            timeout=6,
            check=False,
        )
        output = (result.stdout + "\n" + result.stderr).strip()
        return {
            "installed": True,
            "detected": result.returncode == 0 and bool(output),
            "details": output[:1600] if output else None,
        }
    except (subprocess.SubprocessError, OSError) as exc:
        return {"installed": True, "detected": False, "details": str(exc)}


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
            [binary, "--query-gpu=name,memory.total,memory.free,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, check=True,
        )
        devices = []
        for index, line in enumerate(result.stdout.strip().splitlines()):
            parts = [part.strip() for part in line.split(",")]
            if len(parts) == 4:
                devices.append({
                    "index": index, "name": parts[0],
                    "memory_total_mb": parts[1], "memory_free_mb": parts[2],
                    "utilization_percent": parts[3],
                })
        return {
            "available": bool(devices), "vendor": "NVIDIA", "devices": devices,
            "message": "GPU real detectada en el host." if devices
                       else "NVIDIA-SMI no informó dispositivos.",
        }
    except (subprocess.SubprocessError, OSError) as exc:
        return {
            "available": False, "vendor": "NVIDIA", "devices": [],
            "message": "No se pudo consultar NVIDIA-SMI.", "detail": str(exc),
        }


def graphics_info():
    # These probes only inspect installed system tools; they do not install drivers.
    vulkan = run_probe("vulkaninfo", ["--summary"])
    opengl = run_probe("glxinfo", ["-B"])
    egl = run_probe("eglinfo", ["-B"])
    gpu = gpu_info()
    software_gl = bool(
        opengl.get("details")
        and any(token in opengl["details"].lower()
                for token in ("llvmpipe", "softpipe", "software rasterizer"))
    )
    return {
        "apis": {"vulkan": vulkan, "opengl": opengl, "egl": egl},
        "software_opengl_detected": software_gl,
        "hardware_acceleration_candidate": gpu["available"] or (
            opengl["detected"] and not software_gl
        ),
        "renderer_ready": False,
        "reason": (
            "Se detectaron APIs gráficas. Falta implementar y probar el motor "
            "de renderizado y la captura de imagen."
        ),
    }


def virtual_profile():
    path = os.path.join(os.path.dirname(__file__), "virtual_profile.json")
    try:
        with open(path, "r", encoding="utf-8") as profile_file:
            return json.load(profile_file)
    except (OSError, json.JSONDecodeError):
        return {"status": "profile_unavailable", "notice": "No se pudo leer el perfil virtual."}


def epic_info():
    heroic = shutil.which("heroic")
    return {
        "launcher": "Heroic Games Launcher",
        "installed": bool(heroic),
        "login_required": True,
        "interactive_desktop_enabled": bool(os.environ.get("VNC_PASSWORD")),
        "game_launch_ready": False,
        "reason": (
            "Heroic launcher is installed. Epic sign-in and a compatible "
            "Wine/Proton runner still need interactive setup. This host has "
            "no dedicated GPU and remote desktop input is disabled."
        ),
    }


def hardware_info():
    return {
        "virtual_profile": virtual_profile(),
        "host": {
            "platform": platform.platform(),
            "architecture": platform.machine(),
            "cpu_cores_visible": os.cpu_count(),
            "memory": memory_info(),
        },
        "gpu": gpu_info(),
        "graphics": graphics_info(),
        "streaming_ready": False,
        "game_launch_ready": False,
        "notice": (
            "Los recursos informados pertenecen al servidor anfitrión. "
            "Este servicio detecta hardware y APIs; no crea ni asigna "
            "CPU, RAM o VRAM y todavía no ejecuta ni transmite juegos."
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
        if status != 204:
            self.wfile.write(body)

    def do_OPTIONS(self):
        return self.send_json(204, {})

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {
                "ok": True, "service": "cloudplay-graphics-manager",
            })
        if self.path in ("/api/hardware", "/api/gpu"):
            return self.send_json(200, {"ok": True, **hardware_info()})
        if self.path == "/api/epic":
            return self.send_json(200, {"ok": True, "epic": epic_info()})
        if self.path == "/api/graphics":
            return self.send_json(200, {
                "ok": True, "graphics": graphics_info(),
            })
        return self.send_json(404, {
            "ok": False, "error": "Ruta no encontrada",
            "available_routes": [
                "/health", "/api/hardware", "/api/gpu", "/api/graphics", "/api/epic"
            ],
        })

    def log_message(self, fmt, *args):
        print("CloudPlay Graphics Manager:", fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"CloudPlay Graphics Manager listening on :{port}")
    server.serve_forever()
