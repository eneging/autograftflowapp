<?php

namespace Tests\Feature;

use App\Servicios\ConversionPlanes;
use App\Servicios\ErrorUso;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Libro del saldo: cobros, bonos, devoluciones, ajustes y la conversión de los planes antiguos. */
class SaldoTest extends TestCase
{
    use RefreshDatabase;

    private function cuenta(array $datos = []): int
    {
        $id = DB::table('cuentas')->insertGetId(['nombre' => 'Cuenta', 'created_at' => now(), 'updated_at' => now(), ...$datos]);
        DB::table('users')->insert(['cuenta_id' => $id, 'name' => 'Ana', 'email' => "ana{$id}@ejemplo.com", 'password' => 'x', 'created_at' => now(), 'updated_at' => now()]);
        return $id;
    }

    public function test_tarifas_y_costo_de_envio(): void
    {
        $this->assertSame(50, Saldo::costoEnvio(1));
        $this->assertSame(50, Saldo::costoEnvio(5));
        $this->assertSame(60, Saldo::costoEnvio(6));
        $this->assertSame(200, Saldo::costoEnvio(20));
        $this->assertSame(30, Saldo::costoEnvio(2, true));
        $this->assertSame(5, Saldo::tarifa('exTrae'));
        $this->assertSame('S/ 0.05', Saldo::texto(5));
    }

    /** Los mismos casos que tarifas.test.ts (5 %, mínimo 1, máximo 40, nunca más que el total). */
    public function test_comision_de_cachuelo(): void
    {
        $this->assertSame(750, Saldo::comision(15000));
        $this->assertSame(152, Saldo::comision(3030));
        $this->assertSame(100, Saldo::comision(1000));
        $this->assertSame(50, Saldo::comision(50));
        $this->assertSame(4000, Saldo::comision(100000));
        $this->assertSame(0, Saldo::comision(0));
    }

    public function test_cobra_primero_el_bono_que_vence_antes_y_nunca_deja_saldo_negativo(): void
    {
        $c = $this->cuenta();
        Saldo::acreditar($c, null, 100, 'recarga', 'Recarga', 'pago:1');
        $tarde = Saldo::bono($c, 50, 'referido', 'Bono', now()->addDays(60), 'b:tarde');
        $pronto = Saldo::bono($c, 30, 'bienvenida', 'Bono', now()->addDays(5), 'b:pronto');
        $this->assertSame(['saldo' => 100, 'bonos' => 80, 'total' => 180], Saldo::disponible($c));

        $m = Saldo::cobrar($c, null, 60, 'Envío', 'envio:1');
        $this->assertEquals(0, DB::table('bonos')->where('id', $pronto)->value('restante'));
        $this->assertEquals(0.2, DB::table('bonos')->where('id', $tarde)->value('restante'));
        $this->assertSame(['saldo' => 100, 'bonos' => 20, 'total' => 120], Saldo::disponible($c));
        // Misma clave: no cobra otra vez
        $this->assertSame($m, Saldo::cobrar($c, null, 60, 'Envío', 'envio:1'));
        $this->assertSame(120, Saldo::disponible($c)['total']);

        // No alcanza: 402, sin tocar nada
        try {
            Saldo::cobrar($c, null, 121, 'Caro', 'envio:2');
            $this->fail('Debía rechazar el cobro');
        } catch (ErrorUso $e) {
            $this->assertSame(402, $e->estado);
            $this->assertSame(['costo' => 1.21, 'disponible' => 1.2, 'falta' => 0.01], $e->extra['saldo']);
        }
        $this->assertSame(120, Saldo::disponible($c)['total']);
        $this->assertSame(0, DB::table('movimientos')->where('clave', 'envio:2')->count());

        // Se puede gastar justo todo
        Saldo::cobrar($c, null, 120, 'Todo', 'envio:3');
        $this->assertSame(['saldo' => 0, 'bonos' => 0, 'total' => 0], Saldo::disponible($c));
    }

    public function test_bono_vencido_no_cuenta_y_devolucion_vuelve_a_cada_bolsillo(): void
    {
        $c = $this->cuenta();
        Saldo::acreditar($c, null, 100, 'recarga', 'Recarga', 'pago:1');
        $bono = Saldo::bono($c, 40, 'bienvenida', 'Bono', now()->addDays(3), 'b:1');
        $m = Saldo::cobrar($c, null, 70, 'Envío', 'envio:1');
        $this->assertSame(['saldo' => 70, 'bonos' => 0, 'total' => 70], Saldo::disponible($c));
        $d = Saldo::devolver($m, 'Cancelado antes de empezar');
        $this->assertSame($d, Saldo::devolver($m, 'Otra vez'), 'una sola devolución por cobro');
        $this->assertSame(['saldo' => 100, 'bonos' => 40, 'total' => 140], Saldo::disponible($c));
        $this->assertSame(['tipo' => 'devolucion', 'monto' => 0.7], ['tipo' => Saldo::movimientos($c)[0]['tipo'], 'monto' => Saldo::movimientos($c)[0]['monto']]);
        $this->travel(4)->days();
        $this->assertSame(['saldo' => 100, 'bonos' => 0, 'total' => 100], Saldo::disponible($c));
        $this->expectException(ErrorUso::class);
        Saldo::devolver($d, 'No es un cobro');
    }

    public function test_anular_bono_ajustes_y_recarga_revertida_sin_saldo_negativo(): void
    {
        $c = $this->cuenta();
        $bono = Saldo::bono($c, 300, 'referido', 'Bono', now()->addDays(90), 'b:1');
        Saldo::anularBono($bono, 'reembolso');
        Saldo::anularBono($bono, 'reembolso');
        $this->assertSame(0, Saldo::disponible($c)['bonos']);
        $this->assertSame(1, DB::table('movimientos')->where('tipo', 'anulacion')->count());

        Saldo::acreditar($c, null, 1000, 'recarga', 'Recarga', 'pago:7', 'pago:7');
        Saldo::cobrar($c, null, 600, 'Gasto', 'envio:1');
        // Reembolso de la recarga cuando ya se gastó una parte: se descuenta lo que queda, sin quedar negativo
        Saldo::revertirRecarga(7, 'Reembolso');
        Saldo::revertirRecarga(7, 'Reembolso');
        $this->assertSame(0, Saldo::disponible($c)['saldo']);
        $this->assertSame(1, DB::table('movimientos')->where('tipo', 'retiro')->count());

        Saldo::ajustar($c, 250, 'Compensación');
        Saldo::ajustar($c, -1000, 'Corrección');
        $this->assertSame(0, Saldo::disponible($c)['saldo']);
        $this->expectException(ErrorUso::class);
        Saldo::ajustar($c, -100, 'Sin saldo');
    }

    public function test_conversion_de_planes_antiguos_a_saldo(): void
    {
        // La conversión corrió antes de la limpieza de la Fase 6, que quitó las columnas de los planes: se devuelven aquí.
        (require database_path('migrations/2026_12_23_000001_quitar_columnas_de_los_planes.php'))->down();
        $this->travelTo(now()->setDate(2026, 12, 22)->setTime(12, 0));
        // Profesional pagado (S/ 19.90) con 15 días restantes y 3 documentos comprados
        $pro = $this->cuenta(['plan' => 'profesional', 'plan_vence' => now()->addDays(15), 'creditos' => 3]);
        DB::table('pagos')->insert(['cuenta_id' => $pro, 'user_id' => DB::table('users')->where('cuenta_id', $pro)->value('id'), 'producto' => 'profesional',
            'titulo' => 'Profesional', 'monto' => 19.9, 'moneda' => 'PEN', 'estado' => 'aprobado', 'aplicado_en' => now()->subDays(15), 'created_at' => now(), 'updated_at' => now()]);
        // Básico en prueba gratuita (sin cobro), plan vencido y cuenta de invitado
        $prueba = $this->cuenta(['plan' => 'basico', 'plan_vence' => now()->addDays(5)]);
        $vencido = $this->cuenta(['plan' => 'profesional', 'plan_vence' => now()->subDay()]);
        $invitado = $this->cuenta(['invitado' => true]);
        // Bono de referido antiguo con 2 documentos sin usar
        $origen = $this->cuenta();
        DB::table('referidos')->insert(['referidor_id' => $origen, 'referido_id' => $vencido, 'reglas' => '{}', 'codigo' => 'AF-X', 'estado' => 'acreditado',
            'documentos' => 3, 'restantes' => 2, 'vence_en' => now()->addDays(30), 'created_at' => now(), 'updated_at' => now()]);

        ConversionPlanes::convertir();
        ConversionPlanes::convertir();

        // 19.90 × 15/30 = 9.95, más 3 × 0.50 = 1.50 → 11.45 de saldo, más el bono de bienvenida
        $this->assertSame(['saldo' => 1145, 'bonos' => 500, 'total' => 1645], Saldo::disponible($pro));
        $this->assertStringContainsString('plan Profesional (15 días restantes) y 3 documentos comprados', DB::table('movimientos')->where('clave', "conversion:cuenta:{$pro}")->value('concepto'));
        $this->assertSame(['saldo' => 0, 'bonos' => 500, 'total' => 500], Saldo::disponible($prueba));
        $this->assertSame(['saldo' => 0, 'bonos' => 500, 'total' => 500], Saldo::disponible($vencido));
        $this->assertSame(['saldo' => 0, 'bonos' => 0, 'total' => 0], Saldo::disponible($invitado));
        $this->assertSame(['saldo' => 0, 'bonos' => 600, 'total' => 600], Saldo::disponible($origen));
        $this->assertDatabaseHas('bonos', ['cuenta_id' => $origen, 'origen' => 'conversion', 'monto' => 1]);
    }
}
