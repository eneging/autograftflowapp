<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Limpieza de la Fase 6: quita lo que quedaba de los planes. Lo que valían ya pasó a saldo con ConversionPlanes, en la
 * migración 2026_12_22_000001, que siempre corre antes (en una instalación nueva y en una base que se actualiza).
 *  - cuentas.plan, plan_vence, creditos y codigo_equipo (planes, documentos comprados y equipos).
 *  - La tabla consumos (qué documentos descontó cada plan).
 *
 * Se conservan cuentas.invitado (quien tenga una antigua sesión sin cuenta todavía puede crear su cuenta) y la tabla
 * suscripciones: App\Servicios\SuscripcionesAntiguas la usa para cancelar en Mercado Pago las del plan Básico y para
 * atender un cobro que llegue tarde.
 *
 * Sin Schema::hasColumn a propósito: deploy/generar-actualizacion.php lee las sentencias de esta migración sin
 * ejecutarlas (y ahí hasColumn siempre diría que no) y les pone su propia comprobación a cada una.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cuentas', function (Blueprint $t) {
            // SQLite no quita una columna que tiene un índice; MySQL y MariaDB lo quitarían solos.
            $t->dropUnique(['codigo_equipo']);
        });
        Schema::table('cuentas', function (Blueprint $t) {
            $t->dropColumn(['plan', 'plan_vence', 'creditos', 'codigo_equipo']);
        });
        Schema::dropIfExists('consumos');
    }

    /** Solo la estructura: lo que había en esas columnas ya está en saldo y no se recupera. */
    public function down(): void
    {
        Schema::table('cuentas', function (Blueprint $t) {
            $t->string('plan', 30)->default('gratis')->after('saldo');
            $t->dateTime('plan_vence')->nullable()->after('plan');
            $t->integer('creditos')->default(0)->after('plan_vence');
            $t->string('codigo_equipo', 20)->nullable()->unique()->after('logo');
        });
        Schema::create('consumos', function (Blueprint $t) {
            $t->unsignedBigInteger('documento_id')->primary();
            $t->foreignId('cuenta_id')->constrained('cuentas')->cascadeOnDelete();
            $t->enum('origen', ['plan', 'credito']);
            $t->dateTime('creado_en');
            $t->index(['cuenta_id', 'creado_en']);
        });
    }
};
