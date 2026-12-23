<?php

namespace App\Http\Controllers;

use App\Servicios\Documentos;
use App\Servicios\ErrorUso;
use App\Servicios\Imagenes;
use App\Servicios\MercadoPago;
use App\Servicios\Saldo;
use App\Servicios\SuscripcionesAntiguas;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Saldo, recargas con Mercado Pago, logo propio, verificación pública y administración de cuentas. */
class CuentaController extends Controlador
{
    public function guia(Request $r)
    {
        $d = $this->validar($r->all(), ['estado' => 'required|in:pendiente,activa,omitida,completa',
            'paso' => 'required|integer|min:1|max:6', 'documentoId' => 'nullable|integer|min:1']);
        if (! empty($d['documentoId']) && ! DB::table('documentos')->where('id', $d['documentoId'])
            ->where('cuenta_id', $r->user()->cuenta_id)->exists()) {
            throw new ErrorUso('Este documento no está disponible en tu cuenta.', 404);
        }
        DB::table('users')->where('id', $r->user()->id)->update(['guia_estado' => $d['estado'], 'guia_paso' => $d['paso'],
            'guia_documento_id' => $d['documentoId'] ?? null]);
        return response()->json($d)->header('Cache-Control', 'private, no-store');
    }

    /** Tarifas públicas (portada y «Mi saldo»). */
    public function tarifas()
    {
        return [...Saldo::tarifas(), 'moneda' => config('autograflow.moneda'), 'pagosActivos' => MercadoPago::activo()];
    }

    /** «Mi saldo»: saldo y bonos, últimos movimientos y recargas. */
    public function cuenta(Request $r)
    {
        $id = $r->user()->cuenta_id;
        return response()->json([
            'saldo' => Saldo::estado($id),
            'movimientos' => Saldo::movimientos($id),
            'pagos' => DB::table('pagos')->where('cuenta_id', $id)->orderByDesc('id')->limit(100)->get()->map(fn ($p) => MercadoPago::fila($p))->all(),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function recargar(Request $r)
    {
        if (AuthController::esInvitado($r->user())) {
            throw new ErrorUso('Crea tu cuenta para recargar saldo: así tus pagos y documentos quedan a tu nombre.', 403);
        }
        return response()->json(MercadoPago::crearRecarga($r->user(), $r->input('monto')), 201);
    }

    public function verificarPago(Request $r, int $id)
    {
        return MercadoPago::verificar($r->user(), $id);
    }

    /** Aviso de Mercado Pago: no lleva sesión. Se comprueba su firma y luego se consulta el pago a Mercado Pago. */
    public function webhook(Request $r)
    {
        $tipo = (string) ($r->input('type') ?? $r->query('type') ?? $r->query('topic') ?? '');
        $dataId = (string) ($r->input('data.id') ?? $r->query('data_id') ?? $r->query('data.id') ?? $r->query('id') ?? '');
        $secreto = config('autograflow.mercadopago.secreto_webhook');
        // PHP convierte «data.id» de la URL en «data_id»; Mercado Pago firma con el id que va en la URL.
        $idFirmado = (string) ($r->query('data_id') ?? $dataId);
        if ($secreto !== '' && ! MercadoPago::firmaValida($secreto, $r->header('x-signature'), $r->header('x-request-id'), $idFirmado)) {
            return response()->json(['error' => 'Firma inválida'], 401);
        }
        $procesar = match ($tipo) {
            'payment' => fn () => MercadoPago::procesarPago($dataId),
            // Suscripciones del antiguo plan Básico: se cierran y un cobro tardío se acredita como saldo.
            'subscription_preapproval' => fn () => SuscripcionesAntiguas::procesarSuscripcion($dataId),
            'subscription_authorized_payment' => fn () => SuscripcionesAntiguas::procesarCobro($dataId),
            default => null,
        };
        if ($procesar && $dataId !== '') {
            try {
                $procesar();
            } catch (\Throwable $e) {
                report($e);
                // Con error, Mercado Pago reintenta el aviso más tarde.
                return response()->json(['error' => 'Reintentar'], 500);
            }
        }
        return ['ok' => true];
    }

    // ---------------- logo propio (aparece a los firmantes y en el certificado)

    public function logo(Request $r)
    {
        $ref = DB::table('cuentas')->where('id', $r->user()->cuenta_id)->value('logo') ?? throw new ErrorUso('Sin logo', 404);
        return $this->responderImagen(Imagenes::leer($ref));
    }

    public function subirLogo(Request $r)
    {
        $bytes = $r->getContent();
        if ($bytes === '' || strlen($bytes) > 600 * 1024) {
            throw new ErrorUso('Sube una imagen PNG o JPG de hasta 600 KB');
        }
        Imagenes::formato($bytes);
        $id = $r->user()->cuenta_id;
        if (AuthController::esInvitado($r->user())) {
            throw new ErrorUso('Crea tu cuenta para subir el logo de tu empresa.', 403);
        }
        $anterior = DB::table('cuentas')->where('id', $id)->value('logo');
        DB::table('cuentas')->where('id', $id)->update(['logo' => Imagenes::guardar($bytes, "cuentas/{$id}"), 'updated_at' => now()]);
        rescue(fn () => Imagenes::borrar($anterior), report: false);
        return ['ok' => true];
    }

    public function quitarLogo(Request $r)
    {
        $id = $r->user()->cuenta_id;
        $anterior = DB::table('cuentas')->where('id', $id)->value('logo');
        DB::table('cuentas')->where('id', $id)->update(['logo' => null]);
        rescue(fn () => Imagenes::borrar($anterior), report: false);
        return ['ok' => true];
    }

    public function verificar(string $sha)
    {
        return Documentos::verificar(strtolower($sha));
    }

    // ---------------- administración (contraseña ADMIN_PASSWORD)

    public function adminCuentas()
    {
        return [
            'suscripcionesAbiertas' => SuscripcionesAntiguas::abiertas(),
            'cuentas' => DB::table('cuentas as c')->where('c.invitado', false)->orderByDesc('c.id')->limit(500)->get()->map(function ($c) {
                $d = Saldo::disponible($c->id);
                return [
                    'id' => $c->id, 'nombre' => $c->nombre,
                    'email' => DB::table('users')->where('cuenta_id', $c->id)->orderBy('id')->value('email'),
                    'saldo' => Saldo::soles($d['saldo']), 'bonos' => Saldo::soles($d['bonos']),
                    'documentos' => DB::table('documentos')->where('cuenta_id', $c->id)->count(),
                    'usuarios' => DB::table('users')->where('cuenta_id', $c->id)->count(),
                    'gastadoMes' => -(float) DB::table('movimientos')->where('cuenta_id', $c->id)->where('tipo', 'cobro')
                        ->where('creado_en', '>=', now(config('autograflow.zona'))->startOfMonth()->utc())->sum('monto'),
                    'pagado' => (float) DB::table('pagos')->where('cuenta_id', $c->id)->where('estado', 'aprobado')->sum('monto'),
                    'creadoEn' => \App\Servicios\Fechas::iso($c->created_at),
                ];
            })->all(),
        ];
    }

    /** Recarga recibida por Yape, Plin o transferencia: queda como pago manual (con comprobante y premio de referido). */
    public function adminRecarga(Request $r, int $id)
    {
        MercadoPago::recargaManual($id, $r->input('monto'));
        return ['ok' => true];
    }

    /** Ajuste del saldo (compensación o corrección), con motivo; queda en el libro de movimientos. */
    public function adminAjuste(Request $r, int $id)
    {
        $d = $this->validar($r->all(), ['monto' => 'required|numeric|not_in:0|between:-500,500', 'motivo' => 'required|string|min:3|max:150'],
            ['monto.*' => 'Escribe un monto distinto de cero (negativo para descontar)', 'motivo.*' => 'Escribe el motivo']);
        if (! DB::table('cuentas')->where('id', $id)->exists()) {
            throw new ErrorUso('Cuenta no encontrada', 404);
        }
        Saldo::ajustar($id, Saldo::centavos($d['monto']), $d['motivo']);
        return ['ok' => true];
    }

    public function adminCerrarSuscripciones()
    {
        return ['cerradas' => SuscripcionesAntiguas::cerrarTodas(), 'quedan' => SuscripcionesAntiguas::abiertas()];
    }
}
