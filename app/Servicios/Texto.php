<?php

namespace App\Servicios;

/** Limpieza de texto escrito por las personas (Cachuelo): sin caracteres de control ni espacios de más, y con un largo máximo. */
class Texto
{
    /** Una línea: los saltos y tabulaciones pasan a espacios. Lo que no es texto queda vacío. */
    public static function linea(mixed $v, int $max): string
    {
        if (! is_string($v) && ! is_int($v) && ! is_float($v)) {
            return '';
        }
        $v = preg_replace('/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/u', ' ', (string) $v) ?? '';
        return mb_substr(trim(preg_replace('/\s+/u', ' ', $v) ?? ''), 0, $max);
    }

    /** Un párrafo: conserva los saltos de línea (hasta dos seguidos) y quita lo demás. */
    public static function parrafo(mixed $v, int $max): string
    {
        if (! is_string($v)) {
            return '';
        }
        $v = str_replace(["\r\n", "\r"], "\n", $v);
        $v = preg_replace('/[^\P{Cc}\n]|\p{Cf}/u', '', $v) ?? '';
        $v = preg_replace("/[ \t]+\n/u", "\n", preg_replace('/[^\S\n]+/u', ' ', $v) ?? '') ?? '';
        return mb_substr(trim(preg_replace("/\n{3,}/", "\n\n", $v) ?? ''), 0, $max);
    }
}
