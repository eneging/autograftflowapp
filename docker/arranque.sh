#!/bin/sh
# Arranque del contenedor (Render u otro Docker). Corre en cada inicio, también cuando Render despierta el servicio
# gratuito: ajusta el entorno, prepara Laravel, aplica las migraciones pendientes y abre Apache en $PORT.
#   MIGRAR_AL_INICIAR=false  no aplica las migraciones al iniciar.
#   TAREAS_PROGRAMADAS=false no corre las tareas programadas en este contenedor.
set -e
cd /var/www/html

if [ -z "${APP_KEY:-}" ]; then
    echo "Falta APP_KEY: en Render, Environment > Add Environment Variable > APP_KEY con «Generate»." >&2
    exit 1
fi
# Render genera APP_KEY como 32 bytes en base64, sin el «base64:» que espera Laravel. Una clave ya lista queda igual;
# cualquier otro texto se convierte en una clave válida, siempre la misma (su SHA-256).
APP_KEY="$(php -r '$k = (string) getenv("APP_KEY");
    if (str_starts_with($k, "base64:")) { echo $k; exit; }
    $b = base64_decode($k, true);
    echo "base64:", base64_encode($b !== false && strlen($b) === 32 ? $b : hash("sha256", $k, true));')"
export APP_KEY

# La dirección pública: la que Render asigna al servicio (https://<nombre>.onrender.com), si no se fijó APP_URL.
if [ -z "${APP_URL:-}" ] && [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
    export APP_URL="$RENDER_EXTERNAL_URL"
fi
export PORT="${PORT:-10000}"

# Las carpetas de storage (también si se monta un disco persistente vacío en storage/app).
mkdir -p storage/app/private storage/app/public storage/framework/cache/data storage/framework/sessions \
    storage/framework/views storage/logs bootstrap/cache

php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan event:cache
if [ "${MIGRAR_AL_INICIAR:-true}" = "true" ]; then
    php artisan migrate --force
fi
chown -R www-data:www-data storage bootstrap/cache

# Las tareas programadas (correos del libro de reclamaciones, referidos y plazos de Cachuelo) corren aquí mismo mientras
# el servicio está despierto: el plan gratuito de Render no tiene cron. Si el proceso se detiene, vuelve a empezar.
if [ "${TAREAS_PROGRAMADAS:-true}" = "true" ]; then
    (
        while true; do
            runuser -u www-data -- php artisan schedule:work || true
            sleep 15
        done
    ) &
fi

exec apache2-foreground
