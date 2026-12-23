<?php

namespace App\Servicios;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Paso único del cambio de planes a saldo (lo ejecuta la migración 2026_12_22_000001). Para cada cuenta:
 *  - Plan pagado vigente (Básico, Profesional, Empresarial): el valor de los días que le quedaban, en proporción al último pago
 *    aprobado de ese plan (por ejemplo, 15 de 30 días de un pago de S/ 19.90 → S/ 9.95). Una prueba gratuita sin cobro no suma.
 *  - Documentos comprados (créditos, no vencían): cada uno al precio de un envío (tarifa «envio»).
 *    Ambos van al saldo recargado, que no vence: es dinero que la persona pagó.
 *  - Bonos de referido sin usar: cada documento al precio de un envío, como bono con el mismo vencimiento.
 *  - Bonos de referido en espera: su premio pasa a dinero con la misma regla; se acreditan cuando terminen su espera.
 *  - Cuentas con correo (no invitadas): el bono de bienvenida, para que puedan seguir enviando desde el primer día.
 * Las claves de idempotencia («conversion:cuenta:N»…) evitan duplicar si se ejecuta dos veces.
 */
class ConversionPlanes
{
    /** Duración de los planes que existían (el catálogo planes.json ya no está). */
    private const DIAS = ['basico' => 30, 'profesional' => 30, 'empresarial' => 365];

    private const NOMBRES = ['basico' => 'Básico', 'profesional' => 'Profesional', 'empresarial' => 'Empresarial', 'ocasional' => 'Ocasional'];

    public static function convertir(?Carbon $ahora = null): void
    {
        $ahora ??= now();
        $porDocumento = Saldo::tarifa('envio');
        foreach (DB::table('cuentas')->orderBy('id')->get() as $c) {
            $partes = [];
            $centavos = 0;
            $vence = $c->plan_vence ? Carbon::parse($c->plan_vence) : null;
            if (isset(self::DIAS[$c->plan]) && $vence && $vence->greaterThan($ahora)) {
                $pago = DB::table('pagos')->where('cuenta_id', $c->id)->where('producto', $c->plan)->where('estado', 'aprobado')->orderByDesc('id')->first();
                if ($pago) {
                    $dias = (int) ceil($ahora->diffInSeconds($vence) / 86400);
                    $dias = min($dias, self::DIAS[$c->plan]);
                    $valor = (int) round(Saldo::centavos($pago->monto) * $dias / self::DIAS[$c->plan]);
                    if ($valor > 0) {
                        $centavos += $valor;
                        $partes[] = 'plan '.(self::NOMBRES[$c->plan] ?? $c->plan)." ({$dias} días restantes)";
                    }
                }
            }
            if ((int) $c->creditos > 0) {
                $centavos += (int) $c->creditos * $porDocumento;
                $partes[] = "{$c->creditos} documentos comprados";
            }
            if ($centavos > 0) {
                Saldo::acreditar($c->id, null, $centavos, 'conversion', 'Conversión a saldo: '.implode(' y ', $partes), "conversion:cuenta:{$c->id}");
            }
            if (! ($c->invitado ?? false)) {
                Saldo::bienvenida($c->id);
            }
        }

        foreach (DB::table('referidos')->whereIn('estado', ['acreditado', 'en_espera'])->get() as $r) {
            if ($r->estado === 'en_espera') {
                DB::table('referidos')->where('id', $r->id)->update(['monto_referidor' => Saldo::soles((int) $r->documentos * $porDocumento)]);
                continue;
            }
            $quedan = (int) $r->restantes;
            if ($quedan > 0 && $r->vence_en && Carbon::parse($r->vence_en)->greaterThan($ahora)) {
                $bono = Saldo::bono($r->referidor_id, $quedan * $porDocumento, 'conversion', "Conversión a saldo: {$quedan} documentos de bono por invitar",
                    Carbon::parse($r->vence_en), "conversion:referido:{$r->id}", $r->id);
                DB::table('referidos')->where('id', $r->id)->update(['bono_id' => $bono, 'monto_referidor' => Saldo::soles((int) $r->documentos * $porDocumento)]);
            }
        }
    }
}
