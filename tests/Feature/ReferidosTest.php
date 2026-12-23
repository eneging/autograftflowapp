<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\MercadoPago;
use App\Servicios\Referidos;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Referidos con premios en saldo: S/ 2 al invitado en su primera recarga y S/ 3 al que invitó después de la espera. */
class ReferidosTest extends TestCase
{
    use RefreshDatabase;
    private const H = ['X-AutograFlow' => '1'];

    private function cuenta(string $email = 'origen@example.test'): User
    {
        $id = DB::table('cuentas')->insertGetId(['nombre' => 'Cuenta de prueba', 'created_at' => now(), 'updated_at' => now()]);
        return User::create(['cuenta_id' => $id, 'name' => 'Usuario de prueba', 'email' => $email, 'password' => 'clave-de-prueba']);
    }

    /** Recarga pendiente de la cuenta (se aprueba con MercadoPago::aplicar). */
    private function pago(User $u, float $monto = 10): int
    {
        return DB::table('pagos')->insertGetId(['cuenta_id' => $u->cuenta_id, 'user_id' => $u->id, 'producto' => 'recarga',
            'titulo' => 'Recarga de prueba', 'monto' => $monto, 'moneda' => 'PEN', 'created_at' => now(), 'updated_at' => now()]);
    }

    private function referido(User $origen, string $email = 'nuevo@example.test'): User
    {
        $u = $this->cuenta($email);
        Referidos::asociar($u->cuenta_id, Referidos::codigo($origen->cuenta_id), $email);
        return $u;
    }

    /** Bonos vigentes de la cuenta, en centavos. */
    private function bonos(User $u): int
    {
        return Saldo::disponible($u->cuenta_id)['bonos'];
    }

    public function test_codigo_unico_link_y_registro_con_atribucion_sin_premio_por_registrarse(): void
    {
        $origen = $this->cuenta();
        $codigo = Referidos::codigo($origen->cuenta_id);
        $this->assertSame($codigo, Referidos::codigo($origen->cuenta_id));
        $this->assertNotSame($codigo, Referidos::codigo($this->cuenta('otro@example.test')->cuenta_id));
        $this->postJson('/api/auth/registro', ['nombre' => 'Nueva persona', 'empresa' => '', 'email' => 'nueva@example.test',
            'clave' => 'clave-nueva-prueba', 'acepto' => true, 'codigoReferido' => strtolower($codigo)], self::H)->assertCreated();
        $this->assertDatabaseHas('referidos', ['referidor_id' => $origen->cuenta_id, 'estado' => 'registrado', 'monto_referidor' => 0]);
        $this->assertSame(0, Saldo::disponible($origen->cuenta_id)['total']);
        $this->actingAs($origen)->getJson('/api/cuenta/referidos', self::H)->assertOk()->assertJsonPath('codigo', $codigo)
            ->assertJsonPath('registrados', 1)->assertJsonPath('ganado', 0)->assertJsonPath('historial.0.alias', 'Invitación #1')
            ->assertJsonMissing(['email' => 'nueva@example.test']);
    }

    public function test_enlace_usa_el_dominio_visitado_aunque_app_url_tenga_ngrok(): void
    {
        config(['app.url' => 'https://antiguo-tunel.ngrok-free.app']);
        $u = $this->cuenta();
        $codigo = Referidos::codigo($u->cuenta_id);
        $this->actingAs($u)->getJson('https://autograflow.example/api/cuenta/referidos', self::H)
            ->assertOk()->assertJsonPath('enlace', 'https://autograflow.example/registro?ref='.$codigo);
        $this->getJson('https://www.autograflow.example/api/cuenta/referidos', self::H)
            ->assertOk()->assertJsonPath('enlace', 'https://www.autograflow.example/registro?ref='.$codigo);
    }

    public function test_codigo_invalido_no_deja_cuenta_huerfana_y_no_admite_autorreferido_gmail(): void
    {
        $origen = $this->cuenta('ed.war@gmail.com');
        $codigo = Referidos::codigo($origen->cuenta_id);
        foreach (['AF-INEXISTENTE', $codigo] as $valor) {
            $this->postJson('/api/auth/registro', ['nombre' => 'Otra cuenta', 'email' => 'edwar+extra@gmail.com',
                'clave' => 'clave-prueba-extra', 'acepto' => true, 'codigoReferido' => $valor], self::H)->assertStatus(400);
        }
        $this->assertDatabaseCount('cuentas', 1);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('bonos', 0);
    }

    public function test_invitado_recibe_su_bono_al_instante_y_el_que_invito_despues_de_14_dias_solo_por_la_primera_recarga(): void
    {
        $origen = $this->cuenta(); $nuevo = $this->referido($origen); $pago = $this->pago($nuevo);
        $this->assertTrue(MercadoPago::aplicar($pago, '123'));
        $this->assertFalse(MercadoPago::aplicar($pago, '123'));
        // El invitado: su recarga y su bono de S/ 2
        $this->assertSame(['saldo' => 1000, 'bonos' => 200, 'total' => 1200], Saldo::disponible($nuevo->cuenta_id));
        // El que invitó: espera 14 días por si la recarga se reembolsa
        Referidos::acreditar($origen->cuenta_id);
        $this->assertSame(0, $this->bonos($origen));
        $this->travel(13)->days(); Referidos::acreditar(); $this->assertSame(0, $this->bonos($origen));
        $this->travel(1)->days(); Referidos::acreditar(); $this->assertSame(300, $this->bonos($origen));
        // Una segunda recarga no vuelve a premiar a nadie
        MercadoPago::aplicar($this->pago($nuevo, 50), '124'); Referidos::acreditar();
        $this->assertSame(300, $this->bonos($origen));
        $this->assertSame(200, $this->bonos($nuevo));
        $this->assertDatabaseCount('referidos', 1);
        $this->actingAs($origen)->getJson('/api/cuenta/referidos', self::H)->assertJsonPath('ganado', 3)->assertJsonPath('conRecarga', 1)
            ->assertJsonPath('historial.0.estado', 'acreditado')->assertJsonPath('historial.0.restante', 3);
    }

    public function test_recarga_menor_al_minimo_no_premia_y_los_bonos_vencen(): void
    {
        config(['referidos.recarga_minima' => 10]);
        $origen = $this->cuenta(); $nuevo = $this->referido($origen);
        MercadoPago::aplicar($this->pago($nuevo, 5), '200');
        $this->assertSame(0, $this->bonos($nuevo));
        $this->assertDatabaseHas('referidos', ['referido_id' => $nuevo->cuenta_id, 'estado' => 'registrado']);
        // La primera recarga que llega al mínimo sí cuenta
        MercadoPago::aplicar($this->pago($nuevo, 10), '201');
        $this->travel(14)->days(); Referidos::acreditar();
        $this->assertSame(300, $this->bonos($origen));
        // Vencen a los 90 días; el saldo recargado no vence
        $this->travel(90)->days();
        $this->assertSame(0, $this->bonos($origen));
        $this->assertSame(['saldo' => 1500, 'bonos' => 0, 'total' => 1500], Saldo::disponible($nuevo->cuenta_id));
    }

    public function test_el_bono_de_referido_se_gasta_antes_que_el_saldo_recargado(): void
    {
        $origen = $this->cuenta(); $nuevo = $this->referido($origen);
        MercadoPago::aplicar($this->pago($nuevo), '300');
        Saldo::cobrar($nuevo->cuenta_id, $nuevo->id, 250, 'Prueba', 'prueba:1');
        $this->assertSame(['saldo' => 950, 'bonos' => 0, 'total' => 950], Saldo::disponible($nuevo->cuenta_id));
    }

    public function test_limite_mensual_difiere_el_bono_completo_y_preserva_las_reglas(): void
    {
        $this->travelTo(now()->setDate(2026, 10, 5)->startOfDay());
        config(['referidos.tope_mensual' => 3]);
        $origen = $this->cuenta(); $uno = $this->referido($origen, 'uno@example.test'); $dos = $this->referido($origen, 'dos@example.test');
        // Cambiar las reglas después del registro no altera lo prometido
        config(['referidos.bono_referidor' => 99]);
        MercadoPago::aplicar($this->pago($uno), '401'); MercadoPago::aplicar($this->pago($dos), '402');
        $this->travel(14)->days(); Referidos::acreditar();
        $this->assertSame(300, $this->bonos($origen));
        $this->assertSame(1, DB::table('referidos')->where('estado', 'en_espera')->count());
        $this->travelTo(now()->setDate(2026, 11, 2)); Referidos::acreditar();
        $this->assertSame(600, $this->bonos($origen));
    }

    public function test_reembolso_anula_los_dos_bonos_descuenta_la_recarga_y_no_se_reactiva(): void
    {
        config(['autograflow.mercadopago.token' => 'test', 'autograflow.mercadopago.api' => 'https://mp.test']);
        $origen = $this->cuenta(); $nuevo = $this->referido($origen); $pago = $this->pago($nuevo);
        MercadoPago::aplicar($pago, '500'); $this->travel(14)->days(); Referidos::acreditar();
        $this->assertSame(300, $this->bonos($origen));
        Http::fake(['*' => Http::response(['id' => 500, 'external_reference' => "af-{$pago}", 'status' => 'refunded'])]);
        MercadoPago::procesarPago('500');
        $this->assertSame(0, $this->bonos($origen));
        $this->assertSame(['saldo' => 0, 'bonos' => 0, 'total' => 0], Saldo::disponible($nuevo->cuenta_id));
        $this->assertDatabaseHas('referidos', ['pago_id' => $pago, 'estado' => 'anulado']);
        $this->assertDatabaseHas('pagos', ['id' => $pago, 'estado' => 'cancelado']);
        MercadoPago::aplicar($pago, '500'); Referidos::acreditar();
        $this->assertSame(0, $this->bonos($origen));
    }

    public function test_invitado_antiguo_protegido_y_al_crear_su_cuenta_puede_usar_un_codigo(): void
    {
        $this->getJson('/api/cuenta/referidos', self::H)->assertUnauthorized();
        $origen = $this->cuenta(); $codigo = Referidos::codigo($origen->cuenta_id);
        $id = DB::table('cuentas')->insertGetId(['nombre' => 'Invitado', 'invitado' => true, 'created_at' => now(), 'updated_at' => now()]);
        $invitado = User::create(['cuenta_id' => $id, 'name' => 'Invitado (sin cuenta)', 'email' => 'invitado-2@sin-cuenta.autograflow', 'password' => 'clave-'.uniqid()]);
        $this->actingAs($invitado)->getJson('/api/cuenta/referidos', self::H)->assertForbidden();
        $this->postJson('/api/auth/registro', ['nombre' => 'Persona registrada', 'email' => 'registrada@example.test', 'clave' => 'clave-prueba',
            'acepto' => true, 'codigoReferido' => $codigo], self::H)->assertCreated();
        $this->assertDatabaseHas('referidos', ['referidor_id' => $origen->cuenta_id, 'referido_id' => $id]);
        $this->assertDatabaseCount('cuentas', 2);
    }
}
