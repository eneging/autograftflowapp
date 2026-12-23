<?php

namespace App\Servicios;

use Illuminate\Database\Query\Builder;

/**
 * Búsqueda «contiene» que no distingue mayúsculas ni tildes («jardineria» encuentra «Jardinería»), en cualquier base:
 *  - MySQL y MariaDB ya lo hacen con LIKE, por la intercalación utf8mb4_unicode_ci.
 *  - PostgreSQL (Neon, en Render) distingue las dos cosas con LIKE: se comparan las columnas sin tildes (translate) con
 *    ILIKE, y el texto buscado también va sin tildes. No depende del idioma con que se creó la base.
 *  - SQLite (las pruebas) no distingue mayúsculas con LIKE.
 */
class Buscar
{
    private const CON_TILDE = 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑÇáàäâéèëêíìïîóòöôúùüûñç';

    private const SIN_TILDE = 'AAAAEEEEIIIIOOOOUUUUNCaaaaeeeeiiiioooouuuunc';

    /** Añade a la consulta: alguna de las columnas contiene el texto. */
    public static function contiene(Builder $consulta, array $columnas, string $texto): Builder
    {
        $postgres = $consulta->getConnection()->getDriverName() === 'pgsql';
        $patron = '%'.addcslashes($postgres ? self::sinTildes($texto) : $texto, '%_\\').'%';

        return $consulta->where(function (Builder $w) use ($columnas, $patron, $postgres) {
            foreach ($columnas as $columna) {
                $postgres
                    ? $w->orWhereRaw('translate('.$w->getGrammar()->wrap($columna).'::text, ?, ?) ilike ?', [self::CON_TILDE, self::SIN_TILDE, $patron])
                    : $w->orWhere($columna, 'like', $patron);
            }
        });
    }

    private static function sinTildes(string $texto): string
    {
        return strtr($texto, array_combine(mb_str_split(self::CON_TILDE), mb_str_split(self::SIN_TILDE)));
    }
}
