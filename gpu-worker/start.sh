#!/bin/sh
set -eu
: "${PORT:=10000}"
export DISPLAY=:0
Xvfb :0 -screen 0 1280x720x24 -ac +extension GLX +render -noreset &
sleep 2
mkdir -p /root/Desktop /usr/share/applications
cat > /usr/share/applications/heroic.desktop <<'EOF'
[Desktop Entry]
Name=Epic Games (Heroic)
Comment=Iniciar sesión y abrir juegos de Epic Games
Exec=heroic --no-sandbox --disable-gpu
Icon=heroic
Terminal=false
Type=Application
Categories=Game;
EOF
cp /usr/share/applications/heroic.desktop /root/Desktop/Epic-Games.desktop
chmod +x /root/Desktop/Epic-Games.desktop
dbus-run-session -- startxfce4 &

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
google-chrome-stable --no-sandbox --disable-dev-shm-usage --disable-background-networking --disable-default-apps --disable-extensions --disable-sync --disable-translate --no-first-run --no-default-browser-check --disable-session-crashed-bubble --renderer-process-limit=2 --js-flags="--max-old-space-size=192" --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --kiosk "https://cloudplay-tpxp.onrender.com/desktop.html" >> /tmp/cloudplay-chrome.log 2>&1 &
if [ -n "${VNC_PASSWORD:-}" ] && [ -n "${CLOUDPLAY_ACCESS_USER:-}" ] && [ -n "${CLOUDPLAY_ACCESS_PASSWORD:-}" ]; then
  sleep 8
  heroic --no-sandbox --disable-gpu >> /tmp/cloudplay-heroic.log 2>&1 &
fi
wait
