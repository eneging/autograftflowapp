<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as PeticionHttp;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use setasign\Fpdi\PdfParser\StreamReader;
use setasign\Fpdi\Tcpdf\Fpdi;
use Tests\TestCase;

/** Flujo completo de la plataforma: cuentas, documento, firma en orden, PDF final, verificación, saldo y Mercado Pago. */
class PlataformaTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private array $pagosMp = [];

    /** Suscripciones (preapproval) y sus cobros mensuales (authorized_payments) simulados. */
    private array $suscMp = [];

    private array $cobrosMp = [];

    /** Simula un cobro mensual de Mercado Pago para la suscripción y devuelve su id. */
    private function cobrar(string $preapproval, float $monto = 4.9, string $estado = 'approved'): string
    {
        $id = (string) (5000 + count($this->cobrosMp));
        $this->cobrosMp[$id] = ['id' => (int) $id, 'preapproval_id' => $preapproval, 'status' => 'processed', 'transaction_amount' => $monto,
            'currency_id' => 'PEN', 'debit_date' => now()->toIso8601String(), 'payment' => ['id' => 70000 + (int) $id, 'status' => $estado]];
        return $id;
    }

    private function avisoMp(string $tipo, string $dataId): \Illuminate\Testing\TestResponse
    {
        $ts = (string) time();
        $v1 = hash_hmac('sha256', "id:{$dataId};request-id:req-s;ts:{$ts};", 'secreto-webhook');
        return $this->postJson("/api/pagos/webhook?data.id={$dataId}&type={$tipo}", ['type' => $tipo, 'data' => ['id' => $dataId]],
            ['x-signature' => "ts={$ts},v1={$v1}", 'x-request-id' => 'req-s']);
    }

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config([
            'autograflow.cloudinary' => ['nube' => 'demo', 'clave' => 'clave123', 'secreto' => 'secreto456', 'carpeta' => 'autograflow', 'api' => 'https://api.cloudinary.com'],
            'autograflow.mercadopago' => ['token' => 'TEST-token', 'secreto_webhook' => 'secreto-webhook', 'api' => 'https://api.mercadopago.com'],
            'app.url' => 'https://autograflow.test',
        ]);
        $firma = file_get_contents(base_path('tests/fixtures/firma.png'));
        $subidas = 0;
        Http::fake(function (PeticionHttp $r) use ($firma, &$subidas) {
            $u = $r->url();
            if (str_contains($u, 'cloudinary.com') && str_contains($u, '/image/upload')) {
                return Http::response(['public_id' => 'autograflow/prueba/img'.(++$subidas), 'format' => 'png', 'version' => 1]);
            }
            if (str_contains($u, 'cloudinary.com') && str_contains($u, '/image/download')) {
                return Http::response($firma, 200, ['Content-Type' => 'image/png']);
            }
            if (str_contains($u, '/checkout/preferences')) {
                $ref = $r->data()['external_reference'];
                $item = $r->data()['items'][0];
                $id = count($this->pagosMp) + 9000;
                $this->pagosMp[$id] = ['id' => $id, 'status' => 'approved', 'external_reference' => $ref, 'transaction_amount' => $item['unit_price'], 'currency_id' => $item['currency_id']];
                return Http::response(['id' => "pref-{$id}", 'init_point' => "https://mp.test/pagar/{$id}"], 201);
            }
            if (preg_match('#/v1/payments/search#', $u)) {
                parse_str(parse_url($u, PHP_URL_QUERY), $q);
                return Http::response(['results' => array_values(array_filter($this->pagosMp, fn ($p) => $p['external_reference'] === $q['external_reference']))]);
            }
            if (preg_match('#/v1/payments/(\d+)#', $u, $m)) {
                return Http::response($this->pagosMp[$m[1]] ?? [], isset($this->pagosMp[$m[1]]) ? 200 : 404);
            }
            // Suscripciones (preapproval): nacen «pending»; la prueba marca «authorized» como si el cliente ingresara su tarjeta.
            if (str_ends_with(parse_url($u, PHP_URL_PATH), '/preapproval') && $r->method() === 'POST') {
                $id = 'pre-'.(count($this->suscMp) + 1);
                $this->suscMp[$id] = ['id' => $id, 'status' => 'pending', 'payer_id' => 777, 'external_reference' => $r->data()['external_reference'],
                    'auto_recurring' => $r->data()['auto_recurring'], 'next_payment_date' => $r->data()['auto_recurring']['start_date'] ?? now()->toIso8601String()];
                return Http::response(['id' => $id, 'init_point' => "https://mp.test/suscribir/{$id}"], 201);
            }
            if (preg_match('#/preapproval/(pre-\d+)$#', parse_url($u, PHP_URL_PATH), $m)) {
                if ($r->method() === 'PUT') {
                    $this->suscMp[$m[1]]['status'] = $r->data()['status'];
                }
                return Http::response($this->suscMp[$m[1]] ?? [], isset($this->suscMp[$m[1]]) ? 200 : 404);
            }
            if (str_contains($u, '/authorized_payments/search')) {
                parse_str(parse_url($u, PHP_URL_QUERY), $q);
                return Http::response(['results' => array_values(array_filter($this->cobrosMp, fn ($c) => $c['preapproval_id'] === $q['preapproval_id']))]);
            }
            if (preg_match('#/authorized_payments/(\d+)#', $u, $m)) {
                return Http::response($this->cobrosMp[$m[1]] ?? [], isset($this->cobrosMp[$m[1]]) ? 200 : 404);
            }
            return Http::response([], 404);
        });
    }

    private function registrar(string $email = 'ana@ejemplo.com'): \Illuminate\Testing\TestResponse
    {
        $this->postJson('/api/auth/salir', [], self::H);
        Auth::forgetGuards();
        return $this->postJson('/api/auth/registro', ['nombre' => 'Ana Torres', 'empresa' => 'Notaría Lima', 'email' => $email, 'clave' => 'clave-segura-1',
            'acepto' => true], self::H);
    }

    private function subir(): int
    {
        $pdf = file_get_contents(base_path('tests/fixtures/contrato.pdf'));
        $r = $this->post('/api/documentos', [
            'original' => UploadedFile::fake()->createWithContent('contrato.pdf', $pdf),
            'preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', $pdf),
            'campos' => json_encode([['tipo' => 'texto', 'pagina' => 1, 'x' => 190, 'y' => 349, 'w' => 250, 'h' => 18, 'etiqueta' => 'Nombre arrendatario']]),
            'nombre' => 'Contrato.pdf',
        ], self::H)->assertCreated()->assertJson(['camposDetectados' => 1]);
        return $r->json('id');
    }

    private function preparar(int $id, int $firmantes = 2, string $orden = 'secuencial', string $tipoExtra = ''): void
    {
        $f = array_map(fn ($i) => ['clave' => "f{$i}", 'nombre' => 'Persona '.($i + 1), 'telefono' => '+51 900 000 00'.$i, 'email' => "p{$i}@ejemplo.com"], range(0, $firmantes - 1));
        $campos = [['firmante' => 'f0', 'tipo' => 'texto', 'pagina' => 1, 'x' => 190, 'y' => 349, 'w' => 250, 'h' => 18, 'etiqueta' => 'Nombre', 'obligatorio' => true, 'nombrePdf' => 'Nombre']];
        foreach ($f as $i => $x) {
            $campos[] = ['firmante' => $x['clave'], 'tipo' => 'firma', 'pagina' => 2, 'x' => 60 + 280 * ($i % 2), 'y' => 540 - 60 * intdiv($i, 2), 'w' => 180, 'h' => 50, 'etiqueta' => '', 'obligatorio' => true];
        }
        if ($tipoExtra) {
            $campos[] = ['firmante' => 'f0', 'tipo' => $tipoExtra, 'pagina' => 2, 'x' => 300, 'y' => 600, 'w' => 120, 'h' => 60, 'etiqueta' => '', 'obligatorio' => true];
        }
        $this->putJson("/api/documentos/{$id}", ['nombre' => 'Contrato', 'orden' => $orden, 'mensaje' => '', 'firmantes' => $f, 'campos' => $campos], self::H)->assertOk();
    }

    private function firmaDataUrl(): string
    {
        return 'data:image/png;base64,'.base64_encode(file_get_contents(base_path('tests/fixtures/firma.png')));
    }

    private function firmarComo(string $token): \Illuminate\Testing\TestResponse
    {
        $v = $this->getJson("/api/firmar/{$token}")->json();
        $valores = [];
        foreach ($v['campos'] as $c) {
            if ($c['mio']) {
                $valores[(string) $c['id']] = $c['tipo'] === 'firma' ? $this->firmaDataUrl() : 'Luis Gómez';
            }
        }
        return $this->postJson("/api/firmar/{$token}", ['acepto' => true, 'valores' => $valores], self::H);
    }

    public function test_flujo_completo_de_firma_en_orden(): void
    {
        $this->registrar();
        $this->getJson('/api/auth/yo')->assertOk()->assertJson(['nombre' => 'Ana Torres', 'cuenta' => 'Notaría Lima', 'saldo' => 5]);
        $id = $this->subir();
        // Medidas en puntos PDF (carta = 612 × 792) y el campo detectado sin recortar.
        $this->getJson("/api/documentos/{$id}")->assertJson(['paginas' => [['ancho' => 612, 'alto' => 792], ['ancho' => 612, 'alto' => 792]], 'campos' => [['x' => 190, 'y' => 349, 'w' => 250]]]);
        $this->preparar($id);
        $det = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->assertJson(['estado' => 'en_firma'])->json();
        [$t1, $t2] = array_column($det['firmantes'], 'token');

        // Firmante 2 no puede firmar antes que el 1
        $this->getJson("/api/firmar/{$t2}")->assertJson(['turno' => false, 'esperando' => 'Persona 1']);
        $this->firmarComo($t2)->assertStatus(409);

        // Firmante 1: falta un obligatorio → 400 con el campo marcado
        $this->postJson("/api/firmar/{$t1}", ['acepto' => true, 'valores' => []], self::H)->assertStatus(400)->assertJsonStructure(['campos']);
        $this->firmarComo($t1)->assertOk()->assertJson(['completo' => false]);
        $this->getJson("/api/firmar/{$t1}")->assertJson(['yo' => ['estado' => 'firmado'], 'siguiente' => ['nombre' => 'Persona 2']]);

        // La firma se subió a Cloudinary como imagen privada, con la firma correcta de la API
        Http::assertSent(function (PeticionHttp $r) {
            if (! str_contains($r->url(), '/image/upload')) {
                return false;
            }
            $p = collect($r->data())->mapWithKeys(fn ($x) => [$x['name'] => $x['contents']]);
            $esperada = sha1("folder={$p['folder']}&timestamp={$p['timestamp']}&type=private".'secreto456');
            return $p['type'] === 'private' && str_starts_with($p['folder'], 'autograflow/documentos/') && $p['signature'] === $esperada;
        });

        // Firmante 2 completa el documento → PDF final con certificado
        $this->firmarComo($t2)->assertOk()->assertJson(['completo' => true]);
        $final = $this->get("/api/documentos/{$id}/final")->assertOk()->assertHeader('Content-Type', 'application/pdf')->getContent();
        $this->assertSame(3, (new Fpdi)->setSourceFile(StreamReader::createByString($final)), 'contrato de 2 páginas + certificado');
        $this->getJson("/api/documentos/{$id}")->assertJson(['estado' => 'completado', 'sha256Final' => hash('sha256', $final)]);

        // Verificación pública
        $this->getJson('/api/verificar/'.hash('sha256', $final))->assertJson(['encontrado' => true, 'tipo' => 'firmado']);
        $this->getJson('/api/verificar/'.hash('sha256', $final.'x'))->assertJson(['encontrado' => false]);

        // El firmante también descarga el PDF final y ve la imagen de su firma (servida por la app, no por Cloudinary)
        $this->get("/api/firmar/{$t1}/final")->assertOk();
        $campoFirma = collect($this->getJson("/api/firmar/{$t1}")->json('campos'))->firstWhere('tipo', 'firma');
        $this->get("/api/firmar/{$t1}/campos/{$campoFirma['id']}/imagen")->assertOk()->assertHeader('Content-Type', 'image/png');
    }

    public function test_seguridad(): void
    {
        $this->registrar();
        $id = $this->subir();
        // Sin la cabecera X-AutograFlow no se puede cambiar nada (protección CSRF)
        $this->postJson("/api/documentos/{$id}/enviar", [], ['Accept' => 'application/json'])->assertStatus(403);
        // Otra cuenta no ve el documento
        $this->registrar('otro@ejemplo.com');
        $this->getJson("/api/documentos/{$id}")->assertStatus(404);
        // Sin sesión
        $this->postJson('/api/auth/salir', [], self::H);
        Auth::forgetGuards();
        $this->getJson('/api/documentos')->assertStatus(401);
        $this->getJson('/api/firmar/'.str_repeat('a', 32))->assertStatus(404);
    }

    public function test_saldo_cobro_por_envio_y_recarga_con_mercado_pago(): void
    {
        $this->registrar()->assertCreated();
        // Cuenta nueva: bono de bienvenida y ningún límite de plan (firmantes, sello o huella)
        $this->getJson('/api/auth/yo')->assertJson(['saldo' => 5]);
        $this->getJson('/api/cuenta')->assertJson(['saldo' => ['saldo' => 0, 'bonos' => 5, 'total' => 5, 'bonosDetalle' => [['origen' => 'bienvenida', 'restante' => 5]]],
            'movimientos' => [['tipo' => 'bono', 'monto' => 5]]]);
        // 7 firmantes con sello: S/ 0.50 + 2 firmantes adicionales × S/ 0.10
        $id = $this->subir();
        $this->preparar($id, 7, 'paralelo', 'sello');
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk();
        $this->getJson('/api/cuenta')->assertJson(['saldo' => ['total' => 4.3], 'movimientos' => [['tipo' => 'cobro', 'monto' => -0.7]]]);

        // Saldo insuficiente: 402 con lo que falta, y el documento no se envía
        DB::table('bonos')->update(['restante' => 0.2]);
        $sin = $this->subir();
        $this->preparar($sin, 1);
        $this->postJson("/api/documentos/{$sin}/enviar", [], self::H)->assertStatus(402)
            ->assertJsonPath('saldo.costo', 0.5)->assertJsonPath('saldo.falta', 0.3);
        $this->getJson("/api/documentos/{$sin}")->assertJson(['estado' => 'borrador']);

        // Recarga: monto dentro del rango y con 2 decimales como máximo
        $this->postJson('/api/recargas', ['monto' => 2], self::H)->assertStatus(400);
        $this->postJson('/api/recargas', ['monto' => 501], self::H)->assertStatus(400);
        $this->postJson('/api/recargas', ['monto' => '10.555'], self::H)->assertStatus(400);
        $compra = $this->postJson('/api/recargas', ['monto' => 10], self::H)->assertCreated()->json();
        $this->assertStringStartsWith('https://mp.test/pagar/', $compra['url']);
        $this->getJson('/api/cuenta')->assertJson(['pagos' => [['producto' => 'recarga', 'estado' => 'pendiente', 'monto' => 10]]]);
        $this->postJson("/api/pagos/{$compra['pagoId']}/verificar", [], self::H)->assertJson(['estado' => 'aprobado']);
        $this->getJson('/api/cuenta')->assertJson(['saldo' => ['saldo' => 10, 'bonos' => 0.2, 'total' => 10.2]]);
        // Primero se gasta el bono (S/ 0.20) y después el saldo recargado (S/ 0.30)
        $this->postJson("/api/documentos/{$sin}/enviar", [], self::H)->assertOk();
        $this->getJson('/api/cuenta')->assertJson(['saldo' => ['saldo' => 9.7, 'bonos' => 0, 'total' => 9.7]]);

        // Aviso del webhook firmado: repetirlo no acredita dos veces; firma falsa → 401
        $otra = $this->postJson('/api/recargas', ['monto' => 20], self::H)->json();
        $mpId = (string) collect($this->pagosMp)->firstWhere('external_reference', "af-{$otra['pagoId']}")['id'];
        $aviso = function (string $secreto) use ($mpId) {
            $ts = (string) time();
            $v1 = hash_hmac('sha256', "id:{$mpId};request-id:req-1;ts:{$ts};", $secreto);
            return $this->postJson("/api/pagos/webhook?data.id={$mpId}&type=payment", ['type' => 'payment', 'data' => ['id' => $mpId]], ['x-signature' => "ts={$ts},v1={$v1}", 'x-request-id' => 'req-1']);
        };
        $aviso('falso')->assertStatus(401);
        $aviso('secreto-webhook')->assertOk();
        $aviso('secreto-webhook')->assertOk();
        $this->assertEquals(29.7, (float) DB::table('cuentas')->value('saldo'));
        $this->assertSame(1, DB::table('movimientos')->where('clave', "pago:{$otra['pagoId']}")->count());

        // Pago por un monto menor al de la recarga: no se acredita
        $trampa = $this->postJson('/api/recargas', ['monto' => 50], self::H)->json();
        $clave = collect($this->pagosMp)->search(fn ($p) => $p['external_reference'] === "af-{$trampa['pagoId']}");
        $this->pagosMp[$clave]['transaction_amount'] = 1;
        $this->postJson("/api/pagos/{$trampa['pagoId']}/verificar", [], self::H)->assertJson(['estado' => 'pendiente']);
        $this->assertEquals(29.7, (float) DB::table('cuentas')->value('saldo'));

        // Reembolso de una recarga: se descuenta del saldo, una sola vez
        $this->pagosMp[(int) $mpId]['status'] = 'refunded';
        $aviso('secreto-webhook')->assertOk();
        $aviso('secreto-webhook')->assertOk();
        $this->assertEquals(9.7, (float) DB::table('cuentas')->value('saldo'));
        $this->getJson('/api/cuenta')->assertJson(['movimientos' => [['tipo' => 'retiro', 'monto' => -20]], 'pagos' => [[], ['estado' => 'cancelado']]]);
    }

    public function test_suscripciones_antiguas_se_cierran_y_un_cobro_tardio_va_al_saldo(): void
    {
        $this->registrar()->assertCreated();
        $u = DB::table('users')->first();
        $nueva = fn (string $mpId, string $estado) => DB::table('suscripciones')->insertGetId(['cuenta_id' => $u->cuenta_id, 'user_id' => $u->id,
            'producto' => 'basico', 'monto' => 4.9, 'moneda' => 'PEN', 'estado' => $estado, 'identidad' => 'ana@ejemplo.com',
            'mp_preapproval_id' => $mpId, 'created_at' => now(), 'updated_at' => now()]);
        $this->suscMp['pre-1'] = ['id' => 'pre-1', 'status' => 'authorized', 'payer_id' => 777];
        $this->suscMp['pre-2'] = ['id' => 'pre-2', 'status' => 'pending', 'payer_id' => 777];
        $activa = $nueva('pre-1', 'activa');
        $pendiente = $nueva('pre-2', 'pendiente');
        // Ya no se venden planes ni suscripciones
        $this->postJson('/api/pagos', ['producto' => 'basico'], self::H)->assertNotFound();
        $this->getJson('/api/planes')->assertNotFound();

        // Un cobro mensual que llega después del cambio se acredita como saldo (una sola vez) y la suscripción se cancela
        $cobro = $this->cobrar('pre-1');
        $this->avisoMp('subscription_authorized_payment', $cobro)->assertOk();
        $this->avisoMp('subscription_authorized_payment', $cobro)->assertOk();
        $this->assertEquals(4.9, (float) DB::table('cuentas')->value('saldo'));
        $this->assertSame(1, DB::table('pagos')->where('medio', 'suscripcion')->where('estado', 'aprobado')->count());
        $this->assertSame('cancelled', $this->suscMp['pre-1']['status']);
        $this->assertSame('cancelada', DB::table('suscripciones')->where('id', $activa)->value('estado'));

        // La administración cierra en Mercado Pago las que siguen abiertas
        $admin = [...self::H, 'x-admin-password' => 'clave-admin'];
        config(['autograflow.admin_password' => 'clave-admin']);
        $this->getJson('/api/admin/cuentas', $admin)->assertJson(['suscripcionesAbiertas' => 1]);
        $this->postJson('/api/admin/suscripciones/cerrar', [], $admin)->assertJson(['cerradas' => 1, 'quedan' => 0]);
        $this->assertSame('cancelled', $this->suscMp['pre-2']['status']);
        $this->assertSame('cancelada', DB::table('suscripciones')->where('id', $pendiente)->value('estado'));

        // Si alguien autoriza una suscripción vieja (por ejemplo, desde un enlace guardado), se cancela al instante
        DB::table('suscripciones')->where('id', $pendiente)->update(['estado' => 'pendiente']);
        $this->suscMp['pre-2']['status'] = 'authorized';
        $this->avisoMp('subscription_preapproval', 'pre-2')->assertOk();
        $this->assertSame('cancelled', $this->suscMp['pre-2']['status']);
        $this->assertSame('cancelada', DB::table('suscripciones')->where('id', $pendiente)->value('estado'));
    }

    public function test_administracion_recarga_manual_ajuste_y_equipos_retirados(): void
    {
        $this->registrar()->assertCreated();
        $cuenta = DB::table('users')->value('cuenta_id');
        config(['autograflow.admin_password' => 'clave-admin']);
        $admin = [...self::H, 'x-admin-password' => 'clave-admin'];
        $this->postJson("/api/admin/cuentas/{$cuenta}/recarga", ['monto' => 15], self::H)->assertUnauthorized();
        $this->postJson("/api/admin/cuentas/{$cuenta}/recarga", ['monto' => 15], $admin)->assertOk();
        $this->postJson("/api/admin/cuentas/{$cuenta}/ajuste", ['monto' => 2.5, 'motivo' => 'Compensación por una falla'], $admin)->assertOk();
        $this->postJson("/api/admin/cuentas/{$cuenta}/ajuste", ['monto' => -1, 'motivo' => 'Corrección'], $admin)->assertOk();
        $this->postJson("/api/admin/cuentas/{$cuenta}/ajuste", ['monto' => 0, 'motivo' => 'Nada'], $admin)->assertStatus(400);
        $this->getJson('/api/admin/cuentas', $admin)->assertJson(['cuentas' => [['id' => $cuenta, 'saldo' => 16.5, 'bonos' => 5, 'pagado' => 15]]]);
        // La recarga manual queda como pago aprobado (con comprobante) y cada cambio en el libro de movimientos
        $this->getJson('/api/cuenta')->assertJson(['pagos' => [['producto' => 'recarga', 'estado' => 'aprobado', 'monto' => 15]],
            'movimientos' => [['tipo' => 'ajuste', 'monto' => -1], ['tipo' => 'ajuste', 'monto' => 2.5], ['tipo' => 'recarga', 'monto' => 15], ['tipo' => 'bono', 'monto' => 5]]]);

        // Los equipos del plan Empresarial ya no existen: sus rutas no están y el código de organización se ignora al registrarse
        $this->getJson('/api/cuenta/equipo')->assertNotFound();
        $this->postJson('/api/auth/salir', [], self::H);
        Auth::forgetGuards();
        $this->postJson('/api/auth/registro', ['nombre' => 'Luis Gómez', 'empresa' => '', 'email' => 'luis@ejemplo.com', 'clave' => 'clave-segura-1',
            'acepto' => true, 'codigoEquipo' => 'AF-ORG-ABCDE'], self::H)->assertCreated();
        $this->assertNotEquals($cuenta, DB::table('users')->where('email', 'luis@ejemplo.com')->value('cuenta_id'));
    }

    public function test_entrar_sin_cuenta_ya_no_existe_y_un_invitado_antiguo_crea_su_cuenta(): void
    {
        $this->postJson('/api/auth/invitado', ['acepto' => true], self::H)->assertNotFound();
        // Sesión de invitado de antes del cambio: no puede usar saldo ni recargar, pero conserva sus documentos al crear la cuenta
        $cuenta = DB::table('cuentas')->insertGetId(['nombre' => 'Invitado', 'invitado' => true, 'created_at' => now(), 'updated_at' => now()]);
        $invitado = \App\Models\User::create(['cuenta_id' => $cuenta, 'name' => 'Invitado (sin cuenta)', 'email' => 'invitado-1@sin-cuenta.autograflow', 'password' => 'clave-'.uniqid()]);
        $this->actingAs($invitado);
        $this->getJson('/api/auth/yo')->assertJson(['invitado' => true, 'email' => '', 'saldo' => 0]);
        $id = $this->subir();
        $this->preparar($id, 1);
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertForbidden();
        $this->postJson('/api/recargas', ['monto' => 10], self::H)->assertForbidden();
        $this->postJson('/api/auth/registro', ['nombre' => 'Ana Torres', 'empresa' => '', 'email' => 'ana@ejemplo.com', 'clave' => 'clave-segura-1', 'acepto' => true], self::H)
            ->assertCreated()->assertCookieExpired('af_invitado');
        $this->getJson('/api/auth/yo')->assertJson(['id' => $invitado->id, 'invitado' => false, 'email' => 'ana@ejemplo.com', 'saldo' => 5]);
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk();
    }

    public function test_copia_del_firmante_con_plazo(): void
    {
        $this->registrar()->assertCreated();
        $id = $this->subir();
        $this->preparar($id, 2);
        $det = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json();
        [$t1, $t2] = array_column($det['firmantes'], 'token');
        // Antes de firmar no hay copia
        $this->get("/api/firmar/{$t1}/copia")->assertStatus(409);
        $this->getJson("/api/firmar/{$t1}")->assertJsonPath('yo.copiaHasta', null);
        // Sin aceptar los Términos para firmantes y la Política de Privacidad no se puede firmar
        $this->postJson("/api/firmar/{$t1}", ['valores' => []], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['acepto']]);
        $this->firmarComo($t1)->assertOk();
        // La aceptación queda en el historial del documento (y en el certificado), con la versión aceptada
        $this->assertTrue(collect($this->getJson("/api/documentos/{$id}")->json('eventos'))->contains(fn ($e) => str_contains($e['detalle'], 'Aceptó los Términos para firmantes')));
        // Firmó el primero (falta el segundo): copia parcial en PDF, con fecha límite
        $this->assertNotNull($this->getJson("/api/firmar/{$t1}")->json('yo.copiaHasta'));
        $copia = $this->get("/api/firmar/{$t1}/copia?descargar=1")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF', $copia->getContent());
        $this->assertStringContainsString('attachment', (string) $copia->headers->get('Content-Disposition'));
        // El documento sigue en firma: la copia no lo completa
        $this->getJson("/api/documentos/{$id}")->assertJsonPath('estado', 'en_firma');
        // Pasado el plazo ya no se puede descargar: hay que pedirla a quien la envió
        $this->travel(config('autograflow.copia_dias') + 1)->days();
        $this->getJson("/api/firmar/{$t1}/copia")->assertStatus(410)->assertJsonPath('error', fn ($e) => str_contains($e, 'Pídele una copia'));
        $this->getJson("/api/firmar/{$t2}/copia")->assertStatus(409);
    }

    public function test_contactos_del_directorio(): void
    {
        $this->registrar()->assertCreated();
        // Validaciones: nombre y, al menos, WhatsApp o correo válidos
        $this->postJson('/api/contactos', ['nombre' => 'Luis Rojas'], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['telefono']]);
        $this->postJson('/api/contactos', ['nombre' => 'Luis Rojas', 'email' => 'no-es-correo'], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['email']]);
        $id = $this->postJson('/api/contactos', ['nombre' => 'Luis Rojas', 'telefono' => '+51 987 654 321'], self::H)->assertCreated()->json('id');
        // El mismo nombre no se repite: se actualizan sus datos
        $this->postJson('/api/contactos', ['nombre' => 'luis rojas', 'email' => 'luis@ejemplo.com'], self::H)->assertCreated()->assertJsonPath('id', $id);
        $this->putJson("/api/contactos/{$id}", ['nombre' => 'Luis Rojas', 'telefono' => '+51 987 654 321', 'email' => 'luis@ejemplo.com'], self::H)->assertOk();
        // Los datos guardados mandan sobre los de los documentos enviados
        $this->postJson('/api/contactos', ['nombre' => 'Persona 1', 'telefono' => '+51 911 111 111'], self::H)->assertCreated();
        $this->preparar($this->subir());
        $lista = collect($this->getJson('/api/contactos', self::H)->assertOk()->json())->keyBy('nombre');
        $this->assertSame('+51 987 654 321', $lista['Luis Rojas']['telefono']);
        $this->assertSame('luis@ejemplo.com', $lista['Luis Rojas']['email']);
        $this->assertSame('+51 911 111 111', $lista['Persona 1']['telefono']);
        $this->assertNull($lista['Persona 2']['id']);
        // Otra cuenta no puede tocarlos
        $this->registrar('otra@ejemplo.com')->assertCreated();
        $this->deleteJson("/api/contactos/{$id}", [], self::H)->assertNotFound();
        $this->assertSame([], $this->getJson('/api/contactos', self::H)->json());
    }

    public function test_idioma_de_la_pagina_del_firmante(): void
    {
        $this->registrar()->assertCreated();
        $pdf = file_get_contents(base_path('tests/fixtures/contrato.pdf'));
        $id = $this->post('/api/documentos', [
            'original' => UploadedFile::fake()->createWithContent('contract.pdf', $pdf),
            'preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', $pdf),
            'campos' => '[]', 'nombre' => 'Contract.pdf', 'idioma' => 'en',
        ], self::H)->assertCreated()->json('id');
        $this->getJson("/api/documentos/{$id}", self::H)->assertJsonPath('idioma', 'en');
        // Un valor no permitido al subir queda en español
        $otro = $this->post('/api/documentos', [
            'original' => UploadedFile::fake()->createWithContent('c.pdf', $pdf), 'preparado' => UploadedFile::fake()->createWithContent('p.pdf', $pdf),
            'campos' => '[]', 'nombre' => 'C.pdf', 'idioma' => 'xx',
        ], self::H)->assertCreated()->json('id');
        $this->getJson("/api/documentos/{$otro}", self::H)->assertJsonPath('idioma', 'es');
        // Quien prepara lo puede cambiar; el firmante lo recibe en su vista
        $this->preparar($id, 1);
        $det = $this->getJson("/api/documentos/{$id}", self::H)->json();
        $this->putJson("/api/documentos/{$id}", [...array_intersect_key($det, array_flip(['nombre', 'orden', 'mensaje'])), 'idioma' => 'xx', 'firmantes' => [], 'campos' => []], self::H)->assertStatus(400);
        $this->assertSame('en', $this->getJson("/api/documentos/{$id}", self::H)->json('idioma'));
        $token = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes.0.token');
        $this->getJson("/api/firmar/{$token}", self::H)->assertOk()->assertJsonPath('documento.idioma', 'en');
    }

    public function test_plantilla_enviar_a_varios_historial_y_zip(): void
    {
        $this->registrar()->assertCreated();
        $id = $this->subir();
        $this->preparar($id, 2, 'paralelo');
        // Solo desde una plantilla
        $this->postJson("/api/documentos/{$id}/enviar-a-varios", ['firmante' => 1, 'destinatarios' => [['nombre' => 'Eva', 'email' => 'eva@ejemplo.com']]], self::H)->assertStatus(409);
        $this->postJson("/api/documentos/{$id}/plantilla", ['es' => true], self::H)->assertOk();
        // Validación de los destinatarios
        $this->postJson("/api/documentos/{$id}/enviar-a-varios", ['firmante' => 1, 'destinatarios' => [['nombre' => 'Eva']]], self::H)
            ->assertStatus(400)->assertJsonStructure(['campos' => ['destinatarios.0.telefono']]);

        // El saldo alcanza para 2 envíos a varios (S/ 0.30 cada uno) → el tercero no se envía y se avisa
        DB::table('bonos')->update(['restante' => 0.6]);
        $r = $this->postJson("/api/documentos/{$id}/enviar-a-varios", ['firmante' => 1, 'destinatarios' => [
            ['nombre' => 'Eva Díaz', 'telefono' => '', 'email' => 'eva@ejemplo.com'],
            ['nombre' => 'Raúl Soto', 'telefono' => '+51 911 222 333', 'email' => ''],
            ['nombre' => 'Lía Paz', 'telefono' => '+51 911 222 444', 'email' => ''],
        ]], self::H)->assertOk()->json();
        $this->assertNotNull($r[0]['token']);
        $this->assertNotNull($r[1]['token']);
        $this->assertNull($r[2]['token']);
        $this->assertStringContainsString('Saldo insuficiente', $r[2]['error']);
        $this->assertTrue($r[2]['sinSaldo']); // la página ofrece recargar
        $this->assertFalse($r[0]['sinSaldo']);
        $this->assertSame(2, DB::table('documentos')->where('plantilla_id', $id)->count()); // el que falló no deja borrador

        // Cada documento lleva al destinatario en el lugar del Firmante 1; el Firmante 2 conserva los datos de la plantilla
        $doc = $this->getJson("/api/documentos/{$r[0]['documentoId']}", self::H)->assertOk()->json();
        $this->assertSame('en_firma', $doc['estado']);
        $this->assertSame('Eva Díaz', $doc['firmantes'][0]['nombre']);
        $this->assertSame('eva@ejemplo.com', $doc['firmantes'][0]['email']);
        $this->assertSame('p1@ejemplo.com', $doc['firmantes'][1]['email']);
        $this->assertStringContainsString('Eva Díaz', $doc['nombre']);

        // Historial y ZIP
        $this->getJson("/api/documentos/{$id}/envios", self::H)->assertOk()->assertJsonCount(2);
        $this->get("/api/documentos/{$id}/firmados.zip", self::H)->assertNotFound();
        $this->firmarComo($r[0]['token'])->assertOk();
        $this->firmarComo($doc['firmantes'][1]['token'])->assertOk();
        $envios = collect($this->getJson("/api/documentos/{$id}/envios", self::H)->json())->keyBy('id');
        $this->assertSame('completado', $envios[$r[0]['documentoId']]['estado']);
        $this->assertSame('firmado', $envios[$r[0]['documentoId']]['firmantes'][0]['estado']);
        $zip = $this->get("/api/documentos/{$id}/firmados.zip", self::H)->assertOk()->assertHeader('Content-Type', 'application/zip')->getContent();
        $tmp = tempnam(sys_get_temp_dir(), 'zt');
        file_put_contents($tmp, $zip);
        $z = new \ZipArchive;
        $this->assertTrue($z->open($tmp) === true);
        $this->assertSame(1, $z->numFiles);
        $this->assertStringStartsWith('%PDF', $z->getFromIndex(0));
        $z->close();
        unlink($tmp);

        // Contactos con categoría
        $this->postJson('/api/contactos', ['nombre' => 'Ana Ríos', 'email' => 'ana.r@ejemplo.com', 'categoria' => '  Docentes '], self::H)->assertCreated()->assertJsonPath('categoria', 'Docentes');
        $this->assertSame('Docentes', collect($this->getJson('/api/contactos', self::H)->json())->firstWhere('nombre', 'Ana Ríos')['categoria']);
    }

    public function test_eliminar_documento_terminado(): void
    {
        $this->registrar()->assertCreated();
        $id = $this->subir();
        $this->preparar($id, 1);
        $t = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes.0.token');
        // En firma: el primer «eliminar» lo anula; el segundo lo borra del todo
        $this->deleteJson("/api/documentos/{$id}", [], self::H)->assertJson(['resultado' => 'anulado']);
        $this->deleteJson("/api/documentos/{$id}", [], self::H)->assertJson(['resultado' => 'eliminado']);
        $this->getJson("/api/documentos/{$id}")->assertNotFound();
        $this->getJson("/api/firmar/{$t}")->assertNotFound();
        $this->assertFalse(Storage::disk('local')->exists("documentos/{$id}/original.pdf"));
        // El envío ya cobrado no se devuelve al eliminar el documento
        $this->assertSame(1, DB::table('movimientos')->where('clave', "envio:{$id}")->count());
        $this->assertEquals(4.5, (float) DB::table('bonos')->value('restante'));
    }

    public function test_texto_del_firmante_y_campos_bloqueados(): void
    {
        $this->registrar()->assertCreated();
        $id = $this->subir();
        $f = [['clave' => 'f0', 'nombre' => 'Ana', 'modoTexto' => 'libre'], ['clave' => 'f1', 'nombre' => 'Luis', 'modoTexto' => 'solo']];
        $firmas = array_map(fn ($i) => ['firmante' => "f{$i}", 'tipo' => 'firma', 'pagina' => 2, 'x' => 60 + 280 * $i, 'y' => 540, 'w' => 180, 'h' => 50, 'etiqueta' => '', 'obligatorio' => true], [0, 1]);
        $pdf = ['tipo' => 'texto', 'pagina' => 1, 'x' => 190, 'y' => 349, 'w' => 250, 'h' => 18, 'etiqueta' => 'Nombre', 'obligatorio' => true, 'nombrePdf' => 'Nombre'];
        $guardar = fn (array $campos) => $this->putJson("/api/documentos/{$id}", ['nombre' => 'Contrato', 'orden' => 'secuencial', 'mensaje' => '', 'firmantes' => $f, 'campos' => $campos], self::H);

        // Quien «solo firma» no puede tener campos de texto
        $guardar([...$firmas, [...$pdf, 'firmante' => 'f1']])->assertStatus(400);
        // Un campo bloqueado queda vacío y sin firmante, aunque se mande con valor o asignado
        $guardar([...$firmas, [...$pdf, 'firmante' => 'f0', 'bloqueado' => true, 'valor' => 'X']])->assertOk();
        $det = $this->getJson("/api/documentos/{$id}")->assertJsonPath('firmantes.0.modoTexto', 'libre')->assertJsonPath('firmantes.1.modoTexto', 'solo')->json();
        $bloqueado = collect($det['campos'])->firstWhere('nombrePdf', 'Nombre');
        $this->assertEquals(['bloqueado' => true, 'firmante' => 'preparador', 'valor' => null], array_intersect_key($bloqueado, array_flip(['bloqueado', 'firmante', 'valor'])));

        // Sin planes, el texto libre y los cuadros nuevos están disponibles para todos (solo se cobra el envío)
        $t0 =collect($this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes'))->firstWhere('orden', 1)['token'];

        // El firmante con texto libre agrega su texto al firmar; queda como campo suyo, ya lleno
        $v = $this->getJson("/api/firmar/{$t0}")->assertJsonPath('yo.modoTexto', 'libre')->json();
        $valores = collect($v['campos'])->where('mio', true)->mapWithKeys(fn ($c) => [(string) $c['id'] => $this->firmaDataUrl()])->all();
        $this->postJson("/api/firmar/{$t0}", ['acepto' => true, 'valores' => $valores, 'libres' => [['pagina' => 1, 'x' => 50, 'y' => 60, 'w' => 120, 'h' => 16, 'texto' => 'Recibí conforme']]], self::H)->assertOk();
        $libre = collect($this->getJson("/api/documentos/{$id}")->json('campos'))->firstWhere('libre', true);
        $this->assertSame('Recibí conforme', $libre['valor']);
        $this->assertSame('texto', $libre['tipo']);
    }

    public function test_el_enlace_permite_completar_campos_asignados_en_ambos_modos_de_texto(): void
    {
        $this->registrar();
        foreach (['asignados', 'libre'] as $modo) {
            $id = $this->subir();
            $base = ['pagina' => 1, 'x' => 50, 'y' => 60, 'w' => 120, 'h' => 18, 'obligatorio' => true];
            $campos = [];
            foreach (['texto', 'fecha', 'casilla'] as $i => $tipo) {
                $campos[] = ['firmante' => 'f0', 'tipo' => $tipo, 'nombrePdf' => $tipo, 'etiqueta' => $tipo, 'y' => 60 + 30 * $i] + $base;
            }
            $campos[] = ['firmante' => 'f0', 'tipo' => 'firma', 'etiqueta' => 'Firma'] + $base;
            $campos[] = ['firmante' => 'preparador', 'tipo' => 'texto', 'nombrePdf' => 'Preparado', 'valor' => 'Dato del remitente'] + $base;
            $campos[] = ['firmante' => 'f0', 'tipo' => 'texto', 'nombrePdf' => 'Bloqueado', 'bloqueado' => true] + $base;
            $this->putJson("/api/documentos/{$id}", [
                'nombre' => 'Formulario', 'orden' => 'secuencial', 'mensaje' => '',
                'firmantes' => [['clave' => 'f0', 'nombre' => 'Luis', 'modoTexto' => $modo]], 'campos' => $campos,
            ], self::H)->assertOk();
            $token = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes.0.token');
            $vista = $this->getJson("/api/firmar/{$token}")->assertOk()->assertJsonPath('yo.modoTexto', $modo)->json();
            $mios = collect($vista['campos'])->where('mio', true);
            $this->assertCount(4, $mios);
            $this->assertNotContains('Bloqueado', array_column($vista['campos'], 'nombrePdf'));
            $this->assertFalse(collect($vista['campos'])->firstWhere('nombrePdf', 'Preparado')['mio']);
            $valores = ['texto' => 'Luis Gómez', 'fecha' => '2026-10-23', 'casilla' => true, 'firma' => $this->firmaDataUrl()];
            $this->postJson("/api/firmar/{$token}", [
                'acepto' => true, 'valores' => $mios->mapWithKeys(fn ($c) => [(string) $c['id'] => $valores[$c['tipo']]])->all(),
            ], self::H)->assertOk()->assertJsonPath('completo', true);
            $guardados = collect($this->getJson("/api/documentos/{$id}")->json('campos'))->keyBy('nombrePdf');
            $this->assertSame('Luis Gómez', $guardados['texto']['valor']);
            $this->assertSame('2026-10-23', $guardados['fecha']['valor']);
            $this->assertTrue($guardados['casilla']['valor']);
            $this->assertSame('Dato del remitente', $guardados['Preparado']['valor']);
            $this->assertNull($guardados['Bloqueado']['valor']);
        }
    }

    public function test_logo_plantillas_y_pdf_sin_marca_de_agua(): void
    {
        $this->registrar();
        $logo = file_get_contents(base_path('tests/fixtures/logo.png'));
        $this->call('PUT', '/api/cuenta/logo', [], [], [], ['HTTP_X_AUTOGRAFLOW' => '1', 'CONTENT_TYPE' => 'image/png', 'HTTP_ACCEPT' => 'application/json'], $logo)->assertOk();

        // Plantilla: no se envía; «usar» crea una copia sin contactos
        $id = $this->subir();
        $this->preparar($id, 2);
        $this->postJson("/api/documentos/{$id}/plantilla", ['es' => true], self::H)->assertOk();
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertStatus(409);
        $copia = $this->postJson("/api/documentos/{$id}/duplicar", [], self::H)->assertCreated()->json('id');
        $c = $this->getJson("/api/documentos/{$copia}")->json();
        $this->assertFalse($c['esPlantilla']);
        $this->assertCount(3, $c['campos']);
        $this->assertSame(['', ''], array_column($c['firmantes'], 'email'));

        // Sin planes ya no hay marca «plan gratuito» en el PDF final
        $d = $this->subir();
        $this->preparar($d, 1);
        $t = $this->postJson("/api/documentos/{$d}/enviar", [], self::H)->json('firmantes.0.token');
        $this->firmarComo($t)->assertJson(['completo' => true]);
        $final = $this->get("/api/documentos/{$d}/final")->getContent();
        $this->assertStringNotContainsString('plan gratuito', $this->texto($final));
    }

    public function test_ex_trae_envia_texto_a_los_otros_dispositivos_de_la_cuenta(): void
    {
        $this->getJson('/api/flow/ex-trae/textos', self::H)->assertStatus(401);
        $this->registrar();
        $this->postJson('/api/flow/ex-trae/textos', ['texto' => ''], self::H)->assertStatus(400);
        $id = $this->postJson('/api/flow/ex-trae/textos', ['texto' => "Línea 1\nLínea 2", 'datos' => ['ruc' => '20123456789'], 'origen' => 'Celular'], self::H)
            ->assertCreated()->json('id');
        // Leer el texto es gratis; enviarlo a otro dispositivo cobra S/ 0.05
        $this->getJson('/api/cuenta')->assertJson(['saldo' => ['total' => 4.95], 'movimientos' => [['tipo' => 'cobro', 'monto' => -0.05]]]);
        $this->getJson('/api/flow/ex-trae/textos', self::H)->assertOk()
            ->assertJsonPath('0.texto', "Línea 1\nLínea 2")->assertJsonPath('0.datos.ruc', '20123456789')->assertJsonPath('0.origen', 'Celular');
        // Solo los más nuevos que el último que ya tiene el dispositivo
        $this->getJson("/api/flow/ex-trae/textos?despues={$id}", self::H)->assertOk()->assertJsonCount(0);
        // Se guardan los últimos 50
        for ($i = 0; $i < 52; $i++) {
            DB::table('ex_trae_textos')->insert(['user_id' => DB::table('users')->where('email', 'ana@ejemplo.com')->value('id'), 'texto' => "t{$i}", 'created_at' => now()]);
        }
        $this->postJson('/api/flow/ex-trae/textos', ['texto' => 'último'], self::H)->assertCreated();
        $this->assertSame(50, DB::table('ex_trae_textos')->count());
        // Sin saldo no se envía (y no queda guardado)
        DB::table('bonos')->update(['restante' => 0]);
        $this->postJson('/api/flow/ex-trae/textos', ['texto' => 'sin saldo'], self::H)->assertStatus(402);
        $this->assertSame(0, DB::table('ex_trae_textos')->where('texto', 'sin saldo')->count());

        // Otra cuenta no ve, ni borra, los textos de la primera
        $otroId = DB::table('ex_trae_textos')->max('id');
        $this->registrar('luis@ejemplo.com');
        $this->getJson('/api/flow/ex-trae/textos', self::H)->assertOk()->assertJsonCount(0);
        $this->deleteJson("/api/flow/ex-trae/textos/{$otroId}", [], self::H)->assertOk();
        $this->deleteJson('/api/flow/ex-trae/textos', [], self::H)->assertOk();
        $this->assertSame(50, DB::table('ex_trae_textos')->count());
    }

    public function test_quitar_varias_paginas_a_la_vez(): void
    {
        $this->registrar();
        $id = $this->subir();
        $this->preparar($id, 1); // texto en la página 1, firma en la 2

        $this->postJson("/api/documentos/{$id}/paginas/eliminar", ['paginas' => []], self::H)->assertStatus(400);
        $this->postJson("/api/documentos/{$id}/paginas/eliminar", ['paginas' => [2, 5]], self::H)->assertStatus(404);
        $this->postJson("/api/documentos/{$id}/paginas/eliminar", ['paginas' => [1, 2]], self::H)->assertStatus(400); // debe quedar al menos una

        // Repetidas y desordenadas cuentan una vez; la firma de la página 2 pasa a la 1
        $det = $this->postJson("/api/documentos/{$id}/paginas/eliminar", ['paginas' => [1, 1]], self::H)->assertOk()->json();
        $this->assertCount(1, $det['paginas']);
        $this->assertSame([['firma', 1]], array_map(fn ($c) => [$c['tipo'], $c['pagina']], $det['campos']));
        $this->assertSame(1, (new Fpdi)->setSourceFile(StreamReader::createByString($this->get("/api/documentos/{$id}/archivo")->getContent())));
    }

    public function test_anadir_otro_pdf_pone_sus_paginas_al_final_en_un_solo_pdf(): void
    {
        $this->registrar();
        $id = $this->subir();
        $this->preparar($id, 1); // texto en la página 1, firma en la 2
        $pdf = file_get_contents(base_path('tests/fixtures/contrato.pdf'));
        $anexo = $pdf."\n%anexo\n"; // otro archivo (otra huella), el mismo contrato de 2 páginas
        $archivo = fn () => $this->get("/api/documentos/{$id}/archivo")->getContent();
        $anexar = fn (array $datos = []) => $this->post("/api/documentos/{$id}/paginas/anexar", $datos + [
            'original' => UploadedFile::fake()->createWithContent('Anexo 1.pdf', $anexo),
            'preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', $pdf),
            'nombre' => 'Anexo 1.pdf',
        ], self::H);

        $this->post("/api/documentos/{$id}/paginas/anexar", ['nombre' => 'x.pdf'], self::H)->assertStatus(400);
        $anexar(['preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', 'hola')])->assertStatus(400)->assertJsonPath('error', 'El archivo no es un PDF');

        // Sus campos detectados van a sus nuevas páginas: el cálculo queda como texto (sus scripts no se guardan) y, si su
        // nombre ya lo usa el formulario del primer PDF, se cambia. Las firmas y las páginas que no existen se ignoran.
        DB::table('documentos')->where('id', $id)->update(['formulario' => json_encode(['objects' => ['Total' => []]])]);
        $det = $anexar(['campos' => json_encode([
            ['tipo' => 'texto', 'pagina' => 1, 'x' => 190, 'y' => 349, 'w' => 250, 'h' => 18, 'etiqueta' => 'Nombre del aval', 'nombrePdf' => 'Nombre'],
            ['tipo' => 'calculo', 'pagina' => 2, 'x' => 700, 'y' => 100, 'w' => 80, 'h' => 18, 'etiqueta' => 'Total', 'nombrePdf' => 'Total'],
            ['tipo' => 'firma', 'pagina' => 1, 'x' => 10, 'y' => 10, 'w' => 100, 'h' => 40],
            ['tipo' => 'texto', 'pagina' => 3, 'x' => 10, 'y' => 10, 'w' => 100, 'h' => 20],
        ])])->assertOk()->json();
        $this->assertSame([['ancho' => 612, 'alto' => 792]], array_values(array_unique($det['paginas'], SORT_REGULAR)));
        $this->assertCount(4, $det['paginas']);
        $this->assertSame([['f'.$det['firmantes'][0]['id'], 'texto', 1, 'Nombre'], ['f'.$det['firmantes'][0]['id'], 'firma', 2, ''], ['preparador', 'texto', 3, 'Nombre'], ['preparador', 'texto', 4, 'Total (añadido)']],
            array_map(fn ($c) => [$c['firmante'], $c['tipo'], $c['pagina'], $c['nombrePdf']], $det['campos']));
        $this->assertEquals(532, $det['campos'][3]['x'], 'recortado a la página (612 - 80)');
        $this->assertSame(4, (new Fpdi)->setSourceFile(StreamReader::createByString($archivo())));
        // La huella del original no cambia; la del añadido queda en el historial (que va en el certificado).
        $this->assertSame(hash('sha256', $pdf), $det['sha256Original']);
        $this->assertSame('Se añadió el PDF «Anexo 1.pdf» al final (las páginas 3-4) antes de enviarlo. Huella SHA-256 del PDF añadido: '.hash('sha256', $anexo), end($det['eventos'])['detalle']);

        // Límites: páginas, peso del PDF unido y campos. Si no se puede, el documento queda como estaba.
        config(['autograflow.limites.paginas' => 5]);
        $anexar()->assertStatus(400)->assertJsonPath('error', 'Con ese PDF el documento tendría 6 páginas y el máximo es 5.');
        config(['autograflow.limites.paginas' => 200, 'autograflow.limites.pdf_bytes' => strlen($anexo)]);
        $anexar()->assertStatus(400)->assertJsonPath('error', fn ($e) => str_contains($e, 'el documento pesaría'));
        $this->assertSame(4, (new Fpdi)->setSourceFile(StreamReader::createByString($archivo())));
        config(['autograflow.limites.pdf_bytes' => 20 * 1024 * 1024, 'autograflow.limites.campos' => 5]);
        $det = $anexar(['campos' => json_encode([
            ['tipo' => 'casilla', 'pagina' => 1, 'x' => 50, 'y' => 50, 'w' => 12, 'h' => 12, 'etiqueta' => 'Acepto'],
            ['tipo' => 'fecha', 'pagina' => 2, 'x' => 50, 'y' => 80, 'w' => 90, 'h' => 18, 'etiqueta' => 'Fecha'],
        ]), 'nombre' => ''])->assertOk()->json();
        $this->assertCount(6, $det['paginas']);
        $this->assertSame([['casilla', 5]], array_map(fn ($c) => [$c['tipo'], $c['pagina']], array_slice($det['campos'], 4)));
        $this->assertStringStartsWith('Se añadió otro PDF al final (las páginas 5-6)', end($det['eventos'])['detalle']);

        // Enviado, ya no se cambia; y otra cuenta no puede.
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk();
        $anexar()->assertStatus(409);
        $this->assertCount(6, $this->getJson("/api/documentos/{$id}")->json('paginas'));
        $this->registrar('luis@ejemplo.com');
        $anexar()->assertStatus(404);
    }

    public function test_quitar_pagina_firma_con_dni_y_certificado_de_evidencias(): void
    {
        $this->registrar();

        // Quitar una página del borrador: se borran sus campos y los de la página siguiente suben una
        $id = $this->subir();
        $this->preparar($id, 1); // texto en la página 1, firma en la 2
        $det = $this->deleteJson("/api/documentos/{$id}/paginas/1", [], self::H)->assertOk()->json();
        $this->assertCount(1, $det['paginas']);
        $this->assertSame([['firma', 1]], array_map(fn ($c) => [$c['tipo'], $c['pagina']], $det['campos']));
        $this->assertSame(1, (new Fpdi)->setSourceFile(StreamReader::createByString($this->get("/api/documentos/{$id}/archivo")->getContent())));
        $this->deleteJson("/api/documentos/{$id}/paginas/1", [], self::H)->assertStatus(400); // debe quedar al menos una

        // Firmante con DNI: necesita un espacio para la firma y otro para la huella
        $guardar = fn (array $campos) => $this->putJson("/api/documentos/{$id}", ['nombre' => 'Contrato', 'orden' => 'secuencial', 'mensaje' => '', 'flujo' => true, 'certificado' => true,
            'firmantes' => [['clave' => 'f0', 'nombre' => 'Luis Gómez', 'telefono' => '', 'email' => '', 'pedirDni' => true, 'pedirRostro' => true]], 'campos' => $campos], self::H)->assertOk();
        $firma = ['firmante' => 'f0', 'tipo' => 'firma', 'pagina' => 1, 'x' => 60, 'y' => 540, 'w' => 180, 'h' => 50, 'etiqueta' => '', 'obligatorio' => true];
        $guardar([$firma]);
        $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertStatus(400)->assertJsonPath('error', fn ($e) => str_contains($e, 'huella'));
        $guardar([$firma, ['tipo' => 'huella', 'x' => 300, 'w' => 60, 'h' => 80, 'etiqueta' => 'Índice derecho'] + $firma]);
        $this->getJson("/api/documentos/{$id}")->assertJson(['flujo' => true, 'certificado' => true, 'firmantes' => [['pedirDni' => true, 'pedirRostro' => true]]]);
        $t = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes.0.token');
        $vista = $this->getJson("/api/firmar/{$t}")->assertJson(['documento' => ['flujo' => true, 'certificado' => true, 'bloquearDibujo' => true], 'yo' => ['pedirDni' => true, 'pedirRostro' => true]])->json();

        // Sin las fotos del DNI no se puede firmar
        $valores = collect($vista['campos'])->where('mio', true)->mapWithKeys(fn ($c) => [(string) $c['id'] => $this->firmaDataUrl()])->all();
        $this->postJson("/api/firmar/{$t}", ['acepto' => true, 'valores' => $valores], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['dni_frente', 'dni_reverso', 'rostro']]);
        $foto = $this->firmaDataUrl();
        $this->postJson("/api/firmar/{$t}", ['acepto' => true, 'valores' => $valores, 'evidencias' => [
            'dni' => ['frente' => $foto, 'reverso' => $foto], 'rostro' => $foto,
            'momentos' => ['rostro' => '2026-10-20T14:59:00Z', 'dniFrente' => '2026-10-20T15:00:00Z', 'firma' => '2026-10-20T15:01:00Z', 'huella' => 'no es una fecha'],
            'ubicacion' => ['lat' => -12.04637, 'lng' => -77.04279, 'precision' => 35],
        ]], self::H)->assertOk()->assertJson(['completo' => true]);
        $f = DB::table('firmantes')->where('token', $t)->first();
        $this->assertNotNull($f->dni_frente);
        $this->assertNotNull($f->dni_reverso);
        $this->assertNotNull($f->foto_rostro);
        $this->assertSame(['rostro' => '2026-10-20T14:59:00Z', 'dniFrente' => '2026-10-20T15:00:00Z', 'firma' => '2026-10-20T15:01:00Z'], json_decode($f->evidencias, true)['momentos']);

        // PDF final: la página + el certificado + la hoja de evidencias (rostro junto al DNI) con la ubicación
        $final = $this->get("/api/documentos/{$id}/final")->getContent();
        $this->assertGreaterThanOrEqual(3, (new Fpdi)->setSourceFile(StreamReader::createByString($final)));
        $texto = $this->texto($final);
        $this->assertStringContainsString('Evidencias', $texto);
        $this->assertStringContainsString('-12.04637', $texto);
        $this->assertStringContainsString('rostro y DNI', $texto);
        $this->assertStringContainsString('Foto del rostro', $texto);
    }

    public function test_campos_que_llena_el_preparador_y_campos_calculados(): void
    {
        $this->registrar();
        $pdf = file_get_contents(base_path('tests/fixtures/contrato.pdf'));
        $formulario = ['objects' => ['Total' => [['id' => '9R', 'type' => 'text', 'value' => '']]], 'calculationOrder' => ['9R'], 'actions' => [], 'numPages' => 2];
        $id = $this->post('/api/documentos', [
            'original' => UploadedFile::fake()->createWithContent('formulario.pdf', $pdf),
            'preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', $pdf),
            'campos' => json_encode([
                ['tipo' => 'texto', 'pagina' => 1, 'x' => 190, 'y' => 349, 'w' => 250, 'h' => 18, 'etiqueta' => 'Nombre', 'nombrePdf' => 'Nombre'],
                ['tipo' => 'calculo', 'pagina' => 1, 'x' => 190, 'y' => 380, 'w' => 120, 'h' => 18, 'etiqueta' => 'Total', 'nombrePdf' => 'Total'],
                ['tipo' => 'firma', 'pagina' => 2, 'x' => 60, 'y' => 540, 'w' => 180, 'h' => 50, 'etiqueta' => 'Firma'],
            ]),
            'formulario' => json_encode($formulario),
            'nombre' => 'Formulario.pdf',
        ], self::H)->assertCreated()->json('id');
        // Los datos y el cálculo detectados quedan para quien prepara (y el PDF); la firma, para el Firmante 1
        $det = $this->getJson("/api/documentos/{$id}")->assertJsonPath('formulario.calculationOrder', ['9R'])->json();
        $this->assertSame(['preparador', 'preparador', $det['firmantes'][0]['clave']], array_column($det['campos'], 'firmante'));
        $this->assertSame(['Nombre', 'Total', ''], array_column($det['campos'], 'nombrePdf'));

        $f = [['clave' => 'f0', 'nombre' => 'Luis Gómez', 'telefono' => '', 'email' => '']];
        $base = ['pagina' => 1, 'x' => 190, 'w' => 120, 'h' => 18, 'etiqueta' => '', 'obligatorio' => true];
        $campos = [
            ['firmante' => 'preparador', 'tipo' => 'texto', 'y' => 349, 'valor' => 'Ana Torres', 'nombrePdf' => 'Nombre'] + $base,
            // Casilla del propio PDF (en Gratis solo se llenan los campos que ya trae el PDF)
            ['firmante' => 'preparador', 'tipo' => 'casilla', 'y' => 420, 'w' => 14, 'h' => 14, 'valor' => true, 'nombrePdf' => 'Acepto'] + $base,
            ['firmante' => 'preparador', 'tipo' => 'calculo', 'y' => 380, 'nombrePdf' => 'Total'] + $base,
            ['firmante' => 'f0', 'tipo' => 'firma', 'pagina' => 2, 'y' => 540, 'w' => 180, 'h' => 50] + $base,
        ];
        $guardar = fn (array $c) => $this->putJson("/api/documentos/{$id}", ['nombre' => 'Formulario', 'orden' => 'secuencial', 'mensaje' => '', 'firmantes' => $f, 'campos' => $c], self::H);
        // La firma no la puede «llenar» quien prepara
        $guardar([['firmante' => 'preparador', 'tipo' => 'firma', 'y' => 500] + $base])->assertStatus(400);
        $guardar($campos)->assertOk();
        $this->assertSame(['Ana Torres', true, null, null], array_column($this->getJson("/api/documentos/{$id}")->json('campos'), 'valor'));

        // El firmante ve lo que escribió quien preparó, el campo calculado y los scripts del PDF
        $t = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->assertOk()->json('firmantes.0.token');
        $v = $this->getJson("/api/firmar/{$t}")->assertJsonPath('formulario.calculationOrder', ['9R'])->json();
        $porTipo = collect($v['campos'])->keyBy('tipo');
        $this->assertSame(['Ana Torres', false], [$porTipo['texto']['valor'], $porTipo['texto']['mio']]);
        $calculo = $porTipo['calculo']['id'];

        // Al firmar envía el resultado del cálculo; queda impreso en el PDF final junto con lo del preparador
        $this->postJson("/api/firmar/{$t}", ['acepto' => true, 'valores' => [(string) $porTipo['firma']['id'] => $this->firmaDataUrl()], 'calculos' => [(string) $calculo => '25.50']], self::H)
            ->assertOk()->assertJson(['completo' => true]);
        $texto = $this->texto($this->get("/api/documentos/{$id}/final")->getContent());
        $this->assertStringContainsString('Ana Torres', $texto);
        $this->assertStringContainsString('25.50', $texto);
    }

    public function test_plantilla_frecuente_con_varios_firmantes_y_valores_iniciales(): void
    {
        $this->registrar();
        $pdf = file_get_contents(base_path('tests/fixtures/contrato.pdf'));
        $subir = fn (array $campos) => $this->post('/api/documentos', [
            'original' => UploadedFile::fake()->createWithContent('plantilla.pdf', $pdf),
            'preparado' => UploadedFile::fake()->createWithContent('preparado.pdf', $pdf),
            'campos' => json_encode($campos),
            'nombre' => 'Autorización de viaje de menor de edad.pdf',
        ], self::H)->assertCreated();
        $dato = fn (string $tipo, int $y, string $etiqueta, array $extra = []) => ['tipo' => $tipo, 'pagina' => 1, 'x' => 100, 'y' => $y, 'w' => 150, 'h' => 16, 'etiqueta' => $etiqueta, 'nombrePdf' => ''] + $extra;
        $imagen = fn (string $tipo, int $x, $firmante, array $extra = []) => ['tipo' => $tipo, 'pagina' => 1, 'x' => $x, 'y' => 540, 'w' => 60, 'h' => 54, 'etiqueta' => '', 'nombrePdf' => '', 'firmante' => $firmante] + $extra;

        $id = $subir([
            $dato('texto', 100, 'Ciudad'),
            $dato('texto', 130, 'Vigencia', ['valor' => '  la culminación del trámite  ']),
            $dato('fecha', 160, 'Fecha de salida', ['valor' => '2026-12-31']),
            // Un valor inicial que no sirve (fecha en otro formato, o no es texto) se descarta
            $dato('fecha', 190, 'Fecha de retorno', ['valor' => '31/12/2026']),
            $dato('texto', 220, 'Destino', ['valor' => ['no es texto']]),
            $imagen('firma', 60, 1), $imagen('huella', 130, 1),
            $imagen('firma', 300, 2), $imagen('huella', 370, 2),
            // Un firmante que no sirve va al Firmante 1; una firma no trae valor
            $imagen('sello', 440, 99, ['valor' => 'x']),
        ])->assertJson(['camposDetectados' => 10])->json('id');
        $det = $this->getJson("/api/documentos/{$id}")->json();
        $this->assertSame(['Firmante 1', 'Firmante 2'], array_column($det['firmantes'], 'nombre'));
        $this->assertSame(array_slice(\App\Servicios\Documentos::COLORES, 0, 2), array_column($det['firmantes'], 'color'));
        [$f1, $f2] = array_column($det['firmantes'], 'clave');
        $this->assertSame(array_merge(array_fill(0, 5, 'preparador'), [$f1, $f1, $f2, $f2, $f1]), array_column($det['campos'], 'firmante'));
        $this->assertSame([null, 'la culminación del trámite', '2026-12-31', null, null, null, null, null, null, null], array_column($det['campos'], 'valor'));
        $this->assertSame([false, false, false, false, false, true, false, true, false, false], array_column($det['campos'], 'obligatorio'));

        // Los firmantes se numeran seguidos aunque la plantilla salte números
        $id = $subir([$imagen('firma', 60, 3), $imagen('firma', 300, 5)])->json('id');
        $det = $this->getJson("/api/documentos/{$id}")->json();
        $this->assertSame(['Firmante 1', 'Firmante 2'], array_column($det['firmantes'], 'nombre'));
        $this->assertSame(array_column($det['firmantes'], 'clave'), array_column($det['campos'], 'firmante'));
    }

    /** Correos enviados en la prueba (MAIL_MAILER=array): [para, asunto, html]. */
    private function correos(): array
    {
        return app('mail.manager')->mailer()->getSymfonyTransport()->messages()
            ->map(fn ($m) => [$m->getOriginalMessage()->getTo()[0]->getAddress(), $m->getOriginalMessage()->getSubject(), $m->getOriginalMessage()->getHtmlBody()])->all();
    }

    public function test_recuperar_contrasena(): void
    {
        $this->registrar();
        $this->postJson('/api/auth/salir', [], self::H);
        Auth::forgetGuards();
        // Correo inexistente: misma respuesta y sin correo (no revela quién tiene cuenta)
        $this->postJson('/api/auth/olvide', ['email' => 'nadie@ejemplo.com'], self::H)->assertOk();
        $this->assertCount(0, $this->correos());
        $this->postJson('/api/auth/olvide', ['email' => 'ANA@ejemplo.com'], self::H)->assertOk();
        [[$para, $asunto, $html]] = $this->correos();
        $this->assertSame('ana@ejemplo.com', $para);
        preg_match('#/restablecer\?token=([^&"]+)&amp;email=#', $html, $m);
        $token = urldecode($m[1]);

        $this->postJson('/api/auth/restablecer', ['email' => 'ana@ejemplo.com', 'token' => 'falso', 'clave' => 'nueva-clave-1'], self::H)->assertStatus(400);
        $this->postJson('/api/auth/restablecer', ['email' => 'ana@ejemplo.com', 'token' => $token, 'clave' => 'nueva-clave-1'], self::H)->assertOk();
        $this->getJson('/api/auth/yo')->assertOk()->assertJson(['email' => 'ana@ejemplo.com']);
        // El enlace sirve una sola vez; la contraseña vieja ya no funciona y la nueva sí
        $this->postJson('/api/auth/restablecer', ['email' => 'ana@ejemplo.com', 'token' => $token, 'clave' => 'otra-clave-2'], self::H)->assertStatus(400);
        $this->postJson('/api/auth/salir', [], self::H);
        Auth::forgetGuards();
        $this->postJson('/api/auth/ingresar', ['email' => 'ana@ejemplo.com', 'clave' => 'clave-segura-1'], self::H)->assertStatus(401);
        $this->postJson('/api/auth/ingresar', ['email' => 'ana@ejemplo.com', 'clave' => 'nueva-clave-1'], self::H)->assertOk();
    }

    public function test_correos_y_recordatorio(): void
    {
        $this->registrar();
        $id = $this->subir();
        $this->preparar($id, 2);
        $det = $this->postJson("/api/documentos/{$id}/enviar", [], self::H)->json();
        $this->assertSame([['p0@ejemplo.com', 'Ana Torres te envió «Contrato» para firmar']], array_map(fn ($c) => [$c[0], $c[1]], $this->correos()));
        [$f1, $f2] = $det['firmantes'];
        // En orden: al segundo todavía no le toca
        $this->postJson("/api/documentos/{$id}/recordar/{$f2['id']}", [], self::H)->assertStatus(409);
        $this->postJson("/api/documentos/{$id}/recordar/{$f1['id']}", [], self::H)->assertOk();
        $this->postJson("/api/documentos/{$id}/recordar/{$f1['id']}", [], self::H)->assertStatus(429);
        $this->assertSame('Recordatorio: «Contrato» espera tu firma', last($this->correos())[1]);
    }

    /** Texto que escribió TCPDF en el PDF (operadores «[(texto)] TJ» dentro de los flujos comprimidos). */
    private function texto(string $pdf): string
    {
        preg_match_all('/stream\r?\n(.*?)\r?\nendstream/s', $pdf, $m);
        $todo = '';
        foreach ($m[1] as $s) {
            $plano = @gzuncompress($s) ?: $s;
            preg_match_all('/\[\(((?:\\\\.|[^\\\\)])*)\)\]\s*TJ/', $plano, $t);
            $todo .= implode(' ', $t[1]).' ';
        }
        return $todo;
    }
}
