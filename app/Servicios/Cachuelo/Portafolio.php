<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Geo;
use App\Servicios\Imagenes;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Portafolio (fotos de trabajos hechos) y perfil público de cada profesional. Las fotos son públicas por naturaleza:
 * las ve cualquiera que abra el perfil, pero solo mientras la persona trabaje como profesional.
 */
class Portafolio
{
    public const MAX_FOTOS = 12;

    /** La página reduce la foto antes de subirla (lado mayor 1600 px); esto es el tope del servidor. */
    public const MAX_BYTES = 900 * 1024;

    public static function lista(int $userId): array
    {
        return DB::table('portafolio')->where('user_id', $userId)->orderBy('orden')->orderBy('id')->get()->map(self::formato(...))->all();
    }

    private static function formato(object $f): array
    {
        return ['id' => (int) $f->id, 'titulo' => $f->titulo, 'url' => "/api/cachuelo/portafolio/{$f->id}/imagen?v=".strtotime($f->updated_at.' UTC'),
            'creadoEn' => Fechas::iso($f->created_at)];
    }

    public static function subir(User $u, string $bytes, mixed $titulo): array
    {
        if ($bytes === '' || strlen($bytes) > self::MAX_BYTES) {
            throw new ErrorUso('Sube una foto PNG o JPG de hasta 900 KB');
        }
        Imagenes::formato($bytes);
        if (DB::table('portafolio')->where('user_id', $u->id)->count() >= self::MAX_FOTOS) {
            throw new ErrorUso('Tu portafolio ya tiene '.self::MAX_FOTOS.' fotos: quita alguna para subir otra.', 409);
        }
        $ref = Imagenes::guardarDuradera($bytes, "portafolio/{$u->id}");
        $orden = (int) DB::table('portafolio')->where('user_id', $u->id)->max('orden') + 1;
        $id = DB::table('portafolio')->insertGetId(['user_id' => $u->id, 'imagen' => $ref, 'titulo' => Texto::linea($titulo, 80) ?: null,
            'orden' => $orden, 'created_at' => now(), 'updated_at' => now()]);
        return self::formato(DB::table('portafolio')->find($id));
    }

    public static function titular(User $u, int $id, mixed $titulo): array
    {
        self::propia($u, $id);
        DB::table('portafolio')->where('id', $id)->update(['titulo' => Texto::linea($titulo, 80) ?: null, 'updated_at' => now()]);
        return self::formato(DB::table('portafolio')->find($id));
    }

    public static function quitar(User $u, int $id): void
    {
        $f = self::propia($u, $id);
        DB::table('portafolio')->where('id', $id)->delete();
        rescue(fn () => Imagenes::borrar($f->imagen), report: false);
    }

    private static function propia(User $u, int $id): object
    {
        $f = DB::table('portafolio')->where('id', $id)->first();
        if (! $f || (int) $f->user_id !== (int) $u->id) {
            throw new ErrorUso('Foto no encontrada', 404);
        }
        return $f;
    }

    /** Bytes de una foto: de su dueño siempre; de los demás, solo si quien la subió trabaja como profesional. */
    public static function imagen(?User $u, int $id): string
    {
        $f = DB::table('portafolio as f')->leftJoin('perfiles_cachuelo as p', 'p.user_id', '=', 'f.user_id')
            ->where('f.id', $id)->first(['f.imagen', 'f.user_id', 'p.modo']);
        if (! $f || ((int) $f->user_id !== (int) ($u->id ?? 0) && $f->modo !== 'profesional')) {
            throw new ErrorUso('Foto no encontrada', 404);
        }
        return Imagenes::leer($f->imagen);
    }

    /**
     * Perfil público de un profesional o negocio: lo que muestra su página («/p/:id»). Sin teléfono ni coordenadas; la
     * dirección, solo si la hizo pública. Con sesión y ubicación, la distancia hasta el centro de su lugar. Un negocio
     * sin verificar solo lo ve su dueño (con el aviso de por qué los demás no lo ven). Su catálogo de productos y servicios
     * (Cachuelo\Vitrina) solo se ve aquí.
     */
    public static function perfilPublico(?User $quien, int $id): array
    {
        $p = DB::table('perfiles_cachuelo as p')->join('users as u', 'u.id', '=', 'p.user_id')->leftJoin('lugares as l', 'l.id', '=', 'p.place_id')
            ->where('p.user_id', $id)->where('p.modo', 'profesional')->whereNotNull('p.oficio')
            ->first(['p.*', 'u.name', 'u.avatar', 'u.created_at as miembro_desde', 'u.cachuelo_suspendido_en', 'l.lat as centro_lat', 'l.lng as centro_lng']);
        $mio = $quien && (int) $quien->id === $id;
        if (! $p || (($p->cachuelo_suspendido_en || ($p->tipo === 'negocio' && ! $p->verificado)) && ! $mio)) {
            throw new ErrorUso('Este perfil no está disponible', 404);
        }
        $o = $quien && ! $mio ? Cercania::origen(Perfiles::fila($quien->id), null) : null;
        $km = $o && $p->centro_lat !== null ? Geo::haversine($o, ['lat' => (float) $p->centro_lat, 'lng' => (float) $p->centro_lng]) : null;
        return [
            'id' => (int) $p->user_id, 'nombre' => Perfiles::nombrePublico($p, $p->name, $mio), 'avatar' => $p->avatar,
            'tipo' => $p->tipo ?? 'persona', 'horario' => $p->horario,
            'direccion' => $p->direccion_visible === 'publica' ? $p->direccion : null,
            'servicios' => Servicios::delProveedor($id),
            'catalogo' => Vitrina::lista($id),
            'aviso' => $mio ? Servicios::porQueNoSeVen($quien) : null,
            'oficio' => $p->oficio, 'rubro' => $p->rubro, 'tarifaDesde' => $p->tarifa_desde === null ? null : (float) $p->tarifa_desde,
            'sobreMi' => $p->sobre_mi, 'habilidades' => json_decode($p->habilidades ?? '[]', true) ?: [], 'lugarTexto' => $p->lugar_texto,
            'aceptaRemoto' => (bool) $p->acepta_remoto, 'verificado' => (bool) $p->verificado, 'miembroDesde' => Fechas::iso($p->miembro_desde),
            'km' => $km === null ? null : round($km, 1), 'esMio' => $mio, 'portafolio' => self::lista($id),
            'calificacion' => Resenas::resumen($id, 'profesional'), 'resenas' => Resenas::publicas($id, 'profesional', 1, (int) $quien?->id),
        ];
    }
}
