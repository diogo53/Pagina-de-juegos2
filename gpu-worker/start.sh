#!/bin/sh
set -eu
: "${PORT:=10000}"
export DISPLAY=:0
Xvfb :0 -screen 0 1280x720x24 -ac +extension GLX +render -noreset &
sleep 2
openbox-session &
xterm -geometry 90x28+40+40 -title "CloudPlay Linux Desktop" -e sh -lc 'echo "CloudPlay Linux"; echo "Escritorio gráfico real en contenedor"; echo; echo "Perfil de hardware virtual solicitado:"; cat /app/virtual_profile.json; echo; echo "Aviso: perfil objetivo, no hardware instalado."; exec sh' &
x11vnc -display :0 -forever -shared -viewonly -nopw -rfbport 5900 -quiet &
websockify 6080 127.0.0.1:5900 &
PORT="$PORT" envsubst '$PORT' < /app/nginx.conf.template > /etc/nginx/sites-available/default
PORT=8081 python3 /app/main.py &
exec nginx -g 'daemon off;'
