<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Portafolio de cada profesional (Fase 3 de docs/plan-cachuelo.md): fotos de trabajos hechos, con un título corto.
 * La imagen se guarda con App\Servicios\Imagenes (Cloudinary privado o el disco) y la entrega el servidor en el perfil público.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('portafolio', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            // Referencia de App\Servicios\Imagenes: «cld:…» o «local:…».
            $t->string('imagen', 300);
            $t->string('titulo', 80)->nullable();
            $t->unsignedSmallInteger('orden')->default(0);
            $t->timestamps();
            $t->index(['user_id', 'orden']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('portafolio');
    }
};
