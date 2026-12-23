<?php

namespace App\Servicios;

/**
 * Qué marca lleva cada página: Cachuelo (lo general y lo compartido) o AutograFlow (sus herramientas). Las reglas están
 * en resources/shared/marca.json, el mismo archivo que usa la página (marca.ts). app.blade.php la usa para el título, la
 * descripción y el ícono de la pestaña antes de que cargue la página: así un enlace compartido ya muestra la marca.
 */
final class Marca
{
    private static ?array $datos = null;

    private static function datos(): array
    {
        return self::$datos ??= json_decode((string) file_get_contents(resource_path('shared/marca.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    /** «cachuelo» o «autograflow» para una ruta como «/app/documentos» o «app/documentos» (sin consulta ni barra final). */
    public static function deRuta(string $ruta): string
    {
        $camino = '/'.trim((string) parse_url('/'.ltrim($ruta, '/'), PHP_URL_PATH), '/');

        return preg_match('~'.self::datos()['rutas']['autograflow'].'~', $camino) === 1 ? 'autograflow' : 'cachuelo';
    }

    /** Marca, título, descripción e ícono (SVG en data URI) de la página. */
    public static function pagina(string $ruta): array
    {
        $marca = self::deRuta($ruta);
        $m = self::datos()['marcas'][$marca];

        return [
            'marca' => $marca,
            'titulo' => $m['titulo'],
            'descripcion' => $m['descripcion'],
            'icono' => 'data:image/svg+xml,'.rawurlencode($m['icono']),
        ];
    }
}
