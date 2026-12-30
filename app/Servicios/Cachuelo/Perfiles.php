<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\Buscar;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Geo;
use App\Servicios\Perfiles as PerfilesCuenta;
use App\Servicios\Saldo;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Perfil de Cachuelo de cada persona: trabaja como profesional o busca quién lo haga (cliente), su oficio, rubro,
 * tarifa, ubicación y cómo quiere ver el feed (radio, remotos, alertas). Es aparte del perfil de AutograFlow
 * (App\Servicios\Perfiles: avatar, nombre y facturación).
 *
 * Quien trabaja como profesional lo hace por su cuenta («persona») o como negocio (nombre comercial, RUC y horario).
 * Un negocio no aparece ante los demás hasta que la administración lo verifica (Cachuelo\Verificaciones).
 */
class Perfiles
{
    /** Lo que la persona puede cambiar (verificado lo decide la administración). */
    private const EDITABLES = ['modo', 'oficio', 'rubro', 'tarifaDesde', 'sobreMi', 'habilidades', 'telefono', 'ubicacion',
        'direccion', 'direccionVisible', 'radioKm', 'aceptaRemoto', 'alertas', 'tipo', 'nombreNegocio', 'ruc', 'horario'];

    /** Profesionales que se leen como máximo para el alcance estimado. */
    private const MAX_ALCANCE = 5000;

    public static function fila(int $userId): ?object
    {
        return DB::table('perfiles_cachuelo')->where('user_id', $userId)->first();
    }

    /** ¿Puede trabajar como profesional? Oficio, rubro y lugar: lo que hace falta para publicar servicios o su catálogo. */
    public static function completo(?object $p): bool
    {
        return $p && $p->modo === 'profesional' && $p->oficio && $p->rubro && $p->place_id;
    }

    /** El perfil propio (con todos sus datos); valores por defecto si todavía no tiene. */
    public static function formato(?object $p): array
    {
        return [
            'modo' => $p->modo ?? 'cliente',
            'oficio' => $p->oficio ?? null,
            'rubro' => $p->rubro ?? null,
            'tarifaDesde' => isset($p->tarifa_desde) ? (float) $p->tarifa_desde : null,
            'sobreMi' => $p->sobre_mi ?? null,
            'habilidades' => isset($p->habilidades) ? json_decode($p->habilidades, true) : [],
            'telefono' => $p->telefono ?? null,
            'ubicacion' => isset($p->ubicacion) ? json_decode($p->ubicacion, true) : null,
            'lugarTexto' => $p->lugar_texto ?? null,
            'direccion' => $p->direccion ?? null,
            'direccionVisible' => $p->direccion_visible ?? 'acuerdo',
            'radioKm' => isset($p->radio_km) ? (int) $p->radio_km : Catalogo::radio()['defecto'],
            'aceptaRemoto' => (bool) ($p->acepta_remoto ?? true),
            'alertas' => (bool) ($p->alertas ?? true),
            'verificado' => (bool) ($p->verificado ?? false),
            'tipo' => $p->tipo ?? 'persona',
            'nombreNegocio' => $p->nombre_negocio ?? null,
            'ruc' => $p->ruc ?? null,
            'horario' => $p->horario ?? null,
            'verificacion' => [
                'estado' => $p->verificacion ?? null, 'detalle' => $p->verificacion_detalle ?? null, 'nota' => $p->verificacion_nota ?? null,
                'pedidaEn' => Fechas::iso($p->verificacion_pedida_en ?? null), 'verificadoEn' => Fechas::iso($p->verificado_en ?? null),
            ],
        ];
    }

    /**
     * Cómo se muestra a los demás: el nombre del negocio, si ya está verificado; si no, el nombre corto de la persona
     * («Ana P.»). $propio: la misma persona, que ve su nombre completo (o el de su negocio, aunque esté en revisión).
     * $p: una fila con tipo, nombre_negocio y verificado (de perfiles_cachuelo o de una consulta que los incluya).
     */
    public static function nombrePublico(?object $p, ?string $nombre, bool $propio = false): string
    {
        $negocio = ($p->tipo ?? null) === 'negocio' && ($p->nombre_negocio ?? null);
        if ($negocio && ($propio || ($p->verificado ?? false))) {
            return $p->nombre_negocio;
        }
        return $propio ? (string) $nombre : Validar::nombreCorto($nombre);
    }

    /** Guarda el perfil. Lo que no viene en $e se conserva, así la página puede cambiar solo el modo o solo el radio. */
    public static function guardar(User $u, array $e): array
    {
        $fila = self::fila($u->id);
        $d = [...self::formato($fila), ...array_intersect_key($e, array_flip(self::EDITABLES))];
        $r = Catalogo::radio();
        $d['oficio'] = Texto::linea($d['oficio'], 200) ?: null;
        $d['sobreMi'] = Texto::parrafo($d['sobreMi'], 5000) ?: null;
        $d['direccion'] = Texto::linea($d['direccion'], 500) ?: null;
        $d['telefono'] = Texto::linea($d['telefono'], 40) ?: null;
        $d['nombreNegocio'] = Texto::linea($d['nombreNegocio'], 200) ?: null;
        $d['ruc'] = preg_replace('/\D+/', '', Texto::linea($d['ruc'], 30)) ?: null;
        $d['horario'] = Texto::linea($d['horario'], 300) ?: null;
        if (is_array($d['habilidades'])) {
            $vistas = [];
            foreach ($d['habilidades'] as $h) {
                $h = Texto::linea($h, 200);
                if ($h !== '' && ! isset($vistas[Geo::norm($h)])) {
                    $vistas[Geo::norm($h)] = $h;
                }
            }
            $d['habilidades'] = array_values($vistas);
        }
        $v = Validar::datos($d, [
            'modo' => 'required|in:profesional,cliente',
            'oficio' => 'nullable|string|required_if:modo,profesional|min:2|max:'.Catalogo::limite('oficio'),
            'rubro' => ['nullable', 'required_if:modo,profesional', Catalogo::regla('rubros')],
            'tarifaDesde' => 'nullable|numeric|min:0|max:'.Catalogo::limite('presupuestoMaximo'),
            'sobreMi' => 'nullable|string|max:'.Catalogo::limite('sobreMi'),
            'habilidades' => 'present|array|max:'.Catalogo::limite('habilidades'),
            'habilidades.*' => 'string|max:'.Catalogo::limite('habilidad'),
            'telefono' => ['nullable', 'string', 'regex:/^\+?[0-9][0-9 ()-]{5,19}$/'],
            'ubicacion' => 'nullable',
            'direccion' => 'nullable|string|max:'.Catalogo::limite('direccion'),
            'direccionVisible' => ['required', Catalogo::regla('visibilidadDireccion')],
            'radioKm' => ['required', 'integer', 'max:'.$r['maximo'], function ($campo, $valor, $falla) use ($r) {
                if ((int) $valor !== 0 && (int) $valor < $r['minimo']) {
                    $falla("El radio va de {$r['minimo']} a {$r['maximo']} km (0: sin límite)");
                }
            }],
            'aceptaRemoto' => 'required|boolean',
            'alertas' => 'required|boolean',
            'tipo' => ['required', Catalogo::regla('tiposPerfil')],
            'nombreNegocio' => 'nullable|string|min:2|max:'.Catalogo::limite('nombreNegocio'),
            'ruc' => ['nullable', 'string', function ($campo, $valor, $falla) {
                if (! PerfilesCuenta::rucValido((string) $valor)) {
                    $falla('El RUC no es válido: son 11 dígitos y empieza con 10, 15, 16, 17 o 20.');
                }
            }],
            'horario' => 'nullable|string|max:'.Catalogo::limite('horario'),
        ], [
            'oficio.required_if' => 'Escribe tu oficio o lo que haces',
            'oficio.*' => 'Escribe tu oficio (máximo '.Catalogo::limite('oficio').' caracteres)',
            'rubro.required_if' => 'Elige tu rubro',
            'rubro.*' => 'Elige un rubro de la lista',
            'tarifaDesde.*' => 'Escribe un monto válido',
            'sobreMi.*' => 'Máximo '.Catalogo::limite('sobreMi').' caracteres',
            'habilidades.max' => 'Hasta '.Catalogo::limite('habilidades').' habilidades',
            'habilidades.*' => 'Cada habilidad, hasta '.Catalogo::limite('habilidad').' caracteres',
            'telefono.*' => 'Escribe un teléfono válido',
            'direccion.*' => 'Máximo '.Catalogo::limite('direccion').' caracteres',
            'direccionVisible.*' => 'Elige quién ve tu dirección',
            'radioKm.*' => "El radio va de {$r['minimo']} a {$r['maximo']} km (0: sin límite)",
            'tipo.*' => 'Elige si trabajas por tu cuenta o como negocio',
            'nombreNegocio.*' => 'El nombre del negocio va de 2 a '.Catalogo::limite('nombreNegocio').' caracteres',
            'horario.*' => 'Máximo '.Catalogo::limite('horario').' caracteres',
        ]);
        if ($v['modo'] === 'profesional' && $v['tipo'] === 'negocio' && ! $v['nombreNegocio']) {
            throw new ErrorUso('Revisa los datos', 400, ['nombreNegocio' => 'Escribe el nombre de tu negocio']);
        }

        // Ubicación: solo se vuelve a resolver si cambió (si no, se conservan las columnas guardadas).
        $columnasUbicacion = [];
        if (array_key_exists('ubicacion', $e)) {
            $columnasUbicacion = $e['ubicacion'] === null
                ? array_fill_keys(['place_id', 'nivel', 'pais', 'lat', 'lng', 'lugar_texto', 'provincia_id', 'region_id', 'clave_distrito', 'ubicacion'], null)
                : Geo::columnas(Geo::ubicacion($e['ubicacion']));
        }
        if ($v['modo'] === 'profesional' && ! ($columnasUbicacion['place_id'] ?? $fila->place_id ?? null)) {
            throw new ErrorUso('Revisa los datos', 400, ['ubicacion' => 'Elige dónde trabajas para aparecer cerca de tus clientes']);
        }

        // La verificación revisó un tipo, un nombre y un RUC: si cambia el tipo, vuelve a empezar; si un negocio ya
        // aprobado cambia su nombre o su RUC, vuelve a revisión (y deja de mostrarse hasta que se apruebe otra vez).
        $verificacion = [];
        if ($fila && ($fila->verificacion || $fila->verificado)) {
            if ($v['tipo'] !== ($fila->tipo ?? 'persona')) {
                $verificacion = ['verificado' => false, 'verificacion' => null, 'verificacion_nota' => null, 'verificado_en' => null];
            } elseif ($v['tipo'] === 'negocio' && $fila->verificacion === 'aprobada'
                && ($v['nombreNegocio'] !== $fila->nombre_negocio || $v['ruc'] !== $fila->ruc)) {
                $verificacion = ['verificado' => false, 'verificacion' => 'pendiente', 'verificacion_pedida_en' => now(), 'verificado_en' => null,
                    'verificacion_nota' => 'Cambiaste el nombre o el RUC del negocio: lo revisamos de nuevo.'];
            }
        }

        $columnas = [
            'modo' => $v['modo'], 'oficio' => $v['oficio'], 'rubro' => $v['rubro'],
            'tarifa_desde' => $v['tarifaDesde'] === null ? null : round((float) $v['tarifaDesde'], 2),
            'sobre_mi' => $v['sobreMi'], 'habilidades' => json_encode($v['habilidades'], JSON_UNESCAPED_UNICODE), 'telefono' => $v['telefono'],
            'direccion' => $v['direccion'], 'direccion_visible' => $v['direccionVisible'], 'radio_km' => (int) $v['radioKm'],
            'acepta_remoto' => (bool) $v['aceptaRemoto'], 'alertas' => (bool) $v['alertas'],
            'tipo' => $v['tipo'], 'nombre_negocio' => $v['nombreNegocio'], 'ruc' => $v['ruc'], 'horario' => $v['horario'],
            ...$verificacion, ...$columnasUbicacion, 'updated_at' => now(),
        ];
        if ($fila) {
            DB::table('perfiles_cachuelo')->where('user_id', $u->id)->update($columnas);
        } else {
            DB::table('perfiles_cachuelo')->insert(['user_id' => $u->id, ...$columnas, 'created_at' => now()]);
        }
        return self::formato(self::fila($u->id));
    }

    /**
     * Profesionales con perfil completo (oficio y lugar), sin contar a quien pregunta, a los suspendidos ni a los
     * negocios que todavía no se verificaron.
     */
    private static function profesionales(?int $menos)
    {
        return DB::table('perfiles_cachuelo as p')
            ->where('p.modo', 'profesional')->whereNotNull('p.oficio')->whereNotNull('p.place_id')
            ->where(fn ($w) => $w->where('p.tipo', '!=', 'negocio')->orWhere('p.verificado', true))
            ->whereNotIn('p.user_id', fn ($s) => $s->select('id')->from('users')->whereNotNull('cachuelo_suspendido_en'))
            ->when($menos, fn ($q) => $q->where('p.user_id', '!=', $menos));
    }

    /** De esos, los que ven los anuncios de trabajo: su cuenta tiene saldo (Saldo::veAnuncios). */
    private static function conSaldo($consulta)
    {
        return $consulta->whereIn('p.user_id', fn ($s) => $s->select('id')->from('users')->whereIn('cuenta_id', Saldo::cuentasQueVenAnuncios()));
    }

    /**
     * Profesionales cerca de un lugar (vista del cliente). Orden: recomendados (la zona y, dentro de ella, el saldo de
     * cada uno; ver Cercania::recomendado), distancia o calificacion. La distancia se mide hasta el centro del lugar de
     * cada profesional, nunca hasta su GPS; no se envían coordenadas, teléfono ni saldo.
     */
    public static function cercanos(User $u, array $q): array
    {
        $r = Catalogo::radio();
        $q = Validar::datos($q, [
            'lugar' => 'nullable|string|max:100', 'radio' => 'nullable|integer|min:0|max:'.$r['maximo'],
            'rubro' => ['nullable', Catalogo::regla('rubros')], 'q' => 'nullable|string|max:80',
            'orden' => ['nullable', Catalogo::regla('ordenProfesionales')], 'pagina' => 'nullable|integer|min:1|max:1000',
        ]);
        $orden = $q['orden'] ?? 'recomendados';
        $perfil = self::fila($u->id);
        $o = Cercania::origen($perfil, $q['lugar'] ?? null);
        $radio = (int) ($q['radio'] ?? $r['maximo']);
        $consulta = self::profesionales($u->id)
            ->join('users as u', 'u.id', '=', 'p.user_id')
            ->join('lugares as l', 'l.id', '=', 'p.place_id')
            ->when($q['rubro'] ?? null, fn ($c, $rubro) => $c->where('p.rubro', $rubro));
        if ($texto = Texto::linea($q['q'] ?? '', 80)) {
            Buscar::contiene($consulta, ['p.oficio', 'p.sobre_mi', 'p.habilidades', 'p.lugar_texto', 'u.name', 'p.nombre_negocio'], $texto);
        }
        if ($o && $radio > 0) {
            $caja = Geo::recuadro($o, $radio);
            $consulta->whereBetween('l.lat', $caja['lat'])->whereBetween('l.lng', $caja['lng']);
        } elseif ($o) {
            $consulta->where('p.pais', $o['pais']);
        }
        $lista = [];
        foreach ($consulta->limit(2000)->get(['p.*', 'u.name', 'u.avatar', 'u.cuenta_id', 'l.lat as centro_lat', 'l.lng as centro_lng']) as $p) {
            $km = $o ? Geo::haversine($o, ['lat' => (float) $p->centro_lat, 'lng' => (float) $p->centro_lng]) : null;
            if ($km !== null && $radio > 0 && $km > $radio) {
                continue;
            }
            $lista[] = [$p, $km];
        }
        $saldos = $orden === 'recomendados' ? Saldo::disponibles(array_map(fn ($x) => (int) $x[0]->cuenta_id, $lista)) : [];
        $notas = $orden === 'calificacion' ? Resenas::resumenes(array_map(fn ($x) => (int) $x[0]->user_id, $lista), 'profesional') : [];
        $claves = [];
        foreach ($lista as [$p, $km]) {
            $id = (int) $p->user_id;
            $claves[$id] = match ($orden) {
                'distancia' => [$km ?? 1e9, $p->verificado ? 0 : 1],
                'calificacion' => [-($notas[$id]['promedio'] ?? -1), -$notas[$id]['total'], $km ?? 1e9],
                default => Cercania::recomendado(Cercania::hasta($p, $o), $saldos[(int) $p->cuenta_id] ?? 0, (bool) $p->verificado),
            };
        }
        usort($lista, fn ($a, $b) => $claves[(int) $a[0]->user_id] <=> $claves[(int) $b[0]->user_id] ?: $a[0]->user_id <=> $b[0]->user_id);
        $porPagina = Catalogo::limite('porPagina');
        $pagina = (int) ($q['pagina'] ?? 1);
        $parte = array_slice($lista, ($pagina - 1) * $porPagina, $porPagina);
        $calificaciones = Resenas::resumenes(array_map(fn ($x) => (int) $x[0]->user_id, $parte), 'profesional');
        return [
            'origen' => self::origenPublico($o, $radio, null),
            'profesionales' => array_map(fn ($x) => [
                'id' => (int) $x[0]->user_id, 'nombre' => self::nombrePublico($x[0], $x[0]->name), 'avatar' => $x[0]->avatar, 'tipo' => $x[0]->tipo ?? 'persona',
                'oficio' => $x[0]->oficio, 'rubro' => $x[0]->rubro, 'tarifaDesde' => $x[0]->tarifa_desde === null ? null : (float) $x[0]->tarifa_desde,
                'sobreMi' => $x[0]->sobre_mi, 'habilidades' => json_decode($x[0]->habilidades ?? '[]', true) ?: [],
                'lugarTexto' => $x[0]->lugar_texto, 'verificado' => (bool) $x[0]->verificado, 'km' => $x[1] === null ? null : round($x[1], 1),
                'calificacion' => $calificaciones[(int) $x[0]->user_id],
            ], $parte),
            'total' => count($lista), 'pagina' => $pagina, 'porPagina' => $porPagina,
        ];
    }

    /** Lo que se devuelve del origen: sin coordenadas. */
    public static function origenPublico(?array $o, int $radio, ?bool $remotos): array
    {
        return ['placeId' => $o['placeId'] ?? null, 'lugarTexto' => $o['lugarTexto'] ?? null, 'radioKm' => $radio, 'remotos' => $remotos];
    }

    /**
     * Alcance estimado antes de publicar: cuántos profesionales verían el trabajo en su feed (y cuántos de ese rubro).
     * Usa las mismas reglas del feed: dentro del radio de cada profesional, o dentro del área si el cliente busca más allá
     * de su distrito; los remotos, quienes aceptan remotos. Solo cuentan quienes ven los anuncios (tienen saldo).
     */
    public static function alcance(User $u, array $q): array
    {
        $q = Validar::datos($q, [
            'placeId' => 'required|string|max:100', 'alcance' => 'nullable|in:'.implode(',', Geo::NIVELES),
            'rubro' => ['nullable', Catalogo::regla('rubros')], 'modalidad' => ['nullable', Catalogo::regla('modalidades')],
        ], ['placeId.*' => 'Elige un lugar de la lista']);
        $alcance = $q['alcance'] ?? 'distrito';
        $rubro = $q['rubro'] ?? null;
        $base = self::conSaldo(self::profesionales($u->id));
        if (($q['modalidad'] ?? null) === 'remoto') {
            $remotos = (clone $base)->where('p.acepta_remoto', true);
            return ['total' => (clone $remotos)->count(), 'mismoRubro' => $rubro ? $remotos->where('p.rubro', $rubro)->count() : 0];
        }
        $lugar = Geo::lugar($q['placeId']);
        $area = Geo::ancestro($q['placeId'], $alcance);
        if (! $lugar || ! $area) {
            return ['total' => 0, 'mismoRubro' => 0];
        }
        $total = $mismo = 0;
        foreach (self::queLoVen($base, ['lat' => $lugar->lat, 'lng' => $lugar->lng], $area->id, $alcance) as [$p]) {
            $total++;
            $mismo += $rubro && $p->rubro === $rubro ? 1 : 0;
        }
        return ['total' => $total, 'mismoRubro' => $mismo];
    }

    /**
     * Los profesionales (de la consulta $base) que verían en su feed un trabajo en $punto con ese alcance: dentro de su
     * radio, o dentro del área si el cliente busca más allá de su distrito. Devuelve [[fila, km], …].
     */
    private static function queLoVen($base, array $punto, string $areaId, string $alcance): array
    {
        $caja = Geo::recuadro($punto, Catalogo::radio()['maximo']);
        $filas = $base->where(function ($w) use ($caja, $areaId, $alcance) {
            $w->where('p.radio_km', 0)
                ->orWhere(fn ($b) => $b->whereBetween('p.lat', $caja['lat'])->whereBetween('p.lng', $caja['lng']));
            if ($alcance !== 'distrito') {
                $w->orWhere('p.place_id', $areaId)->orWhere('p.place_id', 'like', addcslashes($areaId, '%_\\').'/%');
            }
        })->limit(self::MAX_ALCANCE)->get(['p.user_id', 'p.place_id', 'p.lat', 'p.lng', 'p.radio_km', 'p.rubro']);
        $lista = [];
        foreach ($filas as $p) {
            $km = Geo::haversine(['lat' => (float) $p->lat, 'lng' => (float) $p->lng], $punto);
            if ((int) $p->radio_km === 0 || $km <= (int) $p->radio_km || ($alcance !== 'distrito' && Geo::dentroDe($p->place_id, $areaId))) {
                $lista[] = [$p, $km];
            }
        }
        return $lista;
    }

    /**
     * Para las alertas de trabajos nuevos: los profesionales del rubro del trabajo, con saldo y las alertas encendidas, que
     * lo verían en su feed (los remotos, quienes aceptan remotos). Los más cercanos primero, hasta $limite.
     */
    public static function quienesVen(object $t, int $limite): array
    {
        $base = self::conSaldo(self::profesionales((int) $t->user_id))->where('p.rubro', $t->rubro)->where('p.alertas', true);
        if ($t->modalidad === 'remoto') {
            return $base->where('p.acepta_remoto', true)->orderByDesc('p.updated_at')->limit($limite)->pluck('p.user_id')->map(fn ($x) => (int) $x)->all();
        }
        if ($t->lat === null || ! $t->area_id) {
            return [];
        }
        $lista = self::queLoVen($base, ['lat' => (float) $t->lat, 'lng' => (float) $t->lng], $t->area_id, $t->alcance);
        usort($lista, fn ($a, $b) => $a[1] <=> $b[1]);
        return array_map(fn ($x) => (int) $x[0]->user_id, array_slice($lista, 0, $limite));
    }
}
