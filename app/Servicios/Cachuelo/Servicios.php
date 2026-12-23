<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\Buscar;
use App\Servicios\Documentos;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Geo;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Servicios especializados (docs/plan-servicios.md): lo que ofrece un profesional o un negocio (una notaría, un taller,
 * una empresa de limpieza…), con precio y modalidades: a distancia, a domicilio o en su local.
 *
 * Un servicio se ubica con el perfil de quien lo ofrece y la distancia se mide hasta el centro de su lugar, nunca hasta
 * su GPS. Se muestra si está activo y quien lo ofrece tiene el perfil profesional completo, no está suspendido y, si es
 * un negocio, ya fue verificado (Cachuelo\Verificaciones).
 *
 * Solicitarlo crea un trabajo privado dirigido a quien lo ofrece (no sale en el feed, ni en las alertas, ni en los
 * guardados) y su conversación: desde ahí siguen las propuestas, el acuerdo con la comisión, el ciclo y las reseñas.
 */
class Servicios
{
    /** Servicios que se leen como máximo para armar una página de la búsqueda (los más recientes). */
    private const MAX_CANDIDATOS = 2000;

    /** Otros servicios del mismo proveedor en la página de un servicio. */
    private const MAX_OTROS = 6;

    /** Modalidad, como la envía la página => su columna. */
    public const MODALIDADES = ['aDistancia' => 'a_distancia', 'aDomicilio' => 'a_domicilio', 'enLocal' => 'en_local'];

    private const NOMBRES = ['aDistancia' => 'a distancia', 'aDomicilio' => 'a domicilio', 'enLocal' => 'en su local'];

    /** Sin las coordenadas del perfil: la distancia se mide hasta el centro del lugar (l.lat y l.lng). */
    private const COLUMNAS = ['s.*', 'u.name', 'u.avatar', 'u.created_at as miembro_desde', 'p.tipo', 'p.nombre_negocio', 'p.verificado',
        'p.oficio', 'p.lugar_texto', 'p.place_id', 'p.nivel', 'p.pais', 'p.clave_distrito', 'p.provincia_id', 'p.region_id', 'p.radio_km',
        'p.horario', 'p.direccion', 'p.direccion_visible', 'l.lat as centro_lat', 'l.lng as centro_lng'];

    /** Los servicios que se pueden mostrar a los demás. */
    private static function visibles()
    {
        return DB::table('servicios as s')
            ->join('perfiles_cachuelo as p', 'p.user_id', '=', 's.user_id')
            ->join('users as u', 'u.id', '=', 's.user_id')
            ->join('lugares as l', 'l.id', '=', 'p.place_id')
            ->where('s.estado', 'activo')->where('p.modo', 'profesional')->whereNotNull('p.oficio')->whereNotNull('p.rubro')
            ->whereNull('u.cachuelo_suspendido_en')
            ->where(fn ($w) => $w->where('p.tipo', '!=', 'negocio')->orWhere('p.verificado', true));
    }

    // ------------------------------------------------------------------ los míos

    /** Los servicios propios (también los pausados) y, si no se muestran a los demás, por qué. */
    public static function mios(User $u): array
    {
        $filas = DB::table('servicios')->where('user_id', $u->id)->orderBy('orden')->orderBy('id')->get();
        return ['servicios' => $filas->map(fn ($s) => self::formatoPropio($s))->all(), 'aviso' => self::porQueNoSeVen($u)];
    }

    /** null si los servicios activos de la persona aparecen en las búsquedas; si no, qué le falta. */
    public static function porQueNoSeVen(User $u): ?string
    {
        $p = Perfiles::fila($u->id);
        if (DB::table('users')->where('id', $u->id)->value('cachuelo_suspendido_en')) {
            return 'Tu cuenta no puede usar Cachuelo por ahora: tus servicios no se muestran.';
        }
        if (! $p || $p->modo !== 'profesional' || ! $p->oficio || ! $p->rubro || ! $p->place_id) {
            return 'Completa tu perfil de profesional (oficio, rubro y lugar) para que tus servicios aparezcan.';
        }
        if ($p->tipo === 'negocio' && ! $p->verificado) {
            return match ($p->verificacion) {
                'pendiente' => 'Estamos revisando tu negocio: tus servicios aparecerán en cuanto lo aprobemos.',
                'rechazada' => 'No pudimos verificar tu negocio: revisa la nota de la verificación y vuelve a pedirla.',
                default => 'Pide la verificación de tu negocio: tus servicios aparecen en las búsquedas cuando la aprobamos.',
            };
        }
        return null;
    }

    private static function propio(User $u, int $id): object
    {
        $s = DB::table('servicios')->where('id', $id)->first();
        if (! $s || (int) $s->user_id !== (int) $u->id) {
            throw new ErrorUso('Servicio no encontrado', 404);
        }
        return $s;
    }

    /** Crea ($id null) o edita un servicio. Al editar, lo que no viene se conserva (así se puede pausar enviando solo el estado). */
    public static function guardar(User $u, ?int $id, array $e): array
    {
        $p = Perfiles::fila($u->id);
        if (! $p || $p->modo !== 'profesional' || ! $p->oficio || ! $p->rubro || ! $p->place_id) {
            throw new ErrorUso('Completa y guarda tu perfil de profesional (oficio, rubro y lugar) para publicar servicios.', 409, [], ['perfil' => 'profesional']);
        }
        $actual = $id === null ? null : self::propio($u, $id);
        $limite = Catalogo::limite('servicios');
        if (! $actual && DB::table('servicios')->where('user_id', $u->id)->count() >= $limite) {
            throw new ErrorUso("Ya tienes {$limite} servicios: elimina alguno para agregar otro.", 409);
        }
        $previo = $actual ? [
            'titulo' => $actual->titulo, 'descripcion' => $actual->descripcion, 'rubro' => $actual->rubro,
            'precio' => $actual->precio === null ? null : (float) $actual->precio, 'precioDesde' => (bool) $actual->precio_desde,
            'unidad' => $actual->unidad, 'aDistancia' => (bool) $actual->a_distancia, 'aDomicilio' => (bool) $actual->a_domicilio,
            'enLocal' => (bool) $actual->en_local, 'tiempo' => $actual->tiempo, 'requisitos' => $actual->requisitos, 'estado' => $actual->estado,
        ] : [
            'titulo' => '', 'descripcion' => '', 'rubro' => $p->rubro, 'precio' => null, 'precioDesde' => false, 'unidad' => 'servicio',
            'aDistancia' => false, 'aDomicilio' => false, 'enLocal' => false, 'tiempo' => null, 'requisitos' => null, 'estado' => 'activo',
        ];
        $d = [...$previo, ...array_intersect_key($e, $previo)];
        $d['titulo'] = Texto::linea($d['titulo'], 300);
        $d['descripcion'] = Texto::parrafo($d['descripcion'], 10000);
        $d['tiempo'] = Texto::linea($d['tiempo'], 300) ?: null;
        $d['requisitos'] = Texto::parrafo($d['requisitos'], 5000) ?: null;
        if ($d['precio'] === '') {
            $d['precio'] = null;
        }
        $max = Catalogo::limite('presupuestoMaximo');
        $v = Validar::datos($d, [
            'titulo' => 'required|string|min:4|max:'.Catalogo::limite('titulo'),
            'descripcion' => 'nullable|string|max:'.Catalogo::limite('descripcion'),
            'rubro' => ['required', Catalogo::regla('rubros')],
            'precio' => "nullable|numeric|min:0|max:{$max}",
            'precioDesde' => 'required|boolean',
            'unidad' => ['required', Catalogo::regla('unidadesServicio')],
            'aDistancia' => 'required|boolean', 'aDomicilio' => 'required|boolean', 'enLocal' => 'required|boolean',
            'tiempo' => 'nullable|string|max:'.Catalogo::limite('tiempo'),
            'requisitos' => 'nullable|string|max:'.Catalogo::limite('requisitos'),
            'estado' => 'required|in:activo,pausado',
        ], [
            'titulo.*' => 'El nombre del servicio va de 4 a '.Catalogo::limite('titulo').' caracteres',
            'descripcion.*' => 'Máximo '.Catalogo::limite('descripcion').' caracteres',
            'rubro.*' => 'Elige un rubro de la lista', 'precio.*' => "Escribe un precio de 0 a {$max}, o déjalo vacío si es a cotizar",
            'unidad.*' => 'Elige cómo se cobra', 'tiempo.*' => 'Máximo '.Catalogo::limite('tiempo').' caracteres',
            'requisitos.*' => 'Máximo '.Catalogo::limite('requisitos').' caracteres', 'estado.*' => 'Elige si el servicio está activo o pausado',
            'aDistancia.*' => 'Elige cómo atiendes', 'aDomicilio.*' => 'Elige cómo atiendes', 'enLocal.*' => 'Elige cómo atiendes',
            'precioDesde.*' => 'Indica si el precio es «desde»',
        ]);
        if (! $v['aDistancia'] && ! $v['aDomicilio'] && ! $v['enLocal']) {
            throw new ErrorUso('Revisa los datos', 400, ['modalidades' => 'Elige al menos una forma de atender: a distancia, a domicilio o en tu local']);
        }
        $columnas = [
            'titulo' => $v['titulo'], 'descripcion' => $v['descripcion'] ?? '', 'rubro' => $v['rubro'],
            'precio' => $v['precio'] === null ? null : round((float) $v['precio'], 2),
            'precio_desde' => $v['precio'] !== null && (bool) $v['precioDesde'], 'unidad' => $v['unidad'],
            'a_distancia' => (bool) $v['aDistancia'], 'a_domicilio' => (bool) $v['aDomicilio'], 'en_local' => (bool) $v['enLocal'],
            'tiempo' => $v['tiempo'], 'requisitos' => $v['requisitos'], 'estado' => $v['estado'], 'updated_at' => now(),
        ];
        if ($actual) {
            DB::table('servicios')->where('id', $actual->id)->update($columnas);
            $id = (int) $actual->id;
        } else {
            $orden = (int) DB::table('servicios')->where('user_id', $u->id)->max('orden') + 1;
            $id = DB::table('servicios')->insertGetId([...$columnas, 'user_id' => $u->id, 'orden' => $orden, 'created_at' => now()]);
        }
        return self::formatoPropio(DB::table('servicios')->find($id));
    }

    /** Las solicitudes que ya llegaron conservan su conversación: solo pierden el enlace al servicio. */
    public static function eliminar(User $u, int $id): void
    {
        self::propio($u, $id);
        DB::table('trabajos')->where('servicio_id', $id)->update(['servicio_id' => null]);
        DB::table('servicios')->where('id', $id)->delete();
    }

    // ------------------------------------------------------------------ buscar

    /**
     * Búsqueda por cercanía (sección 4 del plan). Parámetros: lugar (si no, el del perfil), radio (km; 0: sin límite),
     * rubro, modalidad (aDistancia, aDomicilio, enLocal), q (texto), orden (distancia, calificacion, precio-asc,
     * precio-desc, recientes) y pagina. Cada servicio dice por qué aparece (cercania.como):
     *  - a distancia: quien lo ofrece es del mismo país;
     *  - a domicilio: el lugar está dentro del radio de atención de quien lo ofrece (0: todo el país);
     *  - en su local: el local está dentro del radio de la búsqueda.
     */
    public static function buscar(?User $u, array $q): array
    {
        $r = Catalogo::radio();
        $q = Validar::datos($q, [
            'lugar' => 'nullable|string|max:100', 'radio' => 'nullable|integer|min:0|max:'.$r['maximo'],
            'rubro' => ['nullable', Catalogo::regla('rubros')], 'modalidad' => 'nullable|in:'.implode(',', array_keys(self::MODALIDADES)),
            'q' => 'nullable|string|max:80', 'orden' => ['nullable', Catalogo::regla('ordenServicios')], 'pagina' => 'nullable|integer|min:1|max:1000',
        ], ['radio.*' => "El radio va de 0 a {$r['maximo']} km", 'modalidad.*' => 'Elige una modalidad de la lista', 'pagina.*' => 'Página inválida']);
        $o = Cercania::origen($u ? Perfiles::fila($u->id) : null, $q['lugar'] ?? null);
        $radio = (int) ($q['radio'] ?? $r['defecto']);
        $modalidad = $q['modalidad'] ?? null;
        $orden = $q['orden'] ?? 'distancia';

        $consulta = self::visibles()
            ->when($u, fn ($c) => $c->where('s.user_id', '!=', $u->id))
            ->when($q['rubro'] ?? null, fn ($c, $rubro) => $c->where('s.rubro', $rubro))
            ->when($modalidad, fn ($c, $m) => $c->where('s.'.self::MODALIDADES[$m], true));
        if ($texto = Texto::linea($q['q'] ?? '', 80)) {
            Buscar::contiene($consulta, ['s.titulo', 's.descripcion', 'p.nombre_negocio', 'p.oficio', 'p.lugar_texto'], $texto);
        }
        if ($o) {
            $consulta->where('p.pais', $o['pais']);
            if ($radio > 0) {
                // El recuadro del radio máximo alcanza a los locales del radio pedido y a los que atienden a domicilio hasta ahí.
                $caja = Geo::recuadro($o, $r['maximo']);
                $consulta->where(fn ($w) => $w->where('s.a_distancia', true)
                    ->orWhere(fn ($b) => $b->whereBetween('l.lat', $caja['lat'])->whereBetween('l.lng', $caja['lng']))
                    ->orWhere(fn ($d) => $d->where('s.a_domicilio', true)->where('p.radio_km', 0)));
            }
        }
        $lista = [];
        foreach ($consulta->orderByDesc('s.id')->limit(self::MAX_CANDIDATOS)->get(self::COLUMNAS) as $s) {
            $c = self::cercania($s, $o);
            $como = self::como($s, $c, $radio, $modalidad);
            if ($como) {
                $lista[] = ['s' => $s, 'c' => $c === null ? null : [...$c, 'como' => $como]];
            }
        }

        $calificaciones = $orden === 'calificacion' ? Resenas::resumenes(array_map(fn ($x) => (int) $x['s']->user_id, $lista), 'profesional') : [];
        $cerca = fn ($x) => $x['c'] === null ? 0 : (array_intersect($x['c']['como'], ['aDomicilio', 'enLocal']) ? $x['c']['km'] : 20000 + $x['c']['km']);
        $precio = fn ($x, $vacio) => $x['s']->precio === null ? $vacio : (float) $x['s']->precio;
        $comparar = match ($orden) {
            'calificacion' => fn ($a, $b) => ($calificaciones[(int) $b['s']->user_id]['promedio'] ?? -1) <=> ($calificaciones[(int) $a['s']->user_id]['promedio'] ?? -1)
                ?: ($calificaciones[(int) $b['s']->user_id]['total'] ?? 0) <=> ($calificaciones[(int) $a['s']->user_id]['total'] ?? 0) ?: $cerca($a) <=> $cerca($b),
            'precio-asc' => fn ($a, $b) => $precio($a, 1e9) <=> $precio($b, 1e9) ?: $cerca($a) <=> $cerca($b),
            'precio-desc' => fn ($a, $b) => $precio($b, -1) <=> $precio($a, -1) ?: $cerca($a) <=> $cerca($b),
            'recientes' => fn ($a, $b) => 0,
            default => fn ($a, $b) => $cerca($a) <=> $cerca($b) ?: (int) $b['s']->verificado <=> (int) $a['s']->verificado,
        };
        usort($lista, fn ($a, $b) => $comparar($a, $b) ?: $b['s']->id <=> $a['s']->id);

        $porPagina = Catalogo::limite('porPagina');
        $pagina = (int) ($q['pagina'] ?? 1);
        $parte = array_slice($lista, ($pagina - 1) * $porPagina, $porPagina);
        $calificaciones = Resenas::resumenes(array_map(fn ($x) => (int) $x['s']->user_id, $parte), 'profesional');
        return [
            'origen' => Perfiles::origenPublico($o, $radio, null),
            'servicios' => array_map(fn ($x) => self::formato($x['s'], $x['c'], $calificaciones[(int) $x['s']->user_id] ?? null, false), $parte),
            'total' => count($lista), 'pagina' => $pagina, 'porPagina' => $porPagina,
        ];
    }

    /** La cercanía hasta el centro del lugar de quien ofrece (franja, km, minutos y texto), como un trabajo presencial ahí. */
    private static function cercania(object $s, ?array $o): ?array
    {
        if (! $o) {
            return null;
        }
        $c = Cercania::de((object) ['modalidad' => 'presencial', 'lat' => $s->centro_lat, 'lng' => $s->centro_lng, 'nivel' => $s->nivel,
            'place_id' => $s->place_id, 'clave_distrito' => $s->clave_distrito, 'provincia_id' => $s->provincia_id,
            'region_id' => $s->region_id, 'pais' => $s->pais, 'area_id' => $s->place_id], $o);
        unset($c['rumbo'], $c['enArea']);
        return $c;
    }

    /** Las modalidades por las que el servicio le sirve a quien busca (vacía: no aparece). Sin lugar, todas las que ofrece. */
    private static function como(object $s, ?array $c, int $radio, ?string $soloEsta): array
    {
        $km = $c['km'] ?? null;
        $como = [];
        if ($s->a_distancia) {
            $como[] = 'aDistancia';
        }
        if ($s->a_domicilio && ($km === null || (int) $s->radio_km === 0 || $km <= (int) $s->radio_km)) {
            $como[] = 'aDomicilio';
        }
        if ($s->en_local && ($km === null || $radio === 0 || $km <= $radio)) {
            $como[] = 'enLocal';
        }
        return $soloEsta ? array_values(array_intersect($como, [$soloEsta])) : $como;
    }

    // ------------------------------------------------------------------ un servicio

    /**
     * La página de un servicio («/s/:id»): el servicio, quien lo ofrece (horario, la dirección si atiende en su local y
     * la hizo pública, su radio de atención a domicilio) y sus otros servicios. Quien lo ofrece también ve los suyos que
     * no se muestran (pausados o sin verificar), con el aviso de por qué.
     */
    public static function detalle(?User $u, int $id, ?string $lugar = null): array
    {
        $s = self::visibles()->where('s.id', $id)->first(self::COLUMNAS);
        $mio = $u && $s && (int) $s->user_id === (int) $u->id;
        if (! $s && $u) {
            $s = DB::table('servicios as s')->join('perfiles_cachuelo as p', 'p.user_id', '=', 's.user_id')->join('users as u', 'u.id', '=', 's.user_id')
                ->leftJoin('lugares as l', 'l.id', '=', 'p.place_id')->where('s.id', $id)->where('s.user_id', $u->id)->first(self::COLUMNAS);
            $mio = (bool) $s;
        }
        if (! $s) {
            throw new ErrorUso('Este servicio ya no está disponible', 404);
        }
        $o = $mio ? null : Cercania::origen($u ? Perfiles::fila($u->id) : null, $lugar);
        $c = self::cercania($s, $o);
        $f = self::formato($s, $c === null ? null : [...$c, 'como' => self::como($s, $c, 0, null)], Resenas::resumen((int) $s->user_id, 'profesional'), $mio);
        $f['proveedor'] += [
            'horario' => $s->horario, 'radioKm' => (int) $s->radio_km, 'miembroDesde' => Fechas::iso($s->miembro_desde),
            // Solo si atiende en su local y la hizo pública: es a donde van los clientes.
            'direccion' => $s->en_local && $s->direccion_visible === 'publica' ? $s->direccion : null,
        ];
        $otros = self::visibles()->where('s.user_id', $s->user_id)->where('s.id', '!=', $s->id)->orderBy('s.orden')->orderBy('s.id')
            ->limit(self::MAX_OTROS)->get(self::COLUMNAS);
        return [
            ...$f,
            'otros' => $otros->map(fn ($x) => self::formato($x, null, null, $mio))->all(),
            'conversacionId' => $u && ! $mio ? self::solicitudAbierta($u, (int) $s->id) : null,
            'aviso' => $mio ? ($s->estado === 'pausado' ? 'Este servicio está pausado: no aparece en las búsquedas.' : self::porQueNoSeVen($u)) : null,
        ];
    }

    /** Los servicios activos de un profesional o negocio (para su perfil público). */
    public static function delProveedor(int $userId): array
    {
        return self::visibles()->where('s.user_id', $userId)->orderBy('s.orden')->orderBy('s.id')->get(self::COLUMNAS)
            ->map(fn ($s) => self::formato($s, null, null, false))->all();
    }

    /** La conversación de una solicitud que la persona hizo de este servicio y sigue abierta (o con un acuerdo en curso). */
    private static function solicitudAbierta(User $u, int $servicioId): ?int
    {
        $id = DB::table('trabajos as t')->join('conversaciones as c', 'c.trabajo_id', '=', 't.id')
            ->where('t.user_id', $u->id)->where('t.servicio_id', $servicioId)->where('t.privado', true)->whereIn('t.estado', ['publicado', 'acordado'])
            ->orderByDesc('t.id')->value('c.id');
        return $id ? (int) $id : null;
    }

    // ------------------------------------------------------------------ solicitar

    /**
     * El cliente solicita el servicio: se crea un trabajo privado dirigido a quien lo ofrece (con el precio publicado
     * como referencia) y su conversación, con el pedido como primer mensaje. Opcional: adjuntar un documento de su
     * cuenta de AutograFlow (el PDF firmado si ya se completó) y, si el precio es fijo, proponerlo de una vez.
     * Si ya tenía una solicitud abierta de este servicio, devuelve esa conversación.
     */
    public static function solicitar(User $u, int $id, array $e): array
    {
        $s = self::visibles()->where('s.id', $id)->first(self::COLUMNAS);
        if (! $s) {
            throw new ErrorUso('Este servicio ya no está disponible', 404);
        }
        if ((int) $s->user_id === (int) $u->id) {
            throw new ErrorUso('Este servicio es tuyo', 409);
        }
        if ($ya = self::solicitudAbierta($u, (int) $s->id)) {
            return ['id' => $ya, 'nueva' => false, 'propuesta' => false];
        }
        $ofrecidas = array_keys(array_filter(self::MODALIDADES, fn ($columna) => (bool) $s->$columna));
        $v = Validar::datos($e, [
            'texto' => 'nullable|string', 'modalidad' => 'required|in:'.implode(',', $ofrecidas),
            'urgencia' => ['nullable', Catalogo::regla('urgencias')],
            'fecha' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.now()->subDay()->toDateString(), 'before:'.now()->addYear()->toDateString()],
            'ubicacion' => 'nullable', 'direccion' => 'nullable|string', 'documentoId' => 'nullable|integer|min:1', 'proponer' => 'nullable|boolean',
        ], [
            'modalidad.*' => count($ofrecidas) === 1 ? 'Este servicio es solo '.self::NOMBRES[$ofrecidas[0]] : 'Elige cómo quieres el servicio',
            'urgencia.*' => 'Elige para cuándo', 'fecha.*' => 'Elige una fecha desde hoy y dentro de un año',
            'documentoId.*' => 'Elige uno de tus documentos', 'direccion.*' => 'Escribe una dirección válida',
        ]);
        $max = Catalogo::limite('mensaje');
        $texto = Texto::parrafo($v['texto'] ?? '', $max + 1);
        if ($texto === '') {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => 'Cuéntale qué necesitas']);
        }
        if (mb_strlen($texto) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => "Máximo {$max} caracteres"]);
        }
        $direccion = Texto::linea($v['direccion'] ?? '', 500) ?: null;
        if ($direccion !== null && mb_strlen($direccion) > Catalogo::limite('direccion')) {
            throw new ErrorUso('Revisa los datos', 400, ['direccion' => 'Máximo '.Catalogo::limite('direccion').' caracteres']);
        }
        $modalidad = $v['modalidad'];
        $proveedor = Perfiles::nombrePublico($s, $s->name);
        $ubicacion = self::lugarDeLaSolicitud($u, $s, $modalidad, $v['ubicacion'] ?? null, $proveedor);
        $adjunto = isset($v['documentoId']) ? self::documento($u, (int) $v['documentoId']) : null;

        // El precio publicado queda como referencia del trabajo; el precio final se acuerda con una propuesta.
        $unidad = collect(Catalogo::datos()['unidadesServicio'])->firstWhere('id', $s->unidad);
        $forma = $s->precio === null ? 'convenir' : ($unidad['forma'] ?? 'fijo');
        $remoto = $modalidad === 'aDistancia';
        $alcance = $remoto ? 'pais' : 'distrito';
        Conversaciones::limiteDiario($u);
        $cliente = Validar::nombreCorto($u->name);
        $r = DB::transaction(function () use ($u, $s, $texto, $remoto, $forma, $v, $ubicacion, $alcance, $proveedor, $modalidad, $direccion, $cliente) {
            $tid = DB::table('trabajos')->insertGetId([
                'user_id' => $u->id, 'titulo' => mb_substr($s->titulo, 0, 100), 'descripcion' => $texto, 'rubro' => $s->rubro, 'tipo' => 'ocasional',
                'modalidad' => $remoto ? 'remoto' : 'presencial', 'presupuesto' => $s->precio, 'forma_pago' => $forma,
                'urgencia' => $v['urgencia'] ?? 'semana', 'fecha' => $v['fecha'] ?? null, ...Geo::columnas($ubicacion),
                'alcance' => $alcance, 'area_id' => Geo::ancestro($ubicacion['placeId'], $alcance)->id,
                'alcance_texto' => mb_substr("Solicitud a {$proveedor}", 0, 200),
                'direccion' => $modalidad === 'aDomicilio' ? $direccion : null, 'direccion_visible' => 'acuerdo',
                'estado' => 'publicado', 'privado' => true, 'servicio_id' => $s->id, 'dirigido_a' => $s->user_id,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            return Conversaciones::abrirSolicitud(DB::table('trabajos')->find($tid), $u, (int) $s->user_id,
                "{$cliente} solicitó el servicio «{$s->titulo}» (".self::NOMBRES[$modalidad].').', $texto,
                "🛎️ {$cliente} solicitó tu servicio «{$s->titulo}»");
        });
        if ($adjunto) {
            Conversaciones::adjuntar($u, $r['id'], $adjunto[0], $adjunto[1]);
        }
        // Proponer el precio publicado: solo si es un precio fijo por servicio (no «desde», ni por hora o por mes).
        $propuesta = false;
        if (Validar::booleano($v['proponer'] ?? null, false) && $s->precio !== null && (float) $s->precio >= 1 && ! $s->precio_desde && $forma === 'fijo') {
            Acuerdos::proponer($u, $r['id'], ['precio' => (float) $s->precio, 'formaPago' => 'fijo']);
            $propuesta = true;
        }
        return [...$r, 'propuesta' => $propuesta];
    }

    /**
     * Dónde es el servicio: a domicilio, el lugar del cliente (el que eligió o el de su perfil), que debe estar dentro del
     * radio de atención de quien lo ofrece; en su local, el lugar del negocio; a distancia, el del cliente si lo tiene.
     */
    private static function lugarDeLaSolicitud(User $u, object $s, string $modalidad, mixed $enviada, string $proveedor): array
    {
        $perfil = Perfiles::fila($u->id);
        $delCliente = $perfil && $perfil->ubicacion ? json_decode($perfil->ubicacion, true) : null;
        if ($modalidad === 'enLocal') {
            return ['placeId' => $s->place_id];
        }
        if ($modalidad === 'aDistancia') {
            return $delCliente && Geo::lugar($delCliente['placeId'] ?? null) ? Geo::ubicacion($delCliente, 'ubicacion', false) : ['placeId' => $s->place_id];
        }
        $ubicacion = $enviada !== null ? Geo::ubicacion($enviada, 'ubicacion', false) : ($delCliente ? Geo::ubicacion($delCliente, 'ubicacion', false) : null);
        if (! $ubicacion) {
            throw new ErrorUso('Revisa los datos', 400, ['ubicacion' => 'Elige dónde necesitas el servicio']);
        }
        $l = Geo::lugar($ubicacion['placeId']);
        $km = Geo::haversine(['lat' => (float) $l->lat, 'lng' => (float) $l->lng], ['lat' => (float) $s->centro_lat, 'lng' => (float) $s->centro_lng]);
        if ($l->pais !== $s->pais || ((int) $s->radio_km > 0 && $km > (int) $s->radio_km)) {
            throw new ErrorUso('Revisa los datos', 400, ['ubicacion' => (int) $s->radio_km > 0
                ? "{$proveedor} atiende a domicilio hasta {$s->radio_km} km de {$s->lugar_texto}, y ese lugar queda a ".Geo::formatoKm($km).'.'
                : "{$proveedor} atiende a domicilio solo en su país."]);
        }
        return $ubicacion;
    }

    /** [bytes, nombre] del PDF de un documento de la cuenta: el firmado si ya se completó; si no, el original. */
    private static function documento(User $u, int $documentoId): array
    {
        try {
            $d = Documentos::documentoDe((int) $u->cuenta_id, $documentoId);
        } catch (ErrorUso) {
            throw new ErrorUso('Revisa los datos', 400, ['documentoId' => 'Ese documento no está en tu cuenta']);
        }
        $firmado = $d->estado === 'completado' && $d->archivo_final;
        $bytes = Documentos::archivo($d, $firmado ? 'final' : 'original');
        if (strlen($bytes) > Conversaciones::MAX_PDF) {
            throw new ErrorUso('Revisa los datos', 400, ['documentoId' => 'Ese PDF pesa más de 5 MB: compártelo por otro medio después del acuerdo']);
        }
        return [$bytes, $d->nombre.($firmado ? '_firmado' : '').'.pdf'];
    }

    // ------------------------------------------------------------------ formato

    /** Un servicio como lo ve quien lo ofrece (tipo ServicioPropio de resources/shared/cachuelo.ts). */
    private static function formatoPropio(object $s): array
    {
        return [
            'id' => (int) $s->id, 'titulo' => $s->titulo, 'descripcion' => $s->descripcion, 'rubro' => $s->rubro,
            'precio' => $s->precio === null ? null : (float) $s->precio, 'precioDesde' => (bool) $s->precio_desde, 'unidad' => $s->unidad,
            'modalidades' => ['aDistancia' => (bool) $s->a_distancia, 'aDomicilio' => (bool) $s->a_domicilio, 'enLocal' => (bool) $s->en_local],
            'tiempo' => $s->tiempo, 'requisitos' => $s->requisitos, 'estado' => $s->estado, 'creadoEn' => Fechas::iso($s->created_at),
        ];
    }

    /** Un servicio con quien lo ofrece (tipo Servicio): sin teléfono, coordenadas ni dirección (esa va en el detalle). */
    private static function formato(object $s, ?array $c, ?array $calificacion, bool $mio): array
    {
        return [
            ...self::formatoPropio($s),
            'proveedor' => [
                'id' => (int) $s->user_id, 'nombre' => Perfiles::nombrePublico($s, $s->name, $mio), 'avatar' => $s->avatar,
                'tipo' => $s->tipo ?? 'persona', 'verificado' => (bool) $s->verificado, 'oficio' => $s->oficio, 'lugarTexto' => $s->lugar_texto,
                'calificacion' => $calificacion,
            ],
            'cercania' => $c,
            'esMio' => $mio,
        ];
    }
}
