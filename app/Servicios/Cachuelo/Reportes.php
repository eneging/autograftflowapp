<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Saldo;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Reportes de Cachuelo: cualquiera con cuenta puede reportar una publicación, una conversación, un acuerdo, una reseña
 * o un perfil (posible estafa, contenido ofensivo, trabajo ilegal, incumplimiento…). El profesional también pide aquí
 * la devolución de la comisión de un trabajo que ya había empezado (sección 5 del plan: después de «Iniciar», solo con
 * un reporte que revisa la administración).
 *
 * La administración (/admin/cachuelo) los revisa con su contexto y puede devolver la comisión, retirar la publicación,
 * ocultar la reseña o suspender a la persona de Cachuelo. Quien reportó recibe la respuesta en la campana.
 */
class Reportes
{
    private const POR_PAGINA = 50;

    /** Lo que se puede reportar: el campo que llega de la página y su columna. */
    private const OBJETOS = ['trabajoId' => 'trabajo_id', 'conversacionId' => 'conversacion_id', 'acuerdoId' => 'acuerdo_id', 'resenaId' => 'resena_id', 'perfilId' => 'reportado_id'];

    public static function crear(User $u, array $e): array
    {
        $motivos = Catalogo::ids('motivosReporte');
        $max = Catalogo::limite('detalleReporte');
        $v = Validar::datos($e, [
            'motivo' => 'required|in:'.implode(',', $motivos), 'detalle' => 'nullable|string',
            'trabajoId' => 'nullable|integer', 'conversacionId' => 'nullable|integer', 'acuerdoId' => 'nullable|integer',
            'resenaId' => 'nullable|integer', 'perfilId' => 'nullable|integer',
        ], ['motivo.*' => 'Elige el motivo del reporte']);
        $detalle = Texto::parrafo($v['detalle'] ?? '', $max + 1);
        if (mb_strlen($detalle) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['detalle' => "Máximo {$max} caracteres"]);
        }
        $objetos = array_filter(array_intersect_key($v, self::OBJETOS), fn ($x) => $x !== null);
        if (count($objetos) !== 1) {
            throw new ErrorUso('Indica qué quieres reportar', 400);
        }
        $campo = array_key_first($objetos);
        $columnas = self::objeto($u, $campo, (int) $objetos[$campo], $v['motivo']);
        if ($v['motivo'] === 'devolucion' || $v['motivo'] === 'otro' || $v['motivo'] === 'incumplio') {
            if ($detalle === '') {
                throw new ErrorUso('Revisa los datos', 400, ['detalle' => 'Cuéntanos qué pasó para poder revisarlo']);
            }
        }

        $limite = Catalogo::limite('reportesPorDia');
        if (DB::table('reportes')->where('user_id', $u->id)->where('created_at', '>=', now()->subDay())->count() >= $limite) {
            throw new ErrorUso("Ya enviaste {$limite} reportes en las últimas 24 horas. Si es urgente, escríbenos por el Libro de Reclamaciones.", 429);
        }
        // Un reporte abierto por persona, motivo y objeto (reportar un perfil no choca con reportar una publicación suya).
        $clave = self::OBJETOS[$campo];
        $ya = DB::table('reportes')->where('user_id', $u->id)->where('estado', 'recibido')->where('motivo', $v['motivo'])
            ->where($clave, $columnas[$clave])
            ->when($campo === 'perfilId', fn ($q) => $q->whereNull('trabajo_id')->whereNull('resena_id'))
            ->when($campo === 'trabajoId', fn ($q) => $q->whereNull('conversacion_id'))
            ->when($campo === 'conversacionId', fn ($q) => $q->whereNull('acuerdo_id'))
            ->value('id');
        if ($ya) {
            throw new ErrorUso('Ya nos enviaste un reporte sobre esto: lo estamos revisando y te avisaremos en la campana.', 409);
        }
        $id = DB::table('reportes')->insertGetId([...$columnas, 'user_id' => $u->id, 'motivo' => $v['motivo'], 'detalle' => $detalle ?: null,
            'estado' => 'recibido', 'created_at' => now(), 'updated_at' => now()]);
        return ['id' => $id, 'estado' => 'recibido'];
    }

    /** Comprueba que la persona puede reportar eso y arma las columnas (lo reportado y quién es responsable). */
    private static function objeto(User $u, string $campo, int $id, string $motivo): array
    {
        $yo = (int) $u->id;
        $noEncontrado = new ErrorUso('No encontramos lo que quieres reportar', 404);
        if ($motivo === 'devolucion' && $campo !== 'acuerdoId') {
            throw new ErrorUso('La devolución de la comisión se pide desde el acuerdo', 400);
        }
        switch ($campo) {
            case 'trabajoId':
                $t = DB::table('trabajos')->where('id', $id)->first(['id', 'user_id', 'estado', 'privado']);
                $participa = $t && DB::table('conversaciones')->where('trabajo_id', $id)->where('profesional_id', $yo)->exists();
                if (! $t || (($t->estado !== 'publicado' || $t->privado) && ! $participa)) {
                    throw $noEncontrado;
                }
                if ((int) $t->user_id === $yo) {
                    throw new ErrorUso('Esta publicación es tuya', 409);
                }
                return ['trabajo_id' => $id, 'reportado_id' => (int) $t->user_id];
            case 'conversacionId':
                $c = Conversaciones::participante($u, $id);
                return ['conversacion_id' => $id, 'trabajo_id' => (int) $c->trabajo_id, 'reportado_id' => (int) ($c->rol === 'cliente' ? $c->profesional_id : $c->cliente_id)];
            case 'acuerdoId':
                $a = DB::table('acuerdos')->find($id);
                if (! $a || ! in_array($yo, [(int) $a->cliente_id, (int) $a->profesional_id], true)) {
                    throw $noEncontrado;
                }
                $soyPro = (int) $a->profesional_id === $yo;
                if ($motivo === 'devolucion') {
                    if (! $soyPro) {
                        throw new ErrorUso('La devolución de la comisión la pide el profesional', 403);
                    }
                    if (! $a->movimiento_id || $a->devuelto) {
                        throw new ErrorUso($a->devuelto ? 'La comisión de este acuerdo ya se devolvió' : 'En este acuerdo no se cobró comisión', 409);
                    }
                }
                return ['acuerdo_id' => $id, 'conversacion_id' => (int) $a->conversacion_id, 'trabajo_id' => (int) $a->trabajo_id,
                    'reportado_id' => (int) ($soyPro ? $a->cliente_id : $a->profesional_id)];
            case 'resenaId':
                $r = DB::table('resenas')->find($id);
                if (! $r || $r->oculta || (now()->lt($r->visible_desde) && (int) $r->sujeto_id !== $yo)) {
                    throw $noEncontrado;
                }
                if ((int) $r->autor_id === $yo) {
                    throw new ErrorUso('Esta reseña la escribiste tú', 409);
                }
                return ['resena_id' => $id, 'reportado_id' => (int) $r->autor_id];
            default: // perfilId
                if ($id === $yo || ! DB::table('users')->where('id', $id)->exists()) {
                    throw $id === $yo ? new ErrorUso('No puedes reportarte a ti mismo', 409) : $noEncontrado;
                }
                return ['reportado_id' => $id];
        }
    }

    // ------------------------------------------------------------------ administración

    /** Reportes por estado (recibido, resuelto, descartado o todos), los más recientes primero, y cuántos esperan revisión. */
    public static function lista(array $q): array
    {
        $q = Validar::datos($q, ['estado' => 'nullable|in:recibido,resuelto,descartado,todos', 'pagina' => 'nullable|integer|min:1|max:1000']);
        $estado = $q['estado'] ?? 'recibido';
        $pagina = (int) ($q['pagina'] ?? 1);
        $filas = DB::table('reportes as r')->join('users as u', 'u.id', '=', 'r.user_id')->leftJoin('users as d', 'd.id', '=', 'r.reportado_id')
            ->leftJoin('trabajos as t', 't.id', '=', 'r.trabajo_id')
            ->when($estado !== 'todos', fn ($b) => $b->where('r.estado', $estado))
            ->orderByDesc('r.id')->offset(($pagina - 1) * self::POR_PAGINA)->limit(self::POR_PAGINA + 1)
            ->get(['r.*', 'u.name as quien', 'd.name as reportado', 't.titulo']);
        return [
            'reportes' => $filas->take(self::POR_PAGINA)->map(fn ($r) => [
                'id' => (int) $r->id, 'motivo' => $r->motivo, 'detalle' => $r->detalle, 'estado' => $r->estado,
                'quien' => $r->quien, 'reportado' => $r->reportado, 'trabajo' => $r->titulo,
                'objeto' => $r->resena_id ? 'resena' : ($r->acuerdo_id ? 'acuerdo' : ($r->conversacion_id ? 'conversacion' : ($r->trabajo_id ? 'trabajo' : 'perfil'))),
                'creadoEn' => Fechas::iso($r->created_at), 'resueltoEn' => Fechas::iso($r->resuelto_en),
            ])->values()->all(),
            'hayMas' => $filas->count() > self::POR_PAGINA, 'pagina' => $pagina,
            'pendientes' => DB::table('reportes')->where('estado', 'recibido')->count(),
        ];
    }

    /** Un reporte con su contexto: la publicación, la conversación (sus últimos mensajes), el acuerdo, la reseña y las personas. */
    public static function detalle(int $id): array
    {
        $r = DB::table('reportes')->find($id);
        if (! $r) {
            throw new ErrorUso('Reporte no encontrado', 404);
        }
        $persona = function (?int $userId) {
            if (! $userId) {
                return null;
            }
            $p = DB::table('users')->where('id', $userId)->first(['id', 'name', 'email', 'created_at', 'cachuelo_suspendido_en', 'cachuelo_suspension']);
            return $p ? [
                'id' => (int) $p->id, 'nombre' => $p->name, 'email' => $p->email, 'miembroDesde' => Fechas::iso($p->created_at),
                'suspendidoEn' => Fechas::iso($p->cachuelo_suspendido_en), 'suspension' => $p->cachuelo_suspension,
                'reportesRecibidos' => DB::table('reportes')->where('reportado_id', $userId)->count(),
                'acuerdos' => DB::table('acuerdos')->where(fn ($w) => $w->where('cliente_id', $userId)->orWhere('profesional_id', $userId))->whereIn('estado', [...Acuerdos::CON_CONTACTO])->count(),
                'cancelados' => DB::table('acuerdos')->where('estado', 'cancelado')->where(fn ($w) => $w->where('cliente_id', $userId)->orWhere('profesional_id', $userId))->count(),
                'calificacion' => ['profesional' => Resenas::resumen($userId, 'profesional'), 'cliente' => Resenas::resumen($userId, 'cliente')],
            ] : null;
        };
        $t = $r->trabajo_id ? DB::table('trabajos')->find($r->trabajo_id) : null;
        $a = $r->acuerdo_id ? DB::table('acuerdos')->find($r->acuerdo_id) : null;
        $resena = $r->resena_id ? DB::table('resenas')->find($r->resena_id) : null;
        $conversacion = $r->conversacion_id ? DB::table('conversaciones')->find($r->conversacion_id) : null;
        $mensajes = [];
        if ($conversacion) {
            $nombres = DB::table('users')->whereIn('id', [$conversacion->cliente_id, $conversacion->profesional_id])->pluck('name', 'id');
            $mensajes = DB::table('mensajes')->where('conversacion_id', $conversacion->id)->orderByDesc('id')->limit(150)->get()->reverse()->map(fn ($m) => [
                'id' => (int) $m->id, 'tipo' => $m->tipo, 'texto' => $m->texto, 'creadoEn' => Fechas::iso($m->created_at),
                'autor' => $m->user_id === null ? 'Sistema' : (($nombres[$m->user_id] ?? '¿?').((int) $m->user_id === (int) $conversacion->cliente_id ? ' (cliente)' : ' (profesional)')),
                'propuesta' => $m->tipo === 'propuesta' ? ['total' => (float) $m->total, 'formaPago' => $m->forma_pago, 'estado' => $m->estado] : null,
                'archivo' => $m->tipo === 'archivo' ? $m->archivo_nombre : null,
            ])->values()->all();
        }
        return [
            'reporte' => [
                'id' => (int) $r->id, 'motivo' => $r->motivo, 'detalle' => $r->detalle, 'estado' => $r->estado, 'respuesta' => $r->respuesta,
                'nota' => $r->nota, 'acciones' => json_decode($r->acciones ?? '[]', true) ?: [],
                'creadoEn' => Fechas::iso($r->created_at), 'resueltoEn' => Fechas::iso($r->resuelto_en),
            ],
            'quien' => $persona((int) $r->user_id),
            'reportado' => $persona($r->reportado_id ? (int) $r->reportado_id : null),
            'trabajo' => $t ? ['id' => (int) $t->id, 'titulo' => $t->titulo, 'descripcion' => $t->descripcion, 'estado' => $t->estado,
                'lugarTexto' => $t->lugar_texto, 'presupuesto' => $t->presupuesto === null ? null : (float) $t->presupuesto, 'formaPago' => $t->forma_pago,
                'publicadoEn' => Fechas::iso($t->created_at)] : null,
            'acuerdo' => $a ? [...Acuerdos::formato($a, 'profesional'), 'movimientoId' => $a->movimiento_id ? (int) $a->movimiento_id : null,
                'iniciadoEn' => Fechas::iso($a->iniciado_en)] : null,
            'resena' => $resena ? Resenas::formato($resena, 0) : null,
            'mensajes' => $mensajes,
        ];
    }

    /**
     * Resuelve (o descarta) un reporte. Acciones posibles: devolver la comisión del acuerdo, retirar la publicación,
     * ocultar la reseña y suspender a la persona reportada de Cachuelo. La respuesta le llega a quien reportó.
     */
    public static function resolver(int $id, array $e): array
    {
        $v = Validar::datos($e, [
            'estado' => 'required|in:resuelto,descartado', 'respuesta' => 'nullable|string|max:500', 'nota' => 'nullable|string|max:1000',
            'devolver' => 'nullable|boolean', 'retirar' => 'nullable|boolean', 'ocultar' => 'nullable|boolean', 'suspender' => 'nullable|boolean',
            'motivoSuspension' => 'nullable|string|max:200',
        ], ['estado.*' => 'Elige si se resuelve o se descarta', 'respuesta.*' => 'Máximo 500 caracteres', 'nota.*' => 'Máximo 1000 caracteres']);
        $respuesta = Texto::parrafo($v['respuesta'] ?? '', 500);
        if ($respuesta === '') {
            throw new ErrorUso('Revisa los datos', 400, ['respuesta' => 'Escribe la respuesta para quien reportó']);
        }
        $quiere = fn ($k) => $v['estado'] === 'resuelto' && Validar::booleano($v[$k] ?? null, false);

        return DB::transaction(function () use ($id, $v, $respuesta, $quiere) {
            $r = DB::table('reportes')->where('id', $id)->lockForUpdate()->first();
            if (! $r) {
                throw new ErrorUso('Reporte no encontrado', 404);
            }
            if ($r->estado !== 'recibido') {
                throw new ErrorUso('Este reporte ya se revisó', 409);
            }
            $hechas = [];
            // Mismo orden de bloqueo que Acuerdos: primero el trabajo, después el acuerdo y la cuenta.
            if ($quiere('retirar')) {
                $hechas[] = self::retirarTrabajo($r);
            }
            if ($quiere('devolver')) {
                $hechas[] = self::devolverComision($r);
            }
            if ($quiere('ocultar')) {
                if (! $r->resena_id || ! DB::table('resenas')->where('id', $r->resena_id)->update(['oculta' => true, 'updated_at' => now()])) {
                    throw new ErrorUso('Este reporte no es sobre una reseña', 409);
                }
                $hechas[] = 'ocultar';
            }
            if ($quiere('suspender')) {
                if (! $r->reportado_id) {
                    throw new ErrorUso('Este reporte no tiene una persona reportada', 409);
                }
                self::suspender((int) $r->reportado_id, Texto::linea($v['motivoSuspension'] ?? '', 200) ?: 'Incumplir las normas de Cachuelo');
                $hechas[] = 'suspender';
            }
            DB::table('reportes')->where('id', $id)->update([
                'estado' => $v['estado'], 'respuesta' => $respuesta, 'nota' => Texto::parrafo($v['nota'] ?? '', 1000) ?: null,
                'acciones' => $hechas ? json_encode($hechas) : null, 'resuelto_en' => now(), 'updated_at' => now(),
            ]);
            Notificaciones::crear((int) $r->user_id, 'reporte', '🛡️ Revisamos tu reporte', $respuesta, null);
            return self::detalle($id);
        }, 3);
    }

    private static function devolverComision(object $r): string
    {
        $a = $r->acuerdo_id ? DB::table('acuerdos')->where('id', $r->acuerdo_id)->lockForUpdate()->first() : null;
        if (! $a || ! $a->movimiento_id) {
            throw new ErrorUso('Este reporte no es sobre un acuerdo con comisión cobrada', 409);
        }
        if ($a->devuelto) {
            throw new ErrorUso('La comisión de este acuerdo ya se devolvió', 409);
        }
        $titulo = DB::table('trabajos')->where('id', $a->trabajo_id)->value('titulo');
        Saldo::devolver((int) $a->movimiento_id, "Devolución de comisión (reporte #{$r->id}): «{$titulo}»");
        DB::table('acuerdos')->where('id', $a->id)->update(['devuelto' => true, 'updated_at' => now()]);
        Notificaciones::crear((int) $a->profesional_id, 'devolucion', '💸 Te devolvimos la comisión', 'Se devolvieron '.Saldo::texto(Saldo::centavos($a->comision))." de «{$titulo}» a tu saldo.", '/app/saldo');
        return 'devolver';
    }

    private static function retirarTrabajo(object $r): string
    {
        $t = $r->trabajo_id ? DB::table('trabajos')->where('id', $r->trabajo_id)->lockForUpdate()->first() : null;
        if (! $t) {
            throw new ErrorUso('Este reporte no es sobre una publicación', 409);
        }
        if ($t->estado !== 'publicado') {
            throw new ErrorUso($t->estado === 'acordado' ? 'La publicación tiene un acuerdo vigente: revisa el acuerdo primero' : 'La publicación ya no está publicada', 409);
        }
        DB::table('trabajos')->where('id', $t->id)->update(['estado' => 'cerrado', 'cerrado_en' => now(), 'updated_at' => now()]);
        Notificaciones::crear((int) $t->user_id, 'moderacion', "Retiramos tu publicación «{$t->titulo}»",
            'No cumple las normas de Cachuelo. Si crees que es un error, escríbenos por el Libro de Reclamaciones.', "/t/{$t->id}");
        return 'retirar';
    }

    /** Suspende a una persona de Cachuelo: no puede publicar, escribir ni proponer, y sus publicaciones abiertas se cierran. */
    public static function suspender(int $userId, string $motivo): void
    {
        DB::table('users')->where('id', $userId)->update(['cachuelo_suspendido_en' => now(), 'cachuelo_suspension' => $motivo]);
        DB::table('trabajos')->where('user_id', $userId)->where('estado', 'publicado')->update(['estado' => 'cerrado', 'cerrado_en' => now(), 'updated_at' => now()]);
        Notificaciones::crear($userId, 'moderacion', 'Tu cuenta no puede usar Cachuelo por ahora', "Motivo: {$motivo}. Si crees que es un error, escríbenos por el Libro de Reclamaciones.", null);
    }

    /** Suspender o levantar la suspensión desde la administración. */
    public static function cambiarSuspension(int $userId, array $e): array
    {
        $v = Validar::datos($e, ['suspender' => 'required|boolean', 'motivo' => 'nullable|string|max:200']);
        if (! DB::table('users')->where('id', $userId)->exists()) {
            throw new ErrorUso('Persona no encontrada', 404);
        }
        if ($v['suspender']) {
            self::suspender($userId, Texto::linea($v['motivo'] ?? '', 200) ?: 'Incumplir las normas de Cachuelo');
        } else {
            DB::table('users')->where('id', $userId)->update(['cachuelo_suspendido_en' => null, 'cachuelo_suspension' => null]);
            Notificaciones::crear($userId, 'moderacion', 'Ya puedes volver a usar Cachuelo', 'Revisamos tu caso y levantamos la suspensión.', '/app');
        }
        return ['ok' => true, 'suspendido' => (bool) $v['suspender']];
    }
}
