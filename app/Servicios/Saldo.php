<?php

namespace App\Servicios;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Saldo de la cuenta (reemplaza a los planes). Las tarifas están en resources/shared/tarifas.json (las usa también la página).
 *
 *  - Dos bolsillos: el saldo recargado (cuentas.saldo, no vence) y los bonos (tabla bonos, con vencimiento).
 *    Los cobros gastan primero los bonos (el que vence antes) y después el saldo recargado.
 *  - Cada cambio queda en «movimientos» en la misma transacción, con la cuenta bloqueada. Nunca queda negativo.
 *  - Cada operación lleva una clave única («envio:12», «pago:7»…): repetirla no cobra ni acredita dos veces.
 *  - Todo se calcula en centavos enteros; la base guarda DECIMAL(10,2).
 *  - Orden de bloqueo: primero la cuenta y después sus bonos (igual en todas las operaciones, para evitar bloqueos cruzados).
 *
 * Tener saldo también cuenta sin gastarlo: solo con saldo se ven los anuncios de trabajo de Cachuelo (veAnuncios) y, en cada
 * zona, quien tiene más sale antes en «Recomendados» (disponibles).
 */
class Saldo
{
    private static ?array $tarifas = null;

    public static function tarifas(): array
    {
        return self::$tarifas ??= json_decode(file_get_contents(resource_path('shared/tarifas.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    public static function centavos(float|int|string|null $soles): int
    {
        return (int) round(((float) $soles) * 100);
    }

    public static function soles(int $centavos): float
    {
        return round($centavos / 100, 2);
    }

    /** «S/ 0.50» con el símbolo de la moneda del .env. */
    public static function texto(int $centavos): string
    {
        $moneda = config('autograflow.moneda');
        $simbolo = ['PEN' => 'S/', 'ARS' => '$', 'MXN' => '$', 'CLP' => '$', 'COP' => '$', 'UYU' => '$U', 'BRL' => 'R$', 'USD' => 'US$'][$moneda] ?? $moneda;
        return $simbolo.' '.number_format($centavos / 100, 2, '.', '');
    }

    /** Monto de un cobro de tarifas.json (envio, firmanteExtra, envioVarios, exTrae), en centavos. */
    public static function tarifa(string $id): int
    {
        return self::centavos(self::tarifas()['cobros'][$id]['monto']);
    }

    /** Enviar un documento a firmar (o cada envío de una plantilla a varios): base + firmantes después de los incluidos. */
    public static function costoEnvio(int $firmantes, bool $varios = false): int
    {
        $extra = max(0, $firmantes - (int) self::tarifas()['firmantesIncluidos']) * self::tarifa('firmanteExtra');
        return self::tarifa($varios ? 'envioVarios' : 'envio') + $extra;
    }

    /**
     * Comisión de Cachuelo que paga el profesional al cerrar un acuerdo, en centavos: el porcentaje del total, entre el
     * mínimo y el máximo de tarifas.json, y nunca más que el total. Igual que comision() de tarifas.ts.
     */
    public static function comision(int $totalCentavos): int
    {
        if ($totalCentavos <= 0) {
            return 0;
        }
        $c = self::tarifas()['comision'];
        $monto = (int) round($totalCentavos * (float) $c['porcentaje'] / 100);
        return min(max($monto, self::centavos($c['minimo'])), self::centavos($c['maximo']), $totalCentavos);
    }

    /** Deja en una consulta de «bonos» solo los vigentes con algo por gastar. */
    private static function vigentes(Builder $q): Builder
    {
        return $q->whereNull('anulado_en')->where('restante', '>', 0)
            ->where(fn ($w) => $w->whereNull('vence_en')->orWhere('vence_en', '>', now()));
    }

    /** Bonos vigentes con algo por gastar, en el orden en que se gastan: el que vence antes primero; los que no vencen, al final. */
    private static function bonosVigentes(int $cuentaId, bool $bloquear = false): Collection
    {
        $q = self::vigentes(DB::table('bonos')->where('cuenta_id', $cuentaId))
            ->orderByRaw('vence_en is null')->orderBy('vence_en')->orderBy('id');
        return ($bloquear ? $q->lockForUpdate() : $q)->get();
    }

    private static function sumaBonos(Collection $bonos): int
    {
        return (int) $bonos->sum(fn ($b) => self::centavos($b->restante));
    }

    /** Saldo recargado, bonos vigentes y total, en centavos. */
    public static function disponible(int $cuentaId): array
    {
        $saldo = self::centavos(DB::table('cuentas')->where('id', $cuentaId)->value('saldo'));
        $bonos = self::sumaBonos(self::bonosVigentes($cuentaId));
        return ['saldo' => $saldo, 'bonos' => $bonos, 'total' => $saldo + $bonos];
    }

    /**
     * El total disponible de varias cuentas a la vez, en centavos: [cuenta_id => total]. Es para ordenar «Recomendados»
     * (Cachuelo\Servicios y Cachuelo\Perfiles): el monto de una cuenta nunca se envía a las demás.
     */
    public static function disponibles(array $cuentaIds): array
    {
        $totales = [];
        foreach (array_chunk(array_values(array_unique($cuentaIds)), 500) as $ids) {
            foreach (DB::table('cuentas')->whereIn('id', $ids)->pluck('saldo', 'id') as $id => $saldo) {
                $totales[(int) $id] = self::centavos($saldo);
            }
            $bonos = self::vigentes(DB::table('bonos')->whereIn('cuenta_id', $ids))->groupBy('cuenta_id')
                ->selectRaw('cuenta_id, sum(restante) as total')->pluck('total', 'cuenta_id');
            foreach ($bonos as $id => $total) {
                $totales[(int) $id] += self::centavos($total);
            }
        }
        return $totales;
    }

    // ------------------------------------------------------------------ los anuncios de trabajo, solo con saldo

    /** Lo mínimo que hay que tener para ver los anuncios («anuncios» en tarifas.json), en centavos: al menos uno. */
    private static function minimoAnuncios(): int
    {
        return max(1, self::centavos(self::tarifas()['anuncios']['saldoMinimo']));
    }

    /**
     * ¿La cuenta tiene saldo para ver los anuncios de trabajo de Cachuelo y escribirles a los clientes? Cuentan lo
     * recargado y los bonos; tenerlo no lo gasta.
     */
    public static function veAnuncios(int $cuentaId): bool
    {
        if (self::disponible($cuentaId)['total'] >= self::minimoAnuncios()) {
            return true;
        }
        // Quizá ya terminó la espera de un bono por invitar a alguien.
        Referidos::acreditar($cuentaId);
        return self::disponible($cuentaId)['total'] >= self::minimoAnuncios();
    }

    /** La misma regla en SQL: los ids de las cuentas que ven los anuncios, para un whereIn. */
    public static function cuentasQueVenAnuncios(): Builder
    {
        $bonos = self::vigentes(DB::table('bonos')->selectRaw('sum(restante)')->whereColumn('bonos.cuenta_id', 'cuentas.id'));
        // En centavos enteros: SQLite compara mal un decimal con un parámetro.
        return DB::table('cuentas')->select('cuentas.id')->where('cuentas.invitado', false)
            ->whereRaw("round((cuentas.saldo + coalesce(({$bonos->toSql()}), 0)) * 100) >= ?", [...$bonos->getBindings(), self::minimoAnuncios()]);
    }

    /** El error de quien quiere escribirle a un cliente sin tener saldo (402, sin un monto que cobrar). */
    public static function sinSaldoParaAnuncios(): ErrorUso
    {
        return new ErrorUso('Para escribirles a los clientes necesitas saldo en tu cuenta. Escribir no lo gasta: recarga y envía tu mensaje.', 402, [], [
            'saldo' => ['costo' => 0, 'disponible' => 0, 'falta' => 0],
        ]);
    }

    /** Lo que ve el cliente en «Mi saldo», la cabecera y los avisos. */
    public static function estado(int $cuentaId): array
    {
        Referidos::acreditar($cuentaId);
        $bonos = self::bonosVigentes($cuentaId);
        $saldo = self::centavos(DB::table('cuentas')->where('id', $cuentaId)->value('saldo'));
        $enBonos = self::sumaBonos($bonos);
        return [
            'saldo' => self::soles($saldo), 'bonos' => self::soles($enBonos), 'total' => self::soles($saldo + $enBonos),
            'bonosDetalle' => $bonos->map(fn ($b) => ['id' => $b->id, 'origen' => $b->origen, 'restante' => (float) $b->restante, 'venceEn' => Fechas::iso($b->vence_en)])->values()->all(),
            'moneda' => config('autograflow.moneda'), 'pagosActivos' => MercadoPago::activo(),
            'invitado' => (bool) DB::table('cuentas')->where('id', $cuentaId)->value('invitado'),
        ];
    }

    /**
     * Descuenta un cobro: primero de los bonos y después del saldo recargado. Si no alcanza, lanza 402 con lo que falta
     * (en «saldo»: costo, disponible y falta) y no descuenta nada. Con una clave ya usada no vuelve a cobrar: devuelve ese movimiento.
     */
    public static function cobrar(int $cuentaId, ?int $userId, int $centavos, string $concepto, string $clave, ?string $referencia = null): int
    {
        if ($centavos <= 0) {
            throw new \InvalidArgumentException('El cobro debe ser mayor que cero');
        }
        Referidos::acreditar($cuentaId);
        return DB::transaction(function () use ($cuentaId, $userId, $centavos, $concepto, $clave, $referencia) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first() ?? throw new ErrorUso('Cuenta no encontrada', 404);
            if ($ya = DB::table('movimientos')->where('clave', $clave)->value('id')) {
                return (int) $ya;
            }
            if ($c->invitado ?? false) {
                throw new ErrorUso('Crea tu cuenta para usar esta herramienta: recibirás un bono de bienvenida para empezar.', 403);
            }
            $bonos = self::bonosVigentes($cuentaId, true);
            $enBonos = self::sumaBonos($bonos);
            $saldo = self::centavos($c->saldo);
            if ($enBonos + $saldo < $centavos) {
                $falta = $centavos - $enBonos - $saldo;
                throw new ErrorUso('Saldo insuficiente: esto cuesta '.self::texto($centavos).' y tienes '.self::texto($enBonos + $saldo).'. Recarga para continuar.', 402, [], [
                    'saldo' => ['costo' => self::soles($centavos), 'disponible' => self::soles($enBonos + $saldo), 'falta' => self::soles($falta)],
                ]);
            }
            $porCobrar = $centavos;
            $partes = [];
            foreach ($bonos as $b) {
                if ($porCobrar === 0) {
                    break;
                }
                $usa = min($porCobrar, self::centavos($b->restante));
                DB::table('bonos')->where('id', $b->id)->update(['restante' => self::soles(self::centavos($b->restante) - $usa), 'updated_at' => now()]);
                $partes[(string) $b->id] = $usa;
                $porCobrar -= $usa;
            }
            $deBonos = $centavos - $porCobrar;
            $saldoNuevo = $saldo - $porCobrar;
            DB::table('cuentas')->where('id', $cuentaId)->update(['saldo' => self::soles($saldoNuevo), 'updated_at' => now()]);
            return self::registrar($cuentaId, $userId, 'cobro', $concepto, -$centavos, -$porCobrar, -$deBonos, $saldoNuevo, $enBonos - $deBonos, $referencia, $clave, $partes);
        }, 3);
    }

    /** Suma al saldo recargado (recarga, conversión de un plan, ajuste del administrador). Con una clave ya usada no vuelve a sumar. */
    public static function acreditar(int $cuentaId, ?int $userId, int $centavos, string $tipo, string $concepto, string $clave, ?string $referencia = null): int
    {
        if ($centavos <= 0) {
            throw new \InvalidArgumentException('El monto debe ser mayor que cero');
        }
        return DB::transaction(function () use ($cuentaId, $userId, $centavos, $tipo, $concepto, $clave, $referencia) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first() ?? throw new ErrorUso('Cuenta no encontrada', 404);
            if ($ya = DB::table('movimientos')->where('clave', $clave)->value('id')) {
                return (int) $ya;
            }
            $nuevo = self::centavos($c->saldo) + $centavos;
            DB::table('cuentas')->where('id', $cuentaId)->update(['saldo' => self::soles($nuevo), 'updated_at' => now()]);
            return self::registrar($cuentaId, $userId, $tipo, $concepto, $centavos, $centavos, 0, $nuevo, self::sumaBonos(self::bonosVigentes($cuentaId)), $referencia, $clave);
        }, 3);
    }

    /** Crea un bono (saldo promocional) y devuelve su id. Con una clave ya usada devuelve el bono que ya existe. */
    public static function bono(int $cuentaId, int $centavos, string $origen, string $concepto, ?Carbon $vence, string $clave, ?int $referidoId = null): int
    {
        if ($centavos <= 0) {
            throw new \InvalidArgumentException('El bono debe ser mayor que cero');
        }
        return DB::transaction(function () use ($cuentaId, $centavos, $origen, $concepto, $vence, $clave, $referidoId) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first() ?? throw new ErrorUso('Cuenta no encontrada', 404);
            if ($ref = DB::table('movimientos')->where('clave', $clave)->value('referencia')) {
                return (int) Str::after($ref, 'bono:');
            }
            $id = DB::table('bonos')->insertGetId(['cuenta_id' => $cuentaId, 'origen' => $origen, 'monto' => self::soles($centavos), 'restante' => self::soles($centavos),
                'vence_en' => $vence, 'referido_id' => $referidoId, 'created_at' => now(), 'updated_at' => now()]);
            self::registrar($cuentaId, null, 'bono', $concepto, $centavos, 0, $centavos, self::centavos($c->saldo), self::sumaBonos(self::bonosVigentes($cuentaId)), "bono:{$id}", $clave);
            return $id;
        }, 3);
    }

    /** Bono de bienvenida de una cuenta nueva (una sola vez por cuenta). */
    public static function bienvenida(int $cuentaId): void
    {
        $b = self::tarifas()['bienvenida'];
        if ((float) $b['monto'] > 0) {
            self::bono($cuentaId, self::centavos($b['monto']), 'bienvenida', $b['nombre'], now()->addDays((int) $b['dias']), "bienvenida:{$cuentaId}");
        }
    }

    /** Anula un bono (por ejemplo, el pago que lo originó se reembolsó): lo que le quedaba sin gastar se pierde. */
    public static function anularBono(int $bonoId, string $motivo): void
    {
        $cuentaId = DB::table('bonos')->where('id', $bonoId)->value('cuenta_id');
        if (! $cuentaId) {
            return;
        }
        DB::transaction(function () use ($bonoId, $cuentaId, $motivo) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first();
            $b = DB::table('bonos')->where('id', $bonoId)->lockForUpdate()->first();
            if ($b->anulado_en) {
                return;
            }
            $vigente = ! $b->vence_en || Carbon::parse($b->vence_en)->isFuture();
            $resto = $vigente ? self::centavos($b->restante) : 0;
            DB::table('bonos')->where('id', $bonoId)->update(['anulado_en' => now(), 'restante' => 0, 'motivo' => Str::limit($motivo, 197), 'updated_at' => now()]);
            if ($resto > 0) {
                self::registrar((int) $cuentaId, null, 'anulacion', "Bono anulado: {$motivo}", -$resto, 0, -$resto, self::centavos($c->saldo),
                    self::sumaBonos(self::bonosVigentes((int) $cuentaId)), "bono:{$bonoId}", "anulacion-bono:{$bonoId}");
            }
        }, 3);
    }

    /** Devuelve un cobro completo, cada parte al bolsillo del que salió. Una sola vez por cobro. */
    public static function devolver(int $movimientoId, string $concepto): int
    {
        $m = DB::table('movimientos')->find($movimientoId);
        if (! $m || $m->tipo !== 'cobro') {
            throw new ErrorUso('Solo se puede devolver un cobro', 409);
        }
        return DB::transaction(function () use ($m, $concepto) {
            $c = DB::table('cuentas')->where('id', $m->cuenta_id)->lockForUpdate()->first();
            if ($ya = DB::table('movimientos')->where('clave', "devolucion:{$m->id}")->value('id')) {
                return (int) $ya;
            }
            $partes = json_decode((string) $m->detalle, true) ?: [];
            foreach ($partes as $bonoId => $centavos) {
                $b = DB::table('bonos')->where('id', (int) $bonoId)->lockForUpdate()->first();
                if ($b && ! $b->anulado_en) {
                    DB::table('bonos')->where('id', $b->id)->update(['restante' => self::soles(self::centavos($b->restante) + (int) $centavos), 'updated_at' => now()]);
                }
            }
            $aSaldo = -self::centavos($m->de_saldo);
            $nuevo = self::centavos($c->saldo) + $aSaldo;
            DB::table('cuentas')->where('id', $m->cuenta_id)->update(['saldo' => self::soles($nuevo), 'updated_at' => now()]);
            return self::registrar((int) $m->cuenta_id, null, 'devolucion', $concepto, -self::centavos($m->monto), $aSaldo, -self::centavos($m->de_bonos),
                $nuevo, self::sumaBonos(self::bonosVigentes((int) $m->cuenta_id)), "movimiento:{$m->id}", "devolucion:{$m->id}");
        }, 3);
    }

    /**
     * Una recarga se reembolsó o tuvo contracargo: se descuenta del saldo recargado lo que quede de ella (sin dejarlo negativo).
     * Si ya se había gastado, se registra lo que no se pudo descontar. Una sola vez por pago.
     */
    public static function revertirRecarga(int $pagoId, string $concepto): void
    {
        $m = DB::table('movimientos')->where('clave', "pago:{$pagoId}")->first();
        if (! $m) {
            return;
        }
        DB::transaction(function () use ($m, $pagoId, $concepto) {
            $c = DB::table('cuentas')->where('id', $m->cuenta_id)->lockForUpdate()->first();
            if (DB::table('movimientos')->where('clave', "retiro:pago:{$pagoId}")->exists()) {
                return;
            }
            $recargado = self::centavos($m->monto);
            $quitar = min(self::centavos($c->saldo), $recargado);
            $nuevo = self::centavos($c->saldo) - $quitar;
            DB::table('cuentas')->where('id', $m->cuenta_id)->update(['saldo' => self::soles($nuevo), 'updated_at' => now()]);
            if ($quitar < $recargado) {
                Log::warning("Pago {$pagoId} revertido: ya se habían usado ".self::texto($recargado - $quitar)." de esa recarga");
            }
            self::registrar((int) $m->cuenta_id, null, 'retiro', $concepto.($quitar < $recargado ? ' (ya se había usado una parte)' : ''), -$quitar, -$quitar, 0,
                $nuevo, self::sumaBonos(self::bonosVigentes((int) $m->cuenta_id)), "pago:{$pagoId}", "retiro:pago:{$pagoId}");
        }, 3);
    }

    /** Ajuste del administrador: positivo suma al saldo recargado; negativo descuenta de él (sin dejarlo negativo). */
    public static function ajustar(int $cuentaId, int $centavos, string $motivo): int
    {
        $concepto = "Ajuste: {$motivo}";
        if ($centavos > 0) {
            return self::acreditar($cuentaId, null, $centavos, 'ajuste', $concepto, 'ajuste:'.Str::uuid());
        }
        return DB::transaction(function () use ($cuentaId, $centavos, $concepto) {
            $c = DB::table('cuentas')->where('id', $cuentaId)->lockForUpdate()->first() ?? throw new ErrorUso('Cuenta no encontrada', 404);
            $quitar = min(self::centavos($c->saldo), -$centavos);
            if ($quitar <= 0) {
                throw new ErrorUso('La cuenta no tiene saldo recargado para descontar.');
            }
            $nuevo = self::centavos($c->saldo) - $quitar;
            DB::table('cuentas')->where('id', $cuentaId)->update(['saldo' => self::soles($nuevo), 'updated_at' => now()]);
            return self::registrar($cuentaId, null, 'ajuste', $concepto, -$quitar, -$quitar, 0, $nuevo, self::sumaBonos(self::bonosVigentes($cuentaId)), null, 'ajuste:'.Str::uuid());
        }, 3);
    }

    /** Últimos movimientos de la cuenta, del más nuevo al más antiguo. */
    public static function movimientos(int $cuentaId, int $limite = 100): array
    {
        return DB::table('movimientos')->where('cuenta_id', $cuentaId)->orderByDesc('id')->limit($limite)->get()->map(fn ($m) => [
            'id' => $m->id, 'tipo' => $m->tipo, 'concepto' => $m->concepto, 'monto' => (float) $m->monto,
            'saldoDespues' => (float) $m->saldo_despues, 'bonosDespues' => (float) $m->bonos_despues, 'creadoEn' => Fechas::iso($m->creado_en),
        ])->all();
    }

    private static function registrar(int $cuentaId, ?int $userId, string $tipo, string $concepto, int $monto, int $deSaldo, int $deBonos,
        int $saldoDespues, int $bonosDespues, ?string $referencia, ?string $clave, array $detalle = []): int
    {
        return DB::table('movimientos')->insertGetId([
            'cuenta_id' => $cuentaId, 'user_id' => $userId, 'tipo' => $tipo, 'concepto' => Str::limit($concepto, 197),
            'monto' => self::soles($monto), 'de_saldo' => self::soles($deSaldo), 'de_bonos' => self::soles($deBonos),
            'saldo_despues' => self::soles($saldoDespues), 'bonos_despues' => self::soles($bonosDespues),
            'referencia' => $referencia, 'clave' => $clave, 'detalle' => $detalle ? json_encode($detalle) : null, 'creado_en' => now(),
        ]);
    }
}
