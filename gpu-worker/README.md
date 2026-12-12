# CloudPlay GPU Worker (base)

Servicio inicial para consultar si el servidor anfitrión tiene una GPU NVIDIA disponible.

## Endpoints
- `GET /health`: estado del proceso.
- `GET /api/gpu`: consulta segura de GPU mediante `nvidia-smi`.

## Ejecutar localmente
```bash
python3 main.py
```
Luego abrir `http://localhost:8080/api/gpu`.

## Docker
Construir con `docker build -t cloudplay-gpu-worker .`. Para que el contenedor vea una GPU NVIDIA, el host debe tener una GPU física compatible, drivers NVIDIA y NVIDIA Container Toolkit. Ejecutar con `docker run --gpus all -p 8080:8080 cloudplay-gpu-worker`.

## Límites actuales
Esto es solo la base de detección y estado. No instala una GPU, no proporciona potencia gráfica y todavía no inicia juegos ni transmite video. El siguiente módulo será la capa de streaming (captura + WebRTC/encoder) y el controlador de sesiones, una vez elegido un proveedor de GPU.
