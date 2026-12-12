from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pathlib import Path
import os
import platform
import shutil
import subprocess
import psutil

ROOT = Path(__file__).parent
app = FastAPI(title="CloudPlay Server", version="0.1.0")

# The dashboard is served by this same server. Restrict browser access to
# the CloudPlay site and local development.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://cloudplay-tpxp.onrender.com",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)

@app.get("/")
def dashboard():
    return FileResponse(ROOT / "static" / "index.html")

@app.get("/health")
def health():
    return {"ok": True, "service": "cloudplay-server", "version": "0.1.0"}

@app.get("/api/status")
def status():
    return {
        "service": "online",
        "hostname": platform.node() or "unknown",
        "platform": platform.system(),
        "architecture": platform.machine(),
        "python": platform.python_version(),
    }

@app.get("/api/hardware")
def hardware():
    memory = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    gpu = {"available": False, "name": None, "memory_total_mb": None}
    nvidia_smi = shutil.which("nvidia-smi")

    if nvidia_smi:
        try:
            result = subprocess.run(
                [nvidia_smi, "--query-gpu=name,memory.total",
                 "--format=csv,noheader,nounits"],
                capture_output=True, text=True, timeout=4, check=True
            )
            first = result.stdout.strip().splitlines()[0].split(",")
            gpu = {
                "available": True,
                "name": first[0].strip(),
                "memory_total_mb": int(first[1].strip()),
            }
        except (subprocess.SubprocessError, ValueError, IndexError):
            gpu["error"] = "NVIDIA GPU could not be queried"

    return {
        "cpu_count": os.cpu_count(),
        "ram_total_mb": round(memory.total / 1024 / 1024),
        "ram_available_mb": round(memory.available / 1024 / 1024),
        "disk_total_gb": round(disk.total / 1024 / 1024 / 1024, 1),
        "disk_free_gb": round(disk.free / 1024 / 1024 / 1024, 1),
        "gpu": gpu,
    }

app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")
