<?php

use App\Servicios\Geo;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Base de Cachuelo (Fase 2 de docs/plan-cachuelo.md):
 *  - lugares: el catálogo de resources/shared/geo/lugares.json (unos 48 000 lugares de América). Se llena aquí y se
 *    recarga con «php artisan cachuelo:lugares». Sin claves foráneas: recargarlo no toca perfiles ni trabajos.
 *  - perfiles_cachuelo: modo (profesional o cliente), oficio, rubro, tarifa, ubicación y preferencias del feed.
 *  - trabajos: los requerimientos que publica un cliente, con su ubicación ya resuelta (punto, provincia, región y el
 *    área de su alcance) para que el feed por cercanía no consulte lugares.
 *  - trabajos_guardados.
 *
 * Las conversaciones, mensajes y acuerdos llegan en la Fase 4; reseñas, notificaciones y reportes en la Fase 5; el
 * portafolio en la Fase 3.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lugares', function (Blueprint $t) {
            $t->string('id', 100)->primary();
            $t->string('padre_id', 100)->nullable()->index();
            // pais | region | provincia | ciudad | distrito
            $t->string('nivel', 10);
            $t->string('nombre', 150);
            // Distrito o provincia del Perú: la ciudad a la que pertenece o su capital.
            $t->string('ciudad', 100)->nullable();
            $t->char('pais', 2);
            $t->decimal('lat', 7, 3);
            $t->decimal('lng', 7, 3);
            // Solo países: bandera, código telefónico y nombres de sus niveles.
            $t->text('datos')->nullable();
        });

        Schema::create('perfiles_cachuelo', function (Blueprint $t) {
            $t->foreignId('user_id')->primary()->constrained('users')->cascadeOnDelete();
            // profesional | cliente
            $t->string('modo', 12)->default('cliente');
            $t->string('oficio', 80)->nullable();
            $t->string('rubro', 20)->nullable();
            $t->decimal('tarifa_desde', 10, 2)->nullable();
            $t->text('sobre_mi')->nullable();
            // Lista JSON. Texto y no «json»: en MySQL una columna json compara en binario y la búsqueda distinguiría mayúsculas.
            $t->text('habilidades')->nullable();
            // Privado: se comparte al cerrar un acuerdo (Fase 4).
            $t->string('telefono', 20)->nullable();
            $this->ubicacion($t, true);
            $t->string('direccion', 140)->nullable();
            // privada | acuerdo | publica
            $t->string('direccion_visible', 10)->default('acuerdo');
            // 0: sin límite.
            $t->unsignedSmallInteger('radio_km')->default(15);
            $t->boolean('acepta_remoto')->default(true);
            $t->boolean('alertas')->default(true);
            $t->boolean('verificado')->default(false);
            $t->timestamps();
            $t->index(['modo', 'pais', 'lat', 'lng']);
        });

        Schema::create('trabajos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $t->string('titulo', 100);
            $t->text('descripcion');
            $t->string('rubro', 20);
            // ocasional | mediano | largo
            $t->string('tipo', 12);
            // presencial | remoto | hibrido
            $t->string('modalidad', 12);
            $t->decimal('presupuesto', 10, 2)->nullable();
            $t->string('forma_pago', 12);
            // hoy | semana | flexible
            $t->string('urgencia', 10);
            $t->date('fecha')->nullable();
            $this->ubicacion($t, false);
            // Hasta dónde busca el cliente (distrito … país) y el área de ese nivel que contiene al lugar.
            $t->string('alcance', 10);
            $t->string('area_id', 100);
            $t->string('alcance_texto', 200);
            $t->string('direccion', 140)->nullable();
            $t->string('direccion_visible', 10)->default('acuerdo');
            // publicado | cerrado
            $t->string('estado', 12)->default('publicado');
            $t->timestamp('cerrado_en')->nullable();
            $t->timestamps();
            $t->index(['estado', 'lat', 'lng']);
            $t->index(['estado', 'area_id']);
            $t->index(['estado', 'modalidad']);
            $t->index(['user_id', 'estado']);
        });

        Schema::create('trabajos_guardados', function (Blueprint $t) {
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $t->foreignId('trabajo_id')->constrained('trabajos')->cascadeOnDelete();
            $t->timestamp('created_at')->nullable();
            $t->primary(['user_id', 'trabajo_id']);
        });

        // Las pruebas cargan solo los países que usan (Tests\Feature\CachueloTest): el catálogo completo tarda.
        if (! app()->runningUnitTests()) {
            Geo::cargarCatalogo();
        }
    }

    /** Columnas de una ubicación ya resuelta (ver Geo::columnas()). */
    private function ubicacion(Blueprint $t, bool $opcional): void
    {
        $col = fn ($c) => $opcional ? $c->nullable() : $c;
        $col($t->string('place_id', 100));
        $col($t->string('nivel', 10));
        $col($t->char('pais', 2));
        $col($t->decimal('lat', 7, 3));
        $col($t->decimal('lng', 7, 3));
        $col($t->string('lugar_texto', 200));
        $col($t->string('provincia_id', 100));
        $col($t->string('region_id', 100));
        $t->string('clave_distrito', 250)->nullable();
        // La ubicación tal como se eligió: {placeId, lat?, lng?, manual?, region?, provincia?, ciudad?, distrito?}.
        $col($t->json('ubicacion'));
    }

    public function down(): void
    {
        Schema::dropIfExists('trabajos_guardados');
        Schema::dropIfExists('trabajos');
        Schema::dropIfExists('perfiles_cachuelo');
        Schema::dropIfExists('lugares');
    }
};
