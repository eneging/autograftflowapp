<?php

namespace App\Servicios\Cachuelo;

/** Rubros, tipos, modalidades, formas de pago, límites… de resources/shared/cachuelo.json (el mismo archivo que usa la página). */
class Catalogo
{
    private static ?array $datos = null;

    public static function datos(): array
    {
        return self::$datos ??= json_decode(file_get_contents(resource_path('shared/cachuelo.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    /** Ids de una lista del catálogo: Catalogo::ids('rubros') → ['oficios', 'tecnologia', …]. */
    public static function ids(string $lista): array
    {
        return array_column(self::datos()[$lista], 'id');
    }

    /** Regla «in:…» de Laravel para una lista del catálogo. */
    public static function regla(string $lista): string
    {
        return 'in:'.implode(',', self::ids($lista));
    }

    public static function limite(string $nombre): int
    {
        return self::datos()['limites'][$nombre];
    }

    /** ['minimo' => 2, 'maximo' => 50, 'defecto' => 15]. */
    public static function radio(): array
    {
        return self::datos()['radio'];
    }
}
