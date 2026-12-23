<?php

use App\Servicios\ConversionPlanes;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Fin de los planes: cada cuenta tiene un saldo que recarga cuando quiere (ver App\Servicios\Saldo).
 *  - cuentas.saldo: saldo recargado (no vence, nunca negativo).
 *  - bonos: saldo promocional (bienvenida, referidos, conversión de bonos antiguos) con vencimiento; se gasta antes que el saldo.
 *  - movimientos: libro de cada cambio de saldo o de bonos, con una clave única para no cobrar ni acreditar dos veces.
 *  - referidos: el premio pasa de documentos a dinero (monto_referidor al que invita, monto_referido al invitado).
 *
 * Las columnas de los planes (cuentas.plan, plan_vence, creditos, codigo_equipo, invitado), la tabla consumos y la de suscripciones
 * se conservan como historial hasta la limpieza de la Fase 6; ya no se leen. Al migrar, ConversionPlanes pasa a saldo lo que quedaba
 * de cada plan pagado y da el bono de bienvenida a las cuentas existentes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cuentas', function (Blueprint $t) {
            $t->decimal('saldo', 10, 2)->default(0)->after('nombre');
        });

        Schema::create('bonos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('cuenta_id')->constrained('cuentas')->cascadeOnDelete();
            // bienvenida | referido | ajuste | conversion
            $t->string('origen', 20);
            $t->decimal('monto', 10, 2);
            $t->decimal('restante', 10, 2);
            $t->dateTime('vence_en')->nullable();
            $t->foreignId('referido_id')->nullable()->constrained('referidos')->nullOnDelete();
            $t->dateTime('anulado_en')->nullable();
            $t->string('motivo', 200)->nullable();
            $t->timestamps();
            $t->index(['cuenta_id', 'vence_en']);
        });

        Schema::create('movimientos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('cuenta_id')->constrained('cuentas')->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            // recarga | bono | cobro | devolucion | ajuste | conversion | anulacion | retiro
            $t->string('tipo', 20);
            $t->string('concepto', 200);
            // Total con signo (+ entra, − sale) y de qué parte salió o a cuál entró.
            $t->decimal('monto', 10, 2);
            $t->decimal('de_saldo', 10, 2)->default(0);
            $t->decimal('de_bonos', 10, 2)->default(0);
            $t->decimal('saldo_despues', 10, 2);
            $t->decimal('bonos_despues', 10, 2);
            // Qué lo originó, por ejemplo «documento:12» o «pago:7».
            $t->string('referencia', 60)->nullable()->index();
            // Clave de idempotencia: «envio:12», «pago:7», «devolucion:31»…
            $t->string('clave', 80)->nullable()->unique();
            // Cobros: de qué bonos salió cada parte ({bonoId: centavos}), para devolver al mismo lugar.
            $t->text('detalle')->nullable();
            $t->dateTime('creado_en');
            $t->index(['cuenta_id', 'id']);
        });

        Schema::table('referidos', function (Blueprint $t) {
            $t->decimal('monto_referidor', 10, 2)->default(0);
            $t->decimal('monto_referido', 10, 2)->default(0);
            $t->unsignedBigInteger('bono_id')->nullable();
            $t->unsignedBigInteger('bono_referido_id')->nullable();
        });

        ConversionPlanes::convertir();
    }

    public function down(): void
    {
        Schema::table('referidos', fn (Blueprint $t) => $t->dropColumn(['monto_referidor', 'monto_referido', 'bono_id', 'bono_referido_id']));
        Schema::dropIfExists('movimientos');
        Schema::dropIfExists('bonos');
        Schema::table('cuentas', fn (Blueprint $t) => $t->dropColumn('saldo'));
    }
};
