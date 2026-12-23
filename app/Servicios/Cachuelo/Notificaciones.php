<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\Avisos;
use App\Servicios\Fechas;
use App\Servicios\Saldo;
use Illuminate\Support\Facades\DB;

/**
 * La campana de Cachuelo: avisos de lo importante (alguien se postuló o te invitó, una propuesta, el acuerdo y cada paso
 * del trabajo, reseñas, la respuesta a un reporte y trabajos nuevos cerca). Los mensajes del chat no pasan por aquí:
 * tienen su propio globo en «Mensajes».
 *
 * La página consulta cuántas hay sin leer junto con los mensajes (cada medio minuto). Las de más de 90 días se borran
 * con la tarea programada (cachuelo:mantenimiento).
 */
class Notificaciones
{
    private const POR_PAGINA = 30;

    private const DIAS = 90;

    /**
     * Guarda una notificación. Con $correo también se envía por correo (Avisos), después de confirmar la transacción:
     * solo para lo que tiene plazo (confirmar el acuerdo, confirmar la entrega).
     */
    public static function crear(int $userId, string $tipo, string $titulo, ?string $texto = null, ?string $url = null, bool $correo = false): void
    {
        $titulo = mb_substr($titulo, 0, 160);
        $texto = $texto === null ? null : mb_substr($texto, 0, 300);
        DB::table('notificaciones')->insert(['user_id' => $userId, 'tipo' => $tipo, 'titulo' => $titulo, 'texto' => $texto, 'url' => $url, 'created_at' => now()]);
        if ($correo) {
            DB::afterCommit(function () use ($userId, $titulo, $texto, $url) {
                $email = DB::table('users')->where('id', $userId)->value('email');
                Avisos::enviar((string) $email, $titulo, $titulo, array_filter([$texto]),
                    $url ? ['texto' => 'Abrir Cachuelo', 'url' => rtrim((string) config('app.url'), '/').$url] : null, 'cachuelo');
            });
        }
    }

    /** Las últimas notificaciones (de 30 en 30, con ?antes=id) y cuántas hay sin leer. */
    public static function lista(User $u, array $q): array
    {
        $q = Validar::datos($q, ['antes' => 'nullable|integer|min:1']);
        $filas = DB::table('notificaciones')->where('user_id', $u->id)
            ->when(isset($q['antes']), fn ($b) => $b->where('id', '<', (int) $q['antes']))
            ->orderByDesc('id')->limit(self::POR_PAGINA + 1)->get();
        return [
            'notificaciones' => $filas->take(self::POR_PAGINA)->map(fn ($n) => [
                'id' => (int) $n->id, 'tipo' => $n->tipo, 'titulo' => $n->titulo, 'texto' => $n->texto, 'url' => $n->url,
                'leida' => $n->leida_en !== null, 'creadaEn' => Fechas::iso($n->created_at),
            ])->values()->all(),
            'hayMas' => $filas->count() > self::POR_PAGINA,
            'noLeidas' => self::noLeidas($u),
        ];
    }

    public static function noLeidas(User $u): int
    {
        return DB::table('notificaciones')->where('user_id', $u->id)->whereNull('leida_en')->count();
    }

    /** Marca como leída una notificación, o todas si no se indica cuál. */
    public static function marcar(User $u, mixed $id): array
    {
        DB::table('notificaciones')->where('user_id', $u->id)->whereNull('leida_en')
            ->when(is_numeric($id), fn ($q) => $q->where('id', (int) $id))
            ->update(['leida_en' => now()]);
        return ['noLeidas' => self::noLeidas($u)];
    }

    /** Borra las de más de 90 días (tarea programada). */
    public static function podar(): int
    {
        return DB::table('notificaciones')->where('created_at', '<', now()->subDays(self::DIAS))->delete();
    }

    /**
     * Avisa de un trabajo recién publicado a los profesionales de su rubro que lo verían en su feed y tienen las alertas
     * encendidas (los más cercanos primero, hasta «alertasPorTrabajo»). Devuelve a cuántos avisó.
     */
    public static function alertarTrabajo(int $trabajoId): int
    {
        $t = DB::table('trabajos')->where('id', $trabajoId)->first();
        // Una solicitud de servicio es privada: solo le llega a quien ofrece el servicio (con su conversación).
        if (! $t || $t->estado !== 'publicado' || $t->privado) {
            return 0;
        }
        $ids = Perfiles::quienesVen($t, Catalogo::limite('alertasPorTrabajo'));
        if (! $ids) {
            return 0;
        }
        $presupuesto = $t->presupuesto === null ? 'Precio a convenir' : Saldo::texto(Saldo::centavos($t->presupuesto));
        $texto = ($t->modalidad === 'remoto' ? 'Remoto' : $t->lugar_texto).' · '.$presupuesto;
        $filas = array_map(fn ($id) => [
            'user_id' => $id, 'tipo' => 'trabajo-cerca', 'titulo' => mb_substr("📣 Trabajo nuevo cerca: {$t->titulo}", 0, 160),
            'texto' => mb_substr($texto, 0, 300), 'url' => "/t/{$t->id}", 'created_at' => now(),
        ], $ids);
        foreach (array_chunk($filas, 100) as $parte) {
            DB::table('notificaciones')->insert($parte);
        }
        return count($ids);
    }
}
