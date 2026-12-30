# Base de datos de producción: AutograFlow + Cachuelo

Hay dos casos:

| Caso | Qué importar en phpMyAdmin |
|---|---|
| **Instalación nueva** (base vacía) | `base-de-datos.sql` y después `lugares-de-cachuelo.sql.gz` |
| **La base ya tiene datos** (instalada desde el 22 de octubre de 2026) | `actualizar-2026-12-30.sql` y después `lugares-de-cachuelo.sql.gz` (ver [HOSTING-COMPARTIDO.md](HOSTING-COMPARTIDO.md), «Actualizar a una versión nueva») |

Con Terminal no hace falta ninguno: `php artisan migrate --force` hace lo mismo en los dos casos.

## Instalación nueva desde phpMyAdmin

`base-de-datos.sql` tiene la estructura de las 40 tablas al 30 de diciembre de 2026 y el registro de las 28 migraciones, con saldo, Cachuelo (también los servicios y el catálogo del perfil), referidos, Libro de Reclamaciones y guía de introducción. El contador del Libro de Reclamaciones empieza en cero: la primera hoja será `LR-00000001`.

No contiene usuarios, contraseñas, correos, documentos, firmas, reclamos, pagos, publicaciones ni sesiones de desarrollo. No crea usuarios de MySQL ni incluye credenciales. Los PDF y las imágenes tampoco forman parte de la exportación.

1. Crea la base desde el panel del hosting (por ejemplo, `edwarrej_autograflow`), asígnale un usuario con todos los permisos y usa `utf8mb4_unicode_ci` si el panel pide la colación. Debe estar **vacía**.
2. Abre phpMyAdmin y selecciona esa base en el panel izquierdo.
3. En **Importar**, elige `base-de-datos.sql`, formato SQL y codificación UTF-8, y ejecuta.
4. Vuelve a **Importar** y elige `lugares-de-cachuelo.sql.gz` (comprimido, tal cual). Carga unos 48 000 lugares; al final muestra `lugares_cargados`, que debe ser igual a `lugares_esperados`. Si el hosting corta la importación por tiempo, phpMyAdmin ofrece continuarla: acepta, y el resultado es el mismo.
5. Configura el `.env` del servidor con los valores reales del hosting:

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_URL=https://tu-dominio.com

DB_CONNECTION=mysql
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=nombre_de_tu_base
DB_USERNAME=usuario_de_la_base
DB_PASSWORD="clave_del_usuario_de_la_base"

SESSION_DRIVER=database
CACHE_STORE=database
QUEUE_CONNECTION=database
```

El usuario, la contraseña, el host y el puerto son los que te da tu hosting; el usuario puede ser distinto del nombre de la base. No copies los valores del ejemplo. Si defines `DB_URL`, verifica que no reemplace estos valores.

6. Configura una `APP_KEY` propia de producción. Con Terminal: `php artisan key:generate --force`. Sin Terminal: genera una con `php artisan key:generate --show` en tu PC y copia solo el resultado a `APP_KEY`. **No reemplaces la clave de una instalación que ya funciona.**
7. Si tienes Terminal, ejecuta `php artisan config:clear` y `php artisan migrate:status`: las 28 migraciones deben figurar como aplicadas y `php artisan migrate --force` no debe intentar repetirlas.
8. Publica el código y la compilación de esta misma versión (`deploy/empaquetar.ps1`). El SQL corresponde a esta versión del código.

## Si la base ya tiene datos

**No importes `base-de-datos.sql`** sobre una base con datos. Haz una copia de seguridad y usa `php artisan migrate --force` o, sin Terminal, `actualizar-2026-12-30.sql`. Este último aplica solo lo que falta, comprueba cada cambio antes de hacerlo y convierte en saldo lo que quedaba de los planes de pago. No uses `migrate:fresh`, `migrate:refresh` ni `migrate:reset` en producción: borran los datos.

## Configuración fuera de la base

Los datos del proveedor del Libro de Reclamaciones y su correo se configuran en `.env` con `PROVEEDOR_RAZON_SOCIAL`, `PROVEEDOR_RUC`, `PROVEEDOR_DOMICILIO` y `RECLAMACIONES_CORREO`. Configura también el correo SMTP y la tarea programada de Laravel (`php artisan schedule:run` cada minuto): envía los correos pendientes, acredita los referidos y vence los plazos de Cachuelo. Nada de esto está en el SQL.

## Cómo se generan y se comprueban

Desde tu PC, con la base local al día (`php artisan migrate`):

```bash
php deploy/exportar-estructura.php --verificar     # base-de-datos.sql
php deploy/generar-actualizacion.php --verificar   # actualizar-2026-12-30.sql y lugares-de-cachuelo.sql.gz
```

- **`exportar-estructura.php`** importa el SQL en una base temporal aislada y comprueba la estructura de cada tabla, las migraciones, el contador inicial y que las tablas de negocio queden vacías.
- **`generar-actualizacion.php`** crea cuentas de ejemplo con cada caso de la conversión: plan vigente, prueba gratuita, plan vencido, invitado, documentos comprados y referidos. Compara la base que deja `php artisan migrate` con la que dejan los SQL. La comparación se repite importando dos veces y desde una base que ya tenía las migraciones de diciembre. También comprueba que se detenga en una base que no es de AutograFlow.

Las bases temporales llevan el prefijo `autograflow_validacion_` y se borran al terminar; `generar-actualizacion.php` comprueba además que la base de la aplicación no cambie. Los dos necesitan permiso local para crear y borrar bases. No los ejecutes en el servidor de producción.
