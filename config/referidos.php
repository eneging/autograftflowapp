<?php

/*
 * Programa de referidos (premios en saldo). Se guardan con cada referido (columna «reglas»): cambiar estos valores
 * no altera lo prometido a quienes ya se registraron.
 *  - bono_referido: para quien se registra con el código, al aprobarse su primera recarga (de recarga_minima o más).
 *  - bono_referidor: para quien invitó, después de espera_dias (por si esa recarga se reembolsa).
 *  - vigencia_dias: los bonos vencen; tope_mensual: máximo que una cuenta gana por invitar en un mes (lo demás espera al mes siguiente).
 */
return [
    'activo' => (bool) env('REFERIDOS_ACTIVO', true),
    'bono_referidor' => 3,
    'bono_referido' => 2,
    'recarga_minima' => 5,
    'espera_dias' => 14,
    'vigencia_dias' => 90,
    'tope_mensual' => 30,
    'version' => '2026-12-22.1',
];
