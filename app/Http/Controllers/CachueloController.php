<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Servicios\Cachuelo\Perfiles;
use App\Servicios\Cachuelo\Trabajos;
use App\Servicios\ErrorUso;
use Illuminate\Http\Request;

/**
 * API de Cachuelo (/api/cachuelo): perfil profesional o cliente, requerimientos de trabajo, feed por cercanía,
 * profesionales cercanos y guardados. Conectar con un cliente es gratis; la comisión llega con los acuerdos (Fase 4).
 */
class CachueloController extends Controlador
{
    /** Las antiguas cuentas de invitado pueden mirar el feed, pero no publicar ni tener perfil. */
    private function persona(Request $r): User
    {
        $u = $r->user();
        if (AuthController::esInvitado($u)) {
            throw new ErrorUso('Crea tu cuenta para usar Cachuelo.', 403);
        }
        return $u;
    }

    // Público (con o sin sesión)

    public function feed(Request $r)
    {
        return Trabajos::feed($r->user(), $r->query());
    }

    public function trabajo(Request $r, int $id)
    {
        $lugar = $r->query('lugar');
        return Trabajos::detalle($r->user(), $id, is_string($lugar) ? $lugar : null);
    }

    // Con sesión

    public function perfil(Request $r)
    {
        return Perfiles::formato(Perfiles::fila($r->user()->id));
    }

    public function guardarPerfil(Request $r)
    {
        return Perfiles::guardar($this->persona($r), $r->all());
    }

    public function publicar(Request $r)
    {
        return response()->json(Trabajos::publicar($this->persona($r), $r->all()), 201);
    }

    public function editar(Request $r, int $id)
    {
        return Trabajos::editar($this->persona($r), $id, $r->all());
    }

    public function cerrar(Request $r, int $id)
    {
        return Trabajos::cerrar($this->persona($r), $id);
    }

    public function eliminar(Request $r, int $id)
    {
        Trabajos::eliminar($this->persona($r), $id);
        return ['ok' => true];
    }

    public function misTrabajos(Request $r)
    {
        return Trabajos::mios($r->user());
    }

    public function guardados(Request $r)
    {
        return Trabajos::guardados($r->user());
    }

    public function guardar(Request $r, int $id)
    {
        return Trabajos::guardar($this->persona($r), $id, true);
    }

    public function quitarGuardado(Request $r, int $id)
    {
        return Trabajos::guardar($this->persona($r), $id, false);
    }

    public function profesionales(Request $r)
    {
        return Perfiles::cercanos($this->persona($r), $r->query());
    }

    public function alcance(Request $r)
    {
        return Perfiles::alcance($this->persona($r), $r->query());
    }
}
