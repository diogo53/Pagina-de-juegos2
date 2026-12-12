#!/usr/bin/env python3
"""CloudPlay Node Agent: creates tightly limited Linux containers on a Docker host.

Run this only on a Linux machine you own/administer. Access to the Docker socket
is effectively root access to that host. The agent never accepts arbitrary shell
commands, host mounts, privileged containers, or public port mappings.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request

ALLOWED_IMAGE = "alpine-3.21"
DOCKER_IMAGE = "alpine:3.21"
MAX_MEMORY = "512m"
MAX_CPUS = "1.0"

def request(base, token, path, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        base.rstrip("/") + path,
        data=data,
        headers={"Authorization": "Bearer " + token,
                 "Content-Type": "application/json"},
        method="POST" if data is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=25) as response:
        raw = response.read()
        return json.loads(raw.decode("utf-8")) if raw else {}

def docker(args, timeout=90):
    binary = shutil.which("docker")
    if not binary:
        raise RuntimeError("No se encontró Docker. Instalá Docker Engine en este nodo.")
    result = subprocess.run([binary, *args], capture_output=True, text=True,
                            timeout=timeout, check=False)
    if result.returncode:
        message = (result.stderr or result.stdout or "Docker falló").strip()
        raise RuntimeError(message[:260])
    return result.stdout.strip()

def run_task(task):
    action = task.get("action")
    if action == "create":
        if task.get("image") != ALLOWED_IMAGE:
            raise RuntimeError("Imagen no permitida.")
        machine_id = str(task.get("machine_id", ""))
        if not re.fullmatch(r"[a-f0-9-]{36}", machine_id):
            raise RuntimeError("ID de máquina inválido.")
        container_name = "cloudplay-" + machine_id
        name = re.sub(r"[^a-zA-Z0-9-]", "-", str(task.get("name", "linux"))).strip("-")[:32] or "linux"
        docker(["run", "-d", "--name", container_name, "--hostname", name,
                "--label", "cloudplay.managed=true",
                "--label", "cloudplay.machine_id=" + machine_id,
                "--restart", "no", "--memory", MAX_MEMORY, "--cpus", MAX_CPUS,
                "--pids-limit", "128", "--security-opt", "no-new-privileges",
                "--cap-drop", "ALL", "--network", "bridge",
                DOCKER_IMAGE, "sh", "-c", "while true; do sleep 3600; done"], timeout=240)
        container_id = docker(["inspect", "--format", "{{.Id}}", container_name])
        return {"ok": True, "container_id": container_id, "machine_status": "running"}
    if action == "delete":
        container_id = str(task.get("container_id", ""))
        if not re.fullmatch(r"[a-f0-9]{12,64}", container_id):
            raise RuntimeError("Identificador de contenedor inválido.")
        docker(["rm", "-f", container_id])
        return {"ok": True, "machine_status": "deleted"}
    raise RuntimeError("Acción desconocida.")

def main():
    parser = argparse.ArgumentParser(description="CloudPlay Linux Node Agent")
    parser.add_argument("--manager", required=True, help="URL base del API del worker")
    parser.add_argument("--token", default=os.environ.get("CLOUDPLAY_NODE_TOKEN"),
                        help="Token de nodo; también se acepta CLOUDPLAY_NODE_TOKEN")
    parser.add_argument("--interval", type=int, default=5)
    args = parser.parse_args()
    if not args.token:
        parser.error("Falta --token o CLOUDPLAY_NODE_TOKEN.")
    if not args.manager.startswith("https://"):
        parser.error("La URL del administrador debe usar HTTPS.")
    if not shutil.which("docker"):
        parser.error("Docker no está instalado o no está en PATH.")
    print("CloudPlay Node Agent iniciado. No se exponen puertos de las instancias.")
    while True:
        try:
            response = request(args.manager, args.token, "/api/cloudplay/v1/agent/poll")
            task = response.get("task")
            if task:
                print("Procesando tarea:", task.get("action"), task.get("machine_id"))
                try:
                    result = run_task(task)
                except Exception as exc:
                    result = {"ok": False, "error": str(exc), "machine_status": "failed"}
                report = {"task_id": task.get("id"), **result}
                request(args.manager, args.token, "/api/cloudplay/v1/agent/report", report)
                print("Resultado:", result.get("machine_status", "error"))
        except urllib.error.HTTPError as exc:
            print("API HTTP:", exc.code, exc.reason)
            if exc.code == 401:
                raise SystemExit("Token rechazado. Deteniendo agente.")
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            print("Conexión / agente:", str(exc)[:200])
        time.sleep(max(3, min(args.interval, 30)))

if __name__ == "__main__":
    main()
