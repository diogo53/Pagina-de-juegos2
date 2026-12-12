# CloudPlay GPU Manager

The GPU Manager is a **read-only hardware discovery service** for the CloudPlay backend.

## Endpoints

- `GET /health` — service health.
- `GET /api/hardware` — host platform, visible CPU core count, system memory, NVIDIA GPU inventory, and readiness flags.
- `GET /api/gpu` — compatibility alias for the hardware report.

## Run locally

```bash
cd gpu-worker
python main.py
```

Then open `http://localhost:8080/api/hardware`.

## Docker

Build the image and run it on a host that already has a compatible NVIDIA GPU and NVIDIA Container Toolkit:

```bash
docker build -t cloudplay-gpu-manager .
docker run --rm --gpus all -p 8080:8080 cloudplay-gpu-manager
```

A Docker image or configuration cannot create a GPU. The host provider must supply the physical GPU and expose it to the container.

## Current limitations

- Detects NVIDIA GPUs through `nvidia-smi`; it does not install drivers.
- Does not fabricate, emulate, reserve, or allocate CPU, RAM, GPU, or VRAM.
- Does not launch games, capture a desktop, or stream video.
- `streaming_ready` and `game_launch_ready` remain false until those systems are implemented and tested.
- The API is read-only. The default CORS origin is `*` for initial testing; set `CLOUDPLAY_ALLOWED_ORIGIN` to the exact frontend origin before production use.
