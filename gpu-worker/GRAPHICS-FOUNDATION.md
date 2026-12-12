# CloudPlay Graphics Foundation

This is the first graphics-system foundation for CloudPlay. It checks whether the host exposes graphics APIs that a future renderer could use.

## API

- `GET /api/graphics` — reports whether Vulkan, OpenGL (GLX), and EGL diagnostic tools are installed and responding.
- `GET /api/hardware` — reports CPU, memory, GPU, and graphics capabilities.
- `GET /health` — service health.

## What the results mean

- `detected` means the diagnostic command returned information. It does not guarantee that a game can render.
- `software_opengl_detected` flags common CPU-based Mesa renderers such as llvmpipe or softpipe.
- `hardware_acceleration_candidate` is only a preliminary signal.
- `renderer_ready` intentionally remains false. A real rendering engine, frame capture, encoder, and streaming transport still need to be implemented and tested.

## Host packages

On Debian/Ubuntu, diagnostics can be installed by the server administrator with packages such as `mesa-utils`, `vulkan-tools`, and `mesa-utils-extra` (package availability varies). NVIDIA hosts also need a compatible driver and NVIDIA Container Toolkit when running inside Docker.

Do not install drivers or change system graphics settings on a machine without administrator permission.

## Important

This module does not manufacture a GPU, allocate VRAM, launch games, or stream a desktop. It only inspects capabilities supplied by the actual host. The next development stage is a small, controlled graphics-rendering test, followed by frame capture and encoding once a suitable host is available.
