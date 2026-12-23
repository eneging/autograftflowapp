-- AutograFlow: diagnóstico de solo lectura para phpMyAdmin.
-- Selecciona edwarrej_autograflow y ejecuta todo este archivo en la pestaña SQL.
-- No crea, modifica ni elimina tablas o registros.

SELECT DATABASE() AS base_seleccionada, VERSION() AS version_servidor;

SELECT TABLE_NAME AS tabla
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
ORDER BY TABLE_NAME;

-- Lee las migraciones únicamente si la tabla existe, para admitir importaciones incompletas.
SET @af_diagnostico = IF(
    EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'migrations'),
    'SELECT migration, batch FROM migrations ORDER BY migration',
    'SELECT ''No existe la tabla migrations: la instalación puede estar incompleta.'' AS diagnostico'
);
PREPARE af_consulta FROM @af_diagnostico;
EXECUTE af_consulta;
DEALLOCATE PREPARE af_consulta;

-- Planes de pago que pasarán a saldo con actualizar-2026-12-23.sql (si las columnas de los planes todavía existen).
SET @af_diagnostico = IF(
    EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cuentas' AND COLUMN_NAME = 'plan_vence'),
    'SELECT plan, COUNT(*) AS cuentas, SUM(plan_vence > UTC_TIMESTAMP()) AS con_plan_vigente, SUM(creditos > 0) AS con_documentos_comprados, SUM(GREATEST(creditos, 0)) AS documentos_comprados FROM cuentas GROUP BY plan ORDER BY plan',
    'SELECT ''Ya no existen las columnas de los planes: la conversión a saldo ya se hizo.'' AS diagnostico'
);
PREPARE af_consulta FROM @af_diagnostico;
EXECUTE af_consulta;
DEALLOCATE PREPARE af_consulta;

-- Suscripciones del antiguo plan Básico: las «pendiente» o «activa» se cierran desde /admin después de actualizar.
SET @af_diagnostico = IF(
    EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'suscripciones'),
    'SELECT estado, COUNT(*) AS suscripciones FROM suscripciones GROUP BY estado ORDER BY estado',
    'SELECT ''No existe la tabla suscripciones: nunca hubo suscripciones del plan Básico.'' AS diagnostico'
);
PREPARE af_consulta FROM @af_diagnostico;
EXECUTE af_consulta;
DEALLOCATE PREPARE af_consulta;

-- Conversión ya hecha y catálogo de lugares (después de actualizar).
SET @af_diagnostico = IF(
    EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'movimientos')
      AND EXISTS(SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lugares'),
    'SELECT (SELECT COUNT(*) FROM movimientos WHERE tipo = ''conversion'') AS cuentas_convertidas, (SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE tipo = ''conversion'') AS saldo_convertido, (SELECT COUNT(*) FROM lugares) AS lugares',
    'SELECT ''Todavía no está la actualización de saldo y Cachuelo.'' AS diagnostico'
);
PREPARE af_consulta FROM @af_diagnostico;
EXECUTE af_consulta;
DEALLOCATE PREPARE af_consulta;
