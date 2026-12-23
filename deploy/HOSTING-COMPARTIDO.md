# Publicar AutograFlow en un hosting compartido (cPanel)

El hosting solo necesita **PHP 8.2 o superior y MySQL**: no hace falta Node. La página React se compila en tu computadora y se sube ya lista, en `public/build`.

## Requisitos del hosting

- **PHP 8.2 o superior.** En cPanel lo eliges en *Seleccionar versión de PHP* o *MultiPHP Manager*.
- **Extensiones de PHP:** `pdo_mysql`, `mbstring`, `openssl`, `curl`, `fileinfo`, `gd`, `zip` y `zlib`. Casi siempre ya vienen activadas.
- **MySQL o MariaDB.**
- **SSL gratis (AutoSSL o Let's Encrypt):** obligatorio para Mercado Pago.
- **Recomendado: acceso a Terminal o SSH.** Sin él también funciona: ver el paso 4.

## 1. Preparar los archivos en tu computadora

**Forma rápida:** en la carpeta `autograflow`, ejecuta en PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File deploy/empaquetar.ps1
```

El script crea `deploy/autograflow-hosting.zip`, con la página ya compilada y las dependencias de producción, y sin `.env`, pruebas ni `node_modules`. Ese zip se probó descomprimido en Apache, igual que en un hosting. Con él puedes pasar directo al paso 2.

**A mano**, si prefieres hacerlo paso por paso, en la carpeta `autograflow` ejecuta:

```bash
composer install --no-dev --optimize-autoloader   # dependencias de PHP, sin las de pruebas
npm install
npm run build                                     # compila React en public/build
```

Si en lugar de un zip subes el código con Git, borra la línea `/public/build` de `.gitignore`, porque el hosting no puede compilar React.

Comprime la carpeta `autograflow` en un `.zip`. Deja **fuera** del zip:
- `node_modules`
- `.env`
- `tests`
- `storage/logs/*`

Al terminar, vuelve a ejecutar `composer install` (sin `--no-dev`) en tu PC si quieres seguir corriendo las pruebas.

## 2. Subir al hosting

**Opción A (recomendada).** Sube y descomprime el zip **fuera** de `public_html`, por ejemplo en `/home/TU_USUARIO/autograflow`. Luego, en cPanel → *Dominios*, cambia la **raíz del documento** del dominio a `/home/TU_USUARIO/autograflow/public`.

**Opción B (si no puedes cambiar la raíz).** Descomprime todo dentro de `public_html`. Después copia [deploy/public_html.htaccess](public_html.htaccess) como `public_html/.htaccess`: envía las visitas a `public/` y bloquea `.env` y el código.

**Permisos:** las carpetas `storage` y `bootstrap/cache` deben poder escribirse (775).

**Límites de subida:** copia [deploy/user.ini](user.ini) como `public/.user.ini`, o pon esos valores en el *Editor INI de MultiPHP*. Así se aceptan PDF de hasta 20 MB.

## 3. Base de datos y archivo `.env`

1. En cPanel → *Bases de datos MySQL*, crea una base y un usuario, y dale **todos los privilegios** sobre esa base.
2. En el servidor, copia `.env.example` como `.env` y complétalo:

| Variable | Valor |
|---|---|
| `APP_ENV` / `APP_DEBUG` | `production` / `false` |
| `APP_URL` | `https://tu-dominio.com` |
| `APP_KEY` | se genera en el paso 4 |
| `DB_DATABASE` / `DB_USERNAME` / `DB_PASSWORD` | los datos que creaste (en cPanel suelen llevar tu usuario como prefijo: `usuario_autograflow`) |
| `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT=465`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SCHEME=smtps`, `MAIL_FROM_ADDRESS` | el correo del hosting (cPanel → *Cuentas de correo* → *Conectar dispositivos* muestra estos datos) |
| `ADMIN_PASSWORD` | una clave larga para el panel `/admin` |
| `MONEDA` | `PEN`, `ARS`, `MXN`, `CLP`, `COP`… (las tarifas y recargas están en `resources/shared/tarifas.json`) |
| `MP_ACCESS_TOKEN` / `MP_WEBHOOK_SECRET` | ver el paso 5 |
| `CLOUDINARY_URL` | ver el paso 6 |
| `ZONA_HORARIA` | por ejemplo `America/Lima` |

## 4. Instalar

**Con Terminal o SSH (cPanel → *Terminal*):**

```bash
cd ~/autograflow
php artisan key:generate --force
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
```

Si el comando `php` es otra versión, usa la ruta completa que indique tu hosting, por ejemplo `/opt/cpanel/ea-php82/root/usr/bin/php`.

**Sin Terminal:**
1. Abre phpMyAdmin, selecciona una **base vacía** e **importa** [deploy/base-de-datos.sql](base-de-datos.sql), actualizado al 22 de octubre de 2026. Incluye el Libro de Reclamaciones, referidos y la guía de introducción. Consulta [las instrucciones de importación](IMPORTAR-BASE-DE-DATOS.md). Si tu base ya tiene datos, utiliza migraciones en lugar de este SQL de instalación nueva.
2. Genera la clave en tu PC con `php artisan key:generate --show` y pega el resultado en `APP_KEY` del `.env` del servidor.

Comprueba que funciona abriendo `https://tu-dominio.com/api/salud`: debe responder `{"ok":true}`.

**Tareas programadas (obligatorio):** en cPanel → *Tareas Cron*, agrega una tarea que se ejecute **cada minuto**:

```bash
cd ~/autograflow && php artisan schedule:run >> /dev/null 2>&1
```

Con ella se envían los correos pendientes del Libro de Reclamaciones, se acreditan los bonos de referidos y se vencen los acuerdos de Cachuelo que esperaban saldo. Usa la misma ruta de `php` que en los comandos de arriba.

## 5. Mercado Pago

1. Entra a <https://www.mercadopago.com/developers/panel>, crea una aplicación (Checkout Pro) y copia el **Access Token** en `MP_ACCESS_TOKEN`.
2. En **Webhooks**, configura la URL `https://tu-dominio.com/api/pagos/webhook` con el evento **Pagos** y copia la **clave secreta** en `MP_WEBHOOK_SECRET`.
3. Prueba primero con las credenciales y tarjetas **de prueba**; cuando todo funcione, cambia a las de producción.
4. Si usaste `config:cache`, ejecuta `php artisan config:cache` otra vez después de editar el `.env`.

## 6. Cloudinary (imágenes de firmas, sellos, huellas y logos)

1. Crea una cuenta en <https://cloudinary.com>.
2. En *Dashboard → API Keys* copia el **API environment variable**, que tiene esta forma: `cloudinary://API_KEY:API_SECRET@CLOUD_NAME`.
3. Pégalo en `CLOUDINARY_URL`.

Las imágenes se suben como **privadas**: no tienen una dirección pública. AutograFlow las entrega solo a quien tiene el enlace del documento. Si dejas `CLOUDINARY_URL` vacío, se guardan en `storage/app` del hosting.

## 7. Copias de seguridad

Respalda dos cosas:
- **La base de datos:** cPanel → *Copias de seguridad*, o exportándola con phpMyAdmin.
- **La carpeta `storage/app`:** tiene los PDF originales y firmados, y los PDF que se envían por el chat de Cachuelo.

Las imágenes ya quedan guardadas en Cloudinary.

## Actualizar a una versión nueva

1. Vuelve a hacer el paso 1 en tu PC y sube los archivos, **sin borrar** `.env` ni `storage`.
2. Ejecuta `php artisan migrate --force && php artisan config:cache`. Sin Terminal, importa en phpMyAdmin el SQL de actualización de esa versión: [deploy/actualizar-2026-10-09.sql](actualizar-2026-10-09.sql) agrega el equipo Empresarial y los bloqueos de firma y sello, y pasa los planes antiguos «Básico» y «Pro» al Profesional.
3. **Versión del 22 de diciembre de 2026 (saldo en lugar de planes):** respalda la base antes. Esta migración necesita Terminal (o la Tarea Cron de cPanel con el mismo comando), porque convierte en PHP lo que quedaba de cada plan de pago y de los documentos comprados en saldo y da el bono de bienvenida a las cuentas existentes; no hay un SQL equivalente. Después ejecuta `php artisan saldo:cerrar-suscripciones` (o usa «Cerrar suscripciones antiguas» en `/admin`) para cancelar en Mercado Pago las suscripciones del plan Básico. Si un cobro de esas suscripciones llega tarde, se suma al saldo y la suscripción se cancela sola.
4. **Versión con la base de Cachuelo (Fase 2):** la migración crea las tablas de Cachuelo y carga el catálogo de lugares (unos 48 000 registros, unos segundos). También necesita Terminal o la Tarea Cron, porque la carga se hace en PHP. Si más adelante cambia `resources/shared/geo/lugares.json`, vuelve a cargarlo con `php artisan cachuelo:lugares`; no toca perfiles ni trabajos.
5. **Versión con la app de Cachuelo (Fase 3):** la migración crea la tabla `portafolio` (fotos de los profesionales; se guardan donde ya se guardan las imágenes: Cloudinary si está configurado o `storage`). «Mis documentos» se mueve de `/app` a `/app/documentos`: los enlaces viejos a `/app` ahora abren el inicio de Cachuelo, desde donde se llega a los documentos con un clic.
6. **Versión con los mensajes de Cachuelo (Fase 4):** la migración crea las tablas `conversaciones`, `mensajes` y `acuerdos`. Las fotos del chat se guardan donde ya se guardan las imágenes; los PDF del chat, en `storage/app/private/cachuelo/chat` (respáldalos junto con `storage`). Revisa que exista la tarea programada `schedule:run` (paso 4): vence los acuerdos que esperaban saldo. Las llamadas usan Jitsi Meet (`meet.jit.si`); para usar otro servidor, cambia `llamadas.servidor` en `resources/shared/cachuelo.json`.
7. **Versión con reseñas, campana y reportes (Fase 5):** la migración agrega las fechas del ciclo a `acuerdos` (iniciado, entregado y completado), la suspensión a `users` y crea las tablas `resenas`, `notificaciones` y `reportes`. La tarea programada ahora se llama `cachuelo:mantenimiento` y la llama `schedule:run` (paso 4): no cambies la Tarea Cron. Configura el correo (`MAIL_*`, tabla de variables) para que lleguen los avisos con plazo. Los reportes se revisan en `/admin/cachuelo` con la contraseña de `ADMIN_PASSWORD`.
