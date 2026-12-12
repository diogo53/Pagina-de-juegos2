FROM nvidia/cuda:12.4.1-base-ubuntu22.04
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 ca-certificates gettext-base python3-xdg nginx xvfb openbox xterm x11vnc novnc websockify wget gnupg \
    && wget -qO- https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg \
    && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list \
    && apt-get update && apt-get install -y --no-install-recommends google-chrome-stable \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY main.py /app/main.py
COPY virtual_profile.json /app/virtual_profile.json
COPY start.sh /app/start.sh
COPY nginx.conf.template /app/nginx.conf.template
RUN chmod +x /app/start.sh && mkdir -p /run/nginx
EXPOSE 10000
CMD ["/app/start.sh"]
