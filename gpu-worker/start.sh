#!/bin/sh
set -eu
: "${PORT:=10000}"
export DISPLAY=:0
Xvfb :0 -screen 0 1280x720x24 -ac +extension GLX +render -noreset &
sleep 2
openbox-session &
xterm -geometry 90x28+40+40 -title "CloudPlay Linux Desktop" -e sh -lc 'echo "CloudPlay Linux"; echo "Escritorio gráfico virtual"; echo; echo "CloudPlay Virtual GPU se abre en el navegador."; echo "El renderizador principal usa CPU y RAM."; echo "Heroic (Epic) instalado: comando heroic"; echo "El inicio de sesion requiere escritorio interactivo."; echo; echo "Perfil de hardware virtual solicitado:"; cat /app/virtual_profile.json; echo; echo "Aviso: perfil objetivo, no hardware instalado."; exec sh' &
PORT="$PORT" envsubst '$PORT' < /app/nginx.conf.template > /etc/nginx/sites-available/default
if [ -n "${VNC_PASSWORD:-}" ] && [ -n "${CLOUDPLAY_ACCESS_USER:-}" ] && [ -n "${CLOUDPLAY_ACCESS_PASSWORD:-}" ]; then
  x11vnc -storepasswd "$VNC_PASSWORD" /tmp/cloudplay-vnc.pass >/dev/null
  chmod 600 /tmp/cloudplay-vnc.pass
  htpasswd -bcB /etc/nginx/.htpasswd "$CLOUDPLAY_ACCESS_USER" "$CLOUDPLAY_ACCESS_PASSWORD" >/dev/null
  chmod 600 /etc/nginx/.htpasswd
  sed -i 's|server_name _;|server_name _; auth_basic "CloudPlay"; auth_basic_user_file /etc/nginx/.htpasswd;|' /etc/nginx/sites-available/default
  x11vnc -display :0 -forever -shared -rfbauth /tmp/cloudplay-vnc.pass -rfbport 5900 -quiet &
else
  echo "Faltan CLOUDPLAY_ACCESS_USER, CLOUDPLAY_ACCESS_PASSWORD o VNC_PASSWORD: escritorio en modo solo lectura."
  x11vnc -display :0 -forever -shared -viewonly -nopw -rfbport 5900 -quiet &
fi
websockify 6080 127.0.0.1:5900 &
PORT=8081 python3 /app/main.py &
nginx -g 'daemon off;' &
sleep 3
google-chrome-stable --no-sandbox --disable-dev-shm-usage --disable-background-networking --disable-default-apps --disable-extensions --disable-sync --disable-translate --no-first-run --no-default-browser-check --disable-session-crashed-bubble --renderer-process-limit=2 --js-flags="--max-old-space-size=192" --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --kiosk "https://cloudplay-tpxp.onrender.com/virtual-gpu.html?cloudplay_linux=1" >> /tmp/cloudplay-chrome.log 2>&1 &
if [ -n "${VNC_PASSWORD:-}" ] && [ -n "${CLOUDPLAY_ACCESS_USER:-}" ] && [ -n "${CLOUDPLAY_ACCESS_PASSWORD:-}" ]; then
  sleep 8
  heroic --no-sandbox --disable-gpu >> /tmp/cloudplay-heroic.log 2>&1 &
fi
wait
