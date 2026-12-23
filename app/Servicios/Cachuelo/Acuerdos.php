<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Saldo;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Propuestas y acuerdos de Cachuelo (sección 5 de docs/plan-cachuelo.md). Negociar es gratis; solo el profesional paga
 * una comisión (Saldo::comision) cuando el acuerdo se cierra:
 *
 *  1. Cualquiera de los dos propone un precio. Una propuesta nueva reemplaza a la propia que seguía pendiente y deja
 *     como «contraofertada» la de la otra persona: en cada conversación hay a lo sumo una pendiente.
 *  2. Para enviar o aceptar una propuesta, el profesional necesita saldo para la comisión de ese precio.
 *  3. Al aceptar, se cobra la comisión y el acuerdo queda activo: el trabajo pasa a «acordado», se cierran las
 *     propuestas de las demás conversaciones del trabajo y se comparten los datos de contacto.
 *  4. Si acepta el cliente y al profesional ya no le alcanza, el acuerdo espera saldo 24 horas (el trabajo queda
 *     reservado). Si no paga a tiempo, vence y el trabajo vuelve a publicarse.
 *  5. Si el cliente cancela, la comisión se devuelve sola (la Fase 5 lo limitará a antes de «Iniciar»); si cancela el
 *     profesional, no se devuelve.
 *  6. Por hora, semana o mes, la comisión se calcula sobre el total estimado (precio × cantidad).
 *
 * Orden de bloqueo en todas las operaciones: el trabajo, después el mensaje o el acuerdo, y al final la cuenta (Saldo).
 */
class Acuerdos
{
    public const VIGENTES = ['esperando_saldo', 'activo'];

    /** Formas de pago con cantidad estimada (horas, semanas o meses). */
    public const CON_CANTIDAD = ['hora', 'semana', 'mes'];

    private const UNIDADES = ['hora' => ['hora', 'horas'], 'semana' => ['semana', 'semanas'], 'mes' => ['mes', 'meses']];

    // ------------------------------------------------------------------ propuestas

    public static function proponer(User $u, int $conversacionId, array $e): array
    {
        $c = Conversaciones::participante($u, $conversacionId);
        $max = Catalogo::limite('presupuestoMaximo');
        $maxCantidad = Catalogo::limite('cantidadMaxima');
        $formas = array_values(array_diff(Catalogo::ids('formasPago'), ['convenir']));
        $v = Validar::datos($e, [
            'precio' => "required|numeric|min:1|max:{$max}",
            'formaPago' => 'required|in:'.implode(',', $formas),
            'cantidad' => "nullable|integer|min:1|max:{$maxCantidad}",
            'nota' => 'nullable|string',
        ], [
            'precio.*' => "Escribe un precio de 1 a {$max}",
            'formaPago.*' => 'Elige cómo se paga',
            'cantidad.*' => "Escribe una cantidad de 1 a {$maxCantidad}",
        ]);
        $cantidad = in_array($v['formaPago'], self::CON_CANTIDAD, true) ? (int) ($v['cantidad'] ?? 0) : 1;
        if ($cantidad < 1) {
            throw new ErrorUso('Revisa los datos', 400, ['cantidad' => 'Escribe cuántas '.self::UNIDADES[$v['formaPago']][1].' calculas']);
        }
        $precio = Saldo::centavos($v['precio']);
        $total = $precio * $cantidad;
        if ($total > $max * 100) {
            throw new ErrorUso('Revisa los datos', 400, ['cantidad' => 'El total no puede pasar de '.Saldo::texto($max * 100)]);
        }
        $nota = Texto::parrafo($v['nota'] ?? '', Catalogo::limite('notaPropuesta'));

        return DB::transaction(function () use ($u, $c, $v, $precio, $cantidad, $total, $nota) {
            $t = DB::table('trabajos')->where('id', $c->trabajo_id)->lockForUpdate()->first();
            self::exigirPublicado($t);
            if ($c->rol === 'profesional') {
                self::exigirSaldo((int) $u->cuenta_id, Saldo::comision($total), 'Para enviar esta propuesta');
            }
            DB::table('mensajes')->where('conversacion_id', $c->id)->where('tipo', 'propuesta')->where('estado', 'pendiente')
                ->update(['estado' => DB::raw('case when user_id = '.(int) $u->id." then 'reemplazada' else 'contraofertada' end"), 'updated_at' => now()]);
            $id = Conversaciones::insertar($c->id, $u->id, ['tipo' => 'propuesta', 'texto' => $nota ?: null, 'precio' => Saldo::soles($precio),
                'forma_pago' => $v['formaPago'], 'cantidad' => $cantidad, 'total' => Saldo::soles($total), 'estado' => 'pendiente']);
            return Conversaciones::formatoMensaje(DB::table('mensajes')->find($id), $u->id);
        }, 3);
    }

    /** Rechazar (quien la recibió) o retirar (quien la envió) una propuesta pendiente. */
    public static function responder(User $u, int $conversacionId, int $mensajeId, string $accion): array
    {
        $c = Conversaciones::participante($u, $conversacionId);
        return DB::transaction(function () use ($u, $c, $mensajeId, $accion) {
            $m = self::propuesta($c->id, $mensajeId);
            $mia = (int) $m->user_id === (int) $u->id;
            if ($accion === 'retirar' && ! $mia) {
                throw new ErrorUso('Solo quien envió la propuesta puede retirarla', 403);
            }
            if ($accion === 'rechazar' && $mia) {
                throw new ErrorUso('No puedes rechazar tu propia propuesta: puedes retirarla', 409);
            }
            DB::table('mensajes')->where('id', $m->id)->update(['estado' => $accion === 'retirar' ? 'retirada' : 'rechazada', 'updated_at' => now()]);
            Conversaciones::sistema($c->id, Validar::nombreCorto($u->name).($accion === 'retirar' ? ' retiró su propuesta.' : ' rechazó la propuesta.'), $u->id);
            return ['estado' => $accion === 'retirar' ? 'retirada' : 'rechazada'];
        }, 3);
    }

    /**
     * Aceptar la propuesta de la otra persona. Si acepta el profesional, se cobra la comisión en el momento (402 si no le
     * alcanza). Si acepta el cliente y al profesional no le alcanza, el acuerdo espera su saldo 24 horas.
     */
    public static function aceptar(User $u, int $conversacionId, int $mensajeId): array
    {
        $c = Conversaciones::participante($u, $conversacionId);
        self::vencer($c->trabajo_id);
        return DB::transaction(function () use ($u, $c, $mensajeId) {
            $t = DB::table('trabajos')->where('id', $c->trabajo_id)->lockForUpdate()->first();
            $m = self::propuesta($c->id, $mensajeId);
            if ((int) $m->user_id === (int) $u->id) {
                throw new ErrorUso('No puedes aceptar tu propia propuesta: espera la respuesta de la otra persona', 409);
            }
            self::exigirPublicado($t);
            $total = Saldo::centavos($m->total);
            $comision = Saldo::comision($total);
            $porcentaje = (float) Saldo::tarifas()['comision']['porcentaje'];
            $horas = Catalogo::limite('horasEsperaSaldo');
            $id = DB::table('acuerdos')->insertGetId([
                'trabajo_id' => $t->id, 'conversacion_id' => $c->id, 'mensaje_id' => $m->id, 'cliente_id' => $c->cliente_id, 'profesional_id' => $c->profesional_id,
                'precio' => Saldo::soles($total), 'forma_pago' => $m->forma_pago, 'cantidad' => (int) $m->cantidad, 'porcentaje' => $porcentaje,
                'comision' => Saldo::soles($comision), 'estado' => 'esperando_saldo', 'vence_en' => now()->addHours($horas),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('mensajes')->where('id', $m->id)->update(['estado' => 'aceptada', 'updated_at' => now()]);
            DB::table('trabajos')->where('id', $t->id)->update(['estado' => 'acordado', 'updated_at' => now()]);
            $a = DB::table('acuerdos')->find($id);

            $movimiento = self::intentarCobro($a, $t, $c->rol === 'profesional' ? 'Para aceptar esta propuesta' : null);
            if ($movimiento) {
                self::activar($a, $movimiento, $t, $u->id);
            } else {
                $cliente = Validar::nombreCorto(DB::table('users')->where('id', $c->cliente_id)->value('name'));
                $pro = Validar::nombreCorto(DB::table('users')->where('id', $c->profesional_id)->value('name'));
                Conversaciones::sistema($c->id, "⏳ {$cliente} aceptó la propuesta de ".Saldo::texto($total).". El acuerdo se confirma cuando {$pro} "
                    ."tenga saldo para la comisión: tiene {$horas} horas. Mientras, el trabajo queda reservado.", $u->id);
            }
            return self::formato(DB::table('acuerdos')->find($id), $c->rol);
        }, 3);
    }

    /** El profesional paga la comisión de un acuerdo que esperaba su saldo. */
    public static function pagar(User $u, int $acuerdoId): array
    {
        $a = DB::table('acuerdos')->find($acuerdoId);
        if (! $a || (int) $a->profesional_id !== (int) $u->id) {
            throw new ErrorUso('Acuerdo no encontrado', 404);
        }
        self::vencer($a->trabajo_id);
        return DB::transaction(function () use ($u, $acuerdoId) {
            $a = DB::table('acuerdos')->find($acuerdoId);
            $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
            $a = DB::table('acuerdos')->where('id', $acuerdoId)->lockForUpdate()->first();
            if ($a->estado === 'activo') {
                return self::formato($a, 'profesional');
            }
            if ($a->estado !== 'esperando_saldo') {
                throw new ErrorUso($a->estado === 'vencido' ? 'Este acuerdo venció: el trabajo volvió a publicarse.' : 'Este acuerdo se canceló.', 409);
            }
            if (now()->gte($a->vence_en)) {
                throw new ErrorUso('Este acuerdo venció: el plazo para la comisión ya pasó.', 409);
            }
            self::activar($a, self::intentarCobro($a, $t, 'Para confirmar el acuerdo'), $t, $u->id);
            return self::formato(DB::table('acuerdos')->find($acuerdoId), 'profesional');
        }, 3);
    }

    /**
     * Cancelar un acuerdo vigente. Si cancela el cliente, la comisión vuelve al saldo del profesional; si cancela el
     * profesional, no. El trabajo vuelve a publicarse.
     */
    public static function cancelar(User $u, int $acuerdoId, mixed $motivo): array
    {
        $a = DB::table('acuerdos')->find($acuerdoId);
        if (! $a || ! in_array((int) $u->id, [(int) $a->cliente_id, (int) $a->profesional_id], true)) {
            throw new ErrorUso('Acuerdo no encontrado', 404);
        }
        $quien = (int) $a->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
        $motivo = Texto::linea($motivo, 200);
        return DB::transaction(function () use ($u, $acuerdoId, $quien, $motivo) {
            $a = DB::table('acuerdos')->find($acuerdoId);
            $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
            $a = DB::table('acuerdos')->where('id', $acuerdoId)->lockForUpdate()->first();
            if (! in_array($a->estado, self::VIGENTES, true)) {
                throw new ErrorUso('Este acuerdo ya no está vigente', 409);
            }
            $devolver = $a->estado === 'activo' && $quien === 'cliente' && $a->movimiento_id;
            if ($devolver) {
                Saldo::devolver((int) $a->movimiento_id, "Devolución de comisión: el cliente canceló «{$t->titulo}»");
            }
            DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'cancelado', 'cancelado_en' => now(), 'cancelado_por' => $quien,
                'motivo' => $motivo ?: null, 'devuelto' => (bool) $devolver, 'updated_at' => now()]);
            DB::table('mensajes')->where('id', $a->mensaje_id)->update(['estado' => 'cancelada', 'updated_at' => now()]);
            self::reabrir($t, $a->estado === 'activo' ? $a->conversacion_id : null);
            Conversaciones::sistema($a->conversacion_id, '✖ '.Validar::nombreCorto($u->name).' canceló el acuerdo'.($motivo ? ": «{$motivo}»" : '')
                .'. El trabajo vuelve a estar publicado.'.($devolver ? ' La comisión se devolvió al saldo del profesional.' : ''), $u->id);
            return self::formato(DB::table('acuerdos')->find($a->id), $quien);
        }, 3);
    }

    /**
     * Vence los acuerdos que esperaban saldo y pasaron su plazo: el trabajo vuelve a publicarse. Lo llaman el comando
     * programado (cachuelo:vencer-acuerdos) y, por si el cron se atrasa, la lista y cada conversación al abrirse.
     */
    public static function vencer(?int $trabajoId = null, int $limite = 50): int
    {
        $ids = DB::table('acuerdos')->where('estado', 'esperando_saldo')->where('vence_en', '<=', now())
            ->when($trabajoId, fn ($q) => $q->where('trabajo_id', $trabajoId))->orderBy('id')->limit($limite)->pluck('id');
        $vencidos = 0;
        foreach ($ids as $id) {
            $vencidos += DB::transaction(function () use ($id) {
                $a = DB::table('acuerdos')->find($id);
                $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
                $a = DB::table('acuerdos')->where('id', $id)->lockForUpdate()->first();
                if ($a->estado !== 'esperando_saldo' || now()->lt($a->vence_en)) {
                    return 0;
                }
                DB::table('acuerdos')->where('id', $id)->update(['estado' => 'vencido', 'cancelado_en' => now(), 'cancelado_por' => 'sistema', 'updated_at' => now()]);
                DB::table('mensajes')->where('id', $a->mensaje_id)->update(['estado' => 'vencida', 'updated_at' => now()]);
                self::reabrir($t, null);
                Conversaciones::sistema($a->conversacion_id, '⌛ El acuerdo venció: no se completó el saldo para la comisión a tiempo. El trabajo vuelve a estar publicado.');
                return 1;
            }, 3);
        }
        return $vencidos;
    }

    // ------------------------------------------------------------------ ayudas

    private static function propuesta(int $conversacionId, int $mensajeId): object
    {
        $m = DB::table('mensajes')->where('id', $mensajeId)->where('conversacion_id', $conversacionId)->where('tipo', 'propuesta')->lockForUpdate()->first();
        if (! $m) {
            throw new ErrorUso('Propuesta no encontrada', 404);
        }
        if ($m->estado !== 'pendiente') {
            throw new ErrorUso('Esta propuesta ya no está vigente', 409);
        }
        return $m;
    }

    private static function exigirPublicado(?object $t): void
    {
        if (! $t || $t->estado === 'cerrado') {
            throw new ErrorUso('El cliente cerró este trabajo', 409);
        }
        if ($t->estado === 'acordado') {
            throw new ErrorUso('Este trabajo ya tiene un acuerdo', 409);
        }
    }

    /** 402 con lo que falta, como Saldo::cobrar, pero diciendo para qué es. */
    private static function exigirSaldo(int $cuentaId, int $comision, string $para): void
    {
        $disponible = Saldo::disponible($cuentaId)['total'];
        if ($disponible < $comision) {
            throw self::faltaSaldo($comision, $disponible, $para);
        }
    }

    private static function faltaSaldo(int $comision, int $disponible, string $para): ErrorUso
    {
        $pct = Saldo::tarifas()['comision']['porcentaje'];
        return new ErrorUso("{$para} necesitas ".Saldo::texto($comision)." de saldo para la comisión ({$pct} %) y tienes ".Saldo::texto($disponible).'. Recarga para continuar.', 402, [], [
            'saldo' => ['costo' => Saldo::soles($comision), 'disponible' => Saldo::soles($disponible), 'falta' => Saldo::soles($comision - $disponible)],
        ]);
    }

    /**
     * Cobra la comisión al profesional. Si no le alcanza: con $para (lo intenta el profesional) lanza 402; sin $para
     * (aceptó el cliente) devuelve null y el acuerdo sigue esperando saldo.
     */
    private static function intentarCobro(object $a, object $t, ?string $para): ?int
    {
        $cuentaId = (int) DB::table('users')->where('id', $a->profesional_id)->value('cuenta_id');
        try {
            return Saldo::cobrar($cuentaId, (int) $a->profesional_id, Saldo::centavos($a->comision), "Comisión Cachuelo: {$t->titulo}",
                "comision:acuerdo-{$a->id}", "acuerdo:{$a->id}");
        } catch (ErrorUso $e) {
            if ($e->estado !== 402) {
                throw $e;
            }
            if ($para !== null) {
                throw self::faltaSaldo(Saldo::centavos($a->comision), Saldo::disponible($cuentaId)['total'], $para);
            }
            return null;
        }
    }

    /** Comisión cobrada: el acuerdo queda activo y las demás conversaciones del trabajo se enteran. $actor: quien aceptó o pagó. */
    private static function activar(object $a, int $movimientoId, object $t, int $actor): void
    {
        DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'activo', 'movimiento_id' => $movimientoId, 'cobrado_en' => now(),
            'vence_en' => null, 'updated_at' => now()]);
        $otras = DB::table('conversaciones')->where('trabajo_id', $a->trabajo_id)->where('id', '!=', $a->conversacion_id)->pluck('id');
        if ($otras->isNotEmpty()) {
            DB::table('mensajes')->whereIn('conversacion_id', $otras)->where('tipo', 'propuesta')->where('estado', 'pendiente')
                ->update(['estado' => 'cerrada', 'updated_at' => now()]);
            foreach ($otras as $otra) {
                Conversaciones::sistema($otra, "El cliente cerró un acuerdo con otro profesional para «{$t->titulo}». ¡Gracias por tu interés!", (int) $a->cliente_id);
            }
        }
        Conversaciones::sistema($a->conversacion_id, '🤝 ¡Acuerdo cerrado por '.Saldo::texto(Saldo::centavos($a->precio)).'! '
            .'Ya pueden ver los datos de contacto del otro. Coordinen aquí la fecha y los detalles.', $actor);
    }

    /** El trabajo vuelve a publicarse; si las demás conversaciones sabían del acuerdo, se les avisa. */
    private static function reabrir(object $t, ?int $conversacionDelAcuerdo): void
    {
        if ($t->estado === 'acordado') {
            DB::table('trabajos')->where('id', $t->id)->update(['estado' => 'publicado', 'updated_at' => now()]);
        }
        if ($conversacionDelAcuerdo) {
            foreach (DB::table('conversaciones')->where('trabajo_id', $t->id)->where('id', '!=', $conversacionDelAcuerdo)->pluck('id') as $otra) {
                Conversaciones::sistema($otra, "El trabajo «{$t->titulo}» volvió a estar disponible: puedes enviar una propuesta.", (int) $t->user_id);
            }
        }
    }

    // ------------------------------------------------------------------ leer

    /** El acuerdo más reciente de una conversación (vigente o no), o null. */
    public static function deConversacion(int $conversacionId): ?object
    {
        return DB::table('acuerdos')->where('conversacion_id', $conversacionId)->orderByDesc('id')->first();
    }

    public static function vigenteDelTrabajo(int $trabajoId): ?object
    {
        return DB::table('acuerdos')->where('trabajo_id', $trabajoId)->whereIn('estado', self::VIGENTES)->orderByDesc('id')->first();
    }

    /** Un acuerdo como lo ve cada uno. La comisión solo la ve el profesional (la paga él). */
    public static function formato(object $a, string $rol): array
    {
        $pro = $rol === 'profesional';
        return [
            'id' => (int) $a->id, 'estado' => $a->estado, 'conversacionId' => (int) $a->conversacion_id, 'trabajoId' => (int) $a->trabajo_id,
            'precio' => (float) $a->precio, 'formaPago' => $a->forma_pago, 'cantidad' => (int) $a->cantidad,
            'comision' => $pro ? (float) $a->comision : null, 'porcentaje' => $pro ? (float) $a->porcentaje : null,
            'venceEn' => Fechas::iso($a->vence_en), 'cobradoEn' => Fechas::iso($a->cobrado_en), 'canceladoEn' => Fechas::iso($a->cancelado_en),
            'canceladoPor' => $a->cancelado_por, 'motivo' => $a->motivo, 'devuelto' => (bool) $a->devuelto, 'creadoEn' => Fechas::iso($a->created_at),
        ];
    }

    /**
     * Lo que se comparte con un acuerdo activo: el nombre completo y el teléfono de la otra persona, y la dirección que
     * permitió compartir («al confirmar un acuerdo» o «visible para todos»): la del trabajo para el profesional y la
     * del perfil del profesional para el cliente.
     */
    public static function contacto(object $c, User $u): array
    {
        $soyCliente = $c->rol === 'cliente';
        $otroId = (int) ($soyCliente ? $c->profesional_id : $c->cliente_id);
        $perfil = Perfiles::fila($otroId);
        $t = DB::table('trabajos')->where('id', $c->trabajo_id)->first(['direccion', 'direccion_visible', 'lugar_texto']);
        $comparte = fn ($visible) => in_array($visible, ['acuerdo', 'publica'], true);
        $direccion = $soyCliente
            ? ($perfil && $comparte($perfil->direccion_visible) ? $perfil->direccion : null)
            : ($comparte($t->direccion_visible) ? $t->direccion : null);
        return [
            'nombre' => DB::table('users')->where('id', $otroId)->value('name'),
            'telefono' => $perfil->telefono ?? null,
            'direccion' => $direccion,
            'lugarTexto' => $soyCliente ? ($perfil->lugar_texto ?? null) : $t->lugar_texto,
            // Para avisarle a la persona si no dejó un teléfono en su perfil.
            'miTelefono' => (bool) (Perfiles::fila($u->id)->telefono ?? null),
        ];
    }

    /** Los acuerdos de la persona (como cliente o profesional), el más reciente primero. */
    public static function mios(User $u): array
    {
        self::vencer();
        $filas = DB::table('acuerdos as a')->join('trabajos as t', 't.id', '=', 'a.trabajo_id')
            ->join('users as cu', 'cu.id', '=', 'a.cliente_id')->join('users as pu', 'pu.id', '=', 'a.profesional_id')
            ->where(fn ($w) => $w->where('a.cliente_id', $u->id)->orWhere('a.profesional_id', $u->id))
            ->orderByDesc('a.id')->limit(200)
            ->get(['a.*', 't.titulo', 't.lugar_texto', 'cu.name as cliente_nombre', 'cu.avatar as cliente_avatar', 'pu.name as profesional_nombre', 'pu.avatar as profesional_avatar']);
        return ['acuerdos' => $filas->map(function ($a) use ($u) {
            $rol = (int) $a->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
            $nombre = $rol === 'cliente' ? $a->profesional_nombre : $a->cliente_nombre;
            return [...self::formato($a, $rol), 'rol' => $rol,
                'trabajo' => ['id' => (int) $a->trabajo_id, 'titulo' => $a->titulo, 'lugarTexto' => $a->lugar_texto],
                'otro' => ['id' => (int) ($rol === 'cliente' ? $a->profesional_id : $a->cliente_id),
                    'nombre' => $a->estado === 'activo' ? $nombre : Validar::nombreCorto($nombre),
                    'avatar' => $rol === 'cliente' ? $a->profesional_avatar : $a->cliente_avatar],
            ];
        })->all()];
    }
}
