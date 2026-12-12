# CloudPlay Server

Servidor web inicial con panel de administración de solo lectura.

## Qué incluye
- Panel web en `/`.
- Estado del servicio en `/health`.
- Datos del host en `/api/status`.
- CPU, RAM, almacenamiento y detección NVIDIA en `/api/hardware`.

## Ejecutar localmente
Desde esta carpeta:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

En Windows, activar el entorno con `.venv\\Scripts\\activate`.

## Desplegar como servicio web en Render
Crear un **Web Service** nuevo conectado al repositorio:
- Root Directory: `cloud-server`
- Runtime: Python
- Build Command: `pip install -r requirements.txt`
- Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`

La URL del servicio abrirá el panel. Este servicio web no incluye GPU automáticamente; mostrará los recursos que el host tenga realmente asignados.

## Límites de esta versión
No ejecuta juegos, no instala controladores, no transmite video y no ofrece botones falsos de encendido/apagado. Para eso hará falta una VM real con GPU, un servicio de streaming y una API de administración autenticada. No publicar endpoints de control sin autenticación.
