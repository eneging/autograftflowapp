<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Catálogo del perfil de cada profesional (App\Servicios\Cachuelo\Vitrina):
 *  - vitrina: sus productos y servicios, con descripción y precio. Solo se ven al entrar a su perfil público.
 *  - vitrina_fotos: las fotos de cada uno; la primera es la portada.
 *  - imagenes: las fotos del perfil (este catálogo y el portafolio) donde el disco del servidor se borra al reiniciar y no
 *    hay Cloudinary, como en el plan gratuito de Render (ver App\Servicios\Imagenes).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vitrina', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            // producto | servicio
            $t->string('tipo', 10)->default('producto');
            $t->string('titulo', 100);
            $t->text('descripcion');
            // null: consultar el precio.
            $t->decimal('precio', 10, 2)->nullable();
            $t->boolean('precio_desde')->default(false);
            $t->unsignedSmallInteger('orden')->default(0);
            $t->timestamps();
            $t->index(['user_id', 'orden']);
        });

        Schema::create('vitrina_fotos', function (Blueprint $t) {
            $t->id();
            $t->foreignId('articulo_id')->constrained('vitrina')->cascadeOnDelete();
            // Referencia de App\Servicios\Imagenes: «cld:…», «bd:…» o «local:…».
            $t->string('imagen', 300);
            $t->unsignedSmallInteger('orden')->default(0);
            $t->timestamps();
            $t->index(['articulo_id', 'orden']);
        });

        Schema::create('imagenes', function (Blueprint $t) {
            $t->id();
            // De qué es: «vitrina/12» o «portafolio/12» (el número es la persona).
            $t->string('carpeta', 100);
            // En base64: así funciona igual en MySQL, PostgreSQL y SQLite.
            $t->longText('datos');
            // Lo que ocupa «datos», para el tope de espacio.
            $t->unsignedInteger('bytes');
            $t->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('imagenes');
        Schema::dropIfExists('vitrina_fotos');
        Schema::dropIfExists('vitrina');
    }
};
