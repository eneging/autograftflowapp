<?php

namespace App\Servicios\Cachuelo;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Imagenes;
use App\Servicios\Texto;
use Illuminate\Support\Facades\DB;

/**
 * El catálogo del perfil: los productos y servicios que muestra cada profesional o negocio, con descripción, precio y
 * fotos. («Catalogo», en este mismo espacio, es otra cosa: las listas de rubros, límites… de cachuelo.json.)
 *
 * Solo se ve al entrar a su perfil público (Portafolio::perfilPublico): no sale en el feed, en las búsquedas ni en las
 * tarjetas, y no tiene «me gusta» ni comentarios; quien quiere algo pregunta en privado. Lo que se ofrece en las búsquedas
 * está en Cachuelo\Servicios.
 */
class Vitrina
{
    /** La página reduce la foto antes de subirla (lado mayor 1280 px, unos 400 KB); esto es el tope del servidor. */
    public const MAX_BYTES = 500 * 1024;

    /** El catálogo de una persona, con las fotos de cada producto o servicio (la primera es la portada). */
    public static function lista(int $userId): array
    {
        $articulos = DB::table('vitrina')->where('user_id', $userId)->orderBy('orden')->orderBy('id')->get();
        $fotos = $articulos->isEmpty() ? collect() : DB::table('vitrina_fotos')->whereIn('articulo_id', $articulos->pluck('id'))
            ->orderBy('orden')->orderBy('id')->get(['id', 'articulo_id'])->groupBy('articulo_id');
        return $articulos->map(fn ($a) => self::formato($a, $fotos[$a->id] ?? collect()))->all();
    }

    private static function uno(int $id): array
    {
        return self::formato(DB::table('vitrina')->find($id),
            DB::table('vitrina_fotos')->where('articulo_id', $id)->orderBy('orden')->orderBy('id')->get(['id']));
    }

    /** Tipo ArticuloCatalogo de resources/shared/cachuelo.ts. */
    private static function formato(object $a, iterable $fotos): array
    {
        return [
            'id' => (int) $a->id, 'tipo' => $a->tipo, 'titulo' => $a->titulo, 'descripcion' => $a->descripcion,
            'precio' => $a->precio === null ? null : (float) $a->precio, 'precioDesde' => (bool) $a->precio_desde,
            // Una foto nunca cambia (se quita y se sube otra): su dirección es siempre la misma.
            'fotos' => collect($fotos)->map(fn ($f) => ['id' => (int) $f->id, 'url' => "/api/cachuelo/catalogo/fotos/{$f->id}/imagen"])->values()->all(),
        ];
    }

    private static function propio(User $u, int $id): object
    {
        $a = DB::table('vitrina')->where('id', $id)->first();
        if (! $a || (int) $a->user_id !== (int) $u->id) {
            throw new ErrorUso('No está en tu catálogo', 404);
        }
        return $a;
    }

    /**
     * Agrega ($id null) o edita un producto o servicio. Al editar, lo que no viene se conserva. «fotos», si viene, son las
     * que se quedan y en qué orden: las que falten se quitan.
     */
    public static function guardar(User $u, ?int $id, array $e): array
    {
        if (! Perfiles::completo(Perfiles::fila($u->id))) {
            throw new ErrorUso('Completa y guarda tu perfil de profesional (oficio, rubro y lugar) para armar tu catálogo.', 409, [], ['perfil' => 'profesional']);
        }
        $actual = $id === null ? null : self::propio($u, $id);
        $limite = Catalogo::limite('articulos');
        if (! $actual && DB::table('vitrina')->where('user_id', $u->id)->count() >= $limite) {
            throw new ErrorUso("Tu catálogo ya tiene {$limite} productos o servicios: elimina alguno para agregar otro.", 409);
        }
        $previo = $actual ? [
            'tipo' => $actual->tipo, 'titulo' => $actual->titulo, 'descripcion' => $actual->descripcion,
            'precio' => $actual->precio === null ? null : (float) $actual->precio, 'precioDesde' => (bool) $actual->precio_desde,
        ] : ['tipo' => 'producto', 'titulo' => '', 'descripcion' => '', 'precio' => null, 'precioDesde' => false];
        $d = [...$previo, ...array_intersect_key($e, $previo)];
        $d['titulo'] = Texto::linea($d['titulo'], 300);
        $d['descripcion'] = Texto::parrafo($d['descripcion'], 5000);
        if ($d['precio'] === '') {
            $d['precio'] = null;
        }
        if ($actual && array_key_exists('fotos', $e)) {
            $d['fotos'] = $e['fotos'];
        }
        $max = Catalogo::limite('presupuestoMaximo');
        $v = Validar::datos($d, [
            'tipo' => ['required', Catalogo::regla('tiposArticulo')],
            'titulo' => 'required|string|min:3|max:'.Catalogo::limite('titulo'),
            'descripcion' => 'nullable|string|max:'.Catalogo::limite('descripcionArticulo'),
            'precio' => "nullable|numeric|min:0|max:{$max}",
            'precioDesde' => 'required|boolean',
            'fotos' => 'sometimes|array|max:'.Catalogo::limite('fotosArticulo'),
            'fotos.*' => 'integer|distinct',
        ], [
            'tipo.*' => 'Elige si es un producto o un servicio',
            'titulo.*' => 'El nombre va de 3 a '.Catalogo::limite('titulo').' caracteres',
            'descripcion.*' => 'Máximo '.Catalogo::limite('descripcionArticulo').' caracteres',
            'precio.*' => "Escribe un precio de 0 a {$max}, o déjalo vacío",
            'precioDesde.*' => 'Indica si el precio es «desde»',
            'fotos.*' => 'Revisa las fotos',
        ]);
        $columnas = [
            'tipo' => $v['tipo'], 'titulo' => $v['titulo'], 'descripcion' => $v['descripcion'] ?? '',
            'precio' => $v['precio'] === null ? null : round((float) $v['precio'], 2),
            'precio_desde' => $v['precio'] !== null && (bool) $v['precioDesde'], 'updated_at' => now(),
        ];
        if (! $actual) {
            $orden = (int) DB::table('vitrina')->where('user_id', $u->id)->max('orden') + 1;
            return self::uno(DB::table('vitrina')->insertGetId([...$columnas, 'user_id' => $u->id, 'orden' => $orden, 'created_at' => now()]));
        }
        DB::table('vitrina')->where('id', $actual->id)->update($columnas);
        if (isset($v['fotos'])) {
            self::ordenarFotos((int) $actual->id, array_map('intval', $v['fotos']));
        }
        return self::uno((int) $actual->id);
    }

    /** Deja las fotos indicadas, en ese orden (la primera es la portada), y quita las demás. */
    private static function ordenarFotos(int $articuloId, array $ids): void
    {
        $actuales = DB::table('vitrina_fotos')->where('articulo_id', $articuloId)->pluck('imagen', 'id');
        if (array_diff($ids, $actuales->keys()->all())) {
            throw new ErrorUso('Revisa los datos', 400, ['fotos' => 'Una de las fotos ya no está: vuelve a abrir el catálogo']);
        }
        foreach ($ids as $orden => $id) {
            DB::table('vitrina_fotos')->where('id', $id)->update(['orden' => $orden]);
        }
        self::quitarFotos($actuales->except($ids)->all());
    }

    /** $fotos: [id => referencia de la imagen]. */
    private static function quitarFotos(array $fotos): void
    {
        DB::table('vitrina_fotos')->whereIn('id', array_keys($fotos))->delete();
        foreach ($fotos as $ref) {
            rescue(fn () => Imagenes::borrar($ref), report: false);
        }
    }

    public static function eliminar(User $u, int $id): void
    {
        self::propio($u, $id);
        self::quitarFotos(DB::table('vitrina_fotos')->where('articulo_id', $id)->pluck('imagen', 'id')->all());
        DB::table('vitrina')->where('id', $id)->delete();
    }

    /** Agrega una foto al final. Devuelve el producto o servicio con todas sus fotos. */
    public static function subirFoto(User $u, int $id, string $bytes): array
    {
        self::propio($u, $id);
        if ($bytes === '' || strlen($bytes) > self::MAX_BYTES) {
            throw new ErrorUso('Sube una foto PNG o JPG de hasta 500 KB');
        }
        Imagenes::formato($bytes);
        $limite = Catalogo::limite('fotosArticulo');
        if (DB::table('vitrina_fotos')->where('articulo_id', $id)->count() >= $limite) {
            throw new ErrorUso("Ya tiene {$limite} fotos: quita alguna para subir otra.", 409);
        }
        $ref = Imagenes::guardarDuradera($bytes, "vitrina/{$u->id}");
        $orden = (int) DB::table('vitrina_fotos')->where('articulo_id', $id)->max('orden') + 1;
        DB::table('vitrina_fotos')->insert(['articulo_id' => $id, 'imagen' => $ref, 'orden' => $orden, 'created_at' => now(), 'updated_at' => now()]);
        return self::uno($id);
    }

    /** Bytes de una foto: de su dueño siempre; de los demás, solo mientras se vea su perfil público. */
    public static function imagen(?User $quien, int $id): string
    {
        $f = DB::table('vitrina_fotos as f')->join('vitrina as v', 'v.id', '=', 'f.articulo_id')->where('f.id', $id)->first(['f.imagen', 'v.user_id']);
        if (! $f || ((int) $f->user_id !== (int) ($quien->id ?? 0) && ! Conversaciones::esProfesional((int) $f->user_id))) {
            throw new ErrorUso('Foto no encontrada', 404);
        }
        return Imagenes::leer($f->imagen);
    }

    /**
     * «Preguntar» por algo del catálogo: abre una conversación privada con quien lo ofrece, como al solicitar un servicio
     * (con su precio como referencia). Es gratis para el cliente. Si ya tiene una abierta por lo mismo, el mensaje va ahí.
     */
    public static function preguntar(User $u, int $id, mixed $texto): array
    {
        $a = DB::table('vitrina')->where('id', $id)->first();
        if ($a && (int) $a->user_id === (int) $u->id) {
            throw new ErrorUso('Es de tu propio catálogo', 409);
        }
        if (! $a || ! Conversaciones::esProfesional((int) $a->user_id)) {
            throw new ErrorUso('Ya no está en el catálogo', 404);
        }
        $texto = Conversaciones::textoMensaje($texto, true);
        $ya = DB::table('trabajos as t')->join('conversaciones as c', 'c.trabajo_id', '=', 't.id')->where('t.user_id', $u->id)
            ->where('t.dirigido_a', $a->user_id)->where('t.privado', true)->whereNull('t.servicio_id')->where('t.titulo', $a->titulo)
            ->where('t.estado', 'publicado')->orderByDesc('t.id')->value('c.id');
        if ($ya) {
            Conversaciones::escribir($u, (int) $ya, $texto);
            return ['id' => (int) $ya, 'nueva' => false];
        }
        $p = Perfiles::fila((int) $a->user_id);
        $cliente = Validar::nombreCorto($u->name);
        return Conversaciones::abrirSolicitud($u, (int) $a->user_id, Perfiles::nombrePublico($p, DB::table('users')->where('id', $a->user_id)->value('name')), [
            'titulo' => $a->titulo, 'rubro' => $p->rubro, 'modalidad' => 'presencial', 'presupuesto' => $a->precio,
            'forma_pago' => $a->precio === null ? 'convenir' : 'fijo', 'urgencia' => 'flexible',
        ], ['placeId' => $p->place_id], 'distrito', "{$cliente} preguntó por «{$a->titulo}», del catálogo.", $texto,
            "🛍️ {$cliente} preguntó por «{$a->titulo}», de tu catálogo");
    }
}
