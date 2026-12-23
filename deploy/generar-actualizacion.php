<?php

/*
 * Uso local: php deploy/generar-actualizacion.php [--verificar]
 *
 * Genera el SQL de actualización para phpMyAdmin (para un hosting sin Terminal) desde la base de
 * deploy/base-de-datos.sql (22 de octubre de 2026) hasta la última migración:
 *  - deploy/actualizar-2026-12-23.sql: la estructura de cada migración pendiente, la conversión de los planes de pago
 *    a saldo (lo que hace App\Servicios\ConversionPlanes en PHP) y el registro de las migraciones.
 *  - deploy/lugares-de-cachuelo.sql.gz: el catálogo de lugares de Cachuelo (unos 48 000 registros). También se importa
 *    después de deploy/base-de-datos.sql en una instalación nueva.
 *
 * Las sentencias salen de las propias migraciones, leídas sin ejecutarlas (pretend). Cada una lleva una comprobación
 * (si la columna, el índice o la clave ya existe, no se repite), así el archivo se puede importar dos veces o sobre una
 * base que ya tenía parte de los cambios. Una sentencia que no sepa comprobar detiene el generador.
 *
 * --verificar: en bases temporales (prefijo autograflow_validacion_), con cuentas de ejemplo, compara la base que deja
 * «php artisan migrate» con la que dejan estos SQL (y con una segunda importación, y desde una base que ya tenía las
 * migraciones de diciembre). No toca la base de la aplicación.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Servicios\Saldo;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

const DESDE = '2026_10_22_000004_guia_de_introduccion';
const FECHA = '2026-12-23';
const CONVERSION = '2026_12_22_000001_saldo_en_lugar_de_planes';
const LUGARES = '2026_12_22_000002_base_de_cachuelo';
const DESTINO = __DIR__.'/actualizar-'.FECHA.'.sql';
const DESTINO_LUGARES = __DIR__.'/lugares-de-cachuelo.sql.gz';

$principal = DB::getDefaultConnection();
if (! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
    throw new RuntimeException('El generador necesita la conexión local de MySQL o MariaDB.');
}

/** Crea una base temporal con su conexión, ejecuta $fn y la borra siempre. */
function conTemporal(string $principal, callable $fn): mixed
{
    $base = DB::connection($principal);
    $nombre = 'autograflow_validacion_'.bin2hex(random_bytes(5));
    $base->unprepared("CREATE DATABASE `{$nombre}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    try {
        $cfg = $base->getConfig();
        $cfg['database'] = $nombre;
        $cfg['url'] = null;
        // Sin esto la conexión se llamaría como la principal y Laravel correría las migraciones en la base de la aplicación.
        $cfg['name'] = $nombre;
        config(["database.connections.{$nombre}" => $cfg]);
        $c = DB::connection($nombre);
        if ($c->getName() !== $nombre || $c->getDatabaseName() !== $nombre) {
            throw new RuntimeException('La conexión temporal no apunta a la base temporal.');
        }
        $antes = estadoPrincipal($principal);
        try {
            return $fn($nombre);
        } finally {
            if (estadoPrincipal($principal) !== $antes) {
                throw new RuntimeException('¡La base de la aplicación cambió durante la verificación! Revísala con el respaldo.');
            }
        }
    } finally {
        DB::purge($nombre);
        $base->unprepared("DROP DATABASE IF EXISTS `{$nombre}`");
        DB::setDefaultConnection($principal);
    }
}

/** Tablas, migraciones y cantidad de filas de la base de la aplicación: no deben cambiar. */
function estadoPrincipal(string $principal): array
{
    $c = DB::connection($principal);
    $tablas = array_map(fn ($t) => array_values((array) $t)[0], $c->select('SHOW FULL TABLES WHERE Table_type = ?', ['BASE TABLE']));
    sort($tablas);
    $filas = array_map(fn ($t) => $c->table($t)->count(), array_values(array_diff($tablas, ['sessions', 'cache', 'cache_locks'])));
    return [$tablas, $c->table('migrations')->pluck('migration')->all(), $filas];
}

/** Migraciones posteriores a DESDE, en orden: nombre => ruta. */
function pendientes(): array
{
    $todas = [];
    foreach (glob(dirname(__DIR__).'/database/migrations/*.php') as $ruta) {
        $todas[basename($ruta, '.php')] = $ruta;
    }
    ksort($todas, SORT_STRING);
    if (! isset($todas[DESDE])) {
        throw new RuntimeException('No está la migración de partida '.DESDE);
    }
    return array_filter($todas, fn ($n) => strcmp($n, DESDE) > 0, ARRAY_FILTER_USE_KEY);
}

function texto(string $s): string
{
    if (str_contains($s, '\\')) {
        throw new RuntimeException('Sentencia con barra invertida: no se puede usar dentro de PREPARE sin depender de sql_mode.');
    }
    return "'".str_replace("'", "''", $s)."'";
}

/** Ejecuta $sql solo si se cumple $condicion (SQL que da 1 o 0). */
function siCumple(string $condicion, string $sql): string
{
    return "SET @af = IF({$condicion},\n  ".texto($sql).",\n  'DO 0');\nPREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;\n";
}

function existe(string $vista, string $tabla, string $nombre, string $columna, string $extra = ''): string
{
    return "EXISTS(SELECT 1 FROM information_schema.{$vista} WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$tabla}' AND {$columna} = '{$nombre}'{$extra})";
}

/** Traduce una sentencia de pretend a SQL que se puede repetir. Devuelve [sql, ¿es de lugares?]. */
function traducir(string $q, array $bindings, Connection $c): array
{
    $q = trim($q);
    if (preg_match('/^select /i', $q)) {
        return ['', false];
    }
    if ($q === 'delete from `lugares`' || str_starts_with($q, 'insert into `lugares`')) {
        return [$c->getQueryGrammar()->substituteBindingsIntoRawSql($q, $c->prepareBindings($bindings)).";\n", true];
    }
    if ($bindings) {
        throw new RuntimeException("Sentencia con datos sin traducir: {$q}");
    }
    if (preg_match('/^create table `(\w+)` /', $q)) {
        return [preg_replace('/^create table /', 'CREATE TABLE IF NOT EXISTS ', $q).";\n", false];
    }
    if (preg_match('/^drop table if exists `\w+`$/', $q)) {
        return [strtoupper(substr($q, 0, 20)).substr($q, 20).";\n", false];
    }
    if (preg_match('/^alter table `(\w+)` add `(\w+)` /', $q, $m)) {
        return [siCumple('NOT '.existe('COLUMNS', $m[1], $m[2], 'COLUMN_NAME'), $q), false];
    }
    if (preg_match('/^alter table `(\w+)` add constraint `(\w+)` foreign key /', $q, $m)) {
        return [siCumple('NOT '.existe('TABLE_CONSTRAINTS', $m[1], $m[2], 'CONSTRAINT_NAME', " AND CONSTRAINT_TYPE = 'FOREIGN KEY'"), $q), false];
    }
    if (preg_match('/^alter table `(\w+)` add (?:index|unique) `(\w+)`\(/', $q, $m)) {
        return [siCumple('NOT '.existe('STATISTICS', $m[1], $m[2], 'INDEX_NAME'), $q), false];
    }
    if (preg_match('/^alter table `(\w+)` drop index `(\w+)`$/', $q, $m)) {
        return [siCumple(existe('STATISTICS', $m[1], $m[2], 'INDEX_NAME'), $q), false];
    }
    if (preg_match('/^alter table `(\w+)` drop (`\w+`(?:, drop `\w+`)*)$/', $q, $m)) {
        preg_match_all('/`(\w+)`/', $m[2], $cols);
        $sql = '';
        foreach ($cols[1] as $col) {
            $sql .= siCumple(existe('COLUMNS', $m[1], $col, 'COLUMN_NAME'), "alter table `{$m[1]}` drop `{$col}`");
        }
        return [$sql, false];
    }
    throw new RuntimeException("Sentencia sin traducir: {$q}");
}

function registrar(string $migracion): string
{
    return "INSERT INTO `migrations` (`migration`, `batch`) SELECT '{$migracion}', @af_lote FROM DUAL\n"
        ."  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '{$migracion}');\n";
}

/**
 * La conversión de ConversionPlanes en SQL, con las mismas reglas y claves de idempotencia. Solo se ejecuta si la
 * migración CONVERSION no estaba registrada (en ese caso las columnas de los planes todavía existen). Va en una
 * transacción: si algo falla, no queda a medias.
 */
function conversion(): string
{
    $t = Saldo::tarifas();
    $doc = Saldo::tarifa('envio');
    $bienvenida = Saldo::centavos($t['bienvenida']['monto']);
    $dias = (int) $t['bienvenida']['dias'];
    $nombre = $t['bienvenida']['nombre'];
    $vigente = fn (string $a) => "{$a}.anulado_en IS NULL AND {$a}.restante > 0 AND ({$a}.vence_en IS NULL OR {$a}.vence_en > @af_ahora)";
    $si = fn (string $sql) => siCumple('@af_convertir = 1', trim(preg_replace('/\s+/', ' ', $sql)));

    $sql = "-- Conversión de los planes a saldo (como App\\Servicios\\ConversionPlanes). Solo la primera vez.\n";
    $sql .= "DROP TEMPORARY TABLE IF EXISTS af_conversion;\n";
    $sql .= "CREATE TEMPORARY TABLE af_conversion (cuenta_id bigint unsigned NOT NULL PRIMARY KEY, plan_centavos int NOT NULL DEFAULT 0,\n"
        ."  plan_nombre varchar(40) NULL, dias int NULL, creditos int NOT NULL DEFAULT 0, invitado tinyint(1) NOT NULL DEFAULT 0,\n"
        ."  convertir tinyint(1) NOT NULL DEFAULT 0, bienvenida tinyint(1) NOT NULL DEFAULT 0) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n";
    $sql .= "DROP TEMPORARY TABLE IF EXISTS af_referido;\n";
    $sql .= "CREATE TEMPORARY TABLE af_referido (referido_id bigint unsigned NOT NULL PRIMARY KEY, cuenta_id bigint unsigned NOT NULL,\n"
        ."  restantes int NOT NULL, vence_en datetime NOT NULL) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n";
    $sql .= "START TRANSACTION;\n";

    // Plan pagado vigente: el valor de los días que quedaban, en proporción al último pago aprobado de ese plan.
    // Documentos comprados: cada uno al precio de un envío. Las cuentas de invitado no reciben la bienvenida.
    $restan = 'CEIL(TIMESTAMPDIFF(SECOND, @af_ahora, c.plan_vence) / 86400)';
    $valido = 'p.duracion IS NOT NULL AND c.plan_vence IS NOT NULL AND c.plan_vence > @af_ahora AND pg.id IS NOT NULL';
    $sql .= $si("INSERT INTO af_conversion (cuenta_id, plan_centavos, plan_nombre, dias, creditos, invitado)
        SELECT c.id,
          IF({$valido}, ROUND(ROUND(pg.monto * 100) * LEAST({$restan}, p.duracion) / p.duracion), 0),
          p.nombre, IF({$valido}, LEAST({$restan}, p.duracion), NULL), GREATEST(c.creditos, 0), c.invitado
        FROM cuentas c
        LEFT JOIN (SELECT 'basico' AS plan, 30 AS duracion, 'Básico' AS nombre UNION ALL SELECT 'profesional', 30, 'Profesional'
          UNION ALL SELECT 'empresarial', 365, 'Empresarial') p ON p.plan = c.plan
        LEFT JOIN pagos pg ON pg.id = (SELECT MAX(x.id) FROM pagos x WHERE x.cuenta_id = c.id AND x.producto = c.plan AND x.estado = 'aprobado')");
    $sql .= $si("UPDATE af_conversion v SET v.convertir = (v.plan_centavos + v.creditos * {$doc} > 0
          AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT('conversion:cuenta:', v.cuenta_id))),
        v.bienvenida = ({$bienvenida} > 0 AND v.invitado = 0
          AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT('bienvenida:', v.cuenta_id)))");

    // 1. Lo que quedaba del plan y los documentos comprados, al saldo recargado (no vence).
    $total = "(v.plan_centavos + v.creditos * {$doc})";
    $sql .= $si("INSERT INTO movimientos (cuenta_id, user_id, tipo, concepto, monto, de_saldo, de_bonos, saldo_despues, bonos_despues, referencia, clave, detalle, creado_en)
        SELECT v.cuenta_id, NULL, 'conversion',
          CONCAT('Conversión a saldo: ', CONCAT_WS(' y ',
            IF(v.plan_centavos > 0, CONCAT('plan ', v.plan_nombre, ' (', v.dias, ' días restantes)'), NULL),
            IF(v.creditos > 0, CONCAT(v.creditos, ' documentos comprados'), NULL))),
          {$total} / 100, {$total} / 100, 0, c.saldo + {$total} / 100,
          COALESCE((SELECT SUM(b.restante) FROM bonos b WHERE b.cuenta_id = v.cuenta_id AND {$vigente('b')}), 0),
          NULL, CONCAT('conversion:cuenta:', v.cuenta_id), NULL, @af_ahora
        FROM af_conversion v JOIN cuentas c ON c.id = v.cuenta_id WHERE v.convertir = 1 ORDER BY v.cuenta_id");
    $sql .= $si("UPDATE cuentas c JOIN af_conversion v ON v.cuenta_id = c.id SET c.saldo = c.saldo + {$total} / 100, c.updated_at = @af_ahora WHERE v.convertir = 1");

    // 2. El bono de bienvenida de cada cuenta con correo.
    $sql .= $si('SET @af_bono = (SELECT COALESCE(MAX(id), 0) FROM bonos)');
    $sql .= $si("INSERT INTO bonos (cuenta_id, origen, monto, restante, vence_en, referido_id, anulado_en, motivo, created_at, updated_at)
        SELECT v.cuenta_id, 'bienvenida', {$bienvenida} / 100, {$bienvenida} / 100, @af_ahora + INTERVAL {$dias} DAY, NULL, NULL, NULL, @af_ahora, @af_ahora
        FROM af_conversion v WHERE v.bienvenida = 1 ORDER BY v.cuenta_id");
    $movimientoBono = fn (string $concepto, string $clave, string $desde, string $donde) => $si("INSERT INTO movimientos (cuenta_id, user_id, tipo, concepto, monto, de_saldo, de_bonos, saldo_despues, bonos_despues, referencia, clave, detalle, creado_en)
        SELECT b.cuenta_id, NULL, 'bono', {$concepto}, b.monto, 0, b.monto, c.saldo,
          (SELECT SUM(x.restante) FROM bonos x WHERE x.cuenta_id = b.cuenta_id AND x.id <= b.id AND {$vigente('x')}),
          CONCAT('bono:', b.id), {$clave}, NULL, @af_ahora
        FROM {$desde} JOIN cuentas c ON c.id = b.cuenta_id WHERE b.id > @af_bono AND {$donde} ORDER BY b.id");
    $sql .= $movimientoBono(texto($nombre), "CONCAT('bienvenida:', b.cuenta_id)", 'bonos b', "b.origen = 'bienvenida'");

    // 3. Referidos: los premios en espera pasan a dinero; los bonos de documentos sin usar, a un bono con el mismo vencimiento.
    $sql .= $si("UPDATE referidos SET monto_referidor = documentos * {$doc} / 100 WHERE estado = 'en_espera'");
    $sql .= $si("INSERT INTO af_referido (referido_id, cuenta_id, restantes, vence_en)
        SELECT r.id, r.referidor_id, r.restantes, r.vence_en FROM referidos r
        WHERE r.estado = 'acreditado' AND r.restantes > 0 AND r.vence_en IS NOT NULL AND r.vence_en > @af_ahora
          AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT('conversion:referido:', r.id))");
    $sql .= $si('SET @af_bono = (SELECT COALESCE(MAX(id), 0) FROM bonos)');
    $sql .= $si("INSERT INTO bonos (cuenta_id, origen, monto, restante, vence_en, referido_id, anulado_en, motivo, created_at, updated_at)
        SELECT a.cuenta_id, 'conversion', a.restantes * {$doc} / 100, a.restantes * {$doc} / 100, a.vence_en, a.referido_id, NULL, NULL, @af_ahora, @af_ahora
        FROM af_referido a ORDER BY a.referido_id");
    $sql .= $movimientoBono("CONCAT('Conversión a saldo: ', a.restantes, ' documentos de bono por invitar')", "CONCAT('conversion:referido:', a.referido_id)",
        'af_referido a JOIN bonos b ON b.referido_id = a.referido_id', "b.origen = 'conversion'");
    $sql .= $si("UPDATE referidos r JOIN bonos b ON b.referido_id = r.id AND b.origen = 'conversion' AND b.id > @af_bono
        SET r.bono_id = b.id, r.monto_referidor = r.documentos * {$doc} / 100");
    $sql .= "COMMIT;\n";
    $sql .= "DROP TEMPORARY TABLE IF EXISTS af_conversion;\nDROP TEMPORARY TABLE IF EXISTS af_referido;\n";
    return $sql;
}

/** [SQL principal, SQL de lugares] a partir de las migraciones pendientes. */
function generar(string $principal): array
{
    return conTemporal($principal, function (string $con) {
        DB::setDefaultConnection($con);
        $c = DB::connection($con);
        $pendientes = pendientes();

        $sql = '-- AutograFlow + Cachuelo: actualización del '.FECHA." para phpMyAdmin (hosting sin Terminal).\n"
            ."-- Con Terminal no hace falta: basta «php artisan migrate --force».\n"
            ."--\n"
            ."-- 1. RESPALDA LA BASE antes (cPanel → Copias de seguridad, o phpMyAdmin → Exportar).\n"
            ."-- 2. Selecciona la base de AutograFlow en phpMyAdmin e importa este archivo (pestaña «Importar», formato SQL, UTF-8).\n"
            ."-- 3. Después importa lugares-de-cachuelo.sql.gz (el catálogo de lugares de Cachuelo).\n"
            ."-- 4. Entra a /admin y pulsa «Cerrar suscripciones antiguas» para que Mercado Pago no vuelva a cobrar el plan Básico.\n"
            ."--\n"
            ."-- Sirve para una base instalada con deploy/base-de-datos.sql (22 de octubre de 2026) o actualizada después, con o sin\n"
            ."-- los SQL anteriores. Aplica solo lo que falta: cada cambio comprueba antes si ya existe, así que se puede importar dos\n"
            ."-- veces. Convierte en saldo lo que quedaba de cada plan de pago (los días restantes, en proporción al último pago) y de\n"
            ."-- los documentos comprados (S/ 0.50 cada uno), da el bono de bienvenida a las cuentas existentes y quita las columnas\n"
            ."-- de los planes. Generado con «php deploy/generar-actualizacion.php --verificar»: no lo edites a mano.\n\n"
            ."SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
            ."SET @af_modo = @@SESSION.sql_mode;\n"
            ."SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES', '');\n\n"
            ."-- Si esta no es la base de AutograFlow, o es anterior al 22 de octubre de 2026, se detiene sin cambiar nada.\n"
            .'SET @af = IF(EXISTS(SELECT 1 FROM `migrations` WHERE `migration` = '.texto(DESDE)."), 'DO 0',\n"
            ."  'SELECT `ALTO: esta base no es de AutograFlow o es anterior al 22 de octubre de 2026. No se cambió nada.`');\n"
            ."PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;\n\n"
            ."-- Hora del servidor de la aplicación (UTC) y lote de migraciones de esta actualización.\n"
            ."SET @af_ahora = UTC_TIMESTAMP();\n"
            ."SET @af_lote = (SELECT COALESCE(MAX(`batch`), 0) + 1 FROM `migrations`);\n"
            .'SET @af_convertir = NOT EXISTS(SELECT 1 FROM `migrations` WHERE `migration` = '.texto(CONVERSION).");\n";
        $lugares = "-- AutograFlow + Cachuelo: catálogo de lugares (resources/shared/geo/lugares.json).\n"
            .'-- Impórtalo en phpMyAdmin DESPUÉS de actualizar-'.FECHA.".sql o de base-de-datos.sql (instalación nueva).\n"
            ."-- Reemplaza el catálogo completo; no toca perfiles ni trabajos. Se puede importar otra vez sin problema.\n"
            ."-- Lugares fuera del Perú: countries-states-cities-database (licencia ODbL). Perú: INEI.\n\n"
            ."SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
            ."SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES', '');\n";
        $filas = 0;
        foreach ($pendientes as $nombre => $ruta) {
            $migracion = require $ruta;
            $consultas = $c->pretend(fn () => $migracion->up());
            $sql .= "\n-- ".str_repeat('=', 100)."\n-- {$nombre}\n";
            foreach ($consultas as $q) {
                [$traducida, $esLugar] = traducir($q['query'], $q['bindings'], $c);
                if ($esLugar) {
                    $lugares .= $traducida;
                    $filas += substr_count($traducida, "), (") + (str_starts_with($traducida, 'insert') ? 1 : 0);
                } else {
                    $sql .= $traducida;
                }
            }
            if ($nombre === CONVERSION) {
                $sql .= conversion();
            }
            $sql .= registrar($nombre);
        }
        $esperados = json_decode(file_get_contents(resource_path('shared/geo/lugares.json')), true)['huella']['total'];
        if ($filas !== $esperados) {
            throw new RuntimeException("El catálogo generado tiene {$filas} lugares y deberían ser {$esperados}.");
        }
        $lista = implode(', ', array_map('texto', array_keys($pendientes)));
        $sql .= "\nSET SESSION sql_mode = @af_modo;\n\n"
            ."-- Resultado: «migraciones_que_faltan» debe ser 0. «lugares» llega a {$esperados} al importar el archivo de lugares.\n"
            ."SELECT\n  ".count($pendientes)." - (SELECT COUNT(*) FROM `migrations` WHERE `migration` IN ({$lista})) AS migraciones_que_faltan,\n"
            ."  (SELECT COUNT(*) FROM `movimientos` WHERE `tipo` = 'conversion') AS cuentas_convertidas_a_saldo,\n"
            ."  (SELECT COUNT(*) FROM `bonos` WHERE `origen` = 'bienvenida') AS bonos_de_bienvenida,\n"
            ."  (SELECT COUNT(*) FROM `lugares`) AS lugares;\n";
        $lugares .= "\n-- Deben ser {$esperados}.\nSELECT COUNT(*) AS lugares_cargados, {$esperados} AS lugares_esperados FROM `lugares`;\n";
        return [$sql, $lugares];
    });
}

// ---------------------------------------------------------------------------------------------------- verificación

/** Divide un archivo SQL generado aquí en sentencias (respeta comillas, acentos graves y comentarios «--»). */
function sentencias(string $sql): array
{
    $lista = [];
    $actual = '';
    $n = strlen($sql);
    for ($i = 0; $i < $n; $i++) {
        $ch = $sql[$i];
        if ($ch === '-' && ($sql[$i + 1] ?? '') === '-' && trim($actual) === '') {
            $fin = strpos($sql, "\n", $i);
            $i = $fin === false ? $n : $fin;
            continue;
        }
        if ($ch === "'" || $ch === '`') {
            $j = $i + 1;
            while ($j < $n) {
                if ($ch === "'" && $sql[$j] === '\\') {
                    $j += 2;
                    continue;
                }
                if ($sql[$j] === $ch) {
                    if (($sql[$j + 1] ?? '') === $ch) {
                        $j += 2;
                        continue;
                    }
                    break;
                }
                $j++;
            }
            $actual .= substr($sql, $i, $j - $i + 1);
            $i = $j;
            continue;
        }
        if ($ch === ';') {
            if (trim($actual) !== '') {
                $lista[] = trim($actual);
            }
            $actual = '';
            continue;
        }
        $actual .= $ch;
    }
    if (trim($actual) !== '') {
        $lista[] = trim($actual);
    }
    return $lista;
}

/** Importa un SQL sentencia por sentencia, como phpMyAdmin. Devuelve el resultado del último SELECT. */
function importar(Connection $c, string $sql): array
{
    $ultimo = [];
    foreach (sentencias($sql) as $s) {
        if (preg_match('/^select\b/i', $s)) {
            $ultimo = array_map(fn ($f) => (array) $f, $c->select($s));
        } else {
            $c->unprepared($s);
        }
    }
    return $ultimo;
}

function migrarHasta(string $con, string $hasta): void
{
    $rutas = [];
    foreach (glob(dirname(__DIR__).'/database/migrations/*.php') as $ruta) {
        if (strcmp(basename($ruta, '.php'), $hasta) <= 0) {
            $rutas[] = $ruta;
        }
    }
    Artisan::call('migrate', ['--database' => $con, '--path' => $rutas, '--realpath' => true, '--force' => true]);
}

/** Cuentas de ejemplo con cada caso de la conversión, sobre la estructura del 22 de octubre de 2026. */
function sembrar(Connection $c): void
{
    $ahora = now()->startOfSecond();
    $cuenta = function (string $nombre, array $datos = []) use ($c, $ahora): array {
        $id = $c->table('cuentas')->insertGetId(['nombre' => $nombre, 'created_at' => $ahora, 'updated_at' => $ahora, ...$datos]);
        $u = $c->table('users')->insertGetId(['cuenta_id' => $id, 'name' => $nombre, 'email' => "{$id}@ejemplo.test", 'password' => 'x', 'created_at' => $ahora, 'updated_at' => $ahora]);
        return [$id, $u];
    };
    $pago = fn (array $cu, string $producto, float $monto, string $estado = 'aprobado') => $c->table('pagos')->insertGetId([
        'cuenta_id' => $cu[0], 'user_id' => $cu[1], 'producto' => $producto, 'titulo' => $producto, 'monto' => $monto, 'moneda' => 'PEN',
        'estado' => $estado, 'created_at' => $ahora, 'updated_at' => $ahora]);

    $pro = $cuenta('Profesional 15 días y 3 documentos', ['plan' => 'profesional', 'plan_vence' => $ahora->copy()->addDays(15), 'creditos' => 3]);
    $pago($pro, 'profesional', 19.90);
    $emp = $cuenta('Empresarial, último pago aprobado', ['plan' => 'empresarial', 'plan_vence' => $ahora->copy()->addDays(200)->addHours(5)]);
    $pago($emp, 'empresarial', 100);
    $pago($emp, 'empresarial', 299);
    $pago($emp, 'empresarial', 350, 'rechazado');
    $largo = $cuenta('Empresarial con más días que el plan', ['plan' => 'empresarial', 'plan_vence' => $ahora->copy()->addDays(400)]);
    $pago($largo, 'empresarial', 199.99);
    $impar = $cuenta('Básico con redondeo', ['plan' => 'basico', 'plan_vence' => $ahora->copy()->addDays(7)->addHours(2)]);
    $pago($impar, 'basico', 9.99);
    $pago($impar, 'profesional', 19.90);
    $cuenta('Básico en prueba gratuita', ['plan' => 'basico', 'plan_vence' => $ahora->copy()->addDays(5)]);
    $vencido = $cuenta('Plan vencido', ['plan' => 'profesional', 'plan_vence' => $ahora->copy()->subDay()]);
    $pago($vencido, 'profesional', 19.90);
    $cuenta('Ocasional con fecha', ['plan' => 'ocasional', 'plan_vence' => $ahora->copy()->addDays(10), 'creditos' => 7]);
    $cuenta('Gratis', ['plan' => 'gratis']);
    $invitado = $cuenta('Invitado con documentos', ['invitado' => true, 'creditos' => 2]);
    $cuenta('Créditos negativos', ['creditos' => -4]);

    $referidor = $cuenta('Invitó y le quedan 2 documentos');
    $espera = $cuenta('Invitó y espera');
    $vencidoRef = $cuenta('Invitó, bono vencido');
    $usado = $cuenta('Invitó, bono usado');
    $referido = fn (array $de, array $a, string $estado, int $docs, int $quedan, $vence) => $c->table('referidos')->insert([
        'referidor_id' => $de[0], 'referido_id' => $a[0], 'reglas' => '{}', 'codigo' => 'AF-'.$de[0], 'estado' => $estado,
        'documentos' => $docs, 'restantes' => $quedan, 'vence_en' => $vence, 'created_at' => $ahora, 'updated_at' => $ahora]);
    $referido($referidor, $pro, 'acreditado', 3, 2, $ahora->copy()->addDays(30));
    $referido($espera, $emp, 'en_espera', 3, 0, null);
    $referido($vencidoRef, $largo, 'acreditado', 3, 3, $ahora->copy()->subDay());
    $referido($usado, $impar, 'acreditado', 3, 0, $ahora->copy()->addDays(10));
    $referido($referidor, $invitado, 'registrado', 0, 0, null);
}

/** Todo lo que debe quedar igual: estructura, migraciones, saldo, bonos, movimientos, referidos y lugares. */
function huella(Connection $c): array
{
    $h = ['tablas' => []];
    foreach ($c->select('SHOW FULL TABLES WHERE Table_type = ?', ['BASE TABLE']) as $t) {
        $tabla = array_values((array) $t)[0];
        $crear = (array) $c->selectOne("SHOW CREATE TABLE `{$tabla}`");
        $h['tablas'][$tabla] = preg_replace('/\sAUTO_INCREMENT=\d+\b/', '', $crear['Create Table']);
    }
    ksort($h['tablas']);
    $h['migraciones'] = $c->table('migrations')->orderBy('migration')->pluck('migration')->all();
    $bonos = $c->table('bonos')->orderBy('id')->get();
    $claveBono = [];
    foreach ($bonos as $b) {
        $claveBono[$b->id] = "{$b->cuenta_id}|{$b->origen}|{$b->referido_id}";
    }
    // Los vencimientos se cuentan desde que se sembró esta base: cada base se arma en su momento y la corrida puede tardar.
    $sembrada = strtotime((string) $c->table('cuentas')->min('created_at'));
    $h['bonos'] = $bonos->map(fn ($b) => [$claveBono[$b->id], $b->monto, $b->restante, $b->vence_en ? strtotime($b->vence_en) - $sembrada : null, $b->anulado_en, $b->motivo])->sortBy(0)->values()->all();
    $h['movimientos'] = $c->table('movimientos')->orderBy('clave')->get()->map(fn ($m) => [$m->clave, $m->cuenta_id, $m->user_id, $m->tipo, $m->concepto, $m->monto,
        $m->de_saldo, $m->de_bonos, $m->saldo_despues, $m->bonos_despues, preg_replace_callback('/^bono:(\d+)$/', fn ($x) => 'bono:'.$claveBono[$x[1]], (string) $m->referencia), $m->detalle])->all();
    $h['cuentas'] = $c->table('cuentas')->orderBy('id')->get(['id', 'nombre', 'saldo', 'invitado'])->map(fn ($x) => (array) $x)->all();
    $h['referidos'] = $c->table('referidos')->orderBy('id')->get()->map(fn ($r) => [$r->id, $r->estado, $r->monto_referidor, $r->monto_referido,
        $r->bono_id ? $claveBono[$r->bono_id] : null, $r->bono_referido_id])->all();
    $h['lugares'] = [$c->table('lugares')->count(), sha1($c->table('lugares')->orderBy('id')->get()->map(fn ($l) => implode('|', array_map(fn ($v) => var_export($v, true), (array) $l)))->implode("\n"))];
    return $h;
}

/** Diferencias entre dos huellas (los vencimientos, contados desde la siembra, admiten unos minutos: es lo que tarda la conversión). */
function diferencias(array $a, array $b, string $ruta = ''): array
{
    $dif = [];
    foreach (array_unique([...array_keys($a), ...array_keys($b)]) as $k) {
        $x = $a[$k] ?? '«falta»';
        $y = $b[$k] ?? '«falta»';
        if (is_array($x) && is_array($y)) {
            array_push($dif, ...diferencias($x, $y, "{$ruta}/{$k}"));
        } elseif (str_starts_with($ruta, '/bonos/') && $k === 3 && is_int($x) && is_int($y) && abs($x - $y) <= 600) {
            continue;
        } elseif ($x !== $y) {
            $dif[] = "{$ruta}/{$k}: ".json_encode($x, JSON_UNESCAPED_UNICODE).' ≠ '.json_encode($y, JSON_UNESCAPED_UNICODE);
        }
    }
    return $dif;
}

function comparar(string $que, array $esperada, array $obtenida): void
{
    $dif = diferencias($esperada, $obtenida);
    if ($dif) {
        echo "✗ {$que}\n  ".implode("\n  ", array_slice($dif, 0, 30))."\n";
        throw new RuntimeException("La verificación falló: {$que}");
    }
    echo "✓ {$que}\n";
}

// ---------------------------------------------------------------------------------------------------- principal

[$sql, $lugares] = generar($principal);
file_put_contents(DESTINO, $sql);
file_put_contents(DESTINO_LUGARES, gzencode($lugares, 9));
echo 'Generados '.basename(DESTINO).' ('.number_format(strlen($sql) / 1024, 1).' KB) y '.basename(DESTINO_LUGARES)
    .' ('.number_format(filesize(DESTINO_LUGARES) / 1024, 1).' KB; '.number_format(strlen($lugares) / 1048576, 1)." MB sin comprimir).\n";

if (! in_array('--verificar', $argv, true)) {
    exit(0);
}

$esperada = conTemporal($principal, function (string $con) {
    migrarHasta($con, DESDE);
    sembrar(DB::connection($con));
    Artisan::call('migrate', ['--database' => $con, '--force' => true]);
    return huella(DB::connection($con));
});
echo "Referencia: «php artisan migrate» sobre la base del 22 de octubre con cuentas de ejemplo.\n";
if ($esperada['movimientos'] === [] || $esperada['lugares'][0] === 0) {
    throw new RuntimeException('La referencia no tiene movimientos o lugares: los ejemplos no sirven.');
}

conTemporal($principal, function (string $con) use ($sql, $lugares, $esperada) {
    $c = DB::connection($con);
    migrarHasta($con, DESDE);
    sembrar($c);
    $resultado = importar($c, $sql);
    $c->unprepared('DO 0');
    $resultadoLugares = importar($c, $lugares);
    echo '  resultado: '.json_encode($resultado[0] ?? null).' · '.json_encode($resultadoLugares[0] ?? null)."\n";
    comparar('El SQL deja la misma base que las migraciones', $esperada, huella($c));
    importar($c, $sql);
    importar($c, $lugares);
    comparar('Importarlo dos veces no cambia nada', $esperada, huella($c));
});

conTemporal($principal, function (string $con) use ($sql, $lugares, $esperada) {
    $c = DB::connection($con);
    migrarHasta($con, DESDE);
    sembrar($c);
    migrarHasta($con, '2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes');
    importar($c, $sql);
    importar($c, $lugares);
    comparar('Sobre una base que ya tenía las migraciones de diciembre (sin convertir dos veces)', $esperada, huella($c));
});

conTemporal($principal, function (string $con) use ($sql) {
    $c = DB::connection($con);
    $c->unprepared('CREATE TABLE `migrations` (`id` int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY, `migration` varchar(255) NOT NULL, `batch` int NOT NULL)');
    try {
        importar($c, $sql);
        throw new RuntimeException('El SQL no se detuvo en una base que no es de AutograFlow.');
    } catch (Illuminate\Database\QueryException $e) {
        if (! str_contains($e->getMessage(), 'ALTO:') || count($c->select('SHOW TABLES')) !== 1) {
            throw $e;
        }
    }
    echo "✓ En una base que no es de AutograFlow se detiene sin cambiar nada\n";
});
echo "Verificación completa. Las bases temporales se borraron.\n";
