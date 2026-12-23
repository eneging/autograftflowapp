<?php

namespace App\Servicios;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Cierre de las suscripciones mensuales del antiguo plan Básico (Mercado Pago, API de preapproval). Ya no se crean nuevas.
 *  - cerrarTodas(): cancela en Mercado Pago las que estén pendientes o activas, para que no se vuelva a cobrar
 *    (comando «php artisan saldo:cerrar-suscripciones» o botón de la administración). Hay que hacerlo al publicar el cambio.
 *  - Avisos que lleguen después: si alguien ingresa su tarjeta en una suscripción vieja, se cancela al instante;
 *    si llega un cobro aprobado, no se pierde: se registra como pago y su monto se acredita al saldo. Luego se cancela.
 */
class SuscripcionesAntiguas
{
    /** Cancela en Mercado Pago todas las suscripciones pendientes o activas. Devuelve cuántas se cerraron. */
    public static function cerrarTodas(): int
    {
        $cerradas = 0;
        foreach (DB::table('suscripciones')->whereIn('estado', ['pendiente', 'activa'])->orderBy('id')->get() as $s) {
            if (self::cancelar($s)) {
                $cerradas++;
            }
        }
        return $cerradas;
    }

    /** Cuántas quedan sin cerrar (para el aviso de la administración). */
    public static function abiertas(): int
    {
        return DB::table('suscripciones')->whereIn('estado', ['pendiente', 'activa'])->count();
    }

    private static function cancelar(object $s): bool
    {
        if ($s->mp_preapproval_id && MercadoPago::activo()) {
            try {
                MercadoPago::api('PUT', '/preapproval/'.rawurlencode($s->mp_preapproval_id), ['status' => 'cancelled']);
            } catch (\Throwable $e) {
                // Si Mercado Pago falla, queda abierta para reintentar más tarde.
                report($e);
                return false;
            }
        }
        DB::table('suscripciones')->where('id', $s->id)->update(['estado' => 'cancelada', 'motivo' => 'fin_de_planes', 'proximo_cobro' => null,
            'cancelada_en' => now(), 'updated_at' => now()]);
        return true;
    }

    /** Aviso «subscription_preapproval»: cualquier suscripción vieja que siga viva se cancela. */
    public static function procesarSuscripcion(string $mpId): void
    {
        $mp = MercadoPago::api('GET', '/preapproval/'.rawurlencode($mpId));
        $s = DB::table('suscripciones')->where('mp_preapproval_id', (string) ($mp['id'] ?? $mpId))->first();
        if ($s && in_array($mp['status'] ?? '', ['pending', 'authorized'], true)) {
            self::cancelar($s);
        }
    }

    /** Aviso «subscription_authorized_payment»: un cobro aprobado se acredita como saldo (una sola vez) y la suscripción se cancela. */
    public static function procesarCobro(string $mpId): void
    {
        $mp = MercadoPago::api('GET', '/authorized_payments/'.rawurlencode($mpId));
        $s = isset($mp['preapproval_id']) ? DB::table('suscripciones')->where('mp_preapproval_id', (string) $mp['preapproval_id'])->first() : null;
        $pago = $mp['payment'] ?? [];
        if (! $s || ($pago['status'] ?? '') !== 'approved' || empty($pago['id'])) {
            return;
        }
        if (abs((float) ($mp['transaction_amount'] ?? 0) - (float) $s->monto) > 0.009 || ($mp['currency_id'] ?? '') !== $s->moneda) {
            Log::warning("Suscripción {$s->id}: el cobro no coincide en monto o moneda", $mp);
            return;
        }
        $mpPagoId = (string) $pago['id'];
        DB::transaction(function () use ($s, $mpPagoId) {
            DB::table('suscripciones')->where('id', $s->id)->lockForUpdate()->first();
            if (DB::table('pagos')->where('mp_pago_id', $mpPagoId)->where('suscripcion_id', $s->id)->exists()) {
                return; // el aviso llegó dos veces
            }
            $pagoId = DB::table('pagos')->insertGetId([
                'cuenta_id' => $s->cuenta_id, 'user_id' => $s->user_id, 'producto' => 'recarga', 'titulo' => 'Cobro de suscripción convertido en saldo',
                'monto' => $s->monto, 'moneda' => $s->moneda, 'medio' => 'suscripcion', 'mp_pago_id' => $mpPagoId,
                'suscripcion_id' => $s->id, 'created_at' => now(), 'updated_at' => now(),
            ]);
            MercadoPago::aplicar($pagoId, $mpPagoId);
        }, 3);
        $s = DB::table('suscripciones')->find($s->id);
        if (in_array($s->estado, ['pendiente', 'activa'], true)) {
            self::cancelar($s);
        }
    }
}
