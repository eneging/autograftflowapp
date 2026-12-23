<?php

namespace App\Servicios\Cachuelo;

use App\Servicios\ErrorUso;
use Illuminate\Support\Facades\Validator;

/** Valida con las reglas de Laravel y responde como Controlador::validar(): 400 con {"campo": "mensaje"}. */
class Validar
{
    public static function datos(array $datos, array $reglas, array $mensajes = []): array
    {
        $v = Validator::make($datos, $reglas, $mensajes);
        if ($v->fails()) {
            throw new ErrorUso('Revisa los datos', 400, collect($v->errors()->messages())->map(fn ($m) => $m[0])->all());
        }
        return $v->validated();
    }

    /** Lo que llega como «true», «1», «on», 1… → true; vacío → $defecto. */
    public static function booleano(mixed $v, bool $defecto): bool
    {
        if ($v === null || $v === '') {
            return $defecto;
        }
        return filter_var($v, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? $defecto;
    }

    /** Nombre para mostrar a otras personas: «Ana Pérez Soto» → «Ana P.». */
    public static function nombreCorto(?string $nombre): string
    {
        $partes = preg_split('/\s+/u', trim((string) $nombre), -1, PREG_SPLIT_NO_EMPTY);
        if (! $partes) {
            return 'Usuario';
        }
        return isset($partes[1]) ? "{$partes[0]} ".mb_strtoupper(mb_substr($partes[1], 0, 1)).'.' : $partes[0];
    }
}
