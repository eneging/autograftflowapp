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
 *  5. Ciclo del trabajo: el profesional pulsa «Iniciar» y después «Terminado»; el cliente confirma que se completó. Si
 *     el cliente no responde en «diasConfirmarEntrega» días desde «Terminado», se completa solo. Completado, los dos
 *     pueden calificarse (Cachuelo\Resenas).
 *  6. Cancelar: si cancela el cliente antes de «Iniciar», la comisión se devuelve sola; si cancela el profesional, no.
 *     Después de «Iniciar» no hay devolución automática: el profesional puede pedirla con un reporte que revisa la
 *     administración (Cachuelo\Reportes).
 *  7. Por hora, semana o mes, la comisión se calcula sobre el total estimado (precio × cantidad).
 *
 * Cada paso deja un aviso en el chat y una notificación para la otra persona (Cachuelo\Notificaciones).
 *
 * Orden de bloqueo en todas las operaciones: el trabajo, después el mensaje o el acuerdo, y al final la cuenta (Saldo).
 */
class Acuerdos
{
    /** Mantienen el trabajo reservado («acordado»): esperando el saldo del profesional o en curso. */
    public const VIGENTES = ['esperando_saldo', 'activo', 'iniciado', 'entregado'];

    /** Con la comisión cobrada: se comparten el nombre completo, el teléfono y la dirección permitida. */
    public const CON_CONTACTO = ['activo', 'iniciado', 'entregado', 'completado'];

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
            Notificaciones::crear(self::otro($c), 'propuesta', '💲 '.Validar::nombreCorto($u->name).' te envió una propuesta: '.Saldo::texto($total),
                "Por «{$t->titulo}». Acéptala, contraoferta o recházala desde la conversación.", "/app/mensajes/{$c->id}");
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
                Notificaciones::crear((int) $c->profesional_id, 'acuerdo', "⏳ {$cliente} aceptó tu propuesta: confírmala en {$horas} horas",
                    'Necesitas '.Saldo::texto($comision)." de saldo para la comisión. Recarga y confirma el acuerdo por «{$t->titulo}»; si no, el trabajo vuelve a publicarse.",
                    "/app/mensajes/{$c->id}", true);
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
     * Cancelar un acuerdo vigente. Si cancela el cliente antes de «Iniciar», la comisión vuelve al saldo del profesional;
     * si cancela el profesional, o el trabajo ya había empezado, no (en ese caso el motivo es obligatorio y el profesional
     * puede pedir la devolución con un reporte). El trabajo vuelve a publicarse.
     */
    public static function cancelar(User $u, int $acuerdoId, mixed $motivo): array
    {
        $a = self::delParticipante($u, $acuerdoId);
        $quien = (int) $a->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
        $motivo = Texto::linea($motivo, Catalogo::limite('motivoCancelar'));
        return DB::transaction(function () use ($u, $acuerdoId, $quien, $motivo) {
            $a = DB::table('acuerdos')->find($acuerdoId);
            $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
            $a = DB::table('acuerdos')->where('id', $acuerdoId)->lockForUpdate()->first();
            if (! in_array($a->estado, self::VIGENTES, true)) {
                throw new ErrorUso($a->estado === 'completado' ? 'Este trabajo ya se completó: si hubo un problema, repórtalo.' : 'Este acuerdo ya no está vigente', 409);
            }
            $empezado = in_array($a->estado, ['iniciado', 'entregado'], true);
            if ($empezado && mb_strlen($motivo) < 5) {
                throw new ErrorUso('Revisa los datos', 400, ['motivo' => 'El trabajo ya empezó: cuéntale a la otra persona por qué cancelas']);
            }
            $devolver = $a->estado === 'activo' && $quien === 'cliente' && $a->movimiento_id;
            if ($devolver) {
                Saldo::devolver((int) $a->movimiento_id, "Devolución de comisión: el cliente canceló «{$t->titulo}»");
            }
            DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'cancelado', 'cancelado_en' => now(), 'cancelado_por' => $quien,
                'motivo' => $motivo ?: null, 'devuelto' => (bool) $devolver, 'updated_at' => now()]);
            DB::table('mensajes')->where('id', $a->mensaje_id)->update(['estado' => 'cancelada', 'updated_at' => now()]);
            self::reabrir($t, $a->estado !== 'esperando_saldo' ? $a->conversacion_id : null);
            $nombre = Validar::nombreCorto($u->name);
            $nota = match (true) {
                (bool) $devolver => ' La comisión se devolvió al saldo del profesional.',
                $empezado && $quien === 'cliente' && $a->movimiento_id => ' Como el trabajo ya había empezado, la comisión no se devuelve sola: si corresponde, el profesional puede pedirla con «Reportar».',
                default => '',
            };
            Conversaciones::sistema($a->conversacion_id, "✖ {$nombre} canceló el acuerdo".($motivo ? ": «{$motivo}»" : '').'. El trabajo vuelve a estar publicado.'.$nota, $u->id);
            Notificaciones::crear((int) ($quien === 'cliente' ? $a->profesional_id : $a->cliente_id), 'acuerdo', "✖ {$nombre} canceló el acuerdo de «{$t->titulo}»",
                trim(($motivo ? "Motivo: «{$motivo}»." : '').$nota) ?: null, "/app/mensajes/{$a->conversacion_id}");
            return self::formato(DB::table('acuerdos')->find($a->id), $quien);
        }, 3);
    }

    /**
     * Ciclo del trabajo: el profesional pulsa «Iniciar» (activo → iniciado) y «Terminado» (→ entregado); el cliente
     * confirma que se completó (→ completado; también sin «Terminado», si el profesional no lo marcó). Repetir el mismo
     * paso no hace nada.
     */
    public static function avanzar(User $u, int $acuerdoId, string $accion): array
    {
        $a = self::delParticipante($u, $acuerdoId);
        $rol = (int) $a->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
        self::vencer($a->trabajo_id);
        [$desde, $hacia, $quien] = match ($accion) {
            'iniciar' => [['activo'], 'iniciado', 'profesional'],
            'entregar' => [['activo', 'iniciado'], 'entregado', 'profesional'],
            default => [['activo', 'iniciado', 'entregado'], 'completado', 'cliente'],
        };
        if ($rol !== $quien) {
            throw new ErrorUso($quien === 'profesional' ? 'Este paso lo marca el profesional' : 'Solo el cliente puede confirmar que el trabajo se completó', 403);
        }
        return DB::transaction(function () use ($u, $acuerdoId, $desde, $hacia, $rol) {
            $a = DB::table('acuerdos')->find($acuerdoId);
            $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
            $a = DB::table('acuerdos')->where('id', $acuerdoId)->lockForUpdate()->first();
            if ($a->estado === $hacia) {
                return self::formato($a, $rol);
            }
            if (! in_array($a->estado, $desde, true)) {
                throw new ErrorUso(match ($a->estado) {
                    'esperando_saldo' => 'Primero falta confirmar el acuerdo (la comisión del profesional)',
                    'entregado', 'iniciado' => $hacia === 'iniciado' ? 'El trabajo ya empezó' : 'Este paso ya se marcó',
                    'completado' => 'Este trabajo ya se completó',
                    default => 'Este acuerdo ya no está vigente',
                }, 409);
            }
            $pro = Validar::nombreCorto(DB::table('users')->where('id', $a->profesional_id)->value('name'));
            $url = "/app/mensajes/{$a->conversacion_id}";
            if ($hacia === 'completado') {
                DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'completado', 'completado_en' => now(), 'completado_por' => 'cliente', 'updated_at' => now()]);
                self::completar($a, $t, Validar::nombreCorto($u->name).' confirmó que el trabajo se completó.', $u->id);
            } elseif ($hacia === 'iniciado') {
                DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'iniciado', 'iniciado_en' => now(), 'updated_at' => now()]);
                Conversaciones::sistema($a->conversacion_id, "▶ {$pro} inició el trabajo.", $u->id);
                Notificaciones::crear((int) $a->cliente_id, 'trabajo', "▶ {$pro} inició «{$t->titulo}»", null, $url);
            } else {
                $dias = Catalogo::limite('diasConfirmarEntrega');
                DB::table('acuerdos')->where('id', $a->id)->update(['estado' => 'entregado', 'iniciado_en' => $a->iniciado_en ?? now(), 'entregado_en' => now(), 'updated_at' => now()]);
                Conversaciones::sistema($a->conversacion_id, "📦 {$pro} marcó el trabajo como terminado. Revisa que todo quedó bien y confírmalo aquí: "
                    ."si no respondes en {$dias} días, se da por completado.", $u->id);
                Notificaciones::crear((int) $a->cliente_id, 'trabajo', "📦 {$pro} terminó «{$t->titulo}»",
                    "Revisa que quedó bien y confírmalo desde la conversación. Si no respondes en {$dias} días, se da por completado.", $url, true);
            }
            return self::formato(DB::table('acuerdos')->find($a->id), $rol);
        }, 3);
    }

    /** Trabajo completado: sale de los acuerdos vigentes y los dos pueden calificarse. */
    private static function completar(object $a, object $t, string $como, ?int $actor): void
    {
        DB::table('trabajos')->where('id', $t->id)->update(['estado' => 'completado', 'updated_at' => now()]);
        $dias = Catalogo::limite('diasParaResenar');
        Conversaciones::sistema($a->conversacion_id, "✅ {$como} ¡Gracias por usar Cachuelo! Ya pueden calificarse: tienen {$dias} días.", $actor);
        $nombres = DB::table('users')->whereIn('id', [$a->cliente_id, $a->profesional_id])->pluck('name', 'id');
        foreach ([[(int) $a->cliente_id, (int) $a->profesional_id], [(int) $a->profesional_id, (int) $a->cliente_id]] as [$para, $otro]) {
            Notificaciones::crear($para, 'resena', "⭐ «{$t->titulo}» se completó: califica a ".Validar::nombreCorto($nombres[$otro] ?? ''),
                "Tienes {$dias} días. Las reseñas se publican cuando califican los dos.", '/app/resenas');
        }
    }

    /**
     * Plazos que vencen solos: los acuerdos que esperaban saldo y pasaron su plazo (el trabajo vuelve a publicarse) y los
     * trabajos marcados como terminados sin respuesta del cliente en «diasConfirmarEntrega» días (se completan). Lo
     * llaman la tarea programada (cachuelo:mantenimiento) y, por si el cron se atrasa, la lista y cada conversación al
     * abrirse.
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
                foreach ([(int) $a->cliente_id, (int) $a->profesional_id] as $para) {
                    Notificaciones::crear($para, 'acuerdo', "⌛ El acuerdo de «{$t->titulo}» venció", 'No se completó el saldo para la comisión a tiempo. El trabajo volvió a publicarse.', "/app/mensajes/{$a->conversacion_id}");
                }
                return 1;
            }, 3);
        }

        $dias = Catalogo::limite('diasConfirmarEntrega');
        $ids = DB::table('acuerdos')->where('estado', 'entregado')->where('entregado_en', '<=', now()->subDays($dias))
            ->when($trabajoId, fn ($q) => $q->where('trabajo_id', $trabajoId))->orderBy('id')->limit($limite)->pluck('id');
        foreach ($ids as $id) {
            $vencidos += DB::transaction(function () use ($id, $dias) {
                $a = DB::table('acuerdos')->find($id);
                $t = DB::table('trabajos')->where('id', $a->trabajo_id)->lockForUpdate()->first();
                $a = DB::table('acuerdos')->where('id', $id)->lockForUpdate()->first();
                if ($a->estado !== 'entregado' || now()->subDays($dias)->lt($a->entregado_en)) {
                    return 0;
                }
                DB::table('acuerdos')->where('id', $id)->update(['estado' => 'completado', 'completado_en' => now(), 'completado_por' => 'sistema', 'updated_at' => now()]);
                self::completar($a, $t, "Pasaron {$dias} días desde que se marcó como terminado sin observaciones: el trabajo se dio por completado.", null);
                return 1;
            }, 3);
        }
        return $vencidos;
    }

    /** El acuerdo, si la persona participa en él (404 si no). */
    private static function delParticipante(User $u, int $acuerdoId): object
    {
        $a = DB::table('acuerdos')->find($acuerdoId);
        if (! $a || ! in_array((int) $u->id, [(int) $a->cliente_id, (int) $a->profesional_id], true)) {
            throw new ErrorUso('Acuerdo no encontrado', 404);
        }
        return $a;
    }

    /** La otra persona de una conversación (con «rol» de Conversaciones::participante). */
    private static function otro(object $c): int
    {
        return (int) ($c->rol === 'cliente' ? $c->profesional_id : $c->cliente_id);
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
        if ($t->estado !== 'publicado') {
            throw new ErrorUso('Este trabajo ya se completó', 409);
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
        $precio = Saldo::texto(Saldo::centavos($a->precio));
        Conversaciones::sistema($a->conversacion_id, "🤝 ¡Acuerdo cerrado por {$precio}! "
            .'Ya pueden ver los datos de contacto del otro. Coordinen aquí la fecha y los detalles. Cuando empiece, el profesional pulsa «Iniciar».', $actor);
        $para = $actor === (int) $a->cliente_id ? (int) $a->profesional_id : (int) $a->cliente_id;
        Notificaciones::crear($para, 'acuerdo', "🤝 ¡Acuerdo cerrado por {$precio}!", "«{$t->titulo}»: ya pueden ver los datos de contacto del otro.",
            "/app/mensajes/{$a->conversacion_id}");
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
            'iniciadoEn' => Fechas::iso($a->iniciado_en), 'entregadoEn' => Fechas::iso($a->entregado_en),
            'completadoEn' => Fechas::iso($a->completado_en), 'completadoPor' => $a->completado_por,
            // Hasta cuándo puede el cliente revisar el trabajo terminado antes de que se complete solo.
            'confirmarAntes' => $a->estado === 'entregado' && $a->entregado_en
                ? Fechas::iso(\Illuminate\Support\Carbon::parse($a->entregado_en)->addDays(Catalogo::limite('diasConfirmarEntrega'))) : null,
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
        $nombre = DB::table('users')->where('id', $otroId)->value('name');
        // Un negocio verificado: su nombre comercial y, al lado, el de la persona que atiende.
        if ($soyCliente && $perfil && $perfil->tipo === 'negocio' && $perfil->verificado && $perfil->nombre_negocio) {
            $nombre = "{$perfil->nombre_negocio} · {$nombre}";
        }
        return [
            'nombre' => $nombre,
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
        $completados = $filas->where('estado', 'completado')->pluck('id')->all();
        $misResenas = $completados ? DB::table('resenas')->whereIn('acuerdo_id', $completados)->where('autor_id', $u->id)->pluck('estrellas', 'acuerdo_id')->all() : [];
        $limite = now()->subDays(Catalogo::limite('diasParaResenar'));
        return ['acuerdos' => $filas->map(function ($a) use ($u, $misResenas, $limite) {
            $rol = (int) $a->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
            $nombre = $rol === 'cliente' ? $a->profesional_nombre : $a->cliente_nombre;
            $completado = $a->estado === 'completado';
            return [...self::formato($a, $rol), 'rol' => $rol,
                'trabajo' => ['id' => (int) $a->trabajo_id, 'titulo' => $a->titulo, 'lugarTexto' => $a->lugar_texto],
                'otro' => ['id' => (int) ($rol === 'cliente' ? $a->profesional_id : $a->cliente_id),
                    'nombre' => in_array($a->estado, self::CON_CONTACTO, true) ? $nombre : Validar::nombreCorto($nombre),
                    'avatar' => $rol === 'cliente' ? $a->profesional_avatar : $a->cliente_avatar],
                // Mi reseña: las estrellas que puse, o si todavía puedo calificar.
                'miResena' => $completado && isset($misResenas[$a->id]) ? (int) $misResenas[$a->id] : null,
                'puedoResenar' => $completado && ! isset($misResenas[$a->id]) && $a->completado_en && $limite->lt($a->completado_en),
            ];
        })->all()];
    }
}
