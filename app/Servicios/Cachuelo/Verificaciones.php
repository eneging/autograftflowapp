<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * Verificación de perfiles de Cachuelo (docs/plan-servicios.md). Un negocio (notaría, taller, empresa de limpieza…) no
 * aparece en las búsquedas, ni con sus servicios ni en «Profesionales cerca», hasta que la administración revisa sus
 * datos y lo aprueba. Una persona que trabaja por su cuenta aparece desde el inicio y puede pedirla para mostrar el ✓.
 *
 * La administración revisa lo que la persona cuenta (RUC, licencia municipal, colegiatura, web, ficha en Google Maps…)
 * y puede llamar al teléfono del perfil. Verificar no garantiza la calidad ni la legalidad de los servicios.
 * Si el negocio cambia su nombre o su RUC, la verificación vuelve a revisión (Perfiles::guardar).
 */
class Verificaciones
{
    private const POR_PAGINA = 50;

    public static function pedir(User $u, array $e): array
    {
        $p = Perfiles::fila($u->id);
        if (! $p || $p->modo !== 'profesional' || ! $p->oficio || ! $p->rubro || ! $p->place_id) {
            throw new ErrorUso('Completa y guarda tu perfil de profesional (oficio, rubro y lugar) antes de pedir la verificación.', 409);
        }
        if ($p->verificado) {
            throw new ErrorUso('Tu perfil ya está verificado', 409);
        }
        if ($p->tipo === 'negocio' && (! $p->nombre_negocio || ! $p->ruc)) {
            throw new ErrorUso('Revisa los datos', 400, ['ruc' => 'Guarda en tu perfil el nombre y el RUC de tu negocio antes de pedir la verificación']);
        }
        $max = Catalogo::limite('detalleVerificacion');
        $detalle = Texto::parrafo($e['detalle'] ?? '', $max + 1);
        if (mb_strlen($detalle) < 10) {
            throw new ErrorUso('Revisa los datos', 400, ['detalle' => 'Cuéntanos cómo podemos comprobar tus datos (al menos 10 caracteres)']);
        }
        if (mb_strlen($detalle) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['detalle' => "Máximo {$max} caracteres"]);
        }
        DB::table('perfiles_cachuelo')->where('user_id', $u->id)->update([
            'verificacion' => 'pendiente', 'verificacion_detalle' => $detalle, 'verificacion_nota' => null,
            'verificacion_pedida_en' => now(), 'updated_at' => now(),
        ]);
        return Perfiles::formato(Perfiles::fila($u->id));
    }

    // ------------------------------------------------------------------ administración

    /** Pedidos por estado (pendiente, aprobada, rechazada o todas), los más antiguos primero entre los pendientes. */
    public static function lista(array $q): array
    {
        $q = Validar::datos($q, ['estado' => 'nullable|in:pendiente,aprobada,rechazada,todas', 'pagina' => 'nullable|integer|min:1|max:1000']);
        $estado = $q['estado'] ?? 'pendiente';
        $pagina = (int) ($q['pagina'] ?? 1);
        $filas = self::consulta()
            ->when($estado === 'todas', fn ($c) => $c->whereNotNull('p.verificacion'), fn ($c) => $c->where('p.verificacion', $estado))
            ->when($estado === 'pendiente', fn ($c) => $c->orderBy('p.verificacion_pedida_en'), fn ($c) => $c->orderByDesc('p.updated_at'))
            ->offset(($pagina - 1) * self::POR_PAGINA)->limit(self::POR_PAGINA + 1)->get(self::COLUMNAS);
        $servicios = $filas->isEmpty() ? [] : DB::table('servicios')->whereIn('user_id', $filas->pluck('user_id'))->groupBy('user_id')
            ->select('user_id', DB::raw('count(*) as n'))->pluck('n', 'user_id')->all();
        return [
            'perfiles' => $filas->take(self::POR_PAGINA)->map(fn ($p) => self::formato($p, (int) ($servicios[$p->user_id] ?? 0)))->values()->all(),
            'hayMas' => $filas->count() > self::POR_PAGINA, 'pagina' => $pagina,
            'pendientes' => DB::table('perfiles_cachuelo')->where('verificacion', 'pendiente')->count(),
        ];
    }

    /** Aprobar (muestra el ✓ y, si es negocio, sus servicios) o rechazar con una nota, que le llega a la persona en la campana. */
    public static function resolver(int $userId, array $e): array
    {
        $v = Validar::datos($e, ['aprobar' => 'required|boolean', 'nota' => 'nullable|string|max:300'],
            ['aprobar.*' => 'Elige si apruebas o rechazas', 'nota.*' => 'Máximo 300 caracteres']);
        $p = Perfiles::fila($userId) ?? throw new ErrorUso('Perfil no encontrado', 404);
        $aprobar = Validar::booleano($v['aprobar'], false);
        $nota = Texto::linea($v['nota'] ?? '', 300) ?: null;
        if (! $aprobar && ! $nota) {
            throw new ErrorUso('Revisa los datos', 400, ['nota' => 'Escribe qué falta o por qué no se pudo verificar: la persona lo verá']);
        }
        DB::table('perfiles_cachuelo')->where('user_id', $userId)->update([
            'verificado' => $aprobar, 'verificacion' => $aprobar ? 'aprobada' : 'rechazada', 'verificacion_nota' => $nota,
            'verificado_en' => $aprobar ? now() : null, 'updated_at' => now(),
        ]);
        $negocio = $p->tipo === 'negocio';
        Notificaciones::crear($userId, 'verificacion',
            $aprobar ? ($negocio ? '✓ Verificamos tu negocio: ya aparece en las búsquedas' : '✓ Verificamos tu perfil') : 'No pudimos verificar tu perfil',
            $nota ?? ($aprobar ? ($negocio ? 'Tus servicios activos ya se muestran a los clientes de tu zona.' : 'Tu perfil ya muestra el ✓.') : null),
            '/app/perfil#verificacion');
        $fila = self::consulta()->where('p.user_id', $userId)->first(self::COLUMNAS);
        return self::formato($fila, DB::table('servicios')->where('user_id', $userId)->count());
    }

    private const COLUMNAS = ['p.*', 'u.name', 'u.email', 'u.cachuelo_suspendido_en'];

    private static function consulta()
    {
        return DB::table('perfiles_cachuelo as p')->join('users as u', 'u.id', '=', 'p.user_id');
    }

    private static function formato(object $p, int $servicios): array
    {
        return [
            'id' => (int) $p->user_id, 'nombre' => $p->name, 'email' => $p->email, 'tipo' => $p->tipo ?? 'persona',
            'nombreNegocio' => $p->nombre_negocio, 'ruc' => $p->ruc, 'oficio' => $p->oficio, 'rubro' => $p->rubro, 'lugarTexto' => $p->lugar_texto,
            'direccion' => $p->direccion, 'direccionVisible' => $p->direccion_visible, 'telefono' => $p->telefono, 'horario' => $p->horario,
            'detalle' => $p->verificacion_detalle, 'estado' => $p->verificacion, 'nota' => $p->verificacion_nota, 'verificado' => (bool) $p->verificado,
            'pedidaEn' => Fechas::iso($p->verificacion_pedida_en), 'verificadoEn' => Fechas::iso($p->verificado_en),
            'servicios' => $servicios, 'suspendido' => (bool) $p->cachuelo_suspendido_en,
        ];
    }
}
