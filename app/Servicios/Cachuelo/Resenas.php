<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Texto;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Reseñas mutuas de Cachuelo. Al completarse un trabajo, el cliente califica al profesional y el profesional al cliente
 * (1 a 5 estrellas, etiquetas rápidas y un comentario), durante «diasParaResenar» días.
 *
 * Para que nadie califique por revancha, una reseña se publica cuando escriben los dos o cuando termina el plazo, lo
 * que pase primero («visible_desde»). Quien la recibe puede responderla una vez, en público. La administración puede
 * ocultarla si incumple las normas (después de un reporte).
 *
 * La calificación de cada persona se calcula por papel: como profesional y como cliente.
 */
class Resenas
{
    private const POR_PAGINA = 20;

    /** Etiquetas posibles para quien recibe la reseña en ese papel (profesional o cliente). */
    public static function etiquetas(string $rolSujeto): array
    {
        return array_column(Catalogo::datos()['etiquetasResena'][$rolSujeto] ?? [], 'id');
    }

    /** Califica a la otra persona de un acuerdo completado (una vez, dentro del plazo). */
    public static function escribir(User $u, int $acuerdoId, array $e): array
    {
        $a = DB::table('acuerdos')->find($acuerdoId);
        if (! $a || ! in_array((int) $u->id, [(int) $a->cliente_id, (int) $a->profesional_id], true)) {
            throw new ErrorUso('Acuerdo no encontrado', 404);
        }
        if ($a->estado !== 'completado') {
            throw new ErrorUso('Podrán calificarse cuando el trabajo esté completado', 409);
        }
        $plazo = self::plazo($a);
        if (now()->gte($plazo)) {
            throw new ErrorUso('Ya pasó el plazo para calificar este trabajo ('.Catalogo::limite('diasParaResenar').' días)', 409);
        }
        $soyCliente = (int) $a->cliente_id === (int) $u->id;
        $sujeto = (int) ($soyCliente ? $a->profesional_id : $a->cliente_id);
        $rolSujeto = $soyCliente ? 'profesional' : 'cliente';
        $etiquetas = self::etiquetas($rolSujeto);
        $max = Catalogo::limite('resena');
        $v = Validar::datos($e, [
            'estrellas' => 'required|integer|min:1|max:5',
            'texto' => 'nullable|string',
            'etiquetas' => 'nullable|array|max:'.Catalogo::limite('etiquetasPorResena'),
            'etiquetas.*' => 'string|in:'.implode(',', $etiquetas),
        ], [
            'estrellas.*' => 'Elige de 1 a 5 estrellas',
            'etiquetas.max' => 'Elige hasta '.Catalogo::limite('etiquetasPorResena').' etiquetas',
            'etiquetas.*' => 'Elige etiquetas de la lista',
        ]);
        $texto = Texto::parrafo($v['texto'] ?? '', $max + 1);
        if (mb_strlen($texto) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => "Máximo {$max} caracteres"]);
        }
        $elegidas = array_values(array_unique($v['etiquetas'] ?? []));

        return DB::transaction(function () use ($u, $a, $sujeto, $rolSujeto, $v, $texto, $elegidas, $plazo) {
            // El acuerdo bloqueado ordena las dos reseñas: la segunda siempre ve a la primera.
            DB::table('acuerdos')->where('id', $a->id)->lockForUpdate()->first();
            if (DB::table('resenas')->where('acuerdo_id', $a->id)->where('autor_id', $u->id)->exists()) {
                throw new ErrorUso('Ya calificaste este trabajo', 409);
            }
            $otra = DB::table('resenas')->where('acuerdo_id', $a->id)->where('autor_id', $sujeto)->first();
            $id = DB::table('resenas')->insertGetId([
                'acuerdo_id' => $a->id, 'trabajo_id' => $a->trabajo_id, 'autor_id' => $u->id, 'sujeto_id' => $sujeto, 'rol_sujeto' => $rolSujeto,
                'estrellas' => (int) $v['estrellas'], 'texto' => $texto ?: null,
                'etiquetas' => $elegidas ? json_encode($elegidas) : null,
                'visible_desde' => $otra ? now() : $plazo, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $titulo = DB::table('trabajos')->where('id', $a->trabajo_id)->value('titulo');
            $nombre = Validar::nombreCorto($u->name);
            if ($otra) {
                DB::table('resenas')->where('id', $otra->id)->where('visible_desde', '>', now())->update(['visible_desde' => now(), 'updated_at' => now()]);
                Notificaciones::crear($sujeto, 'resena', "⭐ {$nombre} también te calificó", "Ya se publicaron las dos reseñas de «{$titulo}».", '/app/resenas');
            } else {
                Notificaciones::crear($sujeto, 'resena', "⭐ {$nombre} ya te calificó por «{$titulo}»",
                    'Califícale tú también para ver su reseña. Se publican las dos juntas (o al terminar el plazo).', '/app/resenas');
            }
            return self::formato(DB::table('resenas')->find($id), $u->id);
        }, 3);
    }

    /** Quien recibió la reseña la responde una vez, en público. */
    public static function responder(User $u, int $id, mixed $texto): array
    {
        $r = DB::table('resenas')->find($id);
        if (! $r || (int) $r->sujeto_id !== (int) $u->id) {
            throw new ErrorUso('Reseña no encontrada', 404);
        }
        if ($r->oculta || now()->lt($r->visible_desde)) {
            throw new ErrorUso('Podrás responder cuando la reseña se publique', 409);
        }
        if ($r->respuesta !== null) {
            throw new ErrorUso('Ya respondiste esta reseña', 409);
        }
        $max = Catalogo::limite('respuestaResena');
        $texto = Texto::parrafo($texto, $max + 1);
        if ($texto === '' || mb_strlen($texto) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => $texto === '' ? 'Escribe tu respuesta' : "Máximo {$max} caracteres"]);
        }
        $cambio = DB::table('resenas')->where('id', $id)->whereNull('respuesta')->update(['respuesta' => $texto, 'respondida_en' => now(), 'updated_at' => now()]);
        if ($cambio) {
            Notificaciones::crear((int) $r->autor_id, 'resena', '💬 '.Validar::nombreCorto($u->name).' respondió a tu reseña', null, '/app/resenas?ver=escritas');
        }
        return self::formato(DB::table('resenas')->find($id), $u->id);
    }

    // ------------------------------------------------------------------ leer

    private static function plazo(object $a): Carbon
    {
        return Carbon::parse($a->completado_en)->addDays(Catalogo::limite('diasParaResenar'));
    }

    /** Reseñas que ven los demás: publicadas y no ocultas. */
    private static function publicadas()
    {
        return DB::table('resenas as r')->where('r.visible_desde', '<=', now())->where('r.oculta', false);
    }

    /**
     * Calificación corta de varias personas en un papel: [id => ['promedio' => 4.8, 'total' => 12, 'completados' => 15]].
     * promedio es null si todavía no tiene reseñas publicadas.
     */
    public static function resumenes(array $ids, string $rol): array
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        $vacio = fn () => ['promedio' => null, 'total' => 0, 'completados' => 0];
        $salida = array_fill_keys($ids, null);
        if (! $ids) {
            return [];
        }
        $resenas = self::publicadas()->where('r.rol_sujeto', $rol)->whereIn('r.sujeto_id', $ids)->groupBy('r.sujeto_id')
            ->select('r.sujeto_id', DB::raw('avg(r.estrellas) as promedio'), DB::raw('count(*) as total'))->get()->keyBy('sujeto_id');
        $columna = $rol === 'profesional' ? 'profesional_id' : 'cliente_id';
        $completados = DB::table('acuerdos')->where('estado', 'completado')->whereIn($columna, $ids)->groupBy($columna)
            ->select($columna, DB::raw('count(*) as n'))->pluck('n', $columna);
        foreach ($ids as $id) {
            $r = $resenas[$id] ?? null;
            $salida[$id] = $r ? ['promedio' => round((float) $r->promedio, 1), 'total' => (int) $r->total, 'completados' => (int) ($completados[$id] ?? 0)]
                : [...$vacio(), 'completados' => (int) ($completados[$id] ?? 0)];
        }
        return $salida;
    }

    public static function resumen(int $userId, string $rol): array
    {
        return self::resumenes([$userId], $rol)[$userId];
    }

    /**
     * Las reseñas publicadas de una persona en un papel (de 20 en 20), con el desglose por estrellas y las etiquetas
     * más repetidas en la primera página.
     */
    public static function publicas(int $userId, string $rol, int $pagina = 1, int $yo = 0): array
    {
        $base = self::publicadas()->where('r.sujeto_id', $userId)->where('r.rol_sujeto', $rol);
        $filas = (clone $base)->join('users as a', 'a.id', '=', 'r.autor_id')->join('trabajos as t', 't.id', '=', 'r.trabajo_id')
            ->orderByDesc('r.visible_desde')->orderByDesc('r.id')->offset(($pagina - 1) * self::POR_PAGINA)->limit(self::POR_PAGINA + 1)
            ->get(['r.*', 'a.name as autor_nombre', 'a.avatar as autor_avatar', 't.titulo']);
        $salida = [
            // Con quien mira, cada reseña sabe si la escribió (no se reporta a sí misma) o si es sobre esa persona.
            'resenas' => $filas->take(self::POR_PAGINA)->map(fn ($r) => self::formato($r, $yo))->values()->all(),
            'hayMas' => $filas->count() > self::POR_PAGINA, 'pagina' => $pagina,
        ];
        if ($pagina === 1) {
            $desglose = (clone $base)->groupBy('r.estrellas')->select('r.estrellas', DB::raw('count(*) as n'))->pluck('n', 'estrellas');
            $conteo = [];
            foreach ((clone $base)->whereNotNull('r.etiquetas')->orderByDesc('r.id')->limit(500)->pluck('r.etiquetas') as $json) {
                foreach (json_decode($json, true) ?: [] as $id) {
                    $conteo[$id] = ($conteo[$id] ?? 0) + 1;
                }
            }
            arsort($conteo);
            $salida['desglose'] = array_map(fn ($n) => (int) ($desglose[$n] ?? 0), [5 => 5, 4 => 4, 3 => 3, 2 => 2, 1 => 1]);
            $salida['etiquetas'] = array_map(fn ($id, $n) => ['id' => $id, 'n' => $n], array_keys(array_slice($conteo, 0, 5, true)), array_slice($conteo, 0, 5, true));
        }
        return $salida;
    }

    /** Las reseñas de un acuerdo para cada participante: la suya y, si ya se publicó, la de la otra persona. */
    public static function deAcuerdo(object $a, int $yo): array
    {
        $filas = DB::table('resenas')->where('acuerdo_id', $a->id)->get()->keyBy('autor_id');
        $otroId = (int) ((int) $a->cliente_id === $yo ? $a->profesional_id : $a->cliente_id);
        $mia = $filas[$yo] ?? null;
        $deOtro = $filas[$otroId] ?? null;
        $plazo = self::plazo($a);
        return [
            'mia' => $mia ? self::formato($mia, $yo) : null,
            'deOtro' => $deOtro && now()->gte($deOtro->visible_desde) && ! $deOtro->oculta ? self::formato($deOtro, $yo) : null,
            'otroEscribio' => (bool) $deOtro,
            'puedo' => ! $mia && now()->lt($plazo),
            'plazo' => Fechas::iso($plazo),
        ];
    }

    /**
     * «/app/resenas»: los trabajos completados que me faltan calificar, las reseñas que recibí (publicadas, y cuántas
     * esperan publicarse) y las que escribí.
     */
    public static function mias(User $u): array
    {
        $desde = now()->subDays(Catalogo::limite('diasParaResenar'));
        $pendientes = DB::table('acuerdos as a')->join('trabajos as t', 't.id', '=', 'a.trabajo_id')
            ->join('users as cu', 'cu.id', '=', 'a.cliente_id')->join('users as pu', 'pu.id', '=', 'a.profesional_id')
            ->where('a.estado', 'completado')->where('a.completado_en', '>', $desde)
            ->where(fn ($w) => $w->where('a.cliente_id', $u->id)->orWhere('a.profesional_id', $u->id))
            ->whereNotExists(fn ($s) => $s->select(DB::raw(1))->from('resenas as r')->whereColumn('r.acuerdo_id', 'a.id')->where('r.autor_id', $u->id))
            ->orderByDesc('a.completado_en')->limit(50)
            ->get(['a.*', 't.titulo', 'cu.name as cliente_nombre', 'cu.avatar as cliente_avatar', 'pu.name as profesional_nombre', 'pu.avatar as profesional_avatar'])
            ->map(function ($a) use ($u) {
                $soyCliente = (int) $a->cliente_id === (int) $u->id;
                return [
                    'acuerdoId' => (int) $a->id, 'conversacionId' => (int) $a->conversacion_id, 'rolSujeto' => $soyCliente ? 'profesional' : 'cliente',
                    'trabajo' => ['id' => (int) $a->trabajo_id, 'titulo' => $a->titulo], 'precio' => (float) $a->precio,
                    'otro' => ['nombre' => $soyCliente ? $a->profesional_nombre : $a->cliente_nombre, 'avatar' => $soyCliente ? $a->profesional_avatar : $a->cliente_avatar],
                    'otroEscribio' => DB::table('resenas')->where('acuerdo_id', $a->id)->where('autor_id', $soyCliente ? $a->profesional_id : $a->cliente_id)->exists(),
                    'completadoEn' => Fechas::iso($a->completado_en), 'plazo' => Fechas::iso(self::plazo($a)),
                ];
            })->all();
        $con = fn ($q) => $q->join('users as a', 'a.id', '=', 'r.autor_id')->join('users as s', 's.id', '=', 'r.sujeto_id')->join('trabajos as t', 't.id', '=', 'r.trabajo_id')
            ->orderByDesc('r.id')->limit(100)->get(['r.*', 'a.name as autor_nombre', 'a.avatar as autor_avatar', 's.name as sujeto_nombre', 's.avatar as sujeto_avatar', 't.titulo']);
        $recibidas = $con(self::publicadas()->where('r.sujeto_id', $u->id));
        $escritas = $con(DB::table('resenas as r')->where('r.autor_id', $u->id));
        return [
            'pendientes' => $pendientes,
            'recibidas' => $recibidas->map(fn ($r) => self::formato($r, $u->id))->all(),
            'porPublicar' => DB::table('resenas')->where('sujeto_id', $u->id)->where('visible_desde', '>', now())->count(),
            'escritas' => $escritas->map(fn ($r) => self::formato($r, $u->id))->all(),
            'calificacion' => ['profesional' => self::resumen($u->id, 'profesional'), 'cliente' => self::resumen($u->id, 'cliente')],
        ];
    }

    /**
     * Una reseña como la recibe la página. El autor se muestra con nombre corto; con $yo se marca si es mía y, en las
     * que escribí, a quién califiqué.
     */
    public static function formato(object $r, int $yo): array
    {
        $autor = isset($r->autor_nombre) ? $r->autor_nombre : DB::table('users')->where('id', $r->autor_id)->value('name');
        $avatar = $r->autor_avatar ?? (isset($r->autor_nombre) ? null : DB::table('users')->where('id', $r->autor_id)->value('avatar'));
        return [
            'id' => (int) $r->id, 'acuerdoId' => (int) $r->acuerdo_id, 'estrellas' => (int) $r->estrellas, 'texto' => $r->texto,
            'etiquetas' => json_decode($r->etiquetas ?? '[]', true) ?: [], 'rolSujeto' => $r->rol_sujeto,
            'respuesta' => $r->respuesta, 'respondidaEn' => Fechas::iso($r->respondida_en), 'creadaEn' => Fechas::iso($r->created_at),
            'publicada' => now()->gte($r->visible_desde) && ! $r->oculta, 'publicaDesde' => Fechas::iso($r->visible_desde), 'oculta' => (bool) $r->oculta,
            'autor' => ['nombre' => Validar::nombreCorto($autor), 'avatar' => $avatar],
            'trabajo' => isset($r->titulo) ? ['id' => (int) $r->trabajo_id, 'titulo' => $r->titulo] : null,
            'mia' => $yo && (int) $r->autor_id === $yo,
            'paraMi' => $yo && (int) $r->sujeto_id === $yo,
            ...(isset($r->sujeto_nombre) && $yo && (int) $r->autor_id === $yo ? ['sujeto' => ['nombre' => Validar::nombreCorto($r->sujeto_nombre), 'avatar' => $r->sujeto_avatar]] : []),
        ];
    }
}
