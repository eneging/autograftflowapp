<?php

namespace App\Servicios;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Lugares de América para Cachuelo (País › Región › Provincia › Ciudad › Distrito). Es el par en el servidor de
 * resources/shared/geo.ts: los dos leen resources/shared/geo/lugares.json y llegan a los mismos ids.
 *
 * Los ids son rutas («PE/lima/lima-metropolitana/miraflores»): un lugar está dentro de otro si su id empieza con el del
 * otro, y las áreas que lo contienen son los prefijos de su id. Por eso la cadena de un lugar se lee con una sola consulta
 * y el feed compara áreas sin consultar lugares.
 *
 * El catálogo vive en la tabla «lugares», que llena la migración de Cachuelo y se recarga con «php artisan cachuelo:lugares»
 * al cambiar el archivo. No tiene claves foráneas: recargarlo no toca perfiles ni trabajos.
 *
 * Fuentes: INEI (Perú) y countries-states-cities-database (resto de América), licencia ODbL: hay que mencionarlas en la página.
 */
class Geo
{
    public const NIVELES = ['pais', 'region', 'provincia', 'ciudad', 'distrito'];

    public const CAMPOS = ['region', 'provincia', 'ciudad', 'distrito'];

    private const TIPO = ['R' => 'region', 'P' => 'provincia', 'C' => 'ciudad', 'D' => 'distrito'];

    private const ETIQUETAS_BASE = ['region' => 'Región', 'provincia' => 'Provincia', 'ciudad' => 'Ciudad', 'distrito' => 'Distrito'];

    /** El GPS se acepta si está a lo más a estos km del lugar elegido; más lejos no coincide con él y se usa el centro del lugar. */
    private const GPS_MAX_KM = ['distrito' => 150, 'ciudad' => 150, 'provincia' => 400, 'region' => 1000, 'pais' => 4000];

    private const R_TIERRA = 6371;

    /** Lugares ya leídos en esta petición (null: no existe). */
    private static array $memo = [];

    public static function archivo(): string
    {
        return resource_path('shared/geo/lugares.json');
    }

    // ------------------------------------------------------------------ catálogo

    /**
     * Filas de la tabla «lugares» a partir del archivo, con las mismas reglas que crearGeo() en geo.ts: el padre de una
     * región es el país; el de una provincia, la región; el de una ciudad, la provincia o la región; el de un distrito,
     * la provincia. Sin coordenadas, las del padre.
     */
    public static function filas(array $datos, ?array $paises = null): \Generator
    {
        foreach ($datos['paises'] as $p) {
            if ($paises !== null && ! in_array($p['id'], $paises, true)) {
                continue;
            }
            $pais = ['id' => $p['id'], 'padre_id' => null, 'nivel' => 'pais', 'nombre' => $p['nombre'], 'ciudad' => null, 'pais' => $p['id'],
                'lat' => $p['lat'], 'lng' => $p['lng'],
                'datos' => json_encode(['bandera' => $p['bandera'], 'tel' => $p['tel'], 'etiquetas' => $p['etiquetas']], JSON_UNESCAPED_UNICODE)];
            yield $pais;
            $reg = $prov = null;
            foreach (explode("\n", $p['lugares']) as $linea) {
                if ($linea === '') {
                    continue;
                }
                [$t, $tramo, $nombre, $lat, $lng, $ciudad] = explode('|', $linea) + array_fill(0, 6, '');
                $padre = match ($t) { 'R' => $pais, 'P' => $reg, 'C' => $prov ?? $reg, default => $prov };
                if (! $padre || ! isset(self::TIPO[$t])) {
                    continue;
                }
                $fila = ['id' => "{$padre['id']}/{$tramo}", 'padre_id' => $padre['id'], 'nivel' => self::TIPO[$t], 'nombre' => $nombre,
                    'ciudad' => $ciudad !== '' ? $ciudad : null, 'pais' => $p['id'],
                    'lat' => $lat === '' ? $padre['lat'] : (float) $lat, 'lng' => $lng === '' ? $padre['lng'] : (float) $lng, 'datos' => null];
                yield $fila;
                if ($t === 'R') {
                    $reg = $fila;
                    $prov = null;
                } elseif ($t === 'P') {
                    $prov = $fila;
                }
            }
        }
    }

    /**
     * Vuelve a llenar la tabla «lugares» desde el archivo. Con todos los países comprueba que los ids sean los mismos
     * que arma geo.ts (la «huella» que guarda el archivo). $paises carga solo algunos (para las pruebas).
     */
    public static function cargarCatalogo(?array $paises = null): int
    {
        $datos = json_decode(file_get_contents(self::archivo()), true, flags: JSON_THROW_ON_ERROR);
        $filas = iterator_to_array(self::filas($datos, $paises), false);
        if ($paises === null) {
            $ids = array_column($filas, 'id');
            sort($ids, SORT_STRING);
            if (count($ids) !== $datos['huella']['total'] || sha1(implode("\n", $ids)) !== $datos['huella']['sha1']) {
                throw new RuntimeException('El catálogo de lugares no coincide con su huella: vuelve a generarlo con scripts/geo-a-json.mjs.');
            }
        }
        DB::transaction(function () use ($filas) {
            DB::table('lugares')->delete();
            foreach (array_chunk($filas, 500) as $parte) {
                DB::table('lugares')->insert($parte);
            }
        });
        self::$memo = [];
        return count($filas);
    }

    // ------------------------------------------------------------------ sin catálogo

    /** Minúsculas y sin tildes («Surco» ≈ «surco»), para comparar lo escrito a mano. */
    public static function norm(?string $s): string
    {
        return trim(mb_strtolower(Str::ascii((string) $s)));
    }

    /** El id y los de todas las áreas que lo contienen: «PE», «PE/lima», «PE/lima/lima-metropolitana», … */
    public static function areasDe(?string $id): array
    {
        if (! $id) {
            return [];
        }
        $partes = explode('/', $id);
        return array_map(fn ($i) => implode('/', array_slice($partes, 0, $i + 1)), array_keys($partes));
    }

    /** ¿El lugar «id» está dentro del área «area»? */
    public static function dentroDe(?string $id, ?string $area): bool
    {
        return $id && $area && ($id === $area || str_starts_with($id, "{$area}/"));
    }

    /** Distancia en km entre dos puntos ['lat' => …, 'lng' => …] (Haversine). */
    public static function haversine(?array $a, ?array $b): ?float
    {
        if (! $a || ! $b) {
            return null;
        }
        $dLat = deg2rad($b['lat'] - $a['lat']);
        $dLng = deg2rad($b['lng'] - $a['lng']);
        $h = sin($dLat / 2) ** 2 + cos(deg2rad($a['lat'])) * cos(deg2rad($b['lat'])) * sin($dLng / 2) ** 2;
        return 2 * self::R_TIERRA * asin(min(1, sqrt($h)));
    }

    /** Rumbo en grados (0 = norte, 90 = este) de a → b, para el radar (como rumbo() en geo.ts). */
    public static function rumbo(array $a, array $b): float
    {
        $dLng = deg2rad($b['lng'] - $a['lng']);
        $y = sin($dLng) * cos(deg2rad($b['lat']));
        $x = cos(deg2rad($a['lat'])) * sin(deg2rad($b['lat'])) - sin(deg2rad($a['lat'])) * cos(deg2rad($b['lat'])) * cos($dLng);
        return fmod(rad2deg(atan2($y, $x)) + 360, 360);
    }

    /** Recuadro de lat y lng que contiene el círculo de «km» alrededor del punto (filtro rápido en SQL antes de la distancia exacta). */
    public static function recuadro(array $p, float $km): array
    {
        $dLat = $km / 111.32;
        $dLng = $km / (111.32 * max(0.05, cos(deg2rad($p['lat']))));
        return ['lat' => [$p['lat'] - $dLat, $p['lat'] + $dLat], 'lng' => [$p['lng'] - $dLng, $p['lng'] + $dLng]];
    }

    /** «850 m» · «3.2 km» · «24 km», como formatoKm() en geo.ts. */
    public static function formatoKm(?float $km): string
    {
        if ($km === null) {
            return '';
        }
        if ($km < 1) {
            return max(100, (int) round($km * 10) * 100).' m';
        }
        return $km < 10 ? number_format($km, 1, '.', '').' km' : round($km).' km';
    }

    /** Tiempo urbano estimado: 22 km/h promedio más 8 minutos para salir. */
    public static function minutosHasta(float $km): int
    {
        return (int) round($km / 22 * 60 + 8);
    }

    // ------------------------------------------------------------------ con catálogo

    /** Varios lugares por id, en una consulta; devuelve [id => lugar] solo con los que existen. */
    public static function lugares(array $ids): array
    {
        $faltan = array_values(array_filter(array_unique($ids), fn ($id) => is_string($id) && ! array_key_exists($id, self::$memo)));
        if ($faltan) {
            foreach (DB::table('lugares')->whereIn('id', $faltan)->get() as $l) {
                $l->lat = (float) $l->lat;
                $l->lng = (float) $l->lng;
                self::$memo[$l->id] = $l;
            }
            foreach ($faltan as $id) {
                self::$memo[$id] ??= null;
            }
        }
        $out = [];
        foreach ($ids as $id) {
            if (is_string($id) && (self::$memo[$id] ?? null)) {
                $out[$id] = self::$memo[$id];
            }
        }
        return $out;
    }

    public static function lugar(?string $id): ?object
    {
        return $id ? (self::lugares([$id])[$id] ?? null) : null;
    }

    /** [lugar, padre, …, país]; vacía si el lugar no existe. */
    public static function cadena(?string $id): array
    {
        $areas = array_reverse(self::areasDe($id));
        $ls = self::lugares($areas);
        $out = [];
        foreach ($areas as $a) {
            if (! isset($ls[$a])) {
                return [];
            }
            $out[] = $ls[$a];
        }
        return $out;
    }

    /**
     * El área de un nivel que contiene al lugar. Si ese nivel no existe en su cadena (México no tiene provincias),
     * el lugar mismo cuando ya es más general, o el siguiente nivel más general. Igual que ancestro() en geo.ts.
     */
    public static function ancestro(?string $id, string $nivel): ?object
    {
        $cadena = self::cadena($id);
        if (! $cadena) {
            return null;
        }
        foreach ($cadena as $l) {
            if ($l->nivel === $nivel) {
                return $l;
            }
        }
        $buscado = array_search($nivel, self::NIVELES, true);
        if (array_search($cadena[0]->nivel, self::NIVELES, true) <= $buscado) {
            return $cadena[0];
        }
        foreach ($cadena as $l) {
            if (array_search($l->nivel, self::NIVELES, true) < $buscado) {
                return $l;
            }
        }
        return end($cadena);
    }

    /** Nombres de los niveles en un país: «Departamento / Región», «Provincia»… */
    public static function etiquetas(string $pais): array
    {
        $p = self::lugar($pais);
        return $p && $p->datos ? (json_decode($p->datos, true)['etiquetas'] ?? self::ETIQUETAS_BASE) : self::ETIQUETAS_BASE;
    }

    public static function etiquetaNivel(object $l, ?string $nivel = null): string
    {
        $nivel ??= $l->nivel;
        return $nivel === 'pais' ? 'País' : (self::etiquetas($l->pais)[$nivel] ?? $nivel);
    }

    /** Campos de texto de un lugar del catálogo (como camposDeLugar() en geo.ts). */
    public static function camposDeLugar(?object $l): array
    {
        if (! $l) {
            return ['pais' => '', 'region' => '', 'provincia' => '', 'ciudad' => '', 'distrito' => ''];
        }
        $en = [];
        foreach (self::cadena($l->id) as $x) {
            $en[$x->nivel] ??= $x;
        }
        $prov = $en['provincia'] ?? null;
        $dist = $en['distrito'] ?? null;
        return [
            'pais' => $l->pais, 'region' => $en['region']->nombre ?? '', 'provincia' => $prov->nombre ?? '',
            // Ciudad: nodo propio; en el Perú, la ciudad del distrito o la capital de la provincia.
            'ciudad' => ($en['ciudad'] ?? null)?->nombre ?: ($dist ? ($dist->ciudad ?: $dist->nombre) : ($prov->ciudad ?? '')),
            'distrito' => $dist->nombre ?? '',
        ];
    }

    /** Campos de una ubicación guardada: lo escrito a mano, si lo hay, o lo del catálogo. */
    public static function camposDe(?array $u): array
    {
        $base = self::camposDeLugar(self::lugar($u['placeId'] ?? null));
        if (! $u || empty($u['manual'])) {
            return $base;
        }
        return ['pais' => ($u['pais'] ?? '') ?: $base['pais'], ...array_combine(self::CAMPOS, array_map(fn ($c) => $u[$c] ?? '', self::CAMPOS))];
    }

    /** «Miraflores, Lima» · «Pocitos, Montevideo» (como corto() en geo.ts). */
    public static function corto(?array $u): string
    {
        $f = self::camposDe($u);
        $p = self::lugar($f['pais'] ?: null);
        if (! $p) {
            return 'Ubicación sin definir';
        }
        $primero = $f['distrito'] ?: $f['ciudad'] ?: $f['provincia'] ?: $f['region'] ?: $p->nombre;
        foreach ([$f['ciudad'], $f['region'], $p->nombre] as $x) {
            if ($x !== '' && self::norm($x) !== self::norm($primero)) {
                return "{$primero}, {$x}";
            }
        }
        return $primero;
    }

    /** Alcances posibles para una ubicación: los niveles de su cadena, y «distrito» si se escribió uno a mano. */
    public static function alcancesPara(array $u): array
    {
        $cadena = self::cadena($u['placeId'] ?? null);
        if (! $cadena) {
            return [];
        }
        $ids = array_map(fn ($l) => $l->nivel, $cadena);
        if (! empty($u['manual']) && ($u['distrito'] ?? '') !== '' && $cadena[0]->nivel !== 'distrito') {
            array_unshift($ids, 'distrito');
        }
        return array_values(array_unique($ids));
    }

    /** El área de un trabajo en palabras: «Todo Lima Metropolitana (provincia)» (como textoAlcance() en geo.ts). */
    public static function textoAlcance(string $modalidad, array $u, string $alcance): string
    {
        if ($modalidad === 'remoto') {
            return 'Remoto · desde cualquier lugar';
        }
        $area = self::ancestro($u['placeId'] ?? null, $alcance ?: 'distrito');
        if (! $area) {
            return 'Ubicación aproximada';
        }
        if ($alcance === 'distrito' && ! empty($u['manual']) && ($u['distrito'] ?? '') !== '' && $area->nivel !== 'distrito') {
            return "Solo {$u['distrito']} (".mb_strtolower(self::etiquetas($area->pais)['distrito']).')';
        }
        $etiqueta = mb_strtolower(self::etiquetaNivel($area));
        return match ($area->nivel) {
            'distrito' => "Solo {$area->nombre} ({$etiqueta})",
            'pais' => "Todo {$area->nombre}",
            default => "Todo {$area->nombre} ({$etiqueta})",
        };
    }

    /**
     * Valida y normaliza una ubicación enviada por la página: {placeId, lat?, lng?, manual?, region?, provincia?, ciudad?, distrito?}.
     * El lugar debe estar en el catálogo. El GPS se guarda redondeado a 3 decimales (~110 m) y solo si coincide con el
     * lugar; con $conGps = false no se guarda (los trabajos se ubican por el centro de su lugar, ver Cachuelo\Trabajos).
     * Lo escrito a mano (un distrito que no está en el catálogo) se guarda limpio, con el país del lugar.
     */
    public static function ubicacion(mixed $e, string $campo = 'ubicacion', bool $conGps = true): array
    {
        $error = fn (string $m) => throw new ErrorUso('Revisa los datos', 400, [$campo => $m]);
        if (! is_array($e) || ! is_string($e['placeId'] ?? null) || $e['placeId'] === '') {
            $error('Elige un lugar de la lista');
        }
        $l = self::lugar(mb_substr($e['placeId'], 0, 100));
        if (! $l) {
            $error('Ese lugar no está en la lista');
        }
        $u = ['placeId' => $l->id];
        $lat = $e['lat'] ?? null;
        $lng = $e['lng'] ?? null;
        if ($conGps && is_numeric($lat) && is_numeric($lng) && abs((float) $lat) <= 90 && abs((float) $lng) <= 180) {
            $p = ['lat' => round((float) $lat, 3), 'lng' => round((float) $lng, 3)];
            if (self::haversine($p, ['lat' => $l->lat, 'lng' => $l->lng]) <= self::GPS_MAX_KM[$l->nivel]) {
                $u += $p;
            }
        }
        if (! empty($e['manual'])) {
            $campos = [];
            foreach (self::CAMPOS as $c) {
                if (($v = Texto::linea($e[$c] ?? '', 80)) !== '') {
                    $campos[$c] = $v;
                }
            }
            if ($campos) {
                $u += ['manual' => true, 'pais' => $l->pais, ...$campos];
            }
        }
        return $u;
    }

    /**
     * Columnas que se guardan junto a una ubicación ya validada, para que el feed no tenga que consultar lugares:
     * el punto (GPS o centro del lugar), el texto corto, la provincia y la región que la contienen y la clave de su
     * distrito (para reconocer el mismo distrito escrito a mano por dos personas).
     */
    public static function columnas(array $u): array
    {
        // Un lugar que salió del catálogo al recargarlo: hay que elegir otro.
        $l = self::lugar($u['placeId'] ?? null) ?? throw new ErrorUso('Revisa los datos', 400, ['ubicacion' => 'Ese lugar ya no está en la lista: elige otro']);
        $f = self::camposDe($u);
        return [
            'place_id' => $l->id, 'nivel' => $l->nivel, 'pais' => $l->pais,
            'lat' => $u['lat'] ?? $l->lat, 'lng' => $u['lng'] ?? $l->lng,
            'lugar_texto' => mb_substr(self::corto($u), 0, 200),
            'provincia_id' => self::ancestro($l->id, 'provincia')->id,
            'region_id' => self::ancestro($l->id, 'region')->id,
            'clave_distrito' => self::claveDistrito($f),
            'ubicacion' => json_encode($u, JSON_UNESCAPED_UNICODE),
        ];
    }

    /** «PE|lima|lima|miraflores»: país, región, ciudad y distrito sin tildes; null si no hay distrito. */
    public static function claveDistrito(array $campos): ?string
    {
        if ($campos['distrito'] === '') {
            return null;
        }
        return mb_substr(implode('|', [$campos['pais'], ...array_map(self::norm(...), [$campos['region'], $campos['ciudad'], $campos['distrito']])]), 0, 250);
    }
}
