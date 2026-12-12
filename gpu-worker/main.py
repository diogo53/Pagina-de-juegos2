#!/usr/bin/env python3
"""CloudPlay GPU Manager and graphics capability API.

Reports host-provided hardware and graphics APIs. It does not create hardware
or claim games can run before a real renderer and streaming stack are installed.
"""
import base64
import hmac
import hashlib
import json
import secrets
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
    vulkan_details = (vulkan.get("details") or "").lower()
    software_vulkan = bool(vulkan.get("detected") and any(
        token in vulkan_details for token in ("lavapipe", "llvmpipe", "swiftshader")
    ))
    return {
        "apis": {"vulkan": vulkan, "opengl": opengl, "egl": egl},
        "software_opengl_detected": software_gl,
        "software_vulkan_detected": software_vulkan,
        "vulkan_usable": bool(vulkan.get("detected")),
        "vulkan_device_type": "software" if software_vulkan else ("detected" if vulkan.get("detected") else "unavailable"),
        "hardware_acceleration_candidate": gpu["available"] or (
            opengl["detected"] and not software_gl
        ),
        "renderer_ready": False,
        "reason": (
            "Se detectaron APIs gráficas. Falta implementar y probar el motor "
            "de renderizado y la captura de imagen."
        ),
    }


def gaming_readiness():
    """Report real prerequisites; never equate software rendering with a gaming GPU."""
    gpu = gpu_info()
    graphics = graphics_info()
    render_nodes = []
    try:
        render_nodes = sorted(
            name for name in os.listdir("/dev/dri")
            if name.startswith("renderD")
        )
    except OSError:
        pass
    opengl_details = (graphics.get("apis", {}).get("opengl", {}).get("details") or "").lower()
    hardware_gl = bool(
        graphics.get("apis", {}).get("opengl", {}).get("detected")
        and not graphics.get("software_opengl_detected")
        and any(v in opengl_details for v in ("renderer", "vendor"))
    )
    hardware_gpu = bool(gpu.get("available") or (render_nodes and hardware_gl))
    software_vulkan = bool(graphics.get("software_vulkan_detected"))
    vulkan_detected = bool(graphics.get("apis", {}).get("vulkan", {}).get("detected"))
    vulkan_ready = bool(vulkan_detected and hardware_gpu)
    wine = shutil.which("wine") or shutil.which("wine64")
    proton = shutil.which("proton")
    streaming = shutil.which("sunshine") or shutil.which("wolf")
    checks = {
        "hardware_gpu": hardware_gpu,
        "vulkan_hardware": vulkan_ready,
        "vulkan_software": software_vulkan,
        "wine": bool(wine),
        "proton": bool(proton),
        "streaming_server": bool(streaming),
        "cloudplay_native_driver": False,
    }
    missing = [name for name, ready in checks.items() if not ready]
    return {
        "ready": not missing,
        "checks": checks,
        "gpu": gpu,
        "graphics": graphics,
        "render_nodes": render_nodes,
        "missing": missing,
        "message": (
            "Host gráfico preparado; todavía se requiere validar cada juego."
            if not missing else
            "Todavía no está listo para juegos comerciales. Faltan componentes reales del host."
        ),
        "software_graphics_note": (
            "Se detectó Vulkan por software (Lavapipe/LLVMpipe o equivalente). Permite probar aplicaciones Vulkan en CPU, pero puede ser demasiado lento para juegos 3D exigentes."
            if software_vulkan else "No se confirmó un dispositivo Vulkan por software en este host."
        ),
        "note": (
            "La GPU CloudPlay 0.8 del navegador no es un controlador nativo. "
            "La detección no garantiza compatibilidad de todos los juegos, "
            "especialmente títulos con anti-cheat."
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
MANAGER_TASKS = []
MANAGER_MACHINES = []

def load_manager_nodes():
    global MANAGER_NODES, MANAGER_TASKS, MANAGER_MACHINES
    try:
        with open(MANAGER_STATE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict):
            MANAGER_NODES = data.get("nodes", [])[:100]
            MANAGER_TASKS = data.get("tasks", [])[:200]
            MANAGER_MACHINES = data.get("machines", [])[:100]
        elif isinstance(data, list):
            MANAGER_NODES = data[:100]
    except (OSError, json.JSONDecodeError):
        MANAGER_NODES, MANAGER_TASKS, MANAGER_MACHINES = [], [], []

def save_manager_nodes():
    temp_path = MANAGER_STATE_PATH + ".tmp"
    with open(temp_path, "w", encoding="utf-8") as f:
        json.dump({"nodes":MANAGER_NODES,"tasks":MANAGER_TASKS,
                   "machines":MANAGER_MACHINES}, f, ensure_ascii=False, indent=2)
    os.replace(temp_path, MANAGER_STATE_PATH)

def find_agent_node(handler):
    header = handler.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    digest = hashlib.sha256(header[7:].encode("utf-8")).hexdigest()
    with MANAGER_LOCK:
        for node in MANAGER_NODES:
            saved = node.get("agent_token_hash", "")
            if saved and hmac.compare_digest(saved, digest):
                return node
    return None

def machine_public(machine):
    return {k:v for k,v in machine.items() if k != "container_id"}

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
        now = datetime.now(timezone.utc)
        for node in MANAGER_NODES:
            seen = node.get("last_seen")
            if seen:
                try:
                    age = (now - datetime.fromisoformat(seen)).total_seconds()
                    if age > 30:
                        node["agent_status"] = "offline"
                except ValueError:
                    node["agent_status"] = "offline"
        nodes = list(MANAGER_NODES)
        save_manager_nodes()
    return {
        "service":"CloudPlay Cloud Manager","version":"0.1.0",
        "admin_enabled":manager_admin_enabled(),"nodes_registered":len(nodes),
        "nodes":[{k:v for k,v in n.items() if k != "agent_token_hash"} for n in nodes],
        "machines":[machine_public(m) for m in MANAGER_MACHINES],"images":manager_images(),
        "host":{"platform":platform.platform(),"architecture":platform.machine(),
                "cpu_cores_visible":os.cpu_count(),"memory":memory_info()},
        "gpu":gpu_info(),
        "capabilities":{"node_registry":True,"image_catalog":True,
            "real_vm_provisioning":False,"linux_container_provisioning":True,"persistent_storage":False,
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
    launcher = shutil.which("EpicGamesLauncher")
    try:
        check = subprocess.run(
            ["pgrep", "-af", "EpicGamesLauncher"],
            capture_output=True, text=True, timeout=2, check=False,
        )
        running = check.returncode == 0 and bool(check.stdout.strip())
    except (subprocess.SubprocessError, OSError):
        running = False
    return {
        "launcher": "Epic Games Launcher oficial (Linux Preview)",
        "installed": bool(launcher),
        "running": running,
        "display": bool(os.environ.get("DISPLAY")),
        "login_required": True,
        "game_launch_ready": gaming_readiness()["ready"],
        "reason": (
            "El launcher puede abrirse en el escritorio remoto. La GPU CloudPlay "
            "todavía no es un driver compatible con juegos; además hacen falta "
            "un host con aceleración gráfica real y compatibilidad del juego."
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

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            return self.send_json(200, {
                "ok": True, "service": "cloudplay-graphics-manager",
            })
        if self.path in ("/api/hardware", "/api/gpu"):
            return self.send_json(200, {"ok": True, **hardware_info()})
        if self.path == "/api/epic":
            return self.send_json(200, {"ok": True, "epic": epic_info()})
        if self.path == "/api/desktop/status":
            def running(pattern, exact=False):
                args = ["pgrep", "-x" if exact else "-f", pattern]
                try:
                    return subprocess.run(args, capture_output=True, timeout=2).returncode == 0
                except (OSError, subprocess.SubprocessError):
                    return False
            probes = {
                "display": bool(os.environ.get("DISPLAY")) and os.path.exists("/tmp/.X11-unix/X0"),
                "desktop": running("xfce4-session"),
                "vnc": running("x11vnc", True),
                "websocket": running("websockify 6080"),
            }
            return self.send_json(200, {
                "ok": True, "desktop": probes, "ready": all(probes.values()),
                "note": "El escritorio y VNC se comprueban por separado. El acceso VNC sigue protegido por la llave privada."
            })
        if self.path == "/api/graphics":
            return self.send_json(200, {"ok": True, "graphics": graphics_info()})
        if self.path == "/api/gaming/readiness":
            return self.send_json(200, {"ok": True, "gaming": gaming_readiness()})
        if self.path == "/api/cloudplay/bridge/status":
            return self.send_json(200, {
                "ok": True,
                "service": "CloudPlay Internet Bridge",
                "server_time": datetime.now(timezone.utc).isoformat(),
                "gaming": gaming_readiness(),
            })
        if self.path == "/api/cloudplay/v1/overview":
            return self.send_json(200, {"ok": True, **manager_overview()})
        if self.path == "/api/cloudplay/v1/nodes":
            with MANAGER_LOCK:
                return self.send_json(200, {"ok": True, "nodes": list(MANAGER_NODES)})
        if self.path == "/api/cloudplay/v1/images":
            return self.send_json(200, {"ok": True, "images": manager_images()})
        if self.path == "/api/cloudplay/v1/machines":
            with MANAGER_LOCK:
                return self.send_json(200, {"ok":True,"machines":[machine_public(m) for m in MANAGER_MACHINES]})
        if self.path == "/api/cloudplay/v1/agent/poll":
            node = find_agent_node(self)
            if not node:
                return self.send_json(401, {"ok":False,"error":"Token de agente inválido."})
            with MANAGER_LOCK:
                node["last_seen"] = datetime.now(timezone.utc).isoformat()
                node["agent_status"] = "online"
                task = next((t for t in MANAGER_TASKS if t.get("node_id")==node["id"] and t.get("status")=="queued"),None)
                if task:
                    task["status"]="running"
                    task["started_at"]=datetime.now(timezone.utc).isoformat()
                save_manager_nodes()
                return self.send_json(200, {"ok":True,"node_id":node["id"],"task":task})
        return self.send_json(404, {
            "ok": False, "error": "Ruta no encontrada",
            "available_routes": [
                "/health", "/api/hardware", "/api/gpu", "/api/graphics", "/api/epic"
            ],
        })


    def read_json_body(self):
        try:
            length=int(self.headers.get("Content-Length","0"))
            if length<2 or length>8192: return None
            data=json.loads(self.rfile.read(length).decode("utf-8"))
            return data if isinstance(data,dict) else None
        except (ValueError,UnicodeDecodeError,json.JSONDecodeError):
            return None


    def do_POST(self):
        if self.path == "/api/epic/launch":
            launcher = shutil.which("EpicGamesLauncher")
            if not launcher:
                return self.send_json(503, {"ok": False, "error": "Epic Games Launcher no está instalado en este servidor."})
            try:
                check = subprocess.run(["pgrep", "-x", "EpicGamesLauncher"], capture_output=True, timeout=2, check=False)
                if check.returncode == 0:
                    return self.send_json(200, {"ok": True, "status": "already_running", "message": "Epic ya está abierto en el escritorio."})
                with open("/tmp/cloudplay-epic.log", "a", encoding="utf-8") as log:
                    log.write("\\n--- CloudPlay: nuevo intento de inicio de Epic ---\\n")
                    log.flush()
                    process = subprocess.Popen(
                        ["dbus-run-session", "--", launcher],
                        env={
                            **os.environ,
                            "DISPLAY": ":0",
                            "LIBGL_ALWAYS_SOFTWARE": "1",
                            "QTWEBENGINE_DISABLE_SANDBOX": "1",
                            "QTWEBENGINE_CHROMIUM_FLAGS": "--no-sandbox",
                        },
                        stdout=log, stderr=subprocess.STDOUT,
                        start_new_session=True, close_fds=True,
                    )
                import time
                time.sleep(4)
                if process.poll() is not None:
                    try:
                        with open("/tmp/cloudplay-epic.log", "r", encoding="utf-8", errors="replace") as log:
                            details = log.read()[-1800:]
                    except OSError:
                        details = "El proceso de Epic terminó sin dejar un registro."
                    print("CloudPlay Epic launch failed:", details[-800:], flush=True)
                    return self.send_json(500, {
                        "ok": False,
                        "error": "Epic se cerró al intentar abrirse.",
                        "detail": details[-1200:],
                    })
                print("CloudPlay Epic process started; pid=" + str(process.pid), flush=True)
                return self.send_json(202, {
                    "ok": True, "status": "launching",
                    "message": "Epic sigue ejecutándose en el escritorio Linux.",
                    "pid": process.pid,
                })
            except (OSError, subprocess.SubprocessError) as exc:
                return self.send_json(500, {"ok": False, "error": "No se pudo iniciar Epic.", "detail": str(exc)[:240]})

        if self.path == "/api/cloudplay/v1/agent/report":
            node = find_agent_node(self)
            if not node:
                return self.send_json(401, {"ok":False,"error":"Token de agente inválido."})
            data = self.read_json_body()
            if not data or not data.get("task_id"):
                return self.send_json(400, {"ok":False,"error":"Falta task_id."})
            with MANAGER_LOCK:
                task = next((t for t in MANAGER_TASKS if t.get("id")==data["task_id"] and t.get("node_id")==node["id"]),None)
                if not task:
                    return self.send_json(404, {"ok":False,"error":"Tarea no encontrada."})
                task["status"]="completed" if data.get("ok") else "failed"
                task["finished_at"]=datetime.now(timezone.utc).isoformat()
                machine=next((m for m in MANAGER_MACHINES if m.get("id")==task.get("machine_id")),None)
                if machine:
                    machine["status"]=data.get("machine_status","running" if data.get("ok") else "failed")
                    if data.get("container_id"): machine["container_id"]=str(data["container_id"])[:128]
                    if data.get("error"): machine["error"]=str(data["error"])[:300]
                node["agent_status"]="online"
                node["last_seen"]=datetime.now(timezone.utc).isoformat()
                save_manager_nodes()
            return self.send_json(200, {"ok":True})

        if self.path == "/api/cloudplay/v1/machines":
            if not manager_admin_enabled():
                return self.send_json(503, {"ok":False,"error":"Administración deshabilitada."})
            if not manager_authorized(self):
                return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas o faltantes."})
            data=self.read_json_body()
            if not data: return self.send_json(400, {"ok":False,"error":"JSON inválido."})
            name=str(data.get("name","")).strip()
            node_id=str(data.get("node_id","")).strip()
            image=str(data.get("image","alpine-3.21")).strip()
            if not 2 <= len(name) <= 40 or image != "alpine-3.21":
                return self.send_json(400, {"ok":False,"error":"Nombre inválido o imagen no permitida. Solo alpine-3.21 está habilitada."})
            with MANAGER_LOCK:
                node=next((n for n in MANAGER_NODES if n.get("id")==node_id),None)
                if not node: return self.send_json(404, {"ok":False,"error":"Primero registrá un nodo Linux."})
                if node.get("agent_status")!="online":
                    return self.send_json(409, {"ok":False,"error":"Agente desconectado. Instalá CloudPlay Node Agent en un host Linux."})
                if len(MANAGER_MACHINES)>=20: return self.send_json(409, {"ok":False,"error":"Límite de 20 instancias."})
                mid=str(uuid.uuid4()); tid=str(uuid.uuid4())
                machine={"id":mid,"name":name,"node_id":node_id,"image":image,"status":"queued",
                         "created_at":datetime.now(timezone.utc).isoformat(),"cpu_limit":1.0,
                         "memory_limit_mb":512,"container_id":None}
                MANAGER_MACHINES.append(machine)
                MANAGER_TASKS.append({"id":tid,"machine_id":mid,"node_id":node_id,"action":"create",
                                      "image":image,"name":name,"status":"queued"})
                save_manager_nodes()
            return self.send_json(202, {"ok":True,"machine":machine,"notice":"Solicitud enviada al agente Linux."})

        if self.path != "/api/cloudplay/v1/nodes":
            return self.send_json(404, {"ok":False,"error":"Ruta no encontrada"})
        if not manager_admin_enabled():
            return self.send_json(503, {"ok":False,"error":"Configurá CLOUDPLAY_ACCESS_USER y CLOUDPLAY_ACCESS_PASSWORD."})
        if not manager_authorized(self):
            return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas o faltantes."})
        data=self.read_json_body()
        if not data: return self.send_json(400, {"ok":False,"error":"JSON inválido."})
        name=str(data.get("name","")).strip()
        os_image=str(data.get("os","ubuntu-22.04")).strip()
        node_type=str(data.get("type","linux")).strip()
        region=str(data.get("region","sin-asignar")).strip()
        profile=str(data.get("profile","basic-cpu")).strip()
        if not 2<=len(name)<=48: return self.send_json(400, {"ok":False,"error":"Nombre inválido."})
        if os_image not in ("ubuntu-22.04","debian-12","windows-11") or node_type not in ("linux","windows","gpu"):
            return self.send_json(400, {"ok":False,"error":"Sistema o tipo no válido."})
        with MANAGER_LOCK:
            if len(MANAGER_NODES)>=30: return self.send_json(409, {"ok":False,"error":"Límite de nodos alcanzado."})
            token=secrets.token_urlsafe(32)
            node={"id":str(uuid.uuid4()),"name":name,"os":os_image,"type":node_type,"region":region,
                  "profile":profile,"status":"registered","agent_status":"offline",
                  "agent_token_hash":hashlib.sha256(token.encode()).hexdigest(),"last_seen":None,
                  "created_at":datetime.now(timezone.utc).isoformat(),"provisioned":False}
            MANAGER_NODES.append(node); save_manager_nodes()
        public={k:v for k,v in node.items() if k!="agent_token_hash"}
        return self.send_json(201, {"ok":True,"node":public,"agent_token":token,
                                   "notice":"Token visible una sola vez. El agente todavía debe conectarse."})

    def do_DELETE(self):
        machine_prefix="/api/cloudplay/v1/machines/"
        if self.path.startswith(machine_prefix):
            if not manager_admin_enabled(): return self.send_json(503, {"ok":False,"error":"Administración deshabilitada."})
            if not manager_authorized(self): return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas."})
            mid=self.path[len(machine_prefix):].strip("/")
            with MANAGER_LOCK:
                machine=next((m for m in MANAGER_MACHINES if m.get("id")==mid),None)
                if not machine: return self.send_json(404, {"ok":False,"error":"Máquina no encontrada."})
                node=next((n for n in MANAGER_NODES if n.get("id")==machine.get("node_id")),None)
                if not node or node.get("agent_status")!="online" or not machine.get("container_id"):
                    return self.send_json(409, {"ok":False,"error":"Agente desconectado o máquina sin contenedor."})
                tid=str(uuid.uuid4())
                MANAGER_TASKS.append({"id":tid,"machine_id":mid,"node_id":node["id"],"action":"delete",
                                      "container_id":machine["container_id"],"status":"queued"})
                machine["status"]="deleting"; save_manager_nodes()
            return self.send_json(202, {"ok":True,"task_id":tid})
        prefix="/api/cloudplay/v1/nodes/"
        if not self.path.startswith(prefix): return self.send_json(404, {"ok":False,"error":"Ruta no encontrada"})
        if not manager_admin_enabled(): return self.send_json(503, {"ok":False,"error":"Administración deshabilitada."})
        if not manager_authorized(self): return self.send_json(401, {"ok":False,"error":"Credenciales incorrectas."})
        node_id=self.path[len(prefix):].strip("/")
        with MANAGER_LOCK:
            before=len(MANAGER_NODES)
            MANAGER_NODES[:]=[n for n in MANAGER_NODES if n.get("id")!=node_id]
            if len(MANAGER_NODES)==before: return self.send_json(404, {"ok":False,"error":"Nodo no encontrado."})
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
