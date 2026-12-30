-- AutograFlow + Cachuelo - instalación nueva de producción, 30 de diciembre de 2026.
-- Importar SOLO en una base VACÍA de MySQL/MariaDB seleccionada en phpMyAdmin.
-- Después importa deploy/lugares-de-cachuelo.sql.gz: el catálogo de lugares de Cachuelo no va aquí.
-- Incluye saldo, Cachuelo (trabajos, servicios, portafolio, catálogo, mensajes, acuerdos, reseñas y reportes), referidos,
-- Libro de Reclamaciones y guía de introducción.
-- Sin usuarios, contraseñas, documentos, reclamos, pagos ni sesiones locales.
-- No usar para actualizar una base con datos: ejecutar php artisan migrate --force.

SET NAMES utf8mb4;
SET @AF_OLD_FK_CHECKS = @@FOREIGN_KEY_CHECKS;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE `acuerdos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `trabajo_id` bigint(20) unsigned NOT NULL,
  `conversacion_id` bigint(20) unsigned NOT NULL,
  `mensaje_id` bigint(20) unsigned NOT NULL,
  `cliente_id` bigint(20) unsigned NOT NULL,
  `profesional_id` bigint(20) unsigned NOT NULL,
  `precio` decimal(10,2) NOT NULL,
  `forma_pago` varchar(12) NOT NULL,
  `cantidad` smallint(5) unsigned NOT NULL DEFAULT 1,
  `porcentaje` decimal(5,2) NOT NULL,
  `comision` decimal(10,2) NOT NULL,
  `movimiento_id` bigint(20) unsigned DEFAULT NULL,
  `estado` varchar(16) NOT NULL,
  `vence_en` timestamp NULL DEFAULT NULL,
  `cobrado_en` timestamp NULL DEFAULT NULL,
  `iniciado_en` timestamp NULL DEFAULT NULL,
  `entregado_en` timestamp NULL DEFAULT NULL,
  `completado_en` timestamp NULL DEFAULT NULL,
  `completado_por` varchar(12) DEFAULT NULL,
  `cancelado_en` timestamp NULL DEFAULT NULL,
  `cancelado_por` varchar(12) DEFAULT NULL,
  `motivo` varchar(200) DEFAULT NULL,
  `devuelto` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `acuerdos_conversacion_id_foreign` (`conversacion_id`),
  KEY `acuerdos_mensaje_id_foreign` (`mensaje_id`),
  KEY `acuerdos_trabajo_id_estado_index` (`trabajo_id`,`estado`),
  KEY `acuerdos_estado_vence_en_index` (`estado`,`vence_en`),
  KEY `acuerdos_profesional_id_estado_index` (`profesional_id`,`estado`),
  KEY `acuerdos_cliente_id_estado_index` (`cliente_id`,`estado`),
  CONSTRAINT `acuerdos_cliente_id_foreign` FOREIGN KEY (`cliente_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `acuerdos_conversacion_id_foreign` FOREIGN KEY (`conversacion_id`) REFERENCES `conversaciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `acuerdos_mensaje_id_foreign` FOREIGN KEY (`mensaje_id`) REFERENCES `mensajes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `acuerdos_profesional_id_foreign` FOREIGN KEY (`profesional_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `acuerdos_trabajo_id_foreign` FOREIGN KEY (`trabajo_id`) REFERENCES `trabajos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `bonos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `origen` varchar(20) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `restante` decimal(10,2) NOT NULL,
  `vence_en` datetime DEFAULT NULL,
  `referido_id` bigint(20) unsigned DEFAULT NULL,
  `anulado_en` datetime DEFAULT NULL,
  `motivo` varchar(200) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `bonos_referido_id_foreign` (`referido_id`),
  KEY `bonos_cuenta_id_vence_en_index` (`cuenta_id`,`vence_en`),
  CONSTRAINT `bonos_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `bonos_referido_id_foreign` FOREIGN KEY (`referido_id`) REFERENCES `referidos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cache` (
  `key` varchar(255) NOT NULL,
  `value` mediumtext NOT NULL,
  `expiration` int(11) NOT NULL,
  PRIMARY KEY (`key`),
  KEY `cache_expiration_index` (`expiration`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cache_locks` (
  `key` varchar(255) NOT NULL,
  `owner` varchar(255) NOT NULL,
  `expiration` int(11) NOT NULL,
  PRIMARY KEY (`key`),
  KEY `cache_locks_expiration_index` (`expiration`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `campos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `documento_id` bigint(20) unsigned NOT NULL,
  `firmante_id` bigint(20) unsigned DEFAULT NULL,
  `tipo` varchar(20) NOT NULL,
  `pagina` smallint(6) NOT NULL,
  `x` double NOT NULL,
  `y` double NOT NULL,
  `w` double NOT NULL,
  `h` double NOT NULL,
  `etiqueta` varchar(120) NOT NULL DEFAULT '',
  `nombre_pdf` varchar(200) DEFAULT NULL,
  `obligatorio` tinyint(1) NOT NULL DEFAULT 1,
  `bloqueado` tinyint(1) NOT NULL DEFAULT 0,
  `libre` tinyint(1) NOT NULL DEFAULT 0,
  `valor` text DEFAULT NULL,
  `imagen` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `campos_documento_id_foreign` (`documento_id`),
  KEY `campos_firmante_id_foreign` (`firmante_id`),
  CONSTRAINT `campos_documento_id_foreign` FOREIGN KEY (`documento_id`) REFERENCES `documentos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `campos_firmante_id_foreign` FOREIGN KEY (`firmante_id`) REFERENCES `firmantes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `contactos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `nombre` varchar(120) NOT NULL,
  `telefono` varchar(30) NOT NULL DEFAULT '',
  `email` varchar(160) NOT NULL DEFAULT '',
  `categoria` varchar(60) NOT NULL DEFAULT '',
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `contactos_cuenta_id_nombre_index` (`cuenta_id`,`nombre`),
  CONSTRAINT `contactos_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `conversaciones` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `trabajo_id` bigint(20) unsigned NOT NULL,
  `cliente_id` bigint(20) unsigned NOT NULL,
  `profesional_id` bigint(20) unsigned NOT NULL,
  `iniciada_por` varchar(12) NOT NULL,
  `ultimo_mensaje_id` bigint(20) unsigned DEFAULT NULL,
  `ultimo_en` timestamp NULL DEFAULT NULL,
  `leido_cliente` bigint(20) unsigned NOT NULL DEFAULT 0,
  `leido_profesional` bigint(20) unsigned NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `conversaciones_trabajo_id_profesional_id_unique` (`trabajo_id`,`profesional_id`),
  KEY `conversaciones_cliente_id_ultimo_en_index` (`cliente_id`,`ultimo_en`),
  KEY `conversaciones_profesional_id_ultimo_en_index` (`profesional_id`,`ultimo_en`),
  CONSTRAINT `conversaciones_cliente_id_foreign` FOREIGN KEY (`cliente_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `conversaciones_profesional_id_foreign` FOREIGN KEY (`profesional_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `conversaciones_trabajo_id_foreign` FOREIGN KEY (`trabajo_id`) REFERENCES `trabajos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `cuentas` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(120) NOT NULL,
  `saldo` decimal(10,2) NOT NULL DEFAULT 0.00,
  `invitado` tinyint(1) NOT NULL DEFAULT 0,
  `logo` varchar(255) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `codigo_referido` varchar(20) DEFAULT NULL,
  `facturacion` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `cuentas_codigo_referido_unique` (`codigo_referido`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `documentos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `user_id` bigint(20) unsigned NOT NULL,
  `nombre` varchar(160) NOT NULL,
  `estado` enum('borrador','en_firma','completado','rechazado','anulado') NOT NULL DEFAULT 'borrador',
  `es_plantilla` tinyint(1) NOT NULL DEFAULT 0,
  `plantilla_id` bigint(20) unsigned DEFAULT NULL,
  `bloquear_dibujo` tinyint(1) NOT NULL DEFAULT 0,
  `bloquear_sello` tinyint(1) NOT NULL DEFAULT 0,
  `flujo` tinyint(1) NOT NULL DEFAULT 0,
  `certificado_evidencias` tinyint(1) NOT NULL DEFAULT 0,
  `idioma` varchar(2) NOT NULL DEFAULT 'es',
  `orden` enum('secuencial','paralelo') NOT NULL DEFAULT 'secuencial',
  `mensaje` varchar(500) NOT NULL DEFAULT '',
  `archivo` varchar(255) NOT NULL,
  `sha256_original` char(64) NOT NULL,
  `paginas` text NOT NULL,
  `formulario` longtext DEFAULT NULL,
  `archivo_final` varchar(255) DEFAULT NULL,
  `sha256_final` char(64) DEFAULT NULL,
  `enviado_en` datetime DEFAULT NULL,
  `completado_en` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `documentos_user_id_foreign` (`user_id`),
  KEY `documentos_cuenta_id_created_at_index` (`cuenta_id`,`created_at`),
  KEY `documentos_sha256_original_index` (`sha256_original`),
  KEY `documentos_sha256_final_index` (`sha256_final`),
  KEY `documentos_plantilla_id_foreign` (`plantilla_id`),
  CONSTRAINT `documentos_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `documentos_plantilla_id_foreign` FOREIGN KEY (`plantilla_id`) REFERENCES `documentos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `documentos_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `eventos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `documento_id` bigint(20) unsigned NOT NULL,
  `firmante_id` bigint(20) unsigned DEFAULT NULL,
  `tipo` varchar(40) NOT NULL,
  `detalle` varchar(500) NOT NULL DEFAULT '',
  `ip` varchar(64) DEFAULT NULL,
  `agente` varchar(300) DEFAULT NULL,
  `creado_en` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `eventos_documento_id_foreign` (`documento_id`),
  KEY `eventos_firmante_id_foreign` (`firmante_id`),
  CONSTRAINT `eventos_documento_id_foreign` FOREIGN KEY (`documento_id`) REFERENCES `documentos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `eventos_firmante_id_foreign` FOREIGN KEY (`firmante_id`) REFERENCES `firmantes` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ex_trae_textos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `texto` mediumtext NOT NULL,
  `datos` text DEFAULT NULL,
  `origen` varchar(60) NOT NULL DEFAULT '',
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `ex_trae_textos_user_id_id_index` (`user_id`,`id`),
  CONSTRAINT `ex_trae_textos_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `failed_jobs` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `uuid` varchar(255) NOT NULL,
  `connection` text NOT NULL,
  `queue` text NOT NULL,
  `payload` longtext NOT NULL,
  `exception` longtext NOT NULL,
  `failed_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `failed_jobs_uuid_unique` (`uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `firmantes` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `documento_id` bigint(20) unsigned NOT NULL,
  `orden` smallint(6) NOT NULL,
  `nombre` varchar(120) NOT NULL,
  `telefono` varchar(30) NOT NULL DEFAULT '',
  `email` varchar(160) NOT NULL DEFAULT '',
  `color` char(7) NOT NULL,
  `pedir_dni` tinyint(1) NOT NULL DEFAULT 0,
  `pedir_rostro` tinyint(1) NOT NULL DEFAULT 0,
  `modo_texto` varchar(12) NOT NULL DEFAULT 'asignados',
  `token` char(32) DEFAULT NULL,
  `estado` enum('pendiente','firmado','rechazado') NOT NULL DEFAULT 'pendiente',
  `abierto_en` datetime DEFAULT NULL,
  `firmado_en` datetime DEFAULT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `agente` varchar(300) DEFAULT NULL,
  `motivo_rechazo` varchar(500) DEFAULT NULL,
  `dni_frente` varchar(255) DEFAULT NULL,
  `dni_reverso` varchar(255) DEFAULT NULL,
  `foto_rostro` varchar(255) DEFAULT NULL,
  `evidencias` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `firmantes_token_unique` (`token`),
  KEY `firmantes_documento_id_orden_index` (`documento_id`,`orden`),
  CONSTRAINT `firmantes_documento_id_foreign` FOREIGN KEY (`documento_id`) REFERENCES `documentos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `imagenes` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `carpeta` varchar(100) NOT NULL,
  `datos` longtext NOT NULL,
  `bytes` int(10) unsigned NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `job_batches` (
  `id` varchar(255) NOT NULL,
  `name` varchar(255) NOT NULL,
  `total_jobs` int(11) NOT NULL,
  `pending_jobs` int(11) NOT NULL,
  `failed_jobs` int(11) NOT NULL,
  `failed_job_ids` longtext NOT NULL,
  `options` mediumtext DEFAULT NULL,
  `cancelled_at` int(11) DEFAULT NULL,
  `created_at` int(11) NOT NULL,
  `finished_at` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `jobs` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `queue` varchar(255) NOT NULL,
  `payload` longtext NOT NULL,
  `attempts` tinyint(3) unsigned NOT NULL,
  `reserved_at` int(10) unsigned DEFAULT NULL,
  `available_at` int(10) unsigned NOT NULL,
  `created_at` int(10) unsigned NOT NULL,
  PRIMARY KEY (`id`),
  KEY `jobs_queue_index` (`queue`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `lugares` (
  `id` varchar(100) NOT NULL,
  `padre_id` varchar(100) DEFAULT NULL,
  `nivel` varchar(10) NOT NULL,
  `nombre` varchar(150) NOT NULL,
  `ciudad` varchar(100) DEFAULT NULL,
  `pais` char(2) NOT NULL,
  `lat` decimal(7,3) NOT NULL,
  `lng` decimal(7,3) NOT NULL,
  `datos` text DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `lugares_padre_id_index` (`padre_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mensajes` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `conversacion_id` bigint(20) unsigned NOT NULL,
  `user_id` bigint(20) unsigned DEFAULT NULL,
  `tipo` varchar(10) NOT NULL,
  `texto` text DEFAULT NULL,
  `precio` decimal(10,2) DEFAULT NULL,
  `forma_pago` varchar(12) DEFAULT NULL,
  `cantidad` smallint(5) unsigned DEFAULT NULL,
  `total` decimal(10,2) DEFAULT NULL,
  `estado` varchar(14) DEFAULT NULL,
  `archivo` varchar(300) DEFAULT NULL,
  `archivo_nombre` varchar(120) DEFAULT NULL,
  `archivo_tipo` varchar(40) DEFAULT NULL,
  `archivo_bytes` int(10) unsigned DEFAULT NULL,
  `url` varchar(300) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `mensajes_user_id_foreign` (`user_id`),
  KEY `mensajes_conversacion_id_id_index` (`conversacion_id`,`id`),
  KEY `mensajes_conversacion_id_tipo_estado_index` (`conversacion_id`,`tipo`,`estado`),
  CONSTRAINT `mensajes_conversacion_id_foreign` FOREIGN KEY (`conversacion_id`) REFERENCES `conversaciones` (`id`) ON DELETE CASCADE,
  CONSTRAINT `mensajes_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `migrations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `migration` varchar(255) NOT NULL,
  `batch` int(11) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `movimientos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `user_id` bigint(20) unsigned DEFAULT NULL,
  `tipo` varchar(20) NOT NULL,
  `concepto` varchar(200) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `de_saldo` decimal(10,2) NOT NULL DEFAULT 0.00,
  `de_bonos` decimal(10,2) NOT NULL DEFAULT 0.00,
  `saldo_despues` decimal(10,2) NOT NULL,
  `bonos_despues` decimal(10,2) NOT NULL,
  `referencia` varchar(60) DEFAULT NULL,
  `clave` varchar(80) DEFAULT NULL,
  `detalle` text DEFAULT NULL,
  `creado_en` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `movimientos_clave_unique` (`clave`),
  KEY `movimientos_user_id_foreign` (`user_id`),
  KEY `movimientos_cuenta_id_id_index` (`cuenta_id`,`id`),
  KEY `movimientos_referencia_index` (`referencia`),
  CONSTRAINT `movimientos_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `movimientos_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notificaciones` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `tipo` varchar(24) NOT NULL,
  `titulo` varchar(160) NOT NULL,
  `texto` varchar(300) DEFAULT NULL,
  `url` varchar(200) DEFAULT NULL,
  `leida_en` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `notificaciones_user_id_id_index` (`user_id`,`id`),
  KEY `notificaciones_user_id_leida_en_index` (`user_id`,`leida_en`),
  KEY `notificaciones_created_at_index` (`created_at`),
  CONSTRAINT `notificaciones_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `pagos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `user_id` bigint(20) unsigned NOT NULL,
  `producto` varchar(40) NOT NULL,
  `titulo` varchar(160) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `moneda` char(3) NOT NULL,
  `estado` enum('pendiente','aprobado','rechazado','cancelado') NOT NULL DEFAULT 'pendiente',
  `medio` varchar(20) NOT NULL DEFAULT 'mercadopago',
  `mp_preferencia` varchar(80) DEFAULT NULL,
  `mp_pago_id` varchar(40) DEFAULT NULL,
  `aplicado_en` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `comprobante` text DEFAULT NULL,
  `comprobante_en` datetime DEFAULT NULL,
  `suscripcion_id` bigint(20) unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `pagos_cuenta_id_foreign` (`cuenta_id`),
  KEY `pagos_user_id_foreign` (`user_id`),
  KEY `pagos_suscripcion_id_foreign` (`suscripcion_id`),
  CONSTRAINT `pagos_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `pagos_suscripcion_id_foreign` FOREIGN KEY (`suscripcion_id`) REFERENCES `suscripciones` (`id`) ON DELETE SET NULL,
  CONSTRAINT `pagos_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `password_reset_tokens` (
  `email` varchar(255) NOT NULL,
  `token` varchar(255) NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `perfiles_cachuelo` (
  `user_id` bigint(20) unsigned NOT NULL,
  `modo` varchar(12) NOT NULL DEFAULT 'cliente',
  `oficio` varchar(80) DEFAULT NULL,
  `rubro` varchar(20) DEFAULT NULL,
  `tarifa_desde` decimal(10,2) DEFAULT NULL,
  `sobre_mi` text DEFAULT NULL,
  `habilidades` text DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `place_id` varchar(100) DEFAULT NULL,
  `nivel` varchar(10) DEFAULT NULL,
  `pais` char(2) DEFAULT NULL,
  `lat` decimal(7,3) DEFAULT NULL,
  `lng` decimal(7,3) DEFAULT NULL,
  `lugar_texto` varchar(200) DEFAULT NULL,
  `provincia_id` varchar(100) DEFAULT NULL,
  `region_id` varchar(100) DEFAULT NULL,
  `clave_distrito` varchar(250) DEFAULT NULL,
  `ubicacion` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`ubicacion`)),
  `direccion` varchar(140) DEFAULT NULL,
  `direccion_visible` varchar(10) NOT NULL DEFAULT 'acuerdo',
  `radio_km` smallint(5) unsigned NOT NULL DEFAULT 15,
  `acepta_remoto` tinyint(1) NOT NULL DEFAULT 1,
  `alertas` tinyint(1) NOT NULL DEFAULT 1,
  `verificado` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `tipo` varchar(10) NOT NULL DEFAULT 'persona',
  `nombre_negocio` varchar(100) DEFAULT NULL,
  `ruc` varchar(11) DEFAULT NULL,
  `horario` varchar(200) DEFAULT NULL,
  `verificacion` varchar(10) DEFAULT NULL,
  `verificacion_detalle` text DEFAULT NULL,
  `verificacion_nota` varchar(300) DEFAULT NULL,
  `verificacion_pedida_en` timestamp NULL DEFAULT NULL,
  `verificado_en` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  KEY `perfiles_cachuelo_modo_pais_lat_lng_index` (`modo`,`pais`,`lat`,`lng`),
  KEY `perfiles_cachuelo_verificacion_index` (`verificacion`),
  CONSTRAINT `perfiles_cachuelo_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `portafolio` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `imagen` varchar(300) NOT NULL,
  `titulo` varchar(80) DEFAULT NULL,
  `orden` smallint(5) unsigned NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `portafolio_user_id_orden_index` (`user_id`,`orden`),
  CONSTRAINT `portafolio_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reclamacion_correos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `reclamacion_id` bigint(20) unsigned NOT NULL,
  `tipo` varchar(20) NOT NULL,
  `destinatario` varchar(254) NOT NULL,
  `estado` varchar(20) NOT NULL DEFAULT 'pendiente',
  `intentos` int(10) unsigned NOT NULL DEFAULT 0,
  `enviado_en` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reclamacion_correos_reclamacion_id_tipo_unique` (`reclamacion_id`,`tipo`),
  KEY `reclamacion_correos_estado_index` (`estado`),
  CONSTRAINT `reclamacion_correos_reclamacion_id_foreign` FOREIGN KEY (`reclamacion_id`) REFERENCES `reclamaciones` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reclamacion_secuencia` (
  `id` int(10) unsigned NOT NULL,
  `valor` bigint(20) unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reclamaciones` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `numero` bigint(20) unsigned NOT NULL,
  `solicitud_id` char(36) NOT NULL,
  `token_hash` varchar(64) NOT NULL,
  `entrada_hash` varchar(64) NOT NULL,
  `datos` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`datos`)),
  `proveedor` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`proveedor`)),
  `registrado_en` datetime NOT NULL,
  `vence_el` date NOT NULL,
  `respuesta` text DEFAULT NULL,
  `respuesta_redactada_en` datetime DEFAULT NULL,
  `respondido_en` datetime DEFAULT NULL,
  `responsable` varchar(150) DEFAULT NULL,
  `constancia_postal` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `reclamaciones_numero_unique` (`numero`),
  UNIQUE KEY `reclamaciones_solicitud_id_unique` (`solicitud_id`),
  UNIQUE KEY `reclamaciones_token_hash_unique` (`token_hash`),
  KEY `reclamaciones_vence_el_index` (`vence_el`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `referidos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `referidor_id` bigint(20) unsigned NOT NULL,
  `referido_id` bigint(20) unsigned NOT NULL,
  `reglas` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`reglas`)),
  `codigo` varchar(20) NOT NULL,
  `pago_id` bigint(20) unsigned DEFAULT NULL,
  `estado` varchar(20) NOT NULL DEFAULT 'registrado',
  `documentos` int(10) unsigned NOT NULL DEFAULT 0,
  `restantes` int(10) unsigned NOT NULL DEFAULT 0,
  `liberar_en` datetime DEFAULT NULL,
  `acreditado_en` datetime DEFAULT NULL,
  `vence_en` datetime DEFAULT NULL,
  `motivo` varchar(200) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `monto_referidor` decimal(10,2) NOT NULL DEFAULT 0.00,
  `monto_referido` decimal(10,2) NOT NULL DEFAULT 0.00,
  `bono_id` bigint(20) unsigned DEFAULT NULL,
  `bono_referido_id` bigint(20) unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `referidos_referido_id_unique` (`referido_id`),
  UNIQUE KEY `referidos_pago_id_unique` (`pago_id`),
  KEY `referidos_referidor_id_estado_vence_en_index` (`referidor_id`,`estado`,`vence_en`),
  KEY `referidos_liberar_en_index` (`liberar_en`),
  CONSTRAINT `referidos_pago_id_foreign` FOREIGN KEY (`pago_id`) REFERENCES `pagos` (`id`),
  CONSTRAINT `referidos_referido_id_foreign` FOREIGN KEY (`referido_id`) REFERENCES `cuentas` (`id`),
  CONSTRAINT `referidos_referidor_id_foreign` FOREIGN KEY (`referidor_id`) REFERENCES `cuentas` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `reportes` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `motivo` varchar(20) NOT NULL,
  `detalle` text DEFAULT NULL,
  `trabajo_id` bigint(20) unsigned DEFAULT NULL,
  `conversacion_id` bigint(20) unsigned DEFAULT NULL,
  `acuerdo_id` bigint(20) unsigned DEFAULT NULL,
  `resena_id` bigint(20) unsigned DEFAULT NULL,
  `reportado_id` bigint(20) unsigned DEFAULT NULL,
  `estado` varchar(12) NOT NULL DEFAULT 'recibido',
  `respuesta` varchar(500) DEFAULT NULL,
  `nota` varchar(1000) DEFAULT NULL,
  `acciones` varchar(200) DEFAULT NULL,
  `resuelto_en` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `reportes_trabajo_id_foreign` (`trabajo_id`),
  KEY `reportes_conversacion_id_foreign` (`conversacion_id`),
  KEY `reportes_acuerdo_id_foreign` (`acuerdo_id`),
  KEY `reportes_resena_id_foreign` (`resena_id`),
  KEY `reportes_estado_id_index` (`estado`,`id`),
  KEY `reportes_user_id_created_at_index` (`user_id`,`created_at`),
  KEY `reportes_reportado_id_index` (`reportado_id`),
  CONSTRAINT `reportes_acuerdo_id_foreign` FOREIGN KEY (`acuerdo_id`) REFERENCES `acuerdos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `reportes_conversacion_id_foreign` FOREIGN KEY (`conversacion_id`) REFERENCES `conversaciones` (`id`) ON DELETE SET NULL,
  CONSTRAINT `reportes_reportado_id_foreign` FOREIGN KEY (`reportado_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `reportes_resena_id_foreign` FOREIGN KEY (`resena_id`) REFERENCES `resenas` (`id`) ON DELETE SET NULL,
  CONSTRAINT `reportes_trabajo_id_foreign` FOREIGN KEY (`trabajo_id`) REFERENCES `trabajos` (`id`) ON DELETE SET NULL,
  CONSTRAINT `reportes_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `resenas` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `acuerdo_id` bigint(20) unsigned NOT NULL,
  `trabajo_id` bigint(20) unsigned NOT NULL,
  `autor_id` bigint(20) unsigned NOT NULL,
  `sujeto_id` bigint(20) unsigned NOT NULL,
  `rol_sujeto` varchar(12) NOT NULL,
  `estrellas` tinyint(3) unsigned NOT NULL,
  `texto` text DEFAULT NULL,
  `etiquetas` varchar(250) DEFAULT NULL,
  `respuesta` text DEFAULT NULL,
  `respondida_en` timestamp NULL DEFAULT NULL,
  `visible_desde` timestamp NOT NULL DEFAULT current_timestamp(),
  `oculta` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `resenas_acuerdo_id_autor_id_unique` (`acuerdo_id`,`autor_id`),
  KEY `resenas_trabajo_id_foreign` (`trabajo_id`),
  KEY `resenas_sujeto_id_visible_desde_index` (`sujeto_id`,`visible_desde`),
  KEY `resenas_autor_id_id_index` (`autor_id`,`id`),
  CONSTRAINT `resenas_acuerdo_id_foreign` FOREIGN KEY (`acuerdo_id`) REFERENCES `acuerdos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `resenas_autor_id_foreign` FOREIGN KEY (`autor_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `resenas_sujeto_id_foreign` FOREIGN KEY (`sujeto_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `resenas_trabajo_id_foreign` FOREIGN KEY (`trabajo_id`) REFERENCES `trabajos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `servicios` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `titulo` varchar(100) NOT NULL,
  `descripcion` text NOT NULL,
  `rubro` varchar(20) NOT NULL,
  `precio` decimal(10,2) DEFAULT NULL,
  `precio_desde` tinyint(1) NOT NULL DEFAULT 0,
  `unidad` varchar(12) NOT NULL DEFAULT 'servicio',
  `a_distancia` tinyint(1) NOT NULL DEFAULT 0,
  `a_domicilio` tinyint(1) NOT NULL DEFAULT 0,
  `en_local` tinyint(1) NOT NULL DEFAULT 0,
  `tiempo` varchar(80) DEFAULT NULL,
  `requisitos` text DEFAULT NULL,
  `estado` varchar(10) NOT NULL DEFAULT 'activo',
  `orden` smallint(5) unsigned NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `servicios_user_id_estado_index` (`user_id`,`estado`),
  KEY `servicios_estado_rubro_index` (`estado`,`rubro`),
  CONSTRAINT `servicios_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `sessions` (
  `id` varchar(255) NOT NULL,
  `user_id` bigint(20) unsigned DEFAULT NULL,
  `ip_address` varchar(45) DEFAULT NULL,
  `user_agent` text DEFAULT NULL,
  `payload` longtext NOT NULL,
  `last_activity` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `sessions_user_id_index` (`user_id`),
  KEY `sessions_last_activity_index` (`last_activity`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `solicitudes` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `numero_factura` varchar(20) NOT NULL,
  `token_solicitante` char(32) NOT NULL,
  `token_aprobador` char(32) NOT NULL,
  `estado` enum('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente',
  `nombre` varchar(120) NOT NULL,
  `estaca` varchar(120) NOT NULL,
  `barrio` varchar(120) NOT NULL,
  `telefono` varchar(30) NOT NULL,
  `total_centavos` bigint(20) NOT NULL,
  `datos` longtext NOT NULL,
  `firma_solicitante` varchar(255) NOT NULL,
  `firmado_en` datetime NOT NULL,
  `aprobador_nombre` varchar(120) DEFAULT NULL,
  `firma_aprobador` varchar(255) DEFAULT NULL,
  `decidido_en` datetime DEFAULT NULL,
  `motivo_rechazo` varchar(500) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `solicitudes_numero_factura_unique` (`numero_factura`),
  UNIQUE KEY `solicitudes_token_solicitante_unique` (`token_solicitante`),
  UNIQUE KEY `solicitudes_token_aprobador_unique` (`token_aprobador`),
  KEY `solicitudes_estado_created_at_index` (`estado`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `suscripciones` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned NOT NULL,
  `user_id` bigint(20) unsigned NOT NULL,
  `producto` varchar(40) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `moneda` char(3) NOT NULL,
  `estado` varchar(20) NOT NULL DEFAULT 'pendiente',
  `motivo` varchar(40) DEFAULT NULL,
  `con_prueba` tinyint(1) NOT NULL DEFAULT 0,
  `prueba_hasta` datetime DEFAULT NULL,
  `identidad` varchar(190) NOT NULL,
  `mp_preapproval_id` varchar(80) DEFAULT NULL,
  `mp_payer_id` varchar(40) DEFAULT NULL,
  `proximo_cobro` datetime DEFAULT NULL,
  `cancelada_en` datetime DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `suscripciones_mp_preapproval_id_unique` (`mp_preapproval_id`),
  KEY `suscripciones_user_id_foreign` (`user_id`),
  KEY `suscripciones_cuenta_id_estado_index` (`cuenta_id`,`estado`),
  KEY `suscripciones_identidad_index` (`identidad`),
  KEY `suscripciones_mp_payer_id_index` (`mp_payer_id`),
  CONSTRAINT `suscripciones_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE,
  CONSTRAINT `suscripciones_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `trabajos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `titulo` varchar(100) NOT NULL,
  `descripcion` text NOT NULL,
  `rubro` varchar(20) NOT NULL,
  `tipo` varchar(12) NOT NULL,
  `modalidad` varchar(12) NOT NULL,
  `presupuesto` decimal(10,2) DEFAULT NULL,
  `forma_pago` varchar(12) NOT NULL,
  `urgencia` varchar(10) NOT NULL,
  `fecha` date DEFAULT NULL,
  `place_id` varchar(100) NOT NULL,
  `nivel` varchar(10) NOT NULL,
  `pais` char(2) NOT NULL,
  `lat` decimal(7,3) NOT NULL,
  `lng` decimal(7,3) NOT NULL,
  `lugar_texto` varchar(200) NOT NULL,
  `provincia_id` varchar(100) NOT NULL,
  `region_id` varchar(100) NOT NULL,
  `clave_distrito` varchar(250) DEFAULT NULL,
  `ubicacion` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`ubicacion`)),
  `alcance` varchar(10) NOT NULL,
  `area_id` varchar(100) NOT NULL,
  `alcance_texto` varchar(200) NOT NULL,
  `direccion` varchar(140) DEFAULT NULL,
  `direccion_visible` varchar(10) NOT NULL DEFAULT 'acuerdo',
  `estado` varchar(12) NOT NULL DEFAULT 'publicado',
  `cerrado_en` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `privado` tinyint(1) NOT NULL DEFAULT 0,
  `servicio_id` bigint(20) unsigned DEFAULT NULL,
  `dirigido_a` bigint(20) unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `trabajos_estado_lat_lng_index` (`estado`,`lat`,`lng`),
  KEY `trabajos_estado_area_id_index` (`estado`,`area_id`),
  KEY `trabajos_estado_modalidad_index` (`estado`,`modalidad`),
  KEY `trabajos_user_id_estado_index` (`user_id`,`estado`),
  KEY `trabajos_servicio_id_foreign` (`servicio_id`),
  KEY `trabajos_dirigido_a_foreign` (`dirigido_a`),
  KEY `trabajos_user_id_servicio_id_index` (`user_id`,`servicio_id`),
  CONSTRAINT `trabajos_dirigido_a_foreign` FOREIGN KEY (`dirigido_a`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `trabajos_servicio_id_foreign` FOREIGN KEY (`servicio_id`) REFERENCES `servicios` (`id`) ON DELETE SET NULL,
  CONSTRAINT `trabajos_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `trabajos_guardados` (
  `user_id` bigint(20) unsigned NOT NULL,
  `trabajo_id` bigint(20) unsigned NOT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`user_id`,`trabajo_id`),
  KEY `trabajos_guardados_trabajo_id_foreign` (`trabajo_id`),
  CONSTRAINT `trabajos_guardados_trabajo_id_foreign` FOREIGN KEY (`trabajo_id`) REFERENCES `trabajos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `trabajos_guardados_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `users` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `cuenta_id` bigint(20) unsigned DEFAULT NULL,
  `name` varchar(255) NOT NULL,
  `email` varchar(255) NOT NULL,
  `email_verified_at` timestamp NULL DEFAULT NULL,
  `password` varchar(255) NOT NULL,
  `terminos_aceptados_en` datetime DEFAULT NULL,
  `remember_token` varchar(100) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `guia_estado` varchar(12) NOT NULL DEFAULT 'pendiente',
  `guia_paso` tinyint(3) unsigned NOT NULL DEFAULT 1,
  `guia_documento_id` bigint(20) unsigned DEFAULT NULL,
  `avatar` varchar(40) DEFAULT NULL,
  `cachuelo_suspendido_en` timestamp NULL DEFAULT NULL,
  `cachuelo_suspension` varchar(200) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_unique` (`email`),
  KEY `users_cuenta_id_foreign` (`cuenta_id`),
  CONSTRAINT `users_cuenta_id_foreign` FOREIGN KEY (`cuenta_id`) REFERENCES `cuentas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `vitrina` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` bigint(20) unsigned NOT NULL,
  `tipo` varchar(10) NOT NULL DEFAULT 'producto',
  `titulo` varchar(100) NOT NULL,
  `descripcion` text NOT NULL,
  `precio` decimal(10,2) DEFAULT NULL,
  `precio_desde` tinyint(1) NOT NULL DEFAULT 0,
  `orden` smallint(5) unsigned NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `vitrina_user_id_orden_index` (`user_id`,`orden`),
  CONSTRAINT `vitrina_user_id_foreign` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `vitrina_fotos` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `articulo_id` bigint(20) unsigned NOT NULL,
  `imagen` varchar(300) NOT NULL,
  `orden` smallint(5) unsigned NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `vitrina_fotos_articulo_id_orden_index` (`articulo_id`,`orden`),
  CONSTRAINT `vitrina_fotos_articulo_id_foreign` FOREIGN KEY (`articulo_id`) REFERENCES `vitrina` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Registro técnico de migraciones: evita volver a ejecutar cambios ya incluidos.
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('0001_01_01_000000_create_users_table', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('0001_01_01_000001_create_cache_table', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('0001_01_01_000002_create_jobs_table', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_07_000001_crear_tablas_autograflow', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_09_000001_equipo_y_bloqueos', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_20_000001_evidencias_y_flujo', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_20_000002_campos_del_preparador_y_calculos', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_20_000003_acceso_sin_cuenta', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_20_000004_texto_del_firmante_y_campos_bloqueados', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_21_000001_campos_de_datos_opcionales', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_21_000002_contactos_del_directorio', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_21_000003_idioma_del_firmante', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_22_000001_envios_de_plantilla_y_categorias', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_22_000002_libro_de_reclamaciones', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_22_000003_programa_de_referidos', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_22_000004_guia_de_introduccion', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_26_000001_textos_de_ex_trae', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_10_28_000001_perfil_y_comprobantes', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_11_13_000001_suscripcion_basico', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_11_13_000002_foto_de_rostro', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_22_000001_saldo_en_lugar_de_planes', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_22_000002_base_de_cachuelo', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_22_000003_portafolio_de_cachuelo', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_22_000004_mensajes_y_acuerdos_de_cachuelo', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_22_000005_ciclo_resenas_notificaciones_y_reportes', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_23_000001_quitar_columnas_de_los_planes', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_23_000002_servicios_de_cachuelo', 1);
INSERT INTO `migrations` (`migration`, `batch`) VALUES ('2026_12_30_000001_catalogo_del_perfil_y_fotos', 1);

-- Contador inicial obligatorio para la numeración del Libro de Reclamaciones.
INSERT INTO `reclamacion_secuencia` (`id`, `valor`) VALUES (1, 0);

SET FOREIGN_KEY_CHECKS = @AF_OLD_FK_CHECKS;
