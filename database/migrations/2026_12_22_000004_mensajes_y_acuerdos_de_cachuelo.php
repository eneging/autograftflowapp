<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mensajes, propuestas y acuerdos de Cachuelo (Fase 4 de docs/plan-cachuelo.md):
 *  - conversaciones: una por trabajo y profesional (la empieza el profesional al postular o el cliente al invitarlo).
 *  - mensajes: texto, propuesta (precio, forma de pago y su estado), archivo, llamada o aviso del sistema.
 *  - acuerdos: la propuesta aceptada, con la comisión que paga el profesional y el movimiento de saldo que la cobró.
 *
 * Los trabajos suman el estado «acordado» (la columna ya es texto: no cambia su esquema).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('conversaciones', function (Blueprint $t) {
            $t->id();
            $t->foreignId('trabajo_id')->constrained('trabajos')->cascadeOnDelete();
            $t->foreignId('cliente_id')->constrained('users')->cascadeOnDelete();
            $t->foreignId('profesional_id')->constrained('users')->cascadeOnDelete();
            // profesional (postuló) | cliente (lo invitó)
            $t->string('iniciada_por', 12);
            // Sin clave foránea: el último mensaje apunta a la conversación y al revés.
            $t->unsignedBigInteger('ultimo_mensaje_id')->nullable();
            $t->timestamp('ultimo_en')->nullable();
            // Hasta qué mensaje leyó cada uno.
            $t->unsignedBigInteger('leido_cliente')->default(0);
            $t->unsignedBigInteger('leido_profesional')->default(0);
            $t->timestamps();
            $t->unique(['trabajo_id', 'profesional_id']);
            $t->index(['cliente_id', 'ultimo_en']);
            $t->index(['profesional_id', 'ultimo_en']);
        });

        Schema::create('mensajes', function (Blueprint $t) {
            $t->id();
            $t->foreignId('conversacion_id')->constrained('conversaciones')->cascadeOnDelete();
            // null: aviso del sistema.
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            // texto | propuesta | archivo | llamada | sistema
            $t->string('tipo', 10);
            $t->text('texto')->nullable();
            // Propuesta: precio por unidad, forma de pago, cantidad estimada (horas, semanas o meses) y total.
            $t->decimal('precio', 10, 2)->nullable();
            $t->string('forma_pago', 12)->nullable();
            $t->unsignedSmallInteger('cantidad')->nullable();
            $t->decimal('total', 10, 2)->nullable();
            // pendiente | aceptada | rechazada | retirada | reemplazada | contraofertada | cerrada | vencida | cancelada
            $t->string('estado', 14)->nullable();
            // Archivo: referencia («cld:…» o «local:…»), nombre, tipo y tamaño.
            $t->string('archivo', 300)->nullable();
            $t->string('archivo_nombre', 120)->nullable();
            $t->string('archivo_tipo', 40)->nullable();
            $t->unsignedInteger('archivo_bytes')->nullable();
            // Llamada: la sala de Jitsi.
            $t->string('url', 300)->nullable();
            $t->timestamps();
            $t->index(['conversacion_id', 'id']);
            $t->index(['conversacion_id', 'tipo', 'estado']);
        });

        Schema::create('acuerdos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('trabajo_id')->constrained('trabajos')->cascadeOnDelete();
            $t->foreignId('conversacion_id')->constrained('conversaciones')->cascadeOnDelete();
            // La propuesta aceptada.
            $t->foreignId('mensaje_id')->constrained('mensajes')->cascadeOnDelete();
            $t->foreignId('cliente_id')->constrained('users')->cascadeOnDelete();
            $t->foreignId('profesional_id')->constrained('users')->cascadeOnDelete();
            // Total acordado (por hora, semana o mes: el total estimado) y la comisión que paga el profesional.
            $t->decimal('precio', 10, 2);
            $t->string('forma_pago', 12);
            $t->unsignedSmallInteger('cantidad')->default(1);
            $t->decimal('porcentaje', 5, 2);
            $t->decimal('comision', 10, 2);
            // El cobro de la comisión (tabla movimientos). Sin clave foránea: el historial de saldo no se borra.
            $t->unsignedBigInteger('movimiento_id')->nullable();
            // esperando_saldo | activo | vencido | cancelado (la Fase 5 suma iniciado, entregado y completado)
            $t->string('estado', 16);
            $t->timestamp('vence_en')->nullable();
            $t->timestamp('cobrado_en')->nullable();
            $t->timestamp('cancelado_en')->nullable();
            // cliente | profesional | sistema
            $t->string('cancelado_por', 12)->nullable();
            $t->string('motivo', 200)->nullable();
            $t->boolean('devuelto')->default(false);
            $t->timestamps();
            $t->index(['trabajo_id', 'estado']);
            $t->index(['estado', 'vence_en']);
            $t->index(['profesional_id', 'estado']);
            $t->index(['cliente_id', 'estado']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('acuerdos');
        Schema::dropIfExists('mensajes');
        Schema::dropIfExists('conversaciones');
    }
};
