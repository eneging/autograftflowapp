<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Servicios especializados de Cachuelo (docs/plan-servicios.md):
 *  - perfiles_cachuelo: si quien ofrece trabaja por su cuenta o como negocio (nombre comercial, RUC y horario) y su
 *    verificación, que la administración aprueba o rechaza. Un negocio no aparece en las búsquedas hasta que se aprueba.
 *  - servicios: lo que ofrece cada profesional o negocio, con precio, unidad y modalidades (a distancia, a domicilio,
 *    en su local). Se ubica con el perfil de quien lo ofrece.
 *  - trabajos: al solicitar un servicio se crea un trabajo «privado», dirigido a quien lo ofrece. No sale en el feed ni
 *    en las alertas; solo lo ven las dos partes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('perfiles_cachuelo', function (Blueprint $t) {
            // persona | negocio
            $t->string('tipo', 10)->default('persona');
            $t->string('nombre_negocio', 100)->nullable();
            $t->string('ruc', 11)->nullable();
            $t->string('horario', 200)->nullable();
            // null (no la pidió) | pendiente | aprobada | rechazada. «verificado» sigue siendo el ✓ que se muestra.
            $t->string('verificacion', 10)->nullable();
            $t->text('verificacion_detalle')->nullable();
            $t->string('verificacion_nota', 300)->nullable();
            $t->timestamp('verificacion_pedida_en')->nullable();
            $t->timestamp('verificado_en')->nullable();
            $t->index('verificacion');
        });

        Schema::create('servicios', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $t->string('titulo', 100);
            $t->text('descripcion');
            $t->string('rubro', 20);
            // null: a cotizar.
            $t->decimal('precio', 10, 2)->nullable();
            $t->boolean('precio_desde')->default(false);
            $t->string('unidad', 12)->default('servicio');
            $t->boolean('a_distancia')->default(false);
            $t->boolean('a_domicilio')->default(false);
            $t->boolean('en_local')->default(false);
            $t->string('tiempo', 80)->nullable();
            $t->text('requisitos')->nullable();
            // activo | pausado
            $t->string('estado', 10)->default('activo');
            $t->unsignedSmallInteger('orden')->default(0);
            $t->timestamps();
            $t->index(['user_id', 'estado']);
            $t->index(['estado', 'rubro']);
        });

        Schema::table('trabajos', function (Blueprint $t) {
            $t->boolean('privado')->default(false);
            $t->foreignId('servicio_id')->nullable()->constrained('servicios')->nullOnDelete();
            $t->foreignId('dirigido_a')->nullable()->constrained('users')->nullOnDelete();
            $t->index(['user_id', 'servicio_id']);
        });
    }

    public function down(): void
    {
        Schema::table('trabajos', function (Blueprint $t) {
            $t->dropIndex(['user_id', 'servicio_id']);
            $t->dropConstrainedForeignId('servicio_id');
            $t->dropConstrainedForeignId('dirigido_a');
            $t->dropColumn('privado');
        });
        Schema::dropIfExists('servicios');
        Schema::table('perfiles_cachuelo', function (Blueprint $t) {
            $t->dropIndex(['verificacion']);
            $t->dropColumn(['tipo', 'nombre_negocio', 'ruc', 'horario', 'verificacion', 'verificacion_detalle', 'verificacion_nota',
                'verificacion_pedida_en', 'verificado_en']);
        });
    }
};
