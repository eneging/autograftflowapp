# Imagen de producción para Render (sirve igual en cualquier servicio con Docker). Render no tiene un entorno de PHP
# propio, por eso la app va en Docker: Node compila la app web (React + Vite) y Laravel corre con PHP 8.2 y Apache.
# Al iniciar, docker/arranque.sh prepara Laravel, aplica las migraciones y abre Apache en $PORT. Guía: deploy/RENDER.md

# ---------------------------------------------------------------- 1) La app web: public/build y public/pdfjs
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY vite.config.ts tsconfig.json ./
COPY resources ./resources
RUN npm run build

# ---------------------------------------------------------------- 2) Laravel con PHP 8.2 y Apache
FROM php:8.2-apache-bookworm

# Extensiones que pide la app: PostgreSQL (Neon), GD (las firmas son PNG con transparencia y TCPDF la necesita para
# incrustarlas), Zip (descargar juntos los PDF firmados) y OPcache. Las demás ya vienen en la imagen.
COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_pgsql gd zip opcache
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer

# PHP de producción con los límites de la app, y Apache en el puerto que asigna Render ($PORT) sirviendo public/.
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
 && a2enmod rewrite headers \
 && sed -ri 's/^Listen 80$/Listen ${PORT}/' /etc/apache2/ports.conf
COPY docker/php.ini "$PHP_INI_DIR/conf.d/zz-autograflow.ini"
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf

ENV PORT=10000 \
    COMPOSER_ALLOW_SUPERUSER=1

WORKDIR /var/www/html
# Primero solo las dependencias de PHP (sin las de pruebas), para que Docker las reutilice mientras no cambien.
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --no-scripts --no-autoloader

COPY . .
COPY --from=web /app/public/build ./public/build
COPY --from=web /app/public/pdfjs ./public/pdfjs
RUN composer dump-autoload --no-dev --optimize --no-interaction \
 && mkdir -p storage/app/private storage/app/public storage/framework/cache/data storage/framework/sessions \
    storage/framework/views storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache

COPY docker/arranque.sh /usr/local/bin/arranque
RUN chmod +x /usr/local/bin/arranque

EXPOSE 10000
CMD ["arranque"]
