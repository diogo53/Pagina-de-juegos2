#!/usr/bin/env python3
"""CloudPlay GPU Manager and graphics capability API.

Reports host-provided hardware and graphics APIs. It does not create hardware
or claim games can run before a real renderer and streaming stack are installed.
"""
import base64
import hmac
import json
import os
import platform
import shutil
import subprocess
import threading
import uuid
from datetime import datetime, timezone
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



# CloudPlay Cloud Manager: inventario de nodos lógicos; no aprovisiona VMs.
MANAGER_STATE_PATH = os.environ.get("CLOUDPLAY_MANAGER_STATE", "/tmp/cloudplay-manager-state.json")
MANAGER_LOCK = threading.Lock()
MANAGER_NODES = []

def load_manager_nodes():
    global MANAGER_NODES
    try:
        with open(MANAGER_STATE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        MANAGER_NODES = data[:100] if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        MANAGER_NODES = []

def save_manager_nodes():
    temp_path = MANAGER_STATE_PATH + ".tmp"
    with open(temp_path, "w", encoding="utf-8") as f:
        json.dump(MANAGER_NODES, f, ensure_ascii=False, indent=2)
    os.replace(temp_path, MANAGER_STATE_PATH)

def manager_admin_enabled():
    return bool(os.environ.get("CLOUDPLAY_ACCESS_USER") and os.environ.get("CLOUDPLAY_ACCESS_PASSWORD"))

def manager_authorized(handler):
    username = os.environ.get("CLOUDPLAY_ACCESS_USER", "")
    password = os.environ.get("CLOUDPLAY_ACCESS_PASSWORD", "")
    header = handler.headers.get("Authorization", "")
    if not username or not password or not header.startswith("Basic "):
        return False
    try:
        user, supplied = base64.b64decode(header[6:], validate=True).decode("utf-8").split(":", 1)
    except (ValueError, UnicodeDecodeError):
        return False
    return hmac.compare_digest(user, username) and hmac.compare_digest(supplied, password)

def manager_images():
    return [
        {"id":"ubuntu-22.04","name":"Ubuntu 22.04 LTS","family":"Linux","status":"container_base","ready":True},
        {"id":"debian-12","name":"Debian 12","family":"Linux","status":"catalog_only","ready":False},
        {"id":"windows-11","name":"Windows 11","family":"Windows","status":"planned","ready":False},
    ]

def manager_overview():
    with MANAGER_LOCK:
        nodes = list(MANAGER_NODES)
    return {
        "service":"CloudPlay Cloud Manager","version":"0.1.0",
        "admin_enabled":manager_admin_enabled(),"nodes_registered":len(nodes),
        "nodes":nodes,"images":manager_images(),
        "host":{"platform":platform.platform(),"architecture":platform.machine(),
                "cpu_cores_visible":os.cpu_count(),"memory":memory_info()},
        "gpu":gpu_info(),
        "capabilities":{"node_registry":True,"image_catalog":True,
            "real_vm_provisioning":False,"persistent_storage":False,
            "remote_command_execution":False,"cloudplay_gpu_native_bridge":False,
            "game_streaming":False},
        "limitations":[
            "Los nodos son fichas administrativas; todavía no crean máquinas virtuales.",
            "El inventario usa disco temporal y puede perderse al reiniciar.",
            "Para ejecutar VMs hacen falta hosts físicos y un agente de nodo.",
            "La GPU CloudPlay actual es un renderizador de navegador, no un driver Linux."
        ]
    }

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
        self.send_header("Access-Control-Allow-Origin", os.environ.get("CLOUDPLAY_ALLOWED_ORIGIN", "https://cloudplay-tpxp.onrender.com"))
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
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
            return self.send_json(200, {"ok": True, "graphics": graphics_info()})
        if self.path == "/api/cloudplay/v1/overview":
            return self.send_json(200, {"ok": True, **manager_overview()})
        if self.path == "/api/cloudplay/v1/nodes":
            with MANAGER_LOCK:
                return self.send_json(200, {"ok": True, "nodes": list(MANAGER_NODES)})
        if self.path == "/api/cloudplay/v1/images":
            return self.send_json(200, {"ok": True, "images": manager_images()})
        return self.send_json(404, {
            "ok": False, "error": "Ruta no encontrada",
            "available_routes": [
                "/health", "/api/hardware", "/api/gpu", "/api/graphics", "/api/epic"
            ],
        })


    def read_json_body(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 2 or length > 8192:
                return None
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            return data if isinstance(data, dict) else None
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
            return None

    def do_POST(self):
        if self.path != "/api/cloudplay/v1/nodes":
            return self.send_json(404, {"ok":False,"error":"Ruta no encontrada"})
        if not manager_admin_enabled():
            return self.send_json(503, {"ok":False,"error":"Configurá CLOUDPLAY_ACCESS_USER y CLOUDPLAY_ACCESS_PASSWORD para habilitar la administración."})
        if not manager_authorized(self):
            return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas o faltantes."})
        data = self.read_json_body()
        if not data:
            return self.send_json(400, {"ok":False,"error":"JSON inválido."})
        name = str(data.get("name","")).strip()
        os_image = str(data.get("os","ubuntu-22.04")).strip()
        node_type = str(data.get("type","linux")).strip()
        region = str(data.get("region","sin-asignar")).strip()
        profile = str(data.get("profile","basic-cpu")).strip()
        if not 2 <= len(name) <= 48:
            return self.send_json(400, {"ok":False,"error":"El nombre debe tener entre 2 y 48 caracteres."})
        if os_image not in ("ubuntu-22.04","debian-12","windows-11") or node_type not in ("linux","windows","gpu"):
            return self.send_json(400, {"ok":False,"error":"Sistema o tipo de nodo no válido."})
        if len(region) > 48 or len(profile) > 48:
            return self.send_json(400, {"ok":False,"error":"Región o perfil demasiado largo."})
        with MANAGER_LOCK:
            if len(MANAGER_NODES) >= 30:
                return self.send_json(409, {"ok":False,"error":"Límite de 30 registros alcanzado."})
            node = {"id":str(uuid.uuid4()),"name":name,"os":os_image,"type":node_type,
                    "region":region,"profile":profile,"status":"registered",
                    "created_at":datetime.now(timezone.utc).isoformat(),"provisioned":False}
            MANAGER_NODES.append(node)
            save_manager_nodes()
        return self.send_json(201, {"ok":True,"node":node,
            "notice":"Registro creado; no se aprovisionó ninguna máquina."})

    def do_DELETE(self):
        prefix = "/api/cloudplay/v1/nodes/"
        if not self.path.startswith(prefix):
            return self.send_json(404, {"ok":False,"error":"Ruta no encontrada"})
        if not manager_admin_enabled():
            return self.send_json(503, {"ok":False,"error":"Administración deshabilitada."})
        if not manager_authorized(self):
            return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas o faltantes."})
        node_id = self.path[len(prefix):].strip("/")
        with MANAGER_LOCK:
            before = len(MANAGER_NODES)
            MANAGER_NODES[:] = [n for n in MANAGER_NODES if n.get("id") != node_id]
            if len(MANAGER_NODES) == before:
                return self.send_json(404, {"ok":False,"error":"Nodo no encontrado."})
            save_manager_nodes()
        return self.send_json(200, {"ok":True,"deleted":node_id})

    def log_message(self, fmt, *args):
        print("CloudPlay Graphics Manager:", fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    load_manager_nodes()
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"CloudPlay Cloud Manager listening on :{port}")
    server.serve_forever()
