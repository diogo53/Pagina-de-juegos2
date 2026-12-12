#!/bin/sh
set -eu
: "${PORT:=10000}"
export DISPLAY=:0
Xvfb :0 -screen 0 1280x720x24 -ac +extension GLX +render -noreset &
# Wait until Xvfb has created its display socket before starting desktop/VNC.
for attempt in $(seq 1 30); do
  [ -S /tmp/.X11-unix/X0 ] && break
  sleep 1
done
sleep 1
mkdir -p /root/Desktop /usr/share/applications
cat > /usr/share/applications/epic-games-launcher.desktop <<'EOF'
[Desktop Entry]
Name=Epic Games Launcher (Oficial)
Comment=Epic Games Launcher Preview para Linux
Exec=EpicGamesLauncher
Icon=epic-games-launcher
Terminal=false
Type=Application
Categories=Game;
EOF
cp /usr/share/applications/epic-games-launcher.desktop /root/Desktop/Epic-Games.desktop
chmod +x /root/Desktop/Epic-Games.desktop
# Keep DISPLAY set inside the private D-Bus session so XFCE attaches to Xvfb :0.
dbus-run-session -- sh -c 'export DISPLAY=:0; exec xfce4-session' &

PORT="$PORT" envsubst '$PORT' < /app/nginx.conf.template > /etc/nginx/sites-available/default
if [ -n "${VNC_PASSWORD:-}" ] && [ -n "${CLOUDPLAY_ACCESS_USER:-}" ] && [ -n "${CLOUDPLAY_ACCESS_PASSWORD:-}" ]; then
  x11vnc -storepasswd "$VNC_PASSWORD" /tmp/cloudplay-vnc.pass >/dev/null
  chmod 600 /tmp/cloudplay-vnc.pass
  htpasswd -bcB /etc/nginx/.htpasswd "$CLOUDPLAY_ACCESS_USER" "$CLOUDPLAY_ACCESS_PASSWORD" >/dev/null
  chown root:www-data /etc/nginx/.htpasswd
  chmod 640 /etc/nginx/.htpasswd
  sed -i 's|server_name _;|server_name _; auth_basic "CloudPlay"; auth_basic_user_file /etc/nginx/.htpasswd;|' /etc/nginx/sites-available/default
  x11vnc -display :0 -auth /dev/null -forever -shared -rfbauth /tmp/cloudplay-vnc.pass -rfbport 5900 -quiet &
else
  echo "Faltan CLOUDPLAY_ACCESS_USER, CLOUDPLAY_ACCESS_PASSWORD o VNC_PASSWORD: escritorio en modo solo lectura."
  x11vnc -display :0 -auth /dev/null -forever -shared -viewonly -nopw -rfbport 5900 -quiet &
fi
websockify 6080 127.0.0.1:5900 &
PORT=8081 python3 /app/main.py &
nginx -g 'daemon off;' &
sleep 3
google-chrome-stable --no-sandbox --disable-dev-shm-usage --disable-background-networking --disable-default-apps --disable-extensions --disable-sync --disable-translate --no-first-run --no-default-browser-check --disable-session-crashed-bubble --renderer-process-limit=2 --js-flags="--max-old-space-size=192" --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --kiosk "https://cloudplay-tpxp.onrender.com/desktop.html" >> /tmp/cloudplay-chrome.log 2>&1 &
sleep 8
dbus-run-session -- sh -c 'export DISPLAY=:0; exec EpicGamesLauncher' >> /tmp/cloudplay-epic.log 2>&1 &
wait
