<?php

namespace App\Servicios\Cachuelo;

use App\Servicios\ErrorUso;
use App\Servicios\Geo;

/**
 * Cercanía entre quien mira y un trabajo, con las mismas franjas que cercania() en geo.ts, y la prioridad del feed
 * (como priorityScore y priorityReasons de Cachuelo).
 *
 * Privacidad: la distancia se mide desde el punto de quien mira (su GPS redondeado o el centro de su lugar) hasta el
 * centro del lugar del trabajo, nunca hasta un GPS ajeno: pedir el feed desde varios puntos no revela dónde vive nadie.
 */
class Cercania
{
    /** Las franjas de la más cercana a la más lejana: la «zona» del orden recomendado de servicios y profesionales. */
    private const ZONAS = ['distrito' => 0, 'cerca' => 1, 'ciudad' => 2, 'provincia' => 3, 'region' => 4, 'pais' => 5, 'lejos' => 6];

    /** Lo que solo se atiende a distancia va después de lo que está cerca. */
    private const ZONA_A_DISTANCIA = 7;

    /**
     * Desde dónde mira la persona: el lugar de su perfil o el que eligió en la página (?lugar=). null si no hay ninguno.
     * ['placeId', 'lat', 'lng', 'pais', 'areas', 'clave', 'lugarTexto', 'rubro'].
     */
    public static function origen(?object $perfil, ?string $lugar): ?array
    {
        $rubro = $perfil->rubro ?? null;
        if ($lugar !== null && $lugar !== '' && $lugar !== ($perfil->place_id ?? null)) {
            $l = Geo::lugar($lugar);
            if (! $l) {
                throw new ErrorUso('Ese lugar no está en la lista', 400, ['lugar' => 'Elige un lugar de la lista']);
            }
            return ['placeId' => $l->id, 'lat' => $l->lat, 'lng' => $l->lng, 'pais' => $l->pais, 'areas' => Geo::areasDe($l->id),
                'clave' => Geo::claveDistrito(Geo::camposDeLugar($l)), 'lugarTexto' => Geo::corto(['placeId' => $l->id]), 'rubro' => $rubro];
        }
        if (! $perfil || ! $perfil->place_id) {
            return null;
        }
        return ['placeId' => $perfil->place_id, 'lat' => (float) $perfil->lat, 'lng' => (float) $perfil->lng, 'pais' => $perfil->pais,
            'areas' => Geo::areasDe($perfil->place_id), 'clave' => $perfil->clave_distrito, 'lugarTexto' => $perfil->lugar_texto, 'rubro' => $rubro];
    }

    /**
     * {franja, km, minutos, rumbo, enArea, texto} de un trabajo (fila de «trabajos»); null si no se sabe desde dónde mira.
     * «rumbo» (grados desde el norte hacia el centro del lugar del trabajo) es para el radar: así la página no necesita el catálogo.
     */
    public static function de(object $t, ?array $o): ?array
    {
        if ($t->modalidad === 'remoto') {
            return ['franja' => 'remoto', 'km' => null, 'minutos' => null, 'rumbo' => null, 'enArea' => true, 'texto' => 'Remoto'];
        }
        if (! $o) {
            return null;
        }
        $punto = ['lat' => (float) $t->lat, 'lng' => (float) $t->lng];
        $km = Geo::haversine($o, $punto);
        $areas = $o['areas'];
        $mismoDistrito = ($t->nivel === 'distrito' && $t->place_id === $o['placeId'])
            || ($t->clave_distrito !== null && $t->clave_distrito === $o['clave']);
        $franja = match (true) {
            $mismoDistrito => 'distrito',
            $km <= 5 => 'cerca',
            $km <= 15 => 'ciudad',
            in_array($t->provincia_id, $areas, true) => 'provincia',
            in_array($t->region_id, $areas, true) => 'region',
            $t->pais === $o['pais'] => 'pais',
            default => 'lejos',
        };
        return ['franja' => $franja, 'km' => round($km, 1), 'minutos' => Geo::minutosHasta($km),
            'rumbo' => $km < 0.05 ? null : (int) round(Geo::rumbo($o, $punto)) % 360, 'enArea' => in_array($t->area_id, $areas, true),
            'texto' => $mismoDistrito ? 'En tu distrito' : 'A '.Geo::formatoKm($km)];
    }

    /**
     * La cercanía hasta el centro del lugar de quien ofrece (franja, km, minutos y texto), como un trabajo presencial ahí.
     * $p: una fila con el lugar de su perfil y centro_lat y centro_lng (de «lugares»).
     */
    public static function hasta(object $p, ?array $o): ?array
    {
        if (! $o) {
            return null;
        }
        $c = self::de((object) ['modalidad' => 'presencial', 'lat' => $p->centro_lat, 'lng' => $p->centro_lng, 'nivel' => $p->nivel,
            'place_id' => $p->place_id, 'clave_distrito' => $p->clave_distrito, 'provincia_id' => $p->provincia_id,
            'region_id' => $p->region_id, 'pais' => $p->pais, 'area_id' => $p->place_id], $o);
        unset($c['rumbo'], $c['enArea']);
        return $c;
    }

    /**
     * Orden «Recomendados» de quienes ofrecen: primero la zona (su distrito, hasta 5 km, hasta 15 km, su provincia…) y,
     * dentro de cada zona, quien tiene más saldo en su cuenta. A igual saldo, el más cercano y después el verificado.
     * Sin un lugar desde donde mirar, todos están en la misma zona. La página lo explica junto al orden.
     */
    public static function recomendado(?array $c, int $saldo, bool $verificado, bool $soloADistancia = false): array
    {
        $zona = $soloADistancia ? self::ZONA_A_DISTANCIA : ($c === null ? 0 : self::ZONAS[$c['franja']]);
        return [$zona, -$saldo, $c['km'] ?? 0, $verificado ? 0 : 1];
    }

    /**
     * ¿Aparece en el feed? Los remotos, si se piden; con radio 0 o sin origen, todo; si no, lo que está dentro del radio
     * o lo de un cliente que busca en un área que incluye a quien mira (salvo que busque solo en su distrito).
     */
    public static function visible(object $t, ?array $c, ?array $o, int $radio, bool $remotos): bool
    {
        if ($t->modalidad === 'remoto') {
            return $remotos;
        }
        if (! $o || $radio === 0 || ! $c) {
            return true;
        }
        return ($c['km'] !== null && $c['km'] <= $radio) || ($c['enArea'] && $t->alcance !== 'distrito');
    }

    /** Horas desde que se publicó. */
    private static function horas(object $t, int $ahora): float
    {
        return max(0, $ahora - strtotime($t->created_at.' UTC')) / 3600;
    }

    /**
     * Puntaje de prioridad (menor = primero): distancia, afinidad con el rubro de quien mira, urgencia y antigüedad.
     * Un trabajo a 3 km de tu rubro publicado hace 10 minutos supera a uno a 2 km de otro rubro publicado ayer.
     */
    public static function puntaje(object $t, ?array $c, ?array $o, int $ahora): float
    {
        $p = $c['km'] ?? (($c['franja'] ?? null) === 'remoto' ? 12 : 999);
        if (($o['rubro'] ?? null) && $t->rubro === $o['rubro']) {
            $p -= 4;
        }
        if ($t->urgencia === 'hoy') {
            $p -= 2;
        }
        if (($c['franja'] ?? null) === 'distrito') {
            $p -= 3;
        }
        return $p + min(self::horas($t, $ahora) * 0.3, 15);
    }

    /** Por qué un trabajo aparece arriba (transparencia del orden). */
    public static function razones(object $t, ?array $c, ?array $o, int $ahora): array
    {
        $r = [];
        if (($c['franja'] ?? null) === 'distrito') {
            $r[] = 'en tu distrito';
        } elseif (($c['km'] ?? null) !== null && $c['km'] <= 5) {
            $r[] = 'muy cerca';
        }
        if (($o['rubro'] ?? null) && $t->rubro === $o['rubro']) {
            $r[] = 'de tu rubro';
        }
        if ($t->urgencia === 'hoy') {
            $r[] = 'urgente';
        }
        if (self::horas($t, $ahora) < 1) {
            $r[] = 'recién publicado';
        }
        if (($c['enArea'] ?? false) && $t->alcance !== 'distrito' && $t->modalidad !== 'remoto') {
            $r[] = 'buscan en tu zona';
        }
        return $r;
    }
}
