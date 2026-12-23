<?php

namespace App\Servicios;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Programa de referidos con premios en saldo (reglas en config/referidos.php, guardadas con cada referido).
 *  1. Al crear la cuenta con un código queda «registrado» (registrarse no da premio).
 *  2. Primera recarga aprobada de la cuenta invitada: el invitado recibe su bono al instante y el del que invitó queda «en_espera».
 *  3. Pasada la espera, si el pago sigue aprobado, el bono del que invitó se acredita (respetando el tope mensual).
 *  4. Si ese pago se reembolsa o tiene contracargo, se anulan los dos bonos (lo que quede sin gastar).
 */
class Referidos
{
    public static function reglas(): array
    {
        return config('referidos');
    }

    public static function codigo(int $cuentaId): string
    {
        return DB::transaction(function () use ($cuentaId) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first();
            if (! $c || $c->invitado) { throw new ErrorUso('Crea tu cuenta para invitar a otras personas.', 403); }
            if ($c->codigo_referido) { return $c->codigo_referido; }
            do { $codigo = 'AF-'.strtoupper(Str::random(12)); } while (DB::table('cuentas')->where('codigo_referido', $codigo)->exists());
            DB::table('cuentas')->where('id', $cuentaId)->update(['codigo_referido' => $codigo]);
            return $codigo;
        });
    }

    public static function normalizar(string $codigo): string
    {
        return strtoupper(trim($codigo));
    }

    /** Solo en el registro de una cuenta nueva o al convertir una cuenta de invitado. */
    public static function asociar(int $cuentaId, string $codigo, string $email): void
    {
        $codigo = self::normalizar($codigo);
        if ($codigo === '') { return; }
        if (! config('referidos.activo')) { throw new ErrorUso('El programa de referidos está pausado.', 400, ['codigoReferido' => 'Puedes continuar quitando el código.']); }
        $origen = DB::table('cuentas')->where('codigo_referido', $codigo)->where('invitado', false)->first();
        if (! $origen) { throw new ErrorUso('Revisa tu código de referido.', 400, ['codigoReferido' => 'Este código no es válido.']); }
        if ($origen->id === $cuentaId || self::mismoTitular($origen->id, $email)) {
            throw new ErrorUso('No puedes usar tu propio código de referido.', 400, ['codigoReferido' => 'El código debe ser de otra persona.']);
        }
        if (DB::table('referidos')->where('referido_id', $cuentaId)->exists()
            || DB::table('pagos')->where('cuenta_id', $cuentaId)->whereNotNull('aplicado_en')->exists()) {
            throw new ErrorUso('Esta cuenta ya tiene un referido o una recarga previa.', 409);
        }
        DB::table('referidos')->insert(['referidor_id' => $origen->id, 'referido_id' => $cuentaId, 'codigo' => $codigo,
            'reglas' => json_encode(self::reglas()), 'created_at' => now(), 'updated_at' => now()]);
    }

    /** Correo normalizado (variantes de Gmail con puntos y «+etiqueta» cuentan como el mismo). */
    public static function identidad(string $email): string
    {
        [$usuario, $dominio] = array_pad(explode('@', strtolower(trim($email)), 2), 2, '');
        if (in_array($dominio, ['gmail.com', 'googlemail.com'], true)) {
            return str_replace('.', '', explode('+', $usuario)[0]).'@gmail.com';
        }
        return strtolower(trim($email));
    }

    private static function mismoTitular(int $cuentaId, string $email): bool
    {
        return DB::table('users')->where('cuenta_id', $cuentaId)->pluck('email')
            ->contains(fn ($e) => self::identidad($e) === self::identidad($email));
    }

    /** Reglas guardadas con el referido; las de antes del saldo (premios en documentos) se completan con las actuales. */
    private static function reglasDe(object $r): array
    {
        return (json_decode((string) $r->reglas, true) ?: []) + self::reglas();
    }

    /** Se ejecuta en la transacción de la recarga aprobada, después de acreditarla. Solo cuenta la primera. */
    public static function pagoAprobado(object $pago): void
    {
        $r = DB::table('referidos')->where('referido_id', $pago->cuenta_id)->lockForUpdate()->first();
        if (! $r || $r->pago_id || $r->estado !== 'registrado') { return; }
        $reglas = self::reglasDe($r);
        if (Saldo::centavos($pago->monto) < Saldo::centavos($reglas['recarga_minima'])) { return; }
        $bonoReferido = null;
        if ((float) $reglas['bono_referido'] > 0) {
            $bonoReferido = Saldo::bono((int) $pago->cuenta_id, Saldo::centavos($reglas['bono_referido']), 'referido',
                'Bono por registrarte con una invitación', now()->addDays((int) $reglas['vigencia_dias']), "referido-invitado:{$r->id}", $r->id);
        }
        DB::table('referidos')->where('id', $r->id)->update(['pago_id' => $pago->id, 'monto_referidor' => $reglas['bono_referidor'],
            'monto_referido' => $reglas['bono_referido'], 'bono_referido_id' => $bonoReferido,
            'estado' => 'en_espera', 'liberar_en' => now()->addDays((int) $reglas['espera_dias']), 'updated_at' => now()]);
    }

    /** El pago de la primera recarga se reembolsó, se canceló o tuvo contracargo: se anulan los dos bonos. */
    public static function anularPago(int $pagoId): void
    {
        $fila = DB::table('referidos')->where('pago_id', $pagoId)->first();
        if (! $fila) { return; }
        DB::transaction(function () use ($fila) {
            // Orden compartido con la acreditación: cuenta del referidor antes de bloquear el referido.
            DB::table('cuentas')->where('id', $fila->referidor_id)->lockForUpdate()->first();
            DB::table('referidos')->where('id', $fila->id)->lockForUpdate()->first();
            DB::table('referidos')->where('id', $fila->id)->update(['estado' => 'anulado',
                'motivo' => 'Pago reembolsado, cancelado o con contracargo.', 'updated_at' => now()]);
        });
        foreach ([$fila->bono_id, $fila->bono_referido_id] as $bono) {
            if ($bono) { Saldo::anularBono((int) $bono, 'el pago de la invitación se reembolsó'); }
        }
    }

    /** Acredita los bonos de los que invitaron cuya espera terminó (de una cuenta o de todas). */
    public static function acreditar(?int $cuentaId = null): void
    {
        $q = DB::table('referidos')->where('estado', 'en_espera')->where('liberar_en', '<=', now());
        if ($cuentaId !== null) { $q->where('referidor_id', $cuentaId); }
        foreach ($q->orderBy('liberar_en')->orderBy('id')->limit(200)->get(['id', 'referidor_id']) as $fila) {
            DB::transaction(function () use ($fila) {
                DB::table('cuentas')->where('id', $fila->referidor_id)->lockForUpdate()->first();
                $r = DB::table('referidos')->where('id', $fila->id)->lockForUpdate()->first();
                if ($r->estado !== 'en_espera' || Carbon::parse($r->liberar_en)->isFuture()) { return; }
                $pago = DB::table('pagos')->find($r->pago_id);
                if (! $pago || $pago->estado !== 'aprobado') {
                    DB::table('referidos')->where('id', $r->id)->update(['estado' => 'anulado', 'motivo' => 'El pago no está aprobado.', 'updated_at' => now()]);
                    return;
                }
                $reglas = self::reglasDe($r);
                $inicioMes = now(config('autograflow.zona'))->startOfMonth()->utc();
                $ganado = Saldo::centavos(DB::table('referidos')->where('referidor_id', $r->referidor_id)
                    ->where('acreditado_en', '>=', $inicioMes)->sum('monto_referidor'));
                $monto = Saldo::centavos($r->monto_referidor);
                if ($ganado + $monto > Saldo::centavos($reglas['tope_mensual'])) {
                    // Se difiere el bono completo; no se recorta ni se pierde al llegar al tope.
                    DB::table('referidos')->where('id', $r->id)->update(['liberar_en' => now(config('autograflow.zona'))->addMonthNoOverflow()->startOfMonth()->utc(), 'updated_at' => now()]);
                    return;
                }
                $bono = $monto > 0 ? Saldo::bono((int) $r->referidor_id, $monto, 'referido', "Bono por invitar: Invitación #{$r->id}",
                    now()->addDays((int) $reglas['vigencia_dias']), "referido:{$r->id}", $r->id) : null;
                DB::table('referidos')->where('id', $r->id)->update(['estado' => 'acreditado', 'bono_id' => $bono,
                    'acreditado_en' => now(), 'updated_at' => now()]);
            }, 3);
        }
    }

    public static function estado(int $cuentaId, ?string $urlActual = null): array
    {
        $codigo = self::codigo($cuentaId);
        self::acreditar($cuentaId);
        $filas = DB::table('referidos as r')->leftJoin('bonos as b', 'b.id', '=', 'r.bono_id')->where('r.referidor_id', $cuentaId)
            ->orderByDesc('r.id')->limit(100)->get(['r.*', 'b.restante as bono_restante', 'b.vence_en as bono_vence', 'b.anulado_en as bono_anulado']);
        return ['codigo' => $codigo, 'enlace' => rtrim($urlActual ?? config('app.url'), '/').'/registro?ref='.rawurlencode($codigo),
            'reglas' => self::reglas(),
            'ganado' => (float) DB::table('referidos')->where('referidor_id', $cuentaId)->where('estado', 'acreditado')->sum('monto_referidor'),
            'registrados' => DB::table('referidos')->where('referidor_id', $cuentaId)->count(),
            'conRecarga' => DB::table('referidos')->where('referidor_id', $cuentaId)->whereNotNull('pago_id')->where('estado', '!=', 'anulado')->count(),
            'moneda' => config('autograflow.moneda'),
            'historial' => $filas->map(fn ($r) => ['id' => $r->id, 'alias' => 'Invitación #'.$r->id,
                'estado' => $r->estado === 'acreditado' && $r->bono_vence && Carbon::parse($r->bono_vence)->isPast() ? 'vencido' : $r->estado,
                'monto' => (float) $r->monto_referidor, 'restante' => $r->bono_anulado ? 0.0 : (float) ($r->bono_restante ?? 0),
                'creadoEn' => Fechas::iso($r->created_at), 'liberarEn' => Fechas::iso($r->liberar_en), 'venceEn' => Fechas::iso($r->bono_vence)])->all()];
    }
}
