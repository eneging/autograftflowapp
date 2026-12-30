# Publicar AutograFlow + Cachuelo en un hosting compartido (cPanel)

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
| `APP_URL` | `https://tu-dominio.com`: tu dominio real, con `https://` y sin ngrok. De aquí salen los enlaces de los correos, de los referidos y para compartir trabajos y perfiles. Si lo cambias y usaste `config:cache`, vuelve a ejecutarlo; sin Terminal, borra `bootstrap/cache/config.php` desde el administrador de archivos |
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
1. Abre phpMyAdmin, selecciona una **base vacía** e **importa** [deploy/base-de-datos.sql](base-de-datos.sql) (estructura al 30 de diciembre de 2026: saldo, Cachuelo, referidos, Libro de Reclamaciones y guía de introducción). Después importa `deploy/lugares-de-cachuelo.sql.gz`, el catálogo de lugares de Cachuelo (phpMyAdmin acepta el archivo comprimido tal cual). Consulta [las instrucciones de importación](IMPORTAR-BASE-DE-DATOS.md). Si tu base ya tiene datos, no uses este SQL: sigue «Actualizar a una versión nueva».
2. Genera la clave en tu PC con `php artisan key:generate --show` y pega el resultado en `APP_KEY` del `.env` del servidor.

Comprueba que funciona abriendo `https://tu-dominio.com/api/salud`: debe responder `{"ok":true}`.

**Tareas programadas (obligatorio):** en cPanel → *Tareas Cron*, agrega una tarea que se ejecute **cada minuto**:

```bash
cd ~/autograflow && php artisan schedule:run >> /dev/null 2>&1
```

Con ella se envían los correos pendientes del Libro de Reclamaciones, se acreditan los bonos de referidos y, cada 5 minutos, `cachuelo:mantenimiento` vence los acuerdos de Cachuelo que esperaban saldo, da por completados los trabajos entregados sin respuesta en 7 días y borra las notificaciones de más de 90 días. Usa la misma ruta de `php` que en los comandos de arriba.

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

1. **Respalda la base** (cPanel → *Copias de seguridad*, o phpMyAdmin → *Exportar*) y la carpeta `storage/app`.
2. Vuelve a hacer el paso 1 en tu PC y sube los archivos, **sin borrar** `.env` ni `storage`.
3. Actualiza la base:
   - **Con Terminal** (o con una Tarea Cron de cPanel que lo ejecute una vez): `php artisan migrate --force && php artisan config:cache`.
   - **Sin Terminal:** en phpMyAdmin, ejecuta primero [deploy/diagnosticar-produccion.sql](diagnosticar-produccion.sql) en la pestaña *SQL*: solo lee, y muestra las migraciones aplicadas, cuántas cuentas de pago y documentos comprados pasarán a saldo y cuántas suscripciones del plan Básico siguen abiertas. Después **importa** [deploy/actualizar-2026-12-30.sql](actualizar-2026-12-30.sql) y luego `deploy/lugares-de-cachuelo.sql.gz`. El primero sirve para cualquier base instalada desde el 22 de octubre de 2026 (con o sin los SQL anteriores): aplica solo lo que falta y se puede importar dos veces sin duplicar nada. Si la base no es de AutograFlow, se detiene con un mensaje «ALTO» sin cambiar nada. Al final muestra `migraciones_que_faltan`, que debe ser 0, y el de lugares muestra `lugares_cargados`, que debe ser igual a `lugares_esperados`.
4. Entra a `/admin` y pulsa **«Cerrar suscripciones antiguas»** (o ejecuta `php artisan saldo:cerrar-suscripciones`) para que Mercado Pago no vuelva a cobrar el plan Básico. Si un cobro llega tarde, se suma al saldo y la suscripción se cancela sola.
5. Revisa que la Tarea Cron de `schedule:run` (paso 4) siga activa y que el correo (`MAIL_*`) esté configurado: los avisos con plazo de Cachuelo llegan por correo.

Qué cambia con la versión del 30 de diciembre de 2026:
- **Catálogo del perfil:** tablas nuevas `vitrina`, `vitrina_fotos` e `imagenes`. No modifica datos que ya existan. Las fotos se guardan en Cloudinary o, sin él, en `storage`; `imagenes` solo se usa en servidores que borran su disco al reiniciar (`FOTOS_EN_BASE=true`).
- **Anuncios solo con saldo:** las cuentas sin saldo dejan de ver los anuncios de trabajo (ver [el plan](../docs/plan-saldo-exposicion-y-catalogo.md)). Avísales antes de publicar esta versión, como prometen los Términos.

Qué cambia en la base con la versión del 23 de diciembre de 2026 (todo va en las migraciones y en `actualizar-2026-12-30.sql`):
- **Saldo en lugar de planes:** `cuentas.saldo`, tablas `bonos` y `movimientos`. Lo que quedaba de cada plan de pago (los días restantes, en proporción al último pago aprobado) y los documentos comprados (S/ 0.50 cada uno) pasan al saldo, que no vence; cada cuenta con correo recibe el bono de bienvenida, y los bonos de referido sin usar pasan a bonos en soles con el mismo vencimiento. Después se quitan las columnas de los planes (`plan`, `plan_vence`, `creditos`, `codigo_equipo`) y la tabla `consumos`. La tabla `suscripciones` se conserva para cerrar las del Básico.
- **Cachuelo:** `lugares` (catálogo), `perfiles_cachuelo`, `trabajos`, `trabajos_guardados`, `portafolio`, `conversaciones`, `mensajes`, `acuerdos`, `resenas`, `notificaciones` y `reportes`, y la suspensión de Cachuelo en `users`. Si más adelante cambia `resources/shared/geo/lugares.json`, vuelve a cargarlo con `php artisan cachuelo:lugares` o importando otra vez `lugares-de-cachuelo.sql.gz`; no toca perfiles ni trabajos.
- **Archivos:** las fotos del chat, del portafolio y del catálogo se guardan donde ya se guardan las imágenes (Cloudinary o `storage`); los PDF del chat, en `storage/app/private/cachuelo/chat`. Respáldalos junto con `storage`.
- **Direcciones:** `/` es la portada de Cachuelo y «Mis documentos» pasa de `/app` a `/app/documentos`. Las direcciones de los planes (`/planes`, `/app/suscripcion`, `/app/equipo`) llevan a las páginas nuevas.
- **Llamadas:** usan Jitsi Meet (`meet.jit.si`); para usar otro servidor, cambia `llamadas.servidor` en `resources/shared/cachuelo.json`.
- **Moderación:** los reportes se revisan en `/admin/cachuelo` con la contraseña de `ADMIN_PASSWORD`.

Si cambias una migración, vuelve a generar los SQL en tu PC con `php deploy/generar-actualizacion.php --verificar` (actualización y lugares) y `php deploy/exportar-estructura.php --verificar` (instalación nueva). Los dos comprueban el resultado en bases temporales y no tocan tu base.
