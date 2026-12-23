<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Ciclo del trabajo y confianza en Cachuelo (Fase 5 de docs/plan-cachuelo.md):
 *  - acuerdos: fechas de «Iniciar», «Terminado» y «Completado» (los estados iniciado, entregado y completado; la
 *    columna ya es texto). Los trabajos suman el estado «completado».
 *  - resenas: una por persona y acuerdo completado, con respuesta pública de quien la recibe. Se publican cuando
 *    escriben los dos o al terminar el plazo (visible_desde), así nadie califica por revancha.
 *  - notificaciones: la campana de la barra superior.
 *  - reportes: lo que la gente reporta (publicaciones, conversaciones, acuerdos, reseñas o perfiles) y cómo lo
 *    resolvió la administración.
 *  - users: suspensión de Cachuelo (la decide la administración al revisar un reporte).
 */
return new class extends Migration
{
    public function up(): void
    {
        // MySQL no deshace los cambios de esquema si algo falla a la mitad: cada parte se salta si ya existe.
        if (! Schema::hasColumn('acuerdos', 'iniciado_en')) {
            Schema::table('acuerdos', function (Blueprint $t) {
                $t->timestamp('iniciado_en')->nullable()->after('cobrado_en');
                $t->timestamp('entregado_en')->nullable()->after('iniciado_en');
                $t->timestamp('completado_en')->nullable()->after('entregado_en');
                // cliente (confirmó) | sistema (pasó el plazo para confirmar la entrega)
                $t->string('completado_por', 12)->nullable()->after('completado_en');
            });
        }

        if (! Schema::hasColumn('users', 'cachuelo_suspendido_en')) {
            Schema::table('users', function (Blueprint $t) {
                $t->timestamp('cachuelo_suspendido_en')->nullable();
                $t->string('cachuelo_suspension', 200)->nullable();
            });
        }

        Schema::create('resenas', function (Blueprint $t) {
            $t->id();
            $t->foreignId('acuerdo_id')->constrained('acuerdos')->cascadeOnDelete();
            $t->foreignId('trabajo_id')->constrained('trabajos')->cascadeOnDelete();
            $t->foreignId('autor_id')->constrained('users')->cascadeOnDelete();
            $t->foreignId('sujeto_id')->constrained('users')->cascadeOnDelete();
            // Qué papel tenía quien recibe la reseña: profesional | cliente
            $t->string('rol_sujeto', 12);
            $t->unsignedTinyInteger('estrellas');
            $t->text('texto')->nullable();
            // Lista JSON de ids de cachuelo.json (etiquetasResena).
            $t->string('etiquetas', 250)->nullable();
            $t->text('respuesta')->nullable();
            $t->timestamp('respondida_en')->nullable();
            // Desde cuándo la ven los demás: al escribir los dos, o al terminar el plazo para reseñar. Con valor por
            // defecto explícito: sin él, MySQL o MariaDB rechazan la columna o la actualizan sola en cada cambio.
            $t->timestamp('visible_desde')->useCurrent();
            // La administración la oculta si incumple las normas (después de un reporte).
            $t->boolean('oculta')->default(false);
            $t->timestamps();
            $t->unique(['acuerdo_id', 'autor_id']);
            $t->index(['sujeto_id', 'visible_desde']);
            $t->index(['autor_id', 'id']);
        });

        Schema::create('notificaciones', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $t->string('tipo', 24);
            $t->string('titulo', 160);
            $t->string('texto', 300)->nullable();
            // Ruta de la página a la que lleva (por ejemplo /app/mensajes/12).
            $t->string('url', 200)->nullable();
            $t->timestamp('leida_en')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->index(['user_id', 'id']);
            $t->index(['user_id', 'leida_en']);
            $t->index('created_at');
        });

        Schema::create('reportes', function (Blueprint $t) {
            $t->id();
            // Quien reporta.
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            // Ids de cachuelo.json (motivosReporte).
            $t->string('motivo', 20);
            $t->text('detalle')->nullable();
            // Lo reportado (uno de ellos, y la persona responsable si la hay).
            $t->foreignId('trabajo_id')->nullable()->constrained('trabajos')->nullOnDelete();
            $t->foreignId('conversacion_id')->nullable()->constrained('conversaciones')->nullOnDelete();
            $t->foreignId('acuerdo_id')->nullable()->constrained('acuerdos')->nullOnDelete();
            $t->foreignId('resena_id')->nullable()->constrained('resenas')->nullOnDelete();
            $t->foreignId('reportado_id')->nullable()->constrained('users')->nullOnDelete();
            // recibido | resuelto | descartado
            $t->string('estado', 12)->default('recibido');
            // Lo que se le contesta a quien reportó (le llega en la campana).
            $t->string('respuesta', 500)->nullable();
            // Nota interna de la administración.
            $t->string('nota', 1000)->nullable();
            // Lista JSON de lo que se hizo (devolver, retirar, ocultar, suspender), para la auditoría.
            $t->string('acciones', 200)->nullable();
            $t->timestamp('resuelto_en')->nullable();
            $t->timestamps();
            $t->index(['estado', 'id']);
            $t->index(['user_id', 'created_at']);
            $t->index('reportado_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reportes');
        Schema::dropIfExists('notificaciones');
        Schema::dropIfExists('resenas');
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['cachuelo_suspendido_en', 'cachuelo_suspension']));
        Schema::table('acuerdos', fn (Blueprint $t) => $t->dropColumn(['iniciado_en', 'entregado_en', 'completado_en', 'completado_por']));
    }
};
