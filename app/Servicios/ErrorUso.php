<?php

namespace App\Servicios;

use RuntimeException;

/** Error con un mensaje para mostrar a la persona, su código HTTP, si hay, errores por campo y datos extra para la página. */
class ErrorUso extends RuntimeException
{
    public function __construct(string $mensaje, public int $estado = 400, public array $campos = [], public array $extra = [])
    {
        parent::__construct($mensaje);
    }
}
