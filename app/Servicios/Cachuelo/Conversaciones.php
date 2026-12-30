<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Fechas;
use App\Servicios\Geo;
use App\Servicios\ImagenInvalida;
use App\Servicios\Imagenes;
use App\Servicios\Saldo;
use App\Servicios\Texto;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Conversaciones de Cachuelo: una por trabajo y profesional. La empieza el profesional al postular a un trabajo
 * publicado, el cliente al invitar a un profesional a uno de sus trabajos o al solicitar un servicio (Cachuelo\Servicios:
 * un trabajo privado que solo ven las dos partes). Conversar es gratis: postular pide tener saldo, pero no lo gasta.
 *
 * La página consulta cada pocos segundos (?desde=último id): el hosting compartido no tiene WebSockets.
 * Las propuestas y los acuerdos están en Cachuelo\Acuerdos.
 *
 * Los nombres se muestran cortos («Ana P.») hasta que hay un acuerdo activo; entonces se comparten el nombre completo,
 * el teléfono y la dirección que cada uno permitió (Acuerdos::contacto).
 */
class Conversaciones
{
    /** La página reduce las fotos antes de enviarlas (lado mayor 1600 px); esto es el tope del servidor. */
    public const MAX_IMAGEN = 900 * 1024;

    public const MAX_PDF = 5 * 1024 * 1024;

    /** Mensajes por página al abrir una conversación o al cargar los anteriores. */
    private const POR_PAGINA = 60;

    /** Mensajes nuevos que se devuelven como máximo en una consulta (?desde=). */
    private const MAX_NUEVOS = 200;

    // ------------------------------------------------------------------ empezar

    /** El profesional escribe por un trabajo publicado. Si ya había una conversación, la devuelve. */
    public static function postular(User $u, int $trabajoId, mixed $texto): array
    {
        $t = DB::table('trabajos')->where('id', $trabajoId)->first();
        if (! $t || ($t->estado !== 'publicado' && (int) $t->user_id !== (int) $u->id)) {
            throw new ErrorUso('Este trabajo ya no está disponible', 404);
        }
        if ((int) $t->user_id === (int) $u->id) {
            throw new ErrorUso('Este trabajo lo publicaste tú', 409);
        }
        if ($ya = DB::table('conversaciones')->where('trabajo_id', $t->id)->where('profesional_id', $u->id)->value('id')) {
            return ['id' => (int) $ya, 'nueva' => false];
        }
        // Una solicitud de servicio ya tiene su conversación con quien lo ofrece: nadie más puede postular.
        if ($t->estado !== 'publicado' || $t->privado) {
            throw new ErrorUso('Este trabajo ya no está disponible', 404);
        }
        if (! self::esProfesional($u->id)) {
            $p = Perfiles::fila($u->id);
            if ($p && $p->modo === 'profesional' && $p->oficio && $p->rubro && $p->place_id && $p->tipo === 'negocio' && ! $p->verificado) {
                throw new ErrorUso('Tu negocio todavía no está verificado: podrás escribir a los clientes cuando lo aprobemos.', 409);
            }
            throw new ErrorUso('Completa tu perfil de profesional (oficio, rubro y lugar) para escribirle al cliente.', 409, [], ['perfil' => 'profesional']);
        }
        // Los anuncios son para quien tiene saldo, también si llegó por un enlace compartido.
        if (! Saldo::veAnuncios((int) $u->cuenta_id)) {
            throw Saldo::sinSaldoParaAnuncios();
        }
        $texto = self::textoMensaje($texto, false);
        self::limiteDiario($u);
        return self::crear($t, (int) $t->user_id, $u->id, 'profesional',
            Validar::nombreCorto($u->name).' se postuló al trabajo «'.$t->titulo.'».', $u->id, $texto,
            '🙋 '.Validar::nombreCorto($u->name).' se postuló a «'.$t->titulo.'»');
    }

    /** El cliente invita a un profesional a uno de sus trabajos publicados. Si ya conversaban por ese trabajo, la devuelve. */
    public static function invitar(User $u, int $profesionalId, mixed $trabajoId, mixed $texto): array
    {
        if ($profesionalId === (int) $u->id) {
            throw new ErrorUso('No puedes invitarte a ti mismo', 409);
        }
        $pro = DB::table('users')->where('id', $profesionalId)->first(['id', 'name']);
        if (! $pro || ! self::esProfesional($profesionalId)) {
            throw new ErrorUso('Profesional no encontrado', 404);
        }
        $t = is_numeric($trabajoId) ? DB::table('trabajos')->where('id', (int) $trabajoId)->where('user_id', $u->id)->where('privado', false)->first() : null;
        if (! $t || $t->estado !== 'publicado') {
            throw new ErrorUso('Revisa los datos', 400, ['trabajoId' => 'Elige uno de tus trabajos publicados']);
        }
        if ($ya = DB::table('conversaciones')->where('trabajo_id', $t->id)->where('profesional_id', $profesionalId)->value('id')) {
            return ['id' => (int) $ya, 'nueva' => false];
        }
        $texto = self::textoMensaje($texto, false);
        self::limiteDiario($u);
        return self::crear($t, $u->id, $profesionalId, 'cliente',
            Validar::nombreCorto($u->name).' invitó a '.Validar::nombreCorto($pro->name).' a su trabajo «'.$t->titulo.'».', $u->id, $texto,
            '✉️ '.Validar::nombreCorto($u->name).' te invitó a su trabajo «'.$t->titulo.'»');
    }

    /**
     * Una solicitud privada del cliente a una sola persona, por un servicio (Servicios::solicitar) o por algo de su catálogo
     * (Vitrina::preguntar): un trabajo que nadie más ve, dirigido a ella, y su conversación con el pedido ($texto) como primer
     * mensaje. $trabajo: título, rubro, modalidad, precio de referencia… $aviso: cómo empieza el chat; $campana: lo que le llega.
     */
    public static function abrirSolicitud(User $cliente, int $proveedorId, string $proveedor, array $trabajo, array $ubicacion, string $alcance,
        string $aviso, string $texto, string $campana): array
    {
        self::limiteDiario($cliente);
        return DB::transaction(function () use ($cliente, $proveedorId, $proveedor, $trabajo, $ubicacion, $alcance, $aviso, $texto, $campana) {
            $id = DB::table('trabajos')->insertGetId([
                ...$trabajo, 'user_id' => $cliente->id, 'descripcion' => $texto, 'tipo' => 'ocasional', ...Geo::columnas($ubicacion),
                'alcance' => $alcance, 'area_id' => Geo::ancestro($ubicacion['placeId'], $alcance)->id,
                'alcance_texto' => mb_substr("Solicitud a {$proveedor}", 0, 200), 'direccion_visible' => 'acuerdo',
                'estado' => 'publicado', 'privado' => true, 'dirigido_a' => $proveedorId, 'created_at' => now(), 'updated_at' => now(),
            ]);
            return self::crear(DB::table('trabajos')->find($id), (int) $cliente->id, $proveedorId, 'cliente', $aviso, (int) $cliente->id, $texto, $campana);
        });
    }

    /** Crea la conversación con su aviso y el primer mensaje, y le avisa a la otra persona en la campana ($titulo). */
    private static function crear(object $t, int $clienteId, int $profesionalId, string $iniciadaPor, string $aviso, int $autor, string $texto, string $titulo): array
    {
        try {
            return DB::transaction(function () use ($t, $clienteId, $profesionalId, $iniciadaPor, $aviso, $autor, $texto, $titulo) {
                $id = DB::table('conversaciones')->insertGetId(['trabajo_id' => $t->id, 'cliente_id' => $clienteId, 'profesional_id' => $profesionalId,
                    'iniciada_por' => $iniciadaPor, 'created_at' => now(), 'updated_at' => now()]);
                self::sistema($id, $aviso, $autor);
                if ($texto !== '') {
                    self::insertar($id, $autor, ['tipo' => 'texto', 'texto' => $texto]);
                }
                Notificaciones::crear($iniciadaPor === 'profesional' ? $clienteId : $profesionalId, 'conversacion', $titulo,
                    $texto !== '' ? Str::limit($texto, 200) : null, "/app/mensajes/{$id}");
                return ['id' => $id, 'nueva' => true];
            });
        } catch (UniqueConstraintViolationException) {
            // Dos pestañas a la vez: la otra ya la creó.
            return ['id' => (int) DB::table('conversaciones')->where('trabajo_id', $t->id)->where('profesional_id', $profesionalId)->value('id'), 'nueva' => false];
        }
    }

    /**
     * Perfil de profesional completo: oficio, rubro y lugar (lo mismo que pide la página para aparecer en «cerca de ti»).
     * Un profesional suspendido no recibe invitaciones ni se ve su catálogo, y un negocio necesita estar verificado.
     */
    public static function esProfesional(int $userId): bool
    {
        return DB::table('perfiles_cachuelo as p')->join('users as u', 'u.id', '=', 'p.user_id')->where('p.user_id', $userId)->where('p.modo', 'profesional')
            ->whereNotNull('p.oficio')->whereNotNull('p.rubro')->whereNotNull('p.place_id')->whereNull('u.cachuelo_suspendido_en')
            ->where(fn ($w) => $w->where('p.tipo', '!=', 'negocio')->orWhere('p.verificado', true))->exists();
    }

    /** Antispam: cuántas conversaciones nuevas puede empezar una persona en 24 horas (también las solicitudes). */
    private static function limiteDiario(User $u): void
    {
        $max = Catalogo::limite('conversacionesPorDia');
        $hoy = DB::table('conversaciones')->where('created_at', '>=', now()->subDay())
            ->where(fn ($w) => $w->where(fn ($a) => $a->where('iniciada_por', 'profesional')->where('profesional_id', $u->id))
                ->orWhere(fn ($b) => $b->where('iniciada_por', 'cliente')->where('cliente_id', $u->id)))
            ->count();
        if ($hoy >= $max) {
            throw new ErrorUso("Ya empezaste {$max} conversaciones en las últimas 24 horas. Podrás empezar otras mañana; mientras, sigue las que tienes.", 429);
        }
    }

    // ------------------------------------------------------------------ participantes y mensajes

    /** La conversación y el papel de la persona en ella («rol»: cliente o profesional). 404 si no participa. */
    public static function participante(User $u, int $id): object
    {
        $c = DB::table('conversaciones')->where('id', $id)->first();
        if (! $c || ! in_array((int) $u->id, [(int) $c->cliente_id, (int) $c->profesional_id], true)) {
            throw new ErrorUso('Conversación no encontrada', 404);
        }
        $c->rol = (int) $c->cliente_id === (int) $u->id ? 'cliente' : 'profesional';
        return $c;
    }

    /**
     * Guarda un mensaje y lo deja como el último de la conversación. Quien lo escribe ya lo leyó; en un aviso del
     * sistema, $lector es quien lo provocó (no se le cuenta como «sin leer»).
     */
    public static function insertar(int $conversacionId, ?int $userId, array $columnas, ?int $lector = null): int
    {
        $id = DB::table('mensajes')->insertGetId([...$columnas, 'conversacion_id' => $conversacionId, 'user_id' => $userId, 'created_at' => now(), 'updated_at' => now()]);
        $marca = ['ultimo_mensaje_id' => $id, 'ultimo_en' => now(), 'updated_at' => now()];
        $lector = $userId ?? $lector;
        if ($lector) {
            $clienteId = (int) DB::table('conversaciones')->where('id', $conversacionId)->value('cliente_id');
            $marca[$clienteId === $lector ? 'leido_cliente' : 'leido_profesional'] = $id;
        }
        DB::table('conversaciones')->where('id', $conversacionId)->update($marca);
        return $id;
    }

    /** Aviso del sistema (lo ven los dos). $actor: quien lo provocó, para quien no cuenta como «sin leer». */
    public static function sistema(int $conversacionId, string $texto, ?int $actor = null): int
    {
        return self::insertar($conversacionId, null, ['tipo' => 'sistema', 'texto' => $texto], $actor);
    }

    public static function textoMensaje(mixed $texto, bool $obligatorio): string
    {
        $max = Catalogo::limite('mensaje');
        $limpio = Texto::parrafo($texto, $max + 1);
        if ($obligatorio && $limpio === '') {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => 'Escribe un mensaje']);
        }
        if (mb_strlen($limpio) > $max) {
            throw new ErrorUso('Revisa los datos', 400, ['texto' => "Máximo {$max} caracteres por mensaje"]);
        }
        return $limpio;
    }

    public static function escribir(User $u, int $id, mixed $texto): array
    {
        $c = self::participante($u, $id);
        $mid = self::insertar($c->id, $u->id, ['tipo' => 'texto', 'texto' => self::textoMensaje($texto, true)]);
        return self::formatoMensaje(DB::table('mensajes')->find($mid), $u->id);
    }

    /**
     * Una foto (PNG o JPG, ya reducida por la página) o un PDF, comprobados por su contenido y no por el nombre.
     * Las fotos van a Cloudinary (privadas) o al disco; los PDF, al disco privado del hosting.
     */
    public static function adjuntar(User $u, int $id, string $bytes, mixed $nombre): array
    {
        $c = self::participante($u, $id);
        $max = Catalogo::limite('archivosPorConversacion');
        if (DB::table('mensajes')->where('conversacion_id', $c->id)->where('tipo', 'archivo')->count() >= $max) {
            throw new ErrorUso("Esta conversación ya tiene {$max} archivos: para más, compártelos por otro medio después del acuerdo.", 409);
        }
        $pdf = str_starts_with($bytes, '%PDF-');
        if ($pdf) {
            if (strlen($bytes) > self::MAX_PDF) {
                throw new ErrorUso('El PDF puede pesar hasta 5 MB');
            }
            $ruta = "cachuelo/chat/{$c->id}/".Str::random(24).'.pdf';
            Storage::disk('local')->put($ruta, $bytes);
            $ref = "local:{$ruta}";
            $tipo = 'application/pdf';
        } else {
            try {
                Imagenes::formato($bytes);
            } catch (ImagenInvalida) {
                throw new ErrorUso('Puedes enviar fotos (JPG o PNG) o documentos PDF');
            }
            if (strlen($bytes) > self::MAX_IMAGEN) {
                throw new ErrorUso('La foto puede pesar hasta 900 KB');
            }
            $ref = Imagenes::guardar($bytes, "chat/{$c->id}");
            $tipo = Imagenes::tipoMime($bytes);
        }
        // El nombre solo se muestra y se usa al descargar: sin rutas ni comillas.
        $nombre = trim(str_replace(['/', '\\', '"', '<', '>', ':', '*', '?', '|'], '', Texto::linea($nombre, 120)), ' .');
        if ($nombre === '') {
            $nombre = $pdf ? 'documento.pdf' : 'foto.'.($tipo === 'image/png' ? 'png' : 'jpg');
        }
        $mid = self::insertar($c->id, $u->id, ['tipo' => 'archivo', 'archivo' => $ref, 'archivo_nombre' => $nombre, 'archivo_tipo' => $tipo, 'archivo_bytes' => strlen($bytes)]);
        return self::formatoMensaje(DB::table('mensajes')->find($mid), $u->id);
    }

    /** Bytes de un archivo de la conversación: solo para quienes participan en ella. */
    public static function archivo(User $u, int $id, int $mensajeId): array
    {
        $c = self::participante($u, $id);
        $m = DB::table('mensajes')->where('id', $mensajeId)->where('conversacion_id', $c->id)->where('tipo', 'archivo')->first();
        if (! $m || ! $m->archivo) {
            throw new ErrorUso('Archivo no encontrado', 404);
        }
        return ['bytes' => Imagenes::leer($m->archivo), 'tipo' => $m->archivo_tipo, 'nombre' => $m->archivo_nombre];
    }

    /** Llamada o videollamada por Jitsi: una sala con un nombre difícil de adivinar para esta conversación. */
    public static function llamar(User $u, int $id, bool $video): array
    {
        $c = self::participante($u, $id);
        $l = Catalogo::datos()['llamadas'];
        $url = rtrim($l['servidor'], '/')."/{$l['prefijo']}-{$c->id}-".Str::lower(Str::random(20)).($video ? '' : '#config.startWithVideoMuted=true');
        $mid = self::insertar($c->id, $u->id, ['tipo' => 'llamada', 'texto' => $video ? 'Videollamada' : 'Llamada de voz', 'url' => $url]);
        return self::formatoMensaje(DB::table('mensajes')->find($mid), $u->id);
    }

    // ------------------------------------------------------------------ leer

    /** Las conversaciones de la persona, la más reciente primero, con sus mensajes sin leer. */
    public static function lista(User $u): array
    {
        Acuerdos::vencer();
        $filas = DB::table('conversaciones as c')
            ->join('trabajos as t', 't.id', '=', 'c.trabajo_id')
            ->join('users as cu', 'cu.id', '=', 'c.cliente_id')
            ->join('users as pu', 'pu.id', '=', 'c.profesional_id')
            ->leftJoin('perfiles_cachuelo as pp', 'pp.user_id', '=', 'c.profesional_id')
            ->leftJoin('mensajes as m', 'm.id', '=', 'c.ultimo_mensaje_id')
            ->where(fn ($w) => $w->where('c.cliente_id', $u->id)->orWhere('c.profesional_id', $u->id))
            ->orderByDesc('c.ultimo_en')->orderByDesc('c.id')->limit(200)
            ->get(['c.*', 't.titulo', 't.estado as trabajo_estado', 't.privado as trabajo_privado', 'cu.name as cliente_nombre', 'cu.avatar as cliente_avatar',
                'pu.name as profesional_nombre', 'pu.avatar as profesional_avatar', 'pp.oficio', 'pp.tipo', 'pp.nombre_negocio', 'pp.verificado',
                'm.tipo as m_tipo', 'm.texto as m_texto', 'm.user_id as m_user', 'm.total as m_total', 'm.forma_pago as m_forma', 'm.archivo_nombre as m_archivo', 'm.created_at as m_en']);
        $ids = $filas->pluck('id')->all();
        $noLeidos = $ids ? self::noLeidos($u, $ids) : [];
        // El acuerdo vigente o completado de cada conversación (a lo sumo uno: un trabajo completado no admite otro).
        $acuerdos = $ids ? DB::table('acuerdos')->whereIn('conversacion_id', $ids)->whereIn('estado', [...Acuerdos::VIGENTES, 'completado'])
            ->orderBy('id')->pluck('estado', 'conversacion_id')->all() : [];
        $lista = $filas->map(function ($c) use ($u, $noLeidos, $acuerdos) {
            $soyCliente = (int) $c->cliente_id === (int) $u->id;
            $acuerdo = $acuerdos[$c->id] ?? null;
            $nombre = $soyCliente ? $c->profesional_nombre : $c->cliente_nombre;
            // Un negocio verificado se muestra siempre con su nombre comercial.
            $negocio = $soyCliente && $c->tipo === 'negocio' && $c->verificado && $c->nombre_negocio;
            return [
                'id' => (int) $c->id, 'rol' => $soyCliente ? 'cliente' : 'profesional',
                'trabajo' => ['id' => (int) $c->trabajo_id, 'titulo' => $c->titulo, 'estado' => $c->trabajo_estado, 'solicitud' => (bool) $c->trabajo_privado],
                'otro' => [
                    'id' => (int) ($soyCliente ? $c->profesional_id : $c->cliente_id),
                    'nombre' => $negocio ? $c->nombre_negocio : (in_array($acuerdo, Acuerdos::CON_CONTACTO, true) ? $nombre : Validar::nombreCorto($nombre)),
                    'avatar' => $soyCliente ? $c->profesional_avatar : $c->cliente_avatar,
                    'oficio' => $soyCliente ? $c->oficio : null,
                ],
                'ultimo' => $c->m_tipo ? [
                    'tipo' => $c->m_tipo, 'texto' => self::resumen($c), 'mio' => (int) $c->m_user === (int) $u->id, 'en' => Fechas::iso($c->m_en),
                ] : null,
                'noLeidos' => $noLeidos[$c->id] ?? 0,
                'acuerdo' => $acuerdo,
            ];
        })->all();
        return ['conversaciones' => $lista, 'noLeidos' => array_sum($noLeidos)];
    }

    /** Lo que se ve del último mensaje en la lista. */
    private static function resumen(object $c): string
    {
        return match ($c->m_tipo) {
            'propuesta' => 'Propuesta: '.Saldo::texto(Saldo::centavos($c->m_total)).(in_array($c->m_forma, ['hora', 'semana', 'mes'], true) ? ' en total' : ''),
            'archivo' => '📎 '.$c->m_archivo,
            'llamada' => ($c->m_texto === 'Videollamada' ? '📹 ' : '📞 ').$c->m_texto,
            default => Str::limit((string) $c->m_texto, 120),
        };
    }

    /** [conversación => mensajes sin leer] de la otra persona y del sistema. */
    private static function noLeidos(User $u, ?array $ids = null): array
    {
        return DB::table('mensajes as m')->join('conversaciones as c', 'c.id', '=', 'm.conversacion_id')
            ->where(fn ($w) => $w->where(fn ($a) => $a->where('c.cliente_id', $u->id)->whereColumn('m.id', '>', 'c.leido_cliente'))
                ->orWhere(fn ($b) => $b->where('c.profesional_id', $u->id)->whereColumn('m.id', '>', 'c.leido_profesional')))
            ->where(fn ($w) => $w->whereNull('m.user_id')->orWhere('m.user_id', '!=', $u->id))
            ->when($ids !== null, fn ($q) => $q->whereIn('c.id', $ids))
            ->groupBy('m.conversacion_id')->select('m.conversacion_id', DB::raw('count(*) as n'))
            ->pluck('n', 'conversacion_id')->map(fn ($n) => (int) $n)->all();
    }

    /** Para el globo de «Mensajes» del menú. */
    public static function totalNoLeidos(User $u): int
    {
        return array_sum(self::noLeidos($u));
    }

    /**
     * Una conversación. Sin parámetros: los últimos mensajes. Con «desde»: solo los nuevos (la página consulta cada
     * pocos segundos). Con «antes»: la página anterior. Marca como leído hasta el último mensaje devuelto.
     * Siempre devuelve el estado de todas las propuestas, el acuerdo y el contacto, que cambian sin mensajes nuevos.
     */
    public static function detalle(User $u, int $id, array $q): array
    {
        $c = self::participante($u, $id);
        Acuerdos::vencer($c->trabajo_id);
        $q = Validar::datos($q, ['desde' => 'nullable|integer|min:0', 'antes' => 'nullable|integer|min:1']);
        $base = DB::table('mensajes')->where('conversacion_id', $c->id);
        if (isset($q['desde'])) {
            $mensajes = (clone $base)->where('id', '>', (int) $q['desde'])->orderBy('id')->limit(self::MAX_NUEVOS)->get();
        } else {
            $mensajes = (clone $base)->when(isset($q['antes']), fn ($b) => $b->where('id', '<', (int) $q['antes']))
                ->orderByDesc('id')->limit(self::POR_PAGINA)->get()->reverse()->values();
        }
        $primero = $mensajes->first()->id ?? null;
        $hayAnteriores = ! isset($q['desde']) && $primero && (clone $base)->where('id', '<', $primero)->exists();

        $columna = $c->rol === 'cliente' ? 'leido_cliente' : 'leido_profesional';
        $ultimo = (int) ($mensajes->last()->id ?? 0);
        if (! isset($q['antes']) && $ultimo > (int) $c->$columna) {
            DB::table('conversaciones')->where('id', $c->id)->where($columna, '<', $ultimo)->update([$columna => $ultimo]);
        }

        $acuerdo = Acuerdos::deConversacion($c->id);
        $activo = $acuerdo && in_array($acuerdo->estado, Acuerdos::CON_CONTACTO, true);
        return [
            'conversacion' => self::cabecera($u, $c, $activo),
            'mensajes' => $mensajes->map(fn ($m) => self::formatoMensaje($m, $u->id))->all(),
            'hayAnteriores' => $hayAnteriores,
            'propuestas' => (clone $base)->where('tipo', 'propuesta')->orderBy('id')->pluck('estado', 'id')->all() ?: (object) [],
            'acuerdo' => $acuerdo ? Acuerdos::formato($acuerdo, $c->rol) : null,
            'contacto' => $activo ? Acuerdos::contacto($c, $u) : null,
            // Trabajo completado: mi reseña y la de la otra persona (cuando se publica).
            'resenas' => $acuerdo && $acuerdo->estado === 'completado' ? Resenas::deAcuerdo($acuerdo, (int) $u->id) : null,
            'leidoPorOtro' => (int) ($c->rol === 'cliente' ? $c->leido_profesional : $c->leido_cliente),
            // El profesional ve su saldo para saber si le alcanza para la comisión.
            'saldo' => $c->rol === 'profesional' ? Saldo::soles(Saldo::disponible((int) $u->cuenta_id)['total']) : null,
        ];
    }

    /** El trabajo, la otra persona y si se pueden enviar propuestas. */
    private static function cabecera(User $u, object $c, bool $acuerdoActivo): array
    {
        $t = DB::table('trabajos')->where('id', $c->trabajo_id)->first();
        $otroId = (int) ($c->rol === 'cliente' ? $c->profesional_id : $c->cliente_id);
        $otro = DB::table('users')->where('id', $otroId)->first(['id', 'name', 'avatar']);
        $perfil = $c->rol === 'cliente' ? Perfiles::fila($otroId) : null;
        $motivo = match (true) {
            $t->estado === 'cerrado' => $t->privado ? 'El cliente cerró esta solicitud.' : 'El cliente cerró este trabajo.',
            in_array($t->estado, ['acordado', 'completado'], true) && $acuerdoActivo => null,
            $t->estado === 'completado' => 'Este trabajo ya lo hizo otro profesional.',
            $t->estado === 'acordado' => (int) Acuerdos::vigenteDelTrabajo($t->id)?->conversacion_id === (int) $c->id
                ? 'Hay un acuerdo por confirmar en esta conversación.' : 'El trabajo ya tiene un acuerdo con otro profesional.',
            default => null,
        };
        return [
            'id' => (int) $c->id, 'rol' => $c->rol,
            'trabajo' => [
                'id' => (int) $t->id, 'titulo' => $t->titulo, 'estado' => $t->estado, 'presupuesto' => $t->presupuesto === null ? null : (float) $t->presupuesto,
                'formaPago' => $t->forma_pago, 'lugarTexto' => $t->lugar_texto, 'modalidad' => $t->modalidad,
                // Solicitud de un servicio: un trabajo privado (servicioId null si quien lo ofrecía lo eliminó).
                'solicitud' => (bool) $t->privado, 'servicioId' => $t->servicio_id ? (int) $t->servicio_id : null,
            ],
            'otro' => [
                'id' => $otroId,
                'nombre' => $perfil && $perfil->tipo === 'negocio' && $perfil->verificado && $perfil->nombre_negocio
                    ? $perfil->nombre_negocio : ($acuerdoActivo ? $otro->name : Validar::nombreCorto($otro->name)),
                'avatar' => $otro->avatar, 'tipo' => $perfil->tipo ?? 'persona',
                'oficio' => $perfil->oficio ?? null, 'verificado' => (bool) ($perfil->verificado ?? false),
                'esProfesional' => $c->rol === 'cliente',
                // Su calificación en el papel que tiene en esta conversación.
                'calificacion' => Resenas::resumen($otroId, $c->rol === 'cliente' ? 'profesional' : 'cliente'),
            ],
            'puedeProponer' => $t->estado === 'publicado',
            'motivo' => $motivo,
            'creadaEn' => Fechas::iso($c->created_at),
        ];
    }

    /** Un mensaje como lo recibe la página (tipo Mensaje de resources/shared/cachuelo.ts). */
    public static function formatoMensaje(object $m, int $yo): array
    {
        $base = [
            'id' => (int) $m->id, 'tipo' => $m->tipo,
            'autor' => $m->user_id === null ? 'sistema' : ((int) $m->user_id === $yo ? 'yo' : 'otro'),
            'texto' => $m->texto, 'creadoEn' => Fechas::iso($m->created_at),
        ];
        return match ($m->tipo) {
            'propuesta' => [...$base, 'propuesta' => [
                'precio' => (float) $m->precio, 'formaPago' => $m->forma_pago, 'cantidad' => (int) $m->cantidad, 'total' => (float) $m->total, 'estado' => $m->estado,
            ]],
            'archivo' => [...$base, 'archivo' => [
                'nombre' => $m->archivo_nombre, 'tipo' => $m->archivo_tipo, 'bytes' => (int) $m->archivo_bytes,
                'imagen' => str_starts_with((string) $m->archivo_tipo, 'image/'),
                'url' => "/api/cachuelo/conversaciones/{$m->conversacion_id}/archivos/{$m->id}",
            ]],
            'llamada' => [...$base, 'llamada' => ['url' => $m->url, 'video' => ! str_contains((string) $m->url, 'startWithVideoMuted')]],
            default => $base,
        };
    }

    /** Id de la conversación de un profesional por un trabajo (para «Ir a la conversación» en el detalle del trabajo). */
    public static function delProfesional(int $trabajoId, int $profesionalId): ?int
    {
        $id = DB::table('conversaciones')->where('trabajo_id', $trabajoId)->where('profesional_id', $profesionalId)->value('id');
        return $id ? (int) $id : null;
    }
}
