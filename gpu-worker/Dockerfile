# Base CUDA runtime: the eventual host must provide a compatible NVIDIA GPU
# and NVIDIA Container Toolkit. Building this image does not create a GPU.
FROM nvidia/cuda:12.4.1-base-ubuntu22.04
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY main.py /app/main.py
EXPOSE 8080
CMD ["python3", "/app/main.py"]
