<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Servicios\Cachuelo\Acuerdos;
use App\Servicios\Cachuelo\Conversaciones;
use App\Servicios\Cachuelo\Notificaciones;
use App\Servicios\Cachuelo\Perfiles;
use App\Servicios\Cachuelo\Portafolio;
use App\Servicios\Cachuelo\Reportes;
use App\Servicios\Cachuelo\Resenas;
use App\Servicios\Cachuelo\Servicios;
use App\Servicios\Cachuelo\Trabajos;
use App\Servicios\Cachuelo\Verificaciones;
use App\Servicios\Cachuelo\Vitrina;
use App\Servicios\ErrorUso;
use App\Servicios\Imagenes;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * API de Cachuelo (/api/cachuelo): perfil profesional o cliente (por su cuenta o como negocio), requerimientos de
 * trabajo, feed por cercanía, profesionales cercanos, servicios y sus solicitudes, verificación, guardados, portafolio,
 * catálogo del perfil, conversaciones, propuestas, acuerdos y su ciclo, reseñas, notificaciones y reportes.
 *
 * Los anuncios de trabajo son para quien tiene saldo en su cuenta (Cachuelo\Trabajos), pero verlos y escribir no lo gasta:
 * solo el profesional paga una comisión, al cerrar un acuerdo (Cachuelo\Acuerdos).
 */
class CachueloController extends Controlador
{
    /**
     * Quien hace algo en Cachuelo (publicar, escribir, proponer…). Las antiguas cuentas de invitado pueden mirar el feed,
     * pero no publicar ni tener perfil; una cuenta suspendida por la administración solo puede mirar.
     */
    private function persona(Request $r): User
    {
        $u = $r->user();
        if (AuthController::esInvitado($u)) {
            throw new ErrorUso('Crea tu cuenta para usar Cachuelo.', 403);
        }
        // Se lee de la base (y no del usuario de la sesión): la suspensión vale desde la petición siguiente.
        $s = DB::table('users')->where('id', $u->id)->first(['cachuelo_suspendido_en', 'cachuelo_suspension']);
        if ($s?->cachuelo_suspendido_en) {
            throw new ErrorUso('Tu cuenta no puede usar Cachuelo por ahora'.($s->cachuelo_suspension ? " ({$s->cachuelo_suspension})" : '')
                .'. Si crees que es un error, escríbenos por el Libro de Reclamaciones.', 403);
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

    public function servicios(Request $r)
    {
        return Servicios::buscar($r->user(), $r->query());
    }

    public function servicio(Request $r, int $id)
    {
        $lugar = $r->query('lugar');
        return Servicios::detalle($r->user(), $id, is_string($lugar) ? $lugar : null);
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

    // Servicios y verificación (docs/plan-servicios.md)

    public function misServicios(Request $r)
    {
        return Servicios::mios($r->user());
    }

    public function crearServicio(Request $r)
    {
        return response()->json(Servicios::guardar($this->persona($r), null, $r->all()), 201);
    }

    public function editarServicio(Request $r, int $id)
    {
        return Servicios::guardar($this->persona($r), $id, $r->all());
    }

    public function eliminarServicio(Request $r, int $id)
    {
        Servicios::eliminar($this->persona($r), $id);
        return ['ok' => true];
    }

    public function solicitarServicio(Request $r, int $id)
    {
        return response()->json(Servicios::solicitar($this->persona($r), $id, $r->all()), 201);
    }

    public function pedirVerificacion(Request $r)
    {
        return Verificaciones::pedir($this->persona($r), $r->all());
    }

    // Perfil público y portafolio

    public function profesional(Request $r, int $id)
    {
        return Portafolio::perfilPublico($r->user(), $id);
    }

    public function portafolio(Request $r)
    {
        return ['fotos' => Portafolio::lista($r->user()->id)];
    }

    /** La foto llega como cuerpo de la petición (como el logo); el título, en ?titulo=. */
    public function subirFoto(Request $r)
    {
        return response()->json(Portafolio::subir($this->persona($r), $r->getContent(), $r->query('titulo')), 201);
    }

    public function titularFoto(Request $r, int $id)
    {
        return Portafolio::titular($this->persona($r), $id, $r->input('titulo'));
    }

    public function quitarFoto(Request $r, int $id)
    {
        Portafolio::quitar($this->persona($r), $id);
        return ['ok' => true];
    }

    /** Foto del portafolio: pública mientras su dueño trabaje como profesional; el navegador la guarda un día. */
    public function foto(Request $r, int $id)
    {
        return $this->fotoPublica(Portafolio::imagen($r->user(), $id));
    }

    private function fotoPublica(string $bytes)
    {
        return response($bytes, 200, ['Content-Type' => Imagenes::tipoMime($bytes), 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff']);
    }

    // Catálogo del perfil: productos y servicios con fotos

    public function catalogo(Request $r)
    {
        return ['articulos' => Vitrina::lista($r->user()->id)];
    }

    public function crearArticulo(Request $r)
    {
        return response()->json(Vitrina::guardar($this->persona($r), null, $r->all()), 201);
    }

    public function editarArticulo(Request $r, int $id)
    {
        return Vitrina::guardar($this->persona($r), $id, $r->all());
    }

    public function eliminarArticulo(Request $r, int $id)
    {
        Vitrina::eliminar($this->persona($r), $id);
        return ['ok' => true];
    }

    /** La foto llega como cuerpo de la petición, igual que las del portafolio. */
    public function subirFotoCatalogo(Request $r, int $id)
    {
        return response()->json(Vitrina::subirFoto($this->persona($r), $id, $r->getContent()), 201);
    }

    /** Un cliente pregunta por algo del catálogo: se abre la conversación con su dueño. */
    public function preguntarArticulo(Request $r, int $id)
    {
        return response()->json(Vitrina::preguntar($this->persona($r), $id, $r->input('texto')), 201);
    }

    /** Foto del catálogo: pública mientras se vea el perfil de su dueño; el navegador la guarda un día. */
    public function fotoCatalogo(Request $r, int $id)
    {
        return $this->fotoPublica(Vitrina::imagen($r->user(), $id));
    }

    // Conversaciones

    public function postular(Request $r, int $id)
    {
        return response()->json(Conversaciones::postular($this->persona($r), $id, $r->input('texto')), 201);
    }

    public function invitar(Request $r, int $id)
    {
        return response()->json(Conversaciones::invitar($this->persona($r), $id, $r->input('trabajoId'), $r->input('texto')), 201);
    }

    public function conversaciones(Request $r)
    {
        return Conversaciones::lista($r->user());
    }

    /** Los dos globos de la página: mensajes sin leer y notificaciones sin leer (se consultan juntos, cada medio minuto). */
    public function noLeidos(Request $r)
    {
        return ['noLeidos' => Conversaciones::totalNoLeidos($r->user()), 'notificaciones' => Notificaciones::noLeidas($r->user())];
    }

    public function conversacion(Request $r, int $id)
    {
        return Conversaciones::detalle($r->user(), $id, $r->query());
    }

    public function escribir(Request $r, int $id)
    {
        return response()->json(Conversaciones::escribir($this->persona($r), $id, $r->input('texto')), 201);
    }

    /** El archivo llega como cuerpo de la petición (como las fotos del portafolio); el nombre, en ?nombre=. */
    public function adjuntar(Request $r, int $id)
    {
        return response()->json(Conversaciones::adjuntar($this->persona($r), $id, $r->getContent(), $r->query('nombre')), 201);
    }

    /** Solo para quienes participan. Los PDF se descargan (no se abren en la página) y nada se interpreta como HTML. */
    public function archivo(Request $r, int $id, int $mensaje)
    {
        $a = Conversaciones::archivo($r->user(), $id, $mensaje);
        $imagen = str_starts_with((string) $a['tipo'], 'image/');
        $nombre = rawurlencode((string) $a['nombre']);
        return response($a['bytes'], 200, [
            'Content-Type' => $imagen ? $a['tipo'] : 'application/pdf',
            'Content-Disposition' => ($imagen ? 'inline' : 'attachment')."; filename*=UTF-8''{$nombre}",
            'Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; sandbox",
        ]);
    }

    public function llamar(Request $r, int $id)
    {
        return response()->json(Conversaciones::llamar($this->persona($r), $id, (bool) $r->boolean('video', true)), 201);
    }

    // Propuestas y acuerdos

    public function proponer(Request $r, int $id)
    {
        return response()->json(Acuerdos::proponer($this->persona($r), $id, $r->all()), 201);
    }

    public function aceptar(Request $r, int $id, int $mensaje)
    {
        return Acuerdos::aceptar($this->persona($r), $id, $mensaje);
    }

    public function rechazar(Request $r, int $id, int $mensaje)
    {
        return Acuerdos::responder($this->persona($r), $id, $mensaje, 'rechazar');
    }

    public function retirar(Request $r, int $id, int $mensaje)
    {
        return Acuerdos::responder($this->persona($r), $id, $mensaje, 'retirar');
    }

    public function acuerdos(Request $r)
    {
        return Acuerdos::mios($r->user());
    }

    public function pagarAcuerdo(Request $r, int $id)
    {
        return Acuerdos::pagar($this->persona($r), $id);
    }

    public function cancelarAcuerdo(Request $r, int $id)
    {
        return Acuerdos::cancelar($this->persona($r), $id, $r->input('motivo'));
    }

    /** «Iniciar» y «Terminado» (el profesional) o «Confirmar» (el cliente). */
    public function avanzarAcuerdo(Request $r, int $id, string $accion)
    {
        return Acuerdos::avanzar($this->persona($r), $id, $accion);
    }

    // Reseñas

    public function resenar(Request $r, int $id)
    {
        return response()->json(Resenas::escribir($this->persona($r), $id, $r->all()), 201);
    }

    public function responderResena(Request $r, int $id)
    {
        return Resenas::responder($this->persona($r), $id, $r->input('texto'));
    }

    public function misResenas(Request $r)
    {
        return Resenas::mias($r->user());
    }

    /** Las reseñas de un profesional (públicas, de 20 en 20). */
    public function resenasDe(Request $r, int $id)
    {
        Portafolio::perfilPublico($r->user(), $id);
        return Resenas::publicas($id, 'profesional', max(1, min(1000, (int) $r->query('pagina', 1))), (int) $r->user()?->id);
    }

    // Notificaciones y reportes

    public function notificaciones(Request $r)
    {
        return Notificaciones::lista($r->user(), $r->query());
    }

    public function marcarNotificaciones(Request $r)
    {
        return Notificaciones::marcar($r->user(), $r->input('id'));
    }

    public function reportar(Request $r)
    {
        return response()->json(Reportes::crear($this->persona($r), $r->all()), 201);
    }

    // Administración (contraseña ADMIN_PASSWORD)

    public function adminReportes(Request $r)
    {
        return Reportes::lista($r->query());
    }

    public function adminReporte(int $id)
    {
        return Reportes::detalle($id);
    }

    public function adminResolver(Request $r, int $id)
    {
        return Reportes::resolver($id, $r->all());
    }

    public function adminSuspension(Request $r, int $id)
    {
        return Reportes::cambiarSuspension($id, $r->all());
    }

    public function adminVerificaciones(Request $r)
    {
        return Verificaciones::lista($r->query());
    }

    public function adminVerificar(Request $r, int $id)
    {
        return Verificaciones::resolver($id, $r->all());
    }
}
