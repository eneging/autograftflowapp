# Publicar Cachuelo + AutograFlow en Render (Docker + Neon)

Render no tiene un entorno de PHP. Por eso la app corre en **Docker**, con la imagen que arma el `Dockerfile` de este repositorio, y la base de datos es **PostgreSQL en Neon**.

En cada inicio, el contenedor (`docker/arranque.sh`) prepara Laravel, aplica las migraciones pendientes y abre Apache. La primera vez crea todas las tablas y carga los 48 282 lugares de Cachuelo, en unos segundos.

| Archivo | Para qué |
|---|---|
| `Dockerfile` | Compila la app web con Node e instala Laravel con PHP 8.2, Apache y las extensiones necesarias (PostgreSQL, GD, Zip, OPcache). |
| `docker/arranque.sh` | Ajusta APP_KEY y APP_URL, guarda la configuración y las rutas en caché, migra, lanza las tareas programadas y abre Apache en `$PORT`. |
| `docker/apache.conf`, `docker/php.ini` | Apache sirve `public/`. PHP admite subidas de hasta 40 MB. |
| `render.yaml` | Blueprint: crea el servicio con todas sus variables de entorno. |

## Antes de empezar

1. **La rama.** Render publica la rama `main` de GitHub, así que el código tiene que estar ahí.
2. **La cadena de conexión de Neon.** En Neon, entra a *Connect* y copia la cadena que empieza con `postgresql://`.
   - **Si esa cadena se compartió en un chat o en un documento**, primero cambia la contraseña en Neon (*Roles* → *Reset password*) y usa la cadena nueva.
   - Nunca la pongas en un archivo del repositorio: solo va en Render.
3. **La región.** Fíjate en qué región está tu base de Neon. Aparece en la dirección de la cadena, por ejemplo `…us-east-2.aws.neon.tech`. Pon la misma zona en `region:` de `render.yaml`. Si no coinciden, cada consulta cruza el continente y la app se vuelve lenta.

   | Neon | `region` en Render |
   |---|---|
   | AWS us-east-2 (Ohio) | `ohio` |
   | AWS us-east-1 (Virginia) | `virginia` |
   | AWS us-west-2 (Oregón) | `oregon` |
   | AWS eu-central-1 (Fráncfort) | `frankfurt` |
   | AWS ap-southeast-1 (Singapur) | `singapore` |
   | AWS sa-east-1 (São Paulo) | `virginia` (la más cercana) |

## Opción A (recomendada): crear el servicio con el Blueprint

1. En Render: **New → Blueprint** → elige el repositorio `autograftflowapp`, rama `main`.
2. Render lee `render.yaml` y muestra el servicio **cachuelo**. Te pide dos valores:
   - `DB_URL`: la cadena de conexión de Neon.
   - `ADMIN_PASSWORD`: la contraseña para entrar a `/admin`.
3. **Apply**. La primera construcción tarda varios minutos.
4. Cuando termine, la app queda en `https://cachuelo.onrender.com`. Si el nombre ya estaba ocupado, Render le agrega un sufijo y muestra la dirección en el servicio.
5. Si aún tienes el servicio anterior `autograftflowapp`, el que falló con Node, puedes borrarlo.

## Opción B: convertir el servicio que ya existe

1. **Settings → Build & Deploy → Source → Edit**. Elige *Runtime: Docker*.
   - Deja *Dockerfile Path* en `./Dockerfile`.
   - Deja vacío *Docker Command*, para que use el de la imagen.
2. **Environment → Add from .env**, y pega:

   ```
   APP_NAME=AutograFlow
   APP_ENV=production
   APP_DEBUG=false
   APP_LOCALE=es
   APP_FALLBACK_LOCALE=es
   DB_CONNECTION=pgsql
   SESSION_DRIVER=database
   SESSION_LIFETIME=43200
   SESSION_SECURE_COOKIE=true
   CACHE_STORE=database
   QUEUE_CONNECTION=sync
   LOG_CHANNEL=stderr
   LOG_LEVEL=debug
   MAIL_MAILER=log
   MAIL_FROM_NAME=AutograFlow
   ```

   Agrega aparte los tres secretos:
   - `DB_URL`: la cadena de Neon.
   - `ADMIN_PASSWORD`.
   - `APP_KEY`: la que muestra `php artisan key:generate --show` en tu PC. Ese comando no cambia tu `.env`.
3. **Settings → Health Check Path**: `/up`.
4. **Manual Deploy → Deploy latest commit**.

## Qué esperar del plan gratuito

- **Se duerme** tras 15 minutos sin visitas. La siguiente visita tarda alrededor de un minuto mientras despierta.
- **El disco no es permanente.** Esto es lo que se conserva y lo que no:
  - Se conservan las cuentas, los trabajos, los mensajes, el saldo y los datos de los documentos, porque están en Neon.
  - Las fotos del perfil (portafolio y catálogo) se conservan siempre: en Cloudinary, si configuras `CLOUDINARY_URL`; si no, en la base de Neon, hasta 250 MB en total. Al llegar a ese tope la app no acepta más fotos y deja un aviso en *Logs*.
  - Las demás imágenes (firmas, sellos, huellas, logos y fotos de los mensajes) se conservan solo si configuras `CLOUDINARY_URL`.
  - Los PDF subidos y los adjuntos de los mensajes se borran cada vez que el servicio se reinicia, se vuelve a publicar o se duerme.
  - Para conservarlos hay dos caminos: un plan de pago con un disco persistente montado en `/var/www/html/storage/app`, o guardar los PDF en un almacenamiento externo, lo que requiere un cambio en el código.
- **No se envían correos.** El plan gratuito bloquea los puertos SMTP (25, 465 y 587).
  - Con `MAIL_MAILER=log`, los avisos y los enlaces de «Olvidé mi contraseña» aparecen en la pestaña *Logs*.
  - Para enviarlos de verdad hace falta un proveedor con API, por ejemplo Resend o Postmark. Esto requiere un pequeño cambio.
- **Las tareas programadas solo corren mientras el servicio está despierto.** Son los plazos de los acuerdos, los referidos y los correos del libro de reclamaciones. Cachuelo también revisa los plazos al abrir la lista o una conversación.

## Variables opcionales (Environment)

| Variable | Para qué |
|---|---|
| `CLOUDINARY_URL`, `CLOUDINARY_CARPETA` | Guardar las imágenes fuera del servidor. Muy recomendable en el plan gratuito. |
| `FOTOS_EN_BASE_MB` | Cuánto pueden ocupar en la base las fotos del perfil cuando no hay Cloudinary, en MB (250 si no la defines). El plan gratuito de Neon admite 1 GB por proyecto. |
| `FOTOS_EN_BASE=false` | Guardar las fotos del perfil en el disco y no en la base. Solo si le pones al servicio un disco persistente. |
| `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` | Recargas con Mercado Pago. La dirección del webhook se arma sola con la de Render. Sin ellas nadie puede recargar por su cuenta: escriben al correo de contacto y tú sumas el saldo desde `/admin`. |
| `RECLAMACIONES_CORREO`, `PROVEEDOR_RAZON_SOCIAL`, `PROVEEDOR_RUC`, `PROVEEDOR_DOMICILIO` | Datos del Libro de Reclamaciones. |
| `ZONA_HORARIA`, `MONEDA` | Ya vienen con `America/Lima` y `PEN`. |
| `MIGRAR_AL_INICIAR=false` | No aplicar las migraciones al iniciar. |
| `TAREAS_PROGRAMADAS=false` | No correr las tareas programadas en el servicio. |

Al guardar un cambio en *Environment*, Render vuelve a publicar el servicio.

## Si algo falla

- **Errores de construcción:** aparecen en el registro del deploy.
- **Errores de la app:** aparecen en *Logs*, porque `LOG_CHANNEL=stderr`.
- **«password authentication failed» o «could not translate host name»:** revisa `DB_URL`.
- **«prepared statement … does not exist» con la cadena que tiene `-pooler`:** usa la cadena sin *pooling*. Se elige en el mismo diálogo *Connect* de Neon.

## Qué se comprobó

Todo esto se probó contra PostgreSQL 17, la misma versión de Neon:

- **Pruebas:** pasan las 97 pruebas del proyecto (30 de diciembre de 2026).
- **Migraciones:** corren desde una base vacía y cargan los lugares.
- **App en modo producción:** con sesiones y caché en la base, y la configuración y las rutas en caché, como en el contenedor. Se recorrieron las cuentas, Cachuelo (publicar, buscar sin tildes, guardar, mensajes), los documentos («Añadir otro PDF») y las páginas en un navegador, sin errores.
- **Pendiente:** la imagen de Docker no se pudo construir en la PC porque no tiene Docker. Su primera construcción la hace Render.
