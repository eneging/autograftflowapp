<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\Buscar;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Requerimientos de trabajo que publica un cliente y el feed por cercanía que ven los profesionales.
 *
 * Cada trabajo guarda su ubicación ya resuelta (Geo::columnas()): el centro de su lugar, la provincia y la región que lo
 * contienen y el área de su alcance («area_id»). El feed filtra en SQL con un recuadro de lat y lng alrededor de quien
 * mira, más los trabajos cuyo área lo contiene y los remotos, y después calcula en PHP la distancia exacta, la franja y
 * la prioridad. Así funciona en el hosting compartido sin extensiones de MySQL.
 *
 * Los trabajos no guardan GPS: se ubican por el centro de su lugar (ver Cachuelo\Cercania).
 *
 * Los anuncios son para quien tiene saldo en su cuenta (Saldo::veAnuncios). Con cuenta y sin saldo, no se muestra ninguno,
 * solo cuántos hay; sin cuenta, una muestra de los más recientes. El enlace directo de un trabajo lo abre cualquiera,
 * porque se comparte por WhatsApp, pero escribirle al cliente también pide saldo (Conversaciones::postular).
 *
 * Un trabajo «privado» es la solicitud de un servicio (Cachuelo\Servicios::solicitar): está dirigido a quien lo ofrece,
 * no sale en el feed, ni en las alertas, ni en los guardados, no cuenta para el límite de publicaciones abiertas y solo
 * lo ven las dos partes. No se edita: los cambios se conversan en el chat.
 */
class Trabajos
{
    /** Trabajos que se leen como máximo para armar una página del feed (los más recientes). */
    private const MAX_CANDIDATOS = 2000;

    private const MAX_GUARDADOS = 300;

    private const COLUMNAS = ['t.*', 'u.name as cliente_nombre', 'u.avatar as cliente_avatar'];

    // ------------------------------------------------------------------ publicar y editar

    public static function publicar(User $u, array $e): array
    {
        $abiertos = DB::table('trabajos')->where('user_id', $u->id)->where('estado', 'publicado')->where('privado', false)->count();
        if ($abiertos >= Catalogo::limite('trabajosAbiertos')) {
            throw new ErrorUso('Tienes '.Catalogo::limite('trabajosAbiertos').' trabajos publicados: cierra alguno para publicar otro.', 409);
        }
        $columnas = self::columnas($u, $e, null);
        $id = DB::table('trabajos')->insertGetId([...$columnas, 'user_id' => $u->id, 'estado' => 'publicado', 'created_at' => now(), 'updated_at' => now()]);
        // Avisa en la campana a los profesionales del rubro que lo verían en su feed (con las alertas encendidas).
        Notificaciones::alertarTrabajo($id);
        return self::detalle($u, $id);
    }

    public static function editar(User $u, int $id, array $e): array
    {
        $t = self::propio($u, $id);
        if ($t->privado) {
            throw new ErrorUso('Esta es una solicitud de servicio: los cambios se conversan en el chat.', 409);
        }
        if ($t->estado !== 'publicado') {
            throw new ErrorUso(match ($t->estado) {
                'acordado' => 'Este trabajo ya tiene un acuerdo: no se puede editar',
                'completado' => 'Este trabajo ya se completó',
                default => 'Este trabajo ya está cerrado',
            }, 409);
        }
        DB::table('trabajos')->where('id', $id)->update([...self::columnas($u, $e, $t), 'updated_at' => now()]);
        return self::detalle($u, $id);
    }

    public static function cerrar(User $u, int $id): array
    {
        $t = self::propio($u, $id);
        if ($t->estado === 'publicado') {
            DB::table('trabajos')->where('id', $id)->update(['estado' => 'cerrado', 'cerrado_en' => now(), 'updated_at' => now()]);
        }
        return self::detalle($u, $id);
    }

    /** Solo si nadie le escribió todavía: con conversaciones se cierra (así no se pierden los mensajes ni los acuerdos). */
    public static function eliminar(User $u, int $id): void
    {
        self::propio($u, $id);
        if (DB::table('conversaciones')->where('trabajo_id', $id)->exists()) {
            throw new ErrorUso('Este trabajo tiene conversaciones: ciérralo en lugar de eliminarlo, así no se pierden los mensajes.', 409);
        }
        DB::table('trabajos')->where('id', $id)->delete();
    }

    private static function propio(User $u, int $id): object
    {
        $t = DB::table('trabajos')->where('id', $id)->first();
        if (! $t || (int) $t->user_id !== (int) $u->id) {
            throw new ErrorUso('Trabajo no encontrado', 404);
        }
        return $t;
    }

    /** Valida lo enviado (sobre lo que ya tenía, al editar) y arma las columnas del trabajo. */
    private static function columnas(User $u, array $e, ?object $actual): array
    {
        $previo = $actual ? [
            'titulo' => $actual->titulo, 'descripcion' => $actual->descripcion, 'rubro' => $actual->rubro, 'tipo' => $actual->tipo,
            'modalidad' => $actual->modalidad, 'presupuesto' => $actual->presupuesto, 'formaPago' => $actual->forma_pago,
            'urgencia' => $actual->urgencia, 'fecha' => $actual->fecha, 'alcance' => $actual->alcance,
            'direccion' => $actual->direccion, 'direccionVisible' => $actual->direccion_visible,
        ] : [
            'titulo' => '', 'descripcion' => '', 'rubro' => 'otro', 'tipo' => 'ocasional', 'modalidad' => 'presencial', 'presupuesto' => null,
            'formaPago' => 'convenir', 'urgencia' => 'semana', 'fecha' => null, 'alcance' => 'distrito', 'direccion' => null, 'direccionVisible' => 'acuerdo',
        ];
        $d = [...$previo, ...array_intersect_key($e, $previo)];
        $d['titulo'] = Texto::linea($d['titulo'], 300);
        $d['descripcion'] = Texto::parrafo($d['descripcion'], 10000);
        $d['direccion'] = Texto::linea($d['direccion'], 500) ?: null;
        $max = Catalogo::limite('presupuestoMaximo');
        $v = Validar::datos($d, [
            'titulo' => 'required|string|min:4|max:'.Catalogo::limite('titulo'),
            'descripcion' => 'nullable|string|max:'.Catalogo::limite('descripcion'),
            'rubro' => ['required', Catalogo::regla('rubros')],
            'tipo' => ['required', Catalogo::regla('tipos')],
            'modalidad' => ['required', Catalogo::regla('modalidades')],
            'formaPago' => ['required', Catalogo::regla('formasPago')],
            'presupuesto' => "nullable|numeric|min:0|max:{$max}",
            'urgencia' => ['required', Catalogo::regla('urgencias')],
            // Solo se revisa que no esté en el pasado si se cambia (UTC menos un día: en América todavía puede ser «hoy»).
            'fecha' => array_key_exists('fecha', $e)
                ? ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.now()->subDay()->toDateString(), 'before:'.now()->addYear()->toDateString()]
                : ['nullable'],
            'alcance' => 'required|in:'.implode(',', Geo::NIVELES),
            'direccion' => 'nullable|string|max:'.Catalogo::limite('direccion'),
            'direccionVisible' => ['required', Catalogo::regla('visibilidadDireccion')],
        ], [
            'titulo.*' => 'El título va de 4 a '.Catalogo::limite('titulo').' caracteres',
            'descripcion.*' => 'Máximo '.Catalogo::limite('descripcion').' caracteres',
            'rubro.*' => 'Elige un rubro de la lista', 'tipo.*' => 'Elige el tipo de trabajo', 'modalidad.*' => 'Elige la modalidad',
            'formaPago.*' => 'Elige la forma de pago', 'presupuesto.*' => "Escribe un monto de 0 a {$max}", 'urgencia.*' => 'Elige para cuándo',
            'fecha.*' => 'Elige una fecha desde hoy y dentro de un año', 'alcance.*' => 'Elige hasta dónde buscas',
            'direccion.*' => 'Máximo '.Catalogo::limite('direccion').' caracteres', 'direccionVisible.*' => 'Elige quién ve la dirección',
        ]);

        // Ubicación: la enviada, la que ya tenía, o la del perfil. Sin GPS (ver arriba).
        if (array_key_exists('ubicacion', $e) && $e['ubicacion'] !== null) {
            $ubicacion = Geo::ubicacion($e['ubicacion'], 'ubicacion', false);
        } elseif ($actual) {
            $ubicacion = json_decode($actual->ubicacion, true);
        } elseif ($p = Perfiles::fila($u->id)) {
            $ubicacion = $p->ubicacion ? Geo::ubicacion(json_decode($p->ubicacion, true), 'ubicacion', false) : null;
        }
        if (empty($ubicacion)) {
            throw new ErrorUso('Revisa los datos', 400, ['ubicacion' => 'Elige dónde es el trabajo']);
        }
        $geo = Geo::columnas($ubicacion);
        // Remoto: lo puede tomar alguien de todo el país (y los que aceptan remotos de cualquier lugar).
        $alcance = $v['modalidad'] === 'remoto' ? 'pais' : $v['alcance'];
        if (! in_array($alcance, Geo::alcancesPara($ubicacion), true)) {
            throw new ErrorUso('Revisa los datos', 400, ['alcance' => 'Ese alcance no corresponde al lugar elegido']);
        }
        return [
            'titulo' => $v['titulo'], 'descripcion' => $v['descripcion'] ?? '', 'rubro' => $v['rubro'], 'tipo' => $v['tipo'], 'modalidad' => $v['modalidad'],
            'presupuesto' => $v['formaPago'] === 'convenir' || $v['presupuesto'] === null ? null : round((float) $v['presupuesto'], 2),
            'forma_pago' => $v['formaPago'], 'urgencia' => $v['urgencia'], 'fecha' => $v['fecha'] ?: null,
            ...$geo,
            'alcance' => $alcance, 'area_id' => Geo::ancestro($ubicacion['placeId'], $alcance)->id,
            'alcance_texto' => mb_substr(Geo::textoAlcance($v['modalidad'], $ubicacion, $alcance), 0, 200),
            'direccion' => $v['direccion'], 'direccion_visible' => $v['direccionVisible'],
        ];
    }

    // ------------------------------------------------------------------ leer

    /** Por qué no se muestran todos los anuncios: «cuenta» (sin cuenta, solo una muestra), «saldo» (no tiene) o null (los ve todos). */
    private static function bloqueo(?User $u): ?string
    {
        if (! $u || DB::table('cuentas')->where('id', $u->cuenta_id)->value('invitado')) {
            return 'cuenta';
        }
        return Saldo::veAnuncios((int) $u->cuenta_id) ? null : 'saldo';
    }

    /**
     * Un trabajo. Los que no están publicados (acordados, completados o cerrados) y las solicitudes de servicios solo los
     * ven quien los publicó y los profesionales que conversaron por él. El profesional con un acuerdo (comisión pagada) ve también la dirección «al
     * confirmar un acuerdo». Los demás ven la calificación del cliente.
     */
    public static function detalle(?User $u, int $id, ?string $lugar = null): array
    {
        $t = DB::table('trabajos as t')->join('users as u', 'u.id', '=', 't.user_id')->where('t.id', $id)->first(self::COLUMNAS);
        $mio = $t && $u && (int) $t->user_id === (int) $u->id;
        $conversacion = $t && $u && ! $mio ? Conversaciones::delProfesional($t->id, $u->id) : null;
        if (! $t || (($t->estado !== 'publicado' || $t->privado) && ! $mio && ! $conversacion)) {
            throw new ErrorUso('Este trabajo ya no está disponible', 404);
        }
        $o = $mio ? null : Cercania::origen($u ? Perfiles::fila($u->id) : null, $lugar);
        $extra = $mio
            ? ['interesados' => DB::table('conversaciones')->where('trabajo_id', $t->id)->count()]
            : ['conversacionId' => $conversacion,
                // Para escribirle al cliente le falta saldo (la conversación que ya tenía sigue abierta).
                'requiereSaldo' => ! $conversacion && $t->estado === 'publicado' && self::bloqueo($u) === 'saldo'];
        $acordadoConmigo = $conversacion && DB::table('acuerdos')->where('conversacion_id', $conversacion)->whereIn('estado', Acuerdos::CON_CONTACTO)->exists();
        if ($acordadoConmigo && $t->direccion_visible === 'acuerdo') {
            $extra += ['direccion' => $t->direccion, 'direccionVisible' => $t->direccion_visible];
        }
        $f = self::formato($t, $u, $o, self::guardadosDe($u, [$t->id]), ! $mio);
        if (! $mio) {
            $f['cliente']['calificacion'] = Resenas::resumen((int) $t->user_id, 'cliente');
        }
        return [...$f, ...$extra];
    }

    /** Los trabajos que publicó la persona, del más reciente al más antiguo. */
    public static function mios(User $u): array
    {
        $filas = DB::table('trabajos as t')->join('users as u', 'u.id', '=', 't.user_id')->where('t.user_id', $u->id)
            ->orderByDesc('t.id')->limit(200)->get(self::COLUMNAS);
        $guardados = self::guardadosDe($u, $filas->pluck('id')->all());
        $interesados = $filas->isEmpty() ? [] : DB::table('conversaciones')->whereIn('trabajo_id', $filas->pluck('id'))
            ->groupBy('trabajo_id')->select('trabajo_id', DB::raw('count(*) as n'))->pluck('n', 'trabajo_id')->all();
        return ['trabajos' => $filas->map(fn ($t) => [...self::formato($t, $u, null, $guardados, false), 'interesados' => (int) ($interesados[$t->id] ?? 0)])->all()];
    }

    /** Los trabajos guardados que siguen publicados, del último guardado al primero. Sin saldo, solo cuántos son: no se pierden. */
    public static function guardados(User $u): array
    {
        $consulta = DB::table('trabajos_guardados as g')->join('trabajos as t', 't.id', '=', 'g.trabajo_id')->join('users as u', 'u.id', '=', 't.user_id')
            ->where('g.user_id', $u->id)->where('t.estado', 'publicado')->where('t.privado', false);
        if ($bloqueo = self::bloqueo($u)) {
            return ['trabajos' => [], 'total' => $consulta->count(), 'bloqueo' => $bloqueo];
        }
        $o = Cercania::origen(Perfiles::fila($u->id), null);
        $filas = $consulta->orderByDesc('g.created_at')->orderByDesc('t.id')->limit(self::MAX_GUARDADOS)->get(self::COLUMNAS);
        $ids = $filas->pluck('id')->all();
        return [
            'trabajos' => $filas->map(fn ($t) => self::formato($t, $u, $o, array_flip($ids), (int) $t->user_id !== (int) $u->id))->all(),
            'total' => $filas->count(), 'bloqueo' => null,
        ];
    }

    public static function guardar(User $u, int $id, bool $guardar): array
    {
        if ($guardar) {
            $t = DB::table('trabajos')->where('id', $id)->first(['id', 'estado', 'user_id', 'privado']);
            if (! $t || (($t->estado !== 'publicado' || $t->privado) && (int) $t->user_id !== (int) $u->id)) {
                throw new ErrorUso('Este trabajo ya no está disponible', 404);
            }
            if (DB::table('trabajos_guardados')->where('user_id', $u->id)->count() >= self::MAX_GUARDADOS) {
                throw new ErrorUso('Tienes '.self::MAX_GUARDADOS.' trabajos guardados: quita alguno para guardar otro.', 409);
            }
            DB::table('trabajos_guardados')->insertOrIgnore(['user_id' => $u->id, 'trabajo_id' => $id, 'created_at' => now()]);
        } else {
            DB::table('trabajos_guardados')->where('user_id', $u->id)->where('trabajo_id', $id)->delete();
        }
        return ['guardado' => $guardar];
    }

    /** [trabajo_id => true] de los que la persona guardó, entre los ids dados. */
    private static function guardadosDe(?User $u, array $ids): array
    {
        if (! $u || ! $ids) {
            return [];
        }
        return array_fill_keys(DB::table('trabajos_guardados')->where('user_id', $u->id)->whereIn('trabajo_id', $ids)->pluck('trabajo_id')->map(fn ($x) => (int) $x)->all(), true);
    }

    // ------------------------------------------------------------------ feed

    /**
     * Feed por cercanía. Parámetros: lugar (si no, el del perfil), radio (km; 0: sin límite), remotos, rubro, q (texto),
     * orden (prioridad, distancia, recientes, precio-desc, precio-asc), guardados (solo los guardados) y pagina.
     *
     * «bloqueo» dice por qué no van todos: sin cuenta, solo los más recientes («muestraSinCuenta»), en una sola página;
     * con cuenta y sin saldo, ninguno. «total» cuenta siempre los que hay.
     */
    public static function feed(?User $u, array $q): array
    {
        $r = Catalogo::radio();
        $q = Validar::datos($q, [
            'lugar' => 'nullable|string|max:100', 'radio' => 'nullable|integer|min:0|max:'.$r['maximo'], 'remotos' => 'nullable',
            'rubro' => ['nullable', Catalogo::regla('rubros')], 'q' => 'nullable|string|max:80', 'orden' => ['nullable', Catalogo::regla('orden')],
            'guardados' => 'nullable', 'pagina' => 'nullable|integer|min:1|max:1000',
        ], ['radio.*' => "El radio va de 0 a {$r['maximo']} km", 'pagina.*' => 'Página inválida']);
        $perfil = $u ? Perfiles::fila($u->id) : null;
        $o = Cercania::origen($perfil, $q['lugar'] ?? null);
        $radio = (int) ($q['radio'] ?? $perfil->radio_km ?? $r['defecto']);
        $remotos = Validar::booleano($q['remotos'] ?? null, (bool) ($perfil->acepta_remoto ?? true));
        $bloqueo = self::bloqueo($u);
        $orden = $bloqueo === 'cuenta' ? 'recientes' : ($q['orden'] ?? 'prioridad');

        $base = DB::table('trabajos as t')->join('users as u', 'u.id', '=', 't.user_id')->where('t.estado', 'publicado')->where('t.privado', false)
            ->when($u, fn ($c) => $c->where('t.user_id', '!=', $u->id))
            ->when($q['rubro'] ?? null, fn ($c, $rubro) => $c->where('t.rubro', $rubro))
            ->when(! $remotos, fn ($c) => $c->where('t.modalidad', '!=', 'remoto'));
        if ($texto = Texto::linea($q['q'] ?? '', 80)) {
            Buscar::contiene($base, ['t.titulo', 't.descripcion', 't.lugar_texto'], $texto);
        }
        if ($u && Validar::booleano($q['guardados'] ?? null, false)) {
            $base->whereIn('t.id', fn ($s) => $s->select('trabajo_id')->from('trabajos_guardados')->where('user_id', $u->id));
        }

        // Con radio: el recuadro alrededor de quien mira, los trabajos cuya área lo contiene y los remotos. Después, la distancia exacta.
        $conRadio = $o && $radio > 0;
        $candidatos = clone $base;
        if ($conRadio) {
            $caja = Geo::recuadro($o, $radio);
            $candidatos->where(fn ($w) => $w->where('t.modalidad', 'remoto')
                ->orWhere(fn ($b) => $b->whereBetween('t.lat', $caja['lat'])->whereBetween('t.lng', $caja['lng']))
                ->orWhere(fn ($a) => $a->whereIn('t.area_id', $o['areas'])->where('t.alcance', '!=', 'distrito')));
        }
        $ahora = time();
        $lista = [];
        foreach ($candidatos->orderByDesc('t.id')->limit(self::MAX_CANDIDATOS)->get(self::COLUMNAS) as $t) {
            $c = Cercania::de($t, $o);
            if (Cercania::visible($t, $c, $o, $radio, $remotos)) {
                $lista[] = ['t' => $t, 'c' => $c, 'p' => Cercania::puntaje($t, $c, $o, $ahora)];
            }
        }
        $precio = fn ($x, $vacio) => $x['t']->presupuesto === null ? $vacio : (float) $x['t']->presupuesto;
        $comparar = match ($orden) {
            'distancia' => fn ($a, $b) => ($a['c']['km'] ?? 9999) <=> ($b['c']['km'] ?? 9999),
            'recientes' => fn ($a, $b) => 0,
            'precio-desc' => fn ($a, $b) => $precio($b, -1) <=> $precio($a, -1),
            'precio-asc' => fn ($a, $b) => $precio($a, 1e9) <=> $precio($b, 1e9),
            default => fn ($a, $b) => $a['p'] <=> $b['p'],
        };
        usort($lista, fn ($a, $b) => $comparar($a, $b) ?: $b['t']->id <=> $a['t']->id);

        $porPagina = match ($bloqueo) {
            'saldo' => 0,
            'cuenta' => Catalogo::limite('muestraSinCuenta'),
            default => Catalogo::limite('porPagina'),
        };
        $pagina = $bloqueo ? 1 : (int) ($q['pagina'] ?? 1);
        $parte = array_slice($lista, ($pagina - 1) * $porPagina, $porPagina);
        $guardados = self::guardadosDe($u, array_map(fn ($x) => $x['t']->id, $parte));
        return [
            'bloqueo' => $bloqueo,
            'origen' => Perfiles::origenPublico($o, $radio, $remotos),
            'trabajos' => array_map(fn ($x) => self::formato($x['t'], $u, $o, $guardados, true, $x['c'], $ahora), $parte),
            'total' => count($lista), 'pagina' => $pagina, 'porPagina' => $porPagina,
            // Cuántos más aparecerían sin radio (para sugerir ampliarlo).
            'ocultosPorRadio' => $conRadio ? max(0, min((clone $base)->count(), self::MAX_CANDIDATOS) - count($lista)) : 0,
        ];
    }

    // ------------------------------------------------------------------ formato

    /** Un trabajo como lo recibe la página (tipo Trabajo de resources/shared/cachuelo.ts). */
    private static function formato(object $t, ?User $u, ?array $o, array $guardados, bool $conCercania, ?array $c = null, ?int $ahora = null): array
    {
        $mio = $u && (int) $t->user_id === (int) $u->id;
        $ahora ??= time();
        $c = $conCercania ? ($c ?? Cercania::de($t, $o)) : null;
        $publica = $t->direccion_visible === 'publica';
        return [
            'id' => (int) $t->id, 'titulo' => $t->titulo, 'descripcion' => $t->descripcion, 'rubro' => $t->rubro, 'tipo' => $t->tipo,
            'modalidad' => $t->modalidad, 'presupuesto' => $t->presupuesto === null ? null : (float) $t->presupuesto,
            'formaPago' => $t->forma_pago, 'urgencia' => $t->urgencia, 'fecha' => $t->fecha ? substr((string) $t->fecha, 0, 10) : null,
            'placeId' => $t->place_id, 'ubicacion' => json_decode($t->ubicacion, true), 'lugarTexto' => $t->lugar_texto,
            'alcance' => $t->alcance, 'alcanceTexto' => $t->alcance_texto,
            'estado' => $t->estado, 'publicadoEn' => Fechas::iso($t->created_at), 'cerradoEn' => Fechas::iso($t->cerrado_en),
            'cliente' => ['nombre' => $mio ? $u->name : Validar::nombreCorto($t->cliente_nombre), 'avatar' => $t->cliente_avatar],
            'esMio' => $mio, 'guardado' => isset($guardados[(int) $t->id]),
            // La dirección: quien publicó la ve siempre; los demás, solo si es pública (con un acuerdo, ver detalle()).
            ...($mio || $publica ? ['direccion' => $t->direccion, 'direccionVisible' => $t->direccion_visible] : []),
            'cercania' => $c,
            'razones' => $mio || ! $conCercania ? [] : Cercania::razones($t, $c, $o, $ahora),
            'solicitud' => self::solicitud($t),
        ];
    }

    /** Solicitud de un servicio (trabajo privado): el servicio y a quién va dirigida, con su nombre público. null si no lo es. */
    private static function solicitud(object $t): ?array
    {
        if (! ($t->privado ?? false)) {
            return null;
        }
        $p = $t->dirigido_a ? DB::table('users as u')->leftJoin('perfiles_cachuelo as p', 'p.user_id', '=', 'u.id')->where('u.id', $t->dirigido_a)
            ->first(['u.name', 'p.tipo', 'p.nombre_negocio', 'p.verificado']) : null;
        return [
            'servicioId' => $t->servicio_id ? (int) $t->servicio_id : null, 'proveedorId' => $t->dirigido_a ? (int) $t->dirigido_a : null,
            'proveedor' => $p ? Perfiles::nombrePublico($p, $p->name) : 'quien ofrecía el servicio',
        ];
    }
}
