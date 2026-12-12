#!/bin/sh
set -eu
: "${PORT:=10000}"
export DISPLAY=:0
# Prefer Mesa CPU Vulkan if available; software rendering only.
export LIBGL_ALWAYS_SOFTWARE=1
if [ -f /usr/share/vulkan/icd.d/lvp_icd.x86_64.json ]; then
  export VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.x86_64.json
  export VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.x86_64.json
fi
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
cat > /usr/share/applications/cloudplay-software-gpu.desktop <<'EOF'
[Desktop Entry]
Name=CloudPlay Software GPU
Comment=Iniciar el motor grafico por software de CloudPlay
Exec=google-chrome-stable --no-sandbox --disable-dev-shm-usage --app=https://cloudplay-tpxp.onrender.com/virtual-gpu.html?cloudplay_linux=1
Icon=applications-graphics
Terminal=false
Type=Application
Categories=Graphics;Development;
EOF
cp /usr/share/applications/cloudplay-software-gpu.desktop /root/Desktop/CloudPlay-GPU.desktop
chmod +x /root/Desktop/CloudPlay-GPU.desktop
# Keep DISPLAY set inside the private D-Bus session so XFCE attaches to Xvfb :0.
dbus-run-session -- sh -c 'export DISPLAY=:0; exec xfce4-session' &

if [ -z "${CLOUDPLAY_ACCESS_TOKEN:-}" ]; then
  echo "Falta CLOUDPLAY_ACCESS_TOKEN: no se inicia el escritorio remoto sin acceso privado."
  exit 1
fi
PORT="$PORT" CLOUDPLAY_ACCESS_TOKEN="$CLOUDPLAY_ACCESS_TOKEN" envsubst '$PORT $CLOUDPLAY_ACCESS_TOKEN' < /app/nginx.conf.template > /etc/nginx/sites-available/default
# El enlace privado autoriza la primera visita; luego se usa una cookie HttpOnly.
# Se limpia la llave de la barra de direcciones después de que nginx la valida.
python3 - <<'PY'
p = "/usr/share/novnc/vnc.html"
try:
    with open(p, "r", encoding="utf-8") as f:
        page = f.read()
    cleanup = '<script id="cloudplay-key-cleanup">if(location.search.includes("key=")){const u=new URL(location.href);u.searchParams.delete("key");history.replaceState(null,"",u.pathname+u.search+u.hash);}</script>'
    if "</body>" in page and "cloudplay-key-cleanup" not in page:
        page = page.replace("</body>", cleanup + "</body>")
        with open(p, "w", encoding="utf-8") as f:
            f.write(page)
except OSError as exc:
    print("CloudPlay: no se pudo instalar limpieza de URL:", exc, flush=True)
PY
# No se expone Basic Auth ni se elimina la llave privada.
x11vnc -display :0 -auth /dev/null -forever -shared -nopw -rfbport 5900 -quiet &
websockify 6080 127.0.0.1:5900 &
PORT=8081 python3 /app/main.py &
nginx -g 'daemon off;' &
sleep 3
# No iniciar el navegador en modo kiosco: VNC debe mostrar el escritorio Linux real.
sleep 8
dbus-run-session -- sh -c 'export DISPLAY=:0; exec EpicGamesLauncher' >> /tmp/cloudplay-epic.log 2>&1 &
wait
