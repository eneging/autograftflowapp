-- AutograFlow + Cachuelo: actualización del 2026-12-30 para phpMyAdmin (hosting sin Terminal).
-- Con Terminal no hace falta: basta «php artisan migrate --force».
--
-- 1. RESPALDA LA BASE antes (cPanel → Copias de seguridad, o phpMyAdmin → Exportar).
-- 2. Selecciona la base de AutograFlow en phpMyAdmin e importa este archivo (pestaña «Importar», formato SQL, UTF-8).
-- 3. Después importa lugares-de-cachuelo.sql.gz (el catálogo de lugares de Cachuelo).
-- 4. Entra a /admin y pulsa «Cerrar suscripciones antiguas» para que Mercado Pago no vuelva a cobrar el plan Básico.
--
-- Sirve para una base instalada con deploy/base-de-datos.sql (22 de octubre de 2026) o actualizada después, con o sin
-- los SQL anteriores. Aplica solo lo que falta: cada cambio comprueba antes si ya existe, así que se puede importar dos
-- veces. Convierte en saldo lo que quedaba de cada plan de pago (los días restantes, en proporción al último pago) y de
-- los documentos comprados (S/ 0.50 cada uno), da el bono de bienvenida a las cuentas existentes y quita las columnas
-- de los planes. Generado con «php deploy/generar-actualizacion.php --verificar»: no lo edites a mano.

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET @af_modo = @@SESSION.sql_mode;
SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'NO_BACKSLASH_ESCAPES', '');

-- Si esta no es la base de AutograFlow, o es anterior al 22 de octubre de 2026, se detiene sin cambiar nada.
SET @af = IF(EXISTS(SELECT 1 FROM `migrations` WHERE `migration` = '2026_10_22_000004_guia_de_introduccion'), 'DO 0',
  'SELECT `ALTO: esta base no es de AutograFlow o es anterior al 22 de octubre de 2026. No se cambió nada.`');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;

-- Hora del servidor de la aplicación (UTC) y lote de migraciones de esta actualización.
SET @af_ahora = UTC_TIMESTAMP();
SET @af_lote = (SELECT COALESCE(MAX(`batch`), 0) + 1 FROM `migrations`);
SET @af_convertir = NOT EXISTS(SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000001_saldo_en_lugar_de_planes');

-- ====================================================================================================
-- 2026_10_26_000001_textos_de_ex_trae
CREATE TABLE IF NOT EXISTS `ex_trae_textos` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `texto` mediumtext not null, `datos` text null, `origen` varchar(60) not null default '', `created_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ex_trae_textos' AND CONSTRAINT_NAME = 'ex_trae_textos_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `ex_trae_textos` add constraint `ex_trae_textos_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ex_trae_textos' AND INDEX_NAME = 'ex_trae_textos_user_id_id_index'),
  'alter table `ex_trae_textos` add index `ex_trae_textos_user_id_id_index`(`user_id`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_10_26_000001_textos_de_ex_trae', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_10_26_000001_textos_de_ex_trae');

-- ====================================================================================================
-- 2026_10_28_000001_perfil_y_comprobantes
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar'),
  'alter table `users` add `avatar` varchar(40) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'facturacion'),
  'alter table `cuentas` add `facturacion` text null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND COLUMN_NAME = 'comprobante'),
  'alter table `pagos` add `comprobante` text null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND COLUMN_NAME = 'comprobante_en'),
  'alter table `pagos` add `comprobante_en` datetime null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_10_28_000001_perfil_y_comprobantes', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_10_28_000001_perfil_y_comprobantes');

-- ====================================================================================================
-- 2026_11_13_000001_suscripcion_basico
CREATE TABLE IF NOT EXISTS `suscripciones` (`id` bigint unsigned not null auto_increment primary key, `cuenta_id` bigint unsigned not null, `user_id` bigint unsigned not null, `producto` varchar(40) not null, `monto` decimal(10, 2) not null, `moneda` char(3) not null, `estado` varchar(20) not null default 'pendiente', `motivo` varchar(40) null, `con_prueba` tinyint(1) not null default '0', `prueba_hasta` datetime null, `identidad` varchar(190) not null, `mp_preapproval_id` varchar(80) null, `mp_payer_id` varchar(40) null, `proximo_cobro` datetime null, `cancelada_en` datetime null, `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND CONSTRAINT_NAME = 'suscripciones_cuenta_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `suscripciones` add constraint `suscripciones_cuenta_id_foreign` foreign key (`cuenta_id`) references `cuentas` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND CONSTRAINT_NAME = 'suscripciones_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `suscripciones` add constraint `suscripciones_user_id_foreign` foreign key (`user_id`) references `users` (`id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND INDEX_NAME = 'suscripciones_cuenta_id_estado_index'),
  'alter table `suscripciones` add index `suscripciones_cuenta_id_estado_index`(`cuenta_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND INDEX_NAME = 'suscripciones_identidad_index'),
  'alter table `suscripciones` add index `suscripciones_identidad_index`(`identidad`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND INDEX_NAME = 'suscripciones_mp_preapproval_id_unique'),
  'alter table `suscripciones` add unique `suscripciones_mp_preapproval_id_unique`(`mp_preapproval_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones' AND INDEX_NAME = 'suscripciones_mp_payer_id_index'),
  'alter table `suscripciones` add index `suscripciones_mp_payer_id_index`(`mp_payer_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND COLUMN_NAME = 'suscripcion_id'),
  'alter table `pagos` add `suscripcion_id` bigint unsigned null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pagos' AND CONSTRAINT_NAME = 'pagos_suscripcion_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `pagos` add constraint `pagos_suscripcion_id_foreign` foreign key (`suscripcion_id`) references `suscripciones` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_11_13_000001_suscripcion_basico', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_11_13_000001_suscripcion_basico');

-- ====================================================================================================
-- 2026_11_13_000002_foto_de_rostro
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'firmantes' AND COLUMN_NAME = 'pedir_rostro'),
  'alter table `firmantes` add `pedir_rostro` tinyint(1) not null default ''0'' after `pedir_dni`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'firmantes' AND COLUMN_NAME = 'foto_rostro'),
  'alter table `firmantes` add `foto_rostro` varchar(255) null after `dni_reverso`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_11_13_000002_foto_de_rostro', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_11_13_000002_foto_de_rostro');

-- ====================================================================================================
-- 2026_12_22_000001_saldo_en_lugar_de_planes
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'saldo'),
  'alter table `cuentas` add `saldo` decimal(10, 2) not null default ''0'' after `nombre`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `bonos` (`id` bigint unsigned not null auto_increment primary key, `cuenta_id` bigint unsigned not null, `origen` varchar(20) not null, `monto` decimal(10, 2) not null, `restante` decimal(10, 2) not null, `vence_en` datetime null, `referido_id` bigint unsigned null, `anulado_en` datetime null, `motivo` varchar(200) null, `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bonos' AND CONSTRAINT_NAME = 'bonos_cuenta_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `bonos` add constraint `bonos_cuenta_id_foreign` foreign key (`cuenta_id`) references `cuentas` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bonos' AND CONSTRAINT_NAME = 'bonos_referido_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `bonos` add constraint `bonos_referido_id_foreign` foreign key (`referido_id`) references `referidos` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bonos' AND INDEX_NAME = 'bonos_cuenta_id_vence_en_index'),
  'alter table `bonos` add index `bonos_cuenta_id_vence_en_index`(`cuenta_id`, `vence_en`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `movimientos` (`id` bigint unsigned not null auto_increment primary key, `cuenta_id` bigint unsigned not null, `user_id` bigint unsigned null, `tipo` varchar(20) not null, `concepto` varchar(200) not null, `monto` decimal(10, 2) not null, `de_saldo` decimal(10, 2) not null default '0', `de_bonos` decimal(10, 2) not null default '0', `saldo_despues` decimal(10, 2) not null, `bonos_despues` decimal(10, 2) not null, `referencia` varchar(60) null, `clave` varchar(80) null, `detalle` text null, `creado_en` datetime not null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos' AND CONSTRAINT_NAME = 'movimientos_cuenta_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `movimientos` add constraint `movimientos_cuenta_id_foreign` foreign key (`cuenta_id`) references `cuentas` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos' AND CONSTRAINT_NAME = 'movimientos_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `movimientos` add constraint `movimientos_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos' AND INDEX_NAME = 'movimientos_cuenta_id_id_index'),
  'alter table `movimientos` add index `movimientos_cuenta_id_id_index`(`cuenta_id`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos' AND INDEX_NAME = 'movimientos_referencia_index'),
  'alter table `movimientos` add index `movimientos_referencia_index`(`referencia`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos' AND INDEX_NAME = 'movimientos_clave_unique'),
  'alter table `movimientos` add unique `movimientos_clave_unique`(`clave`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'referidos' AND COLUMN_NAME = 'monto_referidor'),
  'alter table `referidos` add `monto_referidor` decimal(10, 2) not null default ''0''',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'referidos' AND COLUMN_NAME = 'monto_referido'),
  'alter table `referidos` add `monto_referido` decimal(10, 2) not null default ''0''',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'referidos' AND COLUMN_NAME = 'bono_id'),
  'alter table `referidos` add `bono_id` bigint unsigned null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'referidos' AND COLUMN_NAME = 'bono_referido_id'),
  'alter table `referidos` add `bono_referido_id` bigint unsigned null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
-- Conversión de los planes a saldo (como App\Servicios\ConversionPlanes). Solo la primera vez.
DROP TEMPORARY TABLE IF EXISTS af_conversion;
CREATE TEMPORARY TABLE af_conversion (cuenta_id bigint unsigned NOT NULL PRIMARY KEY, plan_centavos int NOT NULL DEFAULT 0,
  plan_nombre varchar(40) NULL, dias int NULL, creditos int NOT NULL DEFAULT 0, invitado tinyint(1) NOT NULL DEFAULT 0,
  convertir tinyint(1) NOT NULL DEFAULT 0, bienvenida tinyint(1) NOT NULL DEFAULT 0) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
DROP TEMPORARY TABLE IF EXISTS af_referido;
CREATE TEMPORARY TABLE af_referido (referido_id bigint unsigned NOT NULL PRIMARY KEY, cuenta_id bigint unsigned NOT NULL,
  restantes int NOT NULL, vence_en datetime NOT NULL) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
START TRANSACTION;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO af_conversion (cuenta_id, plan_centavos, plan_nombre, dias, creditos, invitado) SELECT c.id, IF(p.duracion IS NOT NULL AND c.plan_vence IS NOT NULL AND c.plan_vence > @af_ahora AND pg.id IS NOT NULL, ROUND(ROUND(pg.monto * 100) * LEAST(CEIL(TIMESTAMPDIFF(SECOND, @af_ahora, c.plan_vence) / 86400), p.duracion) / p.duracion), 0), p.nombre, IF(p.duracion IS NOT NULL AND c.plan_vence IS NOT NULL AND c.plan_vence > @af_ahora AND pg.id IS NOT NULL, LEAST(CEIL(TIMESTAMPDIFF(SECOND, @af_ahora, c.plan_vence) / 86400), p.duracion), NULL), GREATEST(c.creditos, 0), c.invitado FROM cuentas c LEFT JOIN (SELECT ''basico'' AS plan, 30 AS duracion, ''Básico'' AS nombre UNION ALL SELECT ''profesional'', 30, ''Profesional'' UNION ALL SELECT ''empresarial'', 365, ''Empresarial'') p ON p.plan = c.plan LEFT JOIN pagos pg ON pg.id = (SELECT MAX(x.id) FROM pagos x WHERE x.cuenta_id = c.id AND x.producto = c.plan AND x.estado = ''aprobado'')',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'UPDATE af_conversion v SET v.convertir = (v.plan_centavos + v.creditos * 50 > 0 AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT(''conversion:cuenta:'', v.cuenta_id))), v.bienvenida = (500 > 0 AND v.invitado = 0 AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT(''bienvenida:'', v.cuenta_id)))',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO movimientos (cuenta_id, user_id, tipo, concepto, monto, de_saldo, de_bonos, saldo_despues, bonos_despues, referencia, clave, detalle, creado_en) SELECT v.cuenta_id, NULL, ''conversion'', CONCAT(''Conversión a saldo: '', CONCAT_WS('' y '', IF(v.plan_centavos > 0, CONCAT(''plan '', v.plan_nombre, '' ('', v.dias, '' días restantes)''), NULL), IF(v.creditos > 0, CONCAT(v.creditos, '' documentos comprados''), NULL))), (v.plan_centavos + v.creditos * 50) / 100, (v.plan_centavos + v.creditos * 50) / 100, 0, c.saldo + (v.plan_centavos + v.creditos * 50) / 100, COALESCE((SELECT SUM(b.restante) FROM bonos b WHERE b.cuenta_id = v.cuenta_id AND b.anulado_en IS NULL AND b.restante > 0 AND (b.vence_en IS NULL OR b.vence_en > @af_ahora)), 0), NULL, CONCAT(''conversion:cuenta:'', v.cuenta_id), NULL, @af_ahora FROM af_conversion v JOIN cuentas c ON c.id = v.cuenta_id WHERE v.convertir = 1 ORDER BY v.cuenta_id',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'UPDATE cuentas c JOIN af_conversion v ON v.cuenta_id = c.id SET c.saldo = c.saldo + (v.plan_centavos + v.creditos * 50) / 100, c.updated_at = @af_ahora WHERE v.convertir = 1',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'SET @af_bono = (SELECT COALESCE(MAX(id), 0) FROM bonos)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO bonos (cuenta_id, origen, monto, restante, vence_en, referido_id, anulado_en, motivo, created_at, updated_at) SELECT v.cuenta_id, ''bienvenida'', 500 / 100, 500 / 100, @af_ahora + INTERVAL 90 DAY, NULL, NULL, NULL, @af_ahora, @af_ahora FROM af_conversion v WHERE v.bienvenida = 1 ORDER BY v.cuenta_id',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO movimientos (cuenta_id, user_id, tipo, concepto, monto, de_saldo, de_bonos, saldo_despues, bonos_despues, referencia, clave, detalle, creado_en) SELECT b.cuenta_id, NULL, ''bono'', ''Bono de bienvenida'', b.monto, 0, b.monto, c.saldo, (SELECT SUM(x.restante) FROM bonos x WHERE x.cuenta_id = b.cuenta_id AND x.id <= b.id AND x.anulado_en IS NULL AND x.restante > 0 AND (x.vence_en IS NULL OR x.vence_en > @af_ahora)), CONCAT(''bono:'', b.id), CONCAT(''bienvenida:'', b.cuenta_id), NULL, @af_ahora FROM bonos b JOIN cuentas c ON c.id = b.cuenta_id WHERE b.id > @af_bono AND b.origen = ''bienvenida'' ORDER BY b.id',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'UPDATE referidos SET monto_referidor = documentos * 50 / 100 WHERE estado = ''en_espera''',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO af_referido (referido_id, cuenta_id, restantes, vence_en) SELECT r.id, r.referidor_id, r.restantes, r.vence_en FROM referidos r WHERE r.estado = ''acreditado'' AND r.restantes > 0 AND r.vence_en IS NOT NULL AND r.vence_en > @af_ahora AND NOT EXISTS (SELECT 1 FROM movimientos m WHERE m.clave = CONCAT(''conversion:referido:'', r.id))',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'SET @af_bono = (SELECT COALESCE(MAX(id), 0) FROM bonos)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO bonos (cuenta_id, origen, monto, restante, vence_en, referido_id, anulado_en, motivo, created_at, updated_at) SELECT a.cuenta_id, ''conversion'', a.restantes * 50 / 100, a.restantes * 50 / 100, a.vence_en, a.referido_id, NULL, NULL, @af_ahora, @af_ahora FROM af_referido a ORDER BY a.referido_id',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'INSERT INTO movimientos (cuenta_id, user_id, tipo, concepto, monto, de_saldo, de_bonos, saldo_despues, bonos_despues, referencia, clave, detalle, creado_en) SELECT b.cuenta_id, NULL, ''bono'', CONCAT(''Conversión a saldo: '', a.restantes, '' documentos de bono por invitar''), b.monto, 0, b.monto, c.saldo, (SELECT SUM(x.restante) FROM bonos x WHERE x.cuenta_id = b.cuenta_id AND x.id <= b.id AND x.anulado_en IS NULL AND x.restante > 0 AND (x.vence_en IS NULL OR x.vence_en > @af_ahora)), CONCAT(''bono:'', b.id), CONCAT(''conversion:referido:'', a.referido_id), NULL, @af_ahora FROM af_referido a JOIN bonos b ON b.referido_id = a.referido_id JOIN cuentas c ON c.id = b.cuenta_id WHERE b.id > @af_bono AND b.origen = ''conversion'' ORDER BY b.id',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(@af_convertir = 1,
  'UPDATE referidos r JOIN bonos b ON b.referido_id = r.id AND b.origen = ''conversion'' AND b.id > @af_bono SET r.bono_id = b.id, r.monto_referidor = r.documentos * 50 / 100',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
COMMIT;
DROP TEMPORARY TABLE IF EXISTS af_conversion;
DROP TEMPORARY TABLE IF EXISTS af_referido;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_22_000001_saldo_en_lugar_de_planes', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000001_saldo_en_lugar_de_planes');

-- ====================================================================================================
-- 2026_12_22_000002_base_de_cachuelo
CREATE TABLE IF NOT EXISTS `lugares` (`id` varchar(100) not null, `padre_id` varchar(100) null, `nivel` varchar(10) not null, `nombre` varchar(150) not null, `ciudad` varchar(100) null, `pais` char(2) not null, `lat` decimal(7, 3) not null, `lng` decimal(7, 3) not null, `datos` text null, primary key (`id`)) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lugares' AND INDEX_NAME = 'lugares_padre_id_index'),
  'alter table `lugares` add index `lugares_padre_id_index`(`padre_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `perfiles_cachuelo` (`user_id` bigint unsigned not null, `modo` varchar(12) not null default 'cliente', `oficio` varchar(80) null, `rubro` varchar(20) null, `tarifa_desde` decimal(10, 2) null, `sobre_mi` text null, `habilidades` text null, `telefono` varchar(20) null, `place_id` varchar(100) null, `nivel` varchar(10) null, `pais` char(2) null, `lat` decimal(7, 3) null, `lng` decimal(7, 3) null, `lugar_texto` varchar(200) null, `provincia_id` varchar(100) null, `region_id` varchar(100) null, `clave_distrito` varchar(250) null, `ubicacion` json null, `direccion` varchar(140) null, `direccion_visible` varchar(10) not null default 'acuerdo', `radio_km` smallint unsigned not null default '15', `acepta_remoto` tinyint(1) not null default '1', `alertas` tinyint(1) not null default '1', `verificado` tinyint(1) not null default '0', `created_at` timestamp null, `updated_at` timestamp null, primary key (`user_id`)) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND CONSTRAINT_NAME = 'perfiles_cachuelo_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `perfiles_cachuelo` add constraint `perfiles_cachuelo_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND INDEX_NAME = 'perfiles_cachuelo_modo_pais_lat_lng_index'),
  'alter table `perfiles_cachuelo` add index `perfiles_cachuelo_modo_pais_lat_lng_index`(`modo`, `pais`, `lat`, `lng`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `trabajos` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `titulo` varchar(100) not null, `descripcion` text not null, `rubro` varchar(20) not null, `tipo` varchar(12) not null, `modalidad` varchar(12) not null, `presupuesto` decimal(10, 2) null, `forma_pago` varchar(12) not null, `urgencia` varchar(10) not null, `fecha` date null, `place_id` varchar(100) not null, `nivel` varchar(10) not null, `pais` char(2) not null, `lat` decimal(7, 3) not null, `lng` decimal(7, 3) not null, `lugar_texto` varchar(200) not null, `provincia_id` varchar(100) not null, `region_id` varchar(100) not null, `clave_distrito` varchar(250) null, `ubicacion` json not null, `alcance` varchar(10) not null, `area_id` varchar(100) not null, `alcance_texto` varchar(200) not null, `direccion` varchar(140) null, `direccion_visible` varchar(10) not null default 'acuerdo', `estado` varchar(12) not null default 'publicado', `cerrado_en` timestamp null, `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND CONSTRAINT_NAME = 'trabajos_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `trabajos` add constraint `trabajos_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND INDEX_NAME = 'trabajos_estado_lat_lng_index'),
  'alter table `trabajos` add index `trabajos_estado_lat_lng_index`(`estado`, `lat`, `lng`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND INDEX_NAME = 'trabajos_estado_area_id_index'),
  'alter table `trabajos` add index `trabajos_estado_area_id_index`(`estado`, `area_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND INDEX_NAME = 'trabajos_estado_modalidad_index'),
  'alter table `trabajos` add index `trabajos_estado_modalidad_index`(`estado`, `modalidad`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND INDEX_NAME = 'trabajos_user_id_estado_index'),
  'alter table `trabajos` add index `trabajos_user_id_estado_index`(`user_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `trabajos_guardados` (`user_id` bigint unsigned not null, `trabajo_id` bigint unsigned not null, `created_at` timestamp null, primary key (`user_id`, `trabajo_id`)) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos_guardados' AND CONSTRAINT_NAME = 'trabajos_guardados_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `trabajos_guardados` add constraint `trabajos_guardados_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos_guardados' AND CONSTRAINT_NAME = 'trabajos_guardados_trabajo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `trabajos_guardados` add constraint `trabajos_guardados_trabajo_id_foreign` foreign key (`trabajo_id`) references `trabajos` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_22_000002_base_de_cachuelo', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000002_base_de_cachuelo');

-- ====================================================================================================
-- 2026_12_22_000003_portafolio_de_cachuelo
CREATE TABLE IF NOT EXISTS `portafolio` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `imagen` varchar(300) not null, `titulo` varchar(80) null, `orden` smallint unsigned not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'portafolio' AND CONSTRAINT_NAME = 'portafolio_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `portafolio` add constraint `portafolio_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'portafolio' AND INDEX_NAME = 'portafolio_user_id_orden_index'),
  'alter table `portafolio` add index `portafolio_user_id_orden_index`(`user_id`, `orden`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_22_000003_portafolio_de_cachuelo', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000003_portafolio_de_cachuelo');

-- ====================================================================================================
-- 2026_12_22_000004_mensajes_y_acuerdos_de_cachuelo
CREATE TABLE IF NOT EXISTS `conversaciones` (`id` bigint unsigned not null auto_increment primary key, `trabajo_id` bigint unsigned not null, `cliente_id` bigint unsigned not null, `profesional_id` bigint unsigned not null, `iniciada_por` varchar(12) not null, `ultimo_mensaje_id` bigint unsigned null, `ultimo_en` timestamp null, `leido_cliente` bigint unsigned not null default '0', `leido_profesional` bigint unsigned not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND CONSTRAINT_NAME = 'conversaciones_trabajo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `conversaciones` add constraint `conversaciones_trabajo_id_foreign` foreign key (`trabajo_id`) references `trabajos` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND CONSTRAINT_NAME = 'conversaciones_cliente_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `conversaciones` add constraint `conversaciones_cliente_id_foreign` foreign key (`cliente_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND CONSTRAINT_NAME = 'conversaciones_profesional_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `conversaciones` add constraint `conversaciones_profesional_id_foreign` foreign key (`profesional_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND INDEX_NAME = 'conversaciones_trabajo_id_profesional_id_unique'),
  'alter table `conversaciones` add unique `conversaciones_trabajo_id_profesional_id_unique`(`trabajo_id`, `profesional_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND INDEX_NAME = 'conversaciones_cliente_id_ultimo_en_index'),
  'alter table `conversaciones` add index `conversaciones_cliente_id_ultimo_en_index`(`cliente_id`, `ultimo_en`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'conversaciones' AND INDEX_NAME = 'conversaciones_profesional_id_ultimo_en_index'),
  'alter table `conversaciones` add index `conversaciones_profesional_id_ultimo_en_index`(`profesional_id`, `ultimo_en`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `mensajes` (`id` bigint unsigned not null auto_increment primary key, `conversacion_id` bigint unsigned not null, `user_id` bigint unsigned null, `tipo` varchar(10) not null, `texto` text null, `precio` decimal(10, 2) null, `forma_pago` varchar(12) null, `cantidad` smallint unsigned null, `total` decimal(10, 2) null, `estado` varchar(14) null, `archivo` varchar(300) null, `archivo_nombre` varchar(120) null, `archivo_tipo` varchar(40) null, `archivo_bytes` int unsigned null, `url` varchar(300) null, `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mensajes' AND CONSTRAINT_NAME = 'mensajes_conversacion_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `mensajes` add constraint `mensajes_conversacion_id_foreign` foreign key (`conversacion_id`) references `conversaciones` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mensajes' AND CONSTRAINT_NAME = 'mensajes_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `mensajes` add constraint `mensajes_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mensajes' AND INDEX_NAME = 'mensajes_conversacion_id_id_index'),
  'alter table `mensajes` add index `mensajes_conversacion_id_id_index`(`conversacion_id`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mensajes' AND INDEX_NAME = 'mensajes_conversacion_id_tipo_estado_index'),
  'alter table `mensajes` add index `mensajes_conversacion_id_tipo_estado_index`(`conversacion_id`, `tipo`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `acuerdos` (`id` bigint unsigned not null auto_increment primary key, `trabajo_id` bigint unsigned not null, `conversacion_id` bigint unsigned not null, `mensaje_id` bigint unsigned not null, `cliente_id` bigint unsigned not null, `profesional_id` bigint unsigned not null, `precio` decimal(10, 2) not null, `forma_pago` varchar(12) not null, `cantidad` smallint unsigned not null default '1', `porcentaje` decimal(5, 2) not null, `comision` decimal(10, 2) not null, `movimiento_id` bigint unsigned null, `estado` varchar(16) not null, `vence_en` timestamp null, `cobrado_en` timestamp null, `cancelado_en` timestamp null, `cancelado_por` varchar(12) null, `motivo` varchar(200) null, `devuelto` tinyint(1) not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND CONSTRAINT_NAME = 'acuerdos_trabajo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `acuerdos` add constraint `acuerdos_trabajo_id_foreign` foreign key (`trabajo_id`) references `trabajos` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND CONSTRAINT_NAME = 'acuerdos_conversacion_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `acuerdos` add constraint `acuerdos_conversacion_id_foreign` foreign key (`conversacion_id`) references `conversaciones` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND CONSTRAINT_NAME = 'acuerdos_mensaje_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `acuerdos` add constraint `acuerdos_mensaje_id_foreign` foreign key (`mensaje_id`) references `mensajes` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND CONSTRAINT_NAME = 'acuerdos_cliente_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `acuerdos` add constraint `acuerdos_cliente_id_foreign` foreign key (`cliente_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND CONSTRAINT_NAME = 'acuerdos_profesional_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `acuerdos` add constraint `acuerdos_profesional_id_foreign` foreign key (`profesional_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND INDEX_NAME = 'acuerdos_trabajo_id_estado_index'),
  'alter table `acuerdos` add index `acuerdos_trabajo_id_estado_index`(`trabajo_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND INDEX_NAME = 'acuerdos_estado_vence_en_index'),
  'alter table `acuerdos` add index `acuerdos_estado_vence_en_index`(`estado`, `vence_en`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND INDEX_NAME = 'acuerdos_profesional_id_estado_index'),
  'alter table `acuerdos` add index `acuerdos_profesional_id_estado_index`(`profesional_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND INDEX_NAME = 'acuerdos_cliente_id_estado_index'),
  'alter table `acuerdos` add index `acuerdos_cliente_id_estado_index`(`cliente_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_22_000004_mensajes_y_acuerdos_de_cachuelo', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000004_mensajes_y_acuerdos_de_cachuelo');

-- ====================================================================================================
-- 2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND COLUMN_NAME = 'iniciado_en'),
  'alter table `acuerdos` add `iniciado_en` timestamp null after `cobrado_en`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND COLUMN_NAME = 'entregado_en'),
  'alter table `acuerdos` add `entregado_en` timestamp null after `iniciado_en`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND COLUMN_NAME = 'completado_en'),
  'alter table `acuerdos` add `completado_en` timestamp null after `entregado_en`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'acuerdos' AND COLUMN_NAME = 'completado_por'),
  'alter table `acuerdos` add `completado_por` varchar(12) null after `completado_en`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'cachuelo_suspendido_en'),
  'alter table `users` add `cachuelo_suspendido_en` timestamp null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'cachuelo_suspension'),
  'alter table `users` add `cachuelo_suspension` varchar(200) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `resenas` (`id` bigint unsigned not null auto_increment primary key, `acuerdo_id` bigint unsigned not null, `trabajo_id` bigint unsigned not null, `autor_id` bigint unsigned not null, `sujeto_id` bigint unsigned not null, `rol_sujeto` varchar(12) not null, `estrellas` tinyint unsigned not null, `texto` text null, `etiquetas` varchar(250) null, `respuesta` text null, `respondida_en` timestamp null, `visible_desde` timestamp not null default CURRENT_TIMESTAMP, `oculta` tinyint(1) not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND CONSTRAINT_NAME = 'resenas_acuerdo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `resenas` add constraint `resenas_acuerdo_id_foreign` foreign key (`acuerdo_id`) references `acuerdos` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND CONSTRAINT_NAME = 'resenas_trabajo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `resenas` add constraint `resenas_trabajo_id_foreign` foreign key (`trabajo_id`) references `trabajos` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND CONSTRAINT_NAME = 'resenas_autor_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `resenas` add constraint `resenas_autor_id_foreign` foreign key (`autor_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND CONSTRAINT_NAME = 'resenas_sujeto_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `resenas` add constraint `resenas_sujeto_id_foreign` foreign key (`sujeto_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND INDEX_NAME = 'resenas_acuerdo_id_autor_id_unique'),
  'alter table `resenas` add unique `resenas_acuerdo_id_autor_id_unique`(`acuerdo_id`, `autor_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND INDEX_NAME = 'resenas_sujeto_id_visible_desde_index'),
  'alter table `resenas` add index `resenas_sujeto_id_visible_desde_index`(`sujeto_id`, `visible_desde`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'resenas' AND INDEX_NAME = 'resenas_autor_id_id_index'),
  'alter table `resenas` add index `resenas_autor_id_id_index`(`autor_id`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `notificaciones` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `tipo` varchar(24) not null, `titulo` varchar(160) not null, `texto` varchar(300) null, `url` varchar(200) null, `leida_en` timestamp null, `created_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notificaciones' AND CONSTRAINT_NAME = 'notificaciones_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `notificaciones` add constraint `notificaciones_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notificaciones' AND INDEX_NAME = 'notificaciones_user_id_id_index'),
  'alter table `notificaciones` add index `notificaciones_user_id_id_index`(`user_id`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notificaciones' AND INDEX_NAME = 'notificaciones_user_id_leida_en_index'),
  'alter table `notificaciones` add index `notificaciones_user_id_leida_en_index`(`user_id`, `leida_en`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notificaciones' AND INDEX_NAME = 'notificaciones_created_at_index'),
  'alter table `notificaciones` add index `notificaciones_created_at_index`(`created_at`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `reportes` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `motivo` varchar(20) not null, `detalle` text null, `trabajo_id` bigint unsigned null, `conversacion_id` bigint unsigned null, `acuerdo_id` bigint unsigned null, `resena_id` bigint unsigned null, `reportado_id` bigint unsigned null, `estado` varchar(12) not null default 'recibido', `respuesta` varchar(500) null, `nota` varchar(1000) null, `acciones` varchar(200) null, `resuelto_en` timestamp null, `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_trabajo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_trabajo_id_foreign` foreign key (`trabajo_id`) references `trabajos` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_conversacion_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_conversacion_id_foreign` foreign key (`conversacion_id`) references `conversaciones` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_acuerdo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_acuerdo_id_foreign` foreign key (`acuerdo_id`) references `acuerdos` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_resena_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_resena_id_foreign` foreign key (`resena_id`) references `resenas` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND CONSTRAINT_NAME = 'reportes_reportado_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `reportes` add constraint `reportes_reportado_id_foreign` foreign key (`reportado_id`) references `users` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND INDEX_NAME = 'reportes_estado_id_index'),
  'alter table `reportes` add index `reportes_estado_id_index`(`estado`, `id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND INDEX_NAME = 'reportes_user_id_created_at_index'),
  'alter table `reportes` add index `reportes_user_id_created_at_index`(`user_id`, `created_at`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reportes' AND INDEX_NAME = 'reportes_reportado_id_index'),
  'alter table `reportes` add index `reportes_reportado_id_index`(`reportado_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes');

-- ====================================================================================================
-- 2026_12_23_000001_quitar_columnas_de_los_planes
SET @af = IF(EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND INDEX_NAME = 'cuentas_codigo_equipo_unique'),
  'alter table `cuentas` drop index `cuentas_codigo_equipo_unique`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'plan'),
  'alter table `cuentas` drop `plan`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'plan_vence'),
  'alter table `cuentas` drop `plan_vence`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'creditos'),
  'alter table `cuentas` drop `creditos`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'codigo_equipo'),
  'alter table `cuentas` drop `codigo_equipo`',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
DROP TABLE IF EXISTS `consumos`;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_23_000001_quitar_columnas_de_los_planes', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_23_000001_quitar_columnas_de_los_planes');

-- ====================================================================================================
-- 2026_12_23_000002_servicios_de_cachuelo
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'tipo'),
  'alter table `perfiles_cachuelo` add `tipo` varchar(10) not null default ''persona''',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'nombre_negocio'),
  'alter table `perfiles_cachuelo` add `nombre_negocio` varchar(100) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'ruc'),
  'alter table `perfiles_cachuelo` add `ruc` varchar(11) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'horario'),
  'alter table `perfiles_cachuelo` add `horario` varchar(200) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'verificacion'),
  'alter table `perfiles_cachuelo` add `verificacion` varchar(10) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'verificacion_detalle'),
  'alter table `perfiles_cachuelo` add `verificacion_detalle` text null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'verificacion_nota'),
  'alter table `perfiles_cachuelo` add `verificacion_nota` varchar(300) null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'verificacion_pedida_en'),
  'alter table `perfiles_cachuelo` add `verificacion_pedida_en` timestamp null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND COLUMN_NAME = 'verificado_en'),
  'alter table `perfiles_cachuelo` add `verificado_en` timestamp null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'perfiles_cachuelo' AND INDEX_NAME = 'perfiles_cachuelo_verificacion_index'),
  'alter table `perfiles_cachuelo` add index `perfiles_cachuelo_verificacion_index`(`verificacion`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `servicios` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `titulo` varchar(100) not null, `descripcion` text not null, `rubro` varchar(20) not null, `precio` decimal(10, 2) null, `precio_desde` tinyint(1) not null default '0', `unidad` varchar(12) not null default 'servicio', `a_distancia` tinyint(1) not null default '0', `a_domicilio` tinyint(1) not null default '0', `en_local` tinyint(1) not null default '0', `tiempo` varchar(80) null, `requisitos` text null, `estado` varchar(10) not null default 'activo', `orden` smallint unsigned not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios' AND CONSTRAINT_NAME = 'servicios_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `servicios` add constraint `servicios_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios' AND INDEX_NAME = 'servicios_user_id_estado_index'),
  'alter table `servicios` add index `servicios_user_id_estado_index`(`user_id`, `estado`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'servicios' AND INDEX_NAME = 'servicios_estado_rubro_index'),
  'alter table `servicios` add index `servicios_estado_rubro_index`(`estado`, `rubro`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND COLUMN_NAME = 'privado'),
  'alter table `trabajos` add `privado` tinyint(1) not null default ''0''',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND COLUMN_NAME = 'servicio_id'),
  'alter table `trabajos` add `servicio_id` bigint unsigned null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND CONSTRAINT_NAME = 'trabajos_servicio_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `trabajos` add constraint `trabajos_servicio_id_foreign` foreign key (`servicio_id`) references `servicios` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND COLUMN_NAME = 'dirigido_a'),
  'alter table `trabajos` add `dirigido_a` bigint unsigned null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND CONSTRAINT_NAME = 'trabajos_dirigido_a_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `trabajos` add constraint `trabajos_dirigido_a_foreign` foreign key (`dirigido_a`) references `users` (`id`) on delete set null',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trabajos' AND INDEX_NAME = 'trabajos_user_id_servicio_id_index'),
  'alter table `trabajos` add index `trabajos_user_id_servicio_id_index`(`user_id`, `servicio_id`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_23_000002_servicios_de_cachuelo', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_23_000002_servicios_de_cachuelo');

-- ====================================================================================================
-- 2026_12_30_000001_catalogo_del_perfil_y_fotos
CREATE TABLE IF NOT EXISTS `vitrina` (`id` bigint unsigned not null auto_increment primary key, `user_id` bigint unsigned not null, `tipo` varchar(10) not null default 'producto', `titulo` varchar(100) not null, `descripcion` text not null, `precio` decimal(10, 2) null, `precio_desde` tinyint(1) not null default '0', `orden` smallint unsigned not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vitrina' AND CONSTRAINT_NAME = 'vitrina_user_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `vitrina` add constraint `vitrina_user_id_foreign` foreign key (`user_id`) references `users` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vitrina' AND INDEX_NAME = 'vitrina_user_id_orden_index'),
  'alter table `vitrina` add index `vitrina_user_id_orden_index`(`user_id`, `orden`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `vitrina_fotos` (`id` bigint unsigned not null auto_increment primary key, `articulo_id` bigint unsigned not null, `imagen` varchar(300) not null, `orden` smallint unsigned not null default '0', `created_at` timestamp null, `updated_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vitrina_fotos' AND CONSTRAINT_NAME = 'vitrina_fotos_articulo_id_foreign' AND CONSTRAINT_TYPE = 'FOREIGN KEY'),
  'alter table `vitrina_fotos` add constraint `vitrina_fotos_articulo_id_foreign` foreign key (`articulo_id`) references `vitrina` (`id`) on delete cascade',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
SET @af = IF(NOT EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vitrina_fotos' AND INDEX_NAME = 'vitrina_fotos_articulo_id_orden_index'),
  'alter table `vitrina_fotos` add index `vitrina_fotos_articulo_id_orden_index`(`articulo_id`, `orden`)',
  'DO 0');
PREPARE af FROM @af; EXECUTE af; DEALLOCATE PREPARE af;
CREATE TABLE IF NOT EXISTS `imagenes` (`id` bigint unsigned not null auto_increment primary key, `carpeta` varchar(100) not null, `datos` longtext not null, `bytes` int unsigned not null, `created_at` timestamp null) default character set utf8mb4 collate 'utf8mb4_unicode_ci';
INSERT INTO `migrations` (`migration`, `batch`) SELECT '2026_12_30_000001_catalogo_del_perfil_y_fotos', @af_lote FROM DUAL
  WHERE NOT EXISTS (SELECT 1 FROM `migrations` WHERE `migration` = '2026_12_30_000001_catalogo_del_perfil_y_fotos');

SET SESSION sql_mode = @af_modo;

-- Resultado: «migraciones_que_faltan» debe ser 0. «lugares» llega a 48282 al importar el archivo de lugares.
SELECT
  12 - (SELECT COUNT(*) FROM `migrations` WHERE `migration` IN ('2026_10_26_000001_textos_de_ex_trae', '2026_10_28_000001_perfil_y_comprobantes', '2026_11_13_000001_suscripcion_basico', '2026_11_13_000002_foto_de_rostro', '2026_12_22_000001_saldo_en_lugar_de_planes', '2026_12_22_000002_base_de_cachuelo', '2026_12_22_000003_portafolio_de_cachuelo', '2026_12_22_000004_mensajes_y_acuerdos_de_cachuelo', '2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes', '2026_12_23_000001_quitar_columnas_de_los_planes', '2026_12_23_000002_servicios_de_cachuelo', '2026_12_30_000001_catalogo_del_perfil_y_fotos')) AS migraciones_que_faltan,
  (SELECT COUNT(*) FROM `movimientos` WHERE `tipo` = 'conversion') AS cuentas_convertidas_a_saldo,
  (SELECT COUNT(*) FROM `bonos` WHERE `origen` = 'bienvenida') AS bonos_de_bienvenida,
  (SELECT COUNT(*) FROM `lugares`) AS lugares;
