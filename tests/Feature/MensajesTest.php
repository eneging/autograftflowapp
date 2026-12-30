<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Cachuelo, Fase 4: conversaciones, archivos, llamadas, propuestas y acuerdos con la comisión del profesional. */
class MensajesTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const MIRAFLORES = 'PE/lima/lima-metropolitana/miraflores';

    private const SURCO = 'PE/lima/lima-metropolitana/santiago-de-surco';

    protected function setUp(): void
    {
        parent::setUp();
        Geo::cargarCatalogo(['PE']);
    }

    private function usuario(string $nombre): User
    {
        $cuenta = DB::table('cuentas')->insertGetId(['nombre' => $nombre, 'created_at' => now(), 'updated_at' => now()]);
        return User::create(['cuenta_id' => $cuenta, 'name' => $nombre, 'email' => uniqid().'@ejemplo.test', 'password' => 'clave-de-prueba']);
    }

    private function profesional(string $nombre, string $lugar = self::MIRAFLORES, array $mas = []): User
    {
        $u = $this->usuario($nombre);
        $this->actingAs($u)->putJson('/api/cachuelo/perfil', ['modo' => 'profesional', 'oficio' => 'Gasfitero', 'rubro' => 'oficios',
            'ubicacion' => ['placeId' => $lugar], ...$mas], self::H)->assertOk();
        return $u;
    }

    private function publicar(User $u, array $datos = []): array
    {
        return $this->actingAs($u)->postJson('/api/cachuelo/trabajos', ['titulo' => 'Arreglar caño', 'rubro' => 'oficios',
            'ubicacion' => ['placeId' => self::MIRAFLORES], 'presupuesto' => 150, 'formaPago' => 'fijo', ...$datos], self::H)->assertStatus(201)->json();
    }

    /** Postular pide tener saldo, aunque no lo gasta: quien no tiene lo recibe solo para eso, y cada prueba sigue con el suyo. */
    private function postular(User $pro, int $trabajo, string $texto = ''): int
    {
        $prestado = $this->saldo($pro) === 0;
        if ($prestado) {
            DB::table('cuentas')->where('id', $pro->cuenta_id)->update(['saldo' => 1]);
        }
        $id = $this->actingAs($pro)->postJson("/api/cachuelo/trabajos/{$trabajo}/conversacion", ['texto' => $texto], self::H)->assertStatus(201)->json('id');
        if ($prestado) {
            DB::table('cuentas')->where('id', $pro->cuenta_id)->update(['saldo' => 0]);
        }
        return $id;
    }

    private function recargar(User $u, int $centavos): void
    {
        Saldo::acreditar($u->cuenta_id, $u->id, $centavos, 'ajuste', 'Prueba', 'prueba:'.uniqid());
    }

    private function saldo(User $u): int
    {
        return Saldo::disponible($u->cuenta_id)['total'];
    }

    private function proponer(User $u, int $c, array $d, int $estado = 201): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", $d, self::H)->assertStatus($estado);
    }

    private function accion(User $u, int $c, int $m, string $accion, int $estado = 200): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$m}/{$accion}", [], self::H)->assertStatus($estado);
    }

    private function ver(User $u, int $c, array $q = []): array
    {
        return $this->actingAs($u)->getJson("/api/cachuelo/conversaciones/{$c}?".http_build_query($q), self::H)->assertOk()->json();
    }

    /** Sube un archivo con el cuerpo de la petición, como hace la página. */
    private function adjuntar(int $c, string $bytes, string $nombre, string $tipo): \Illuminate\Testing\TestResponse
    {
        return $this->call('POST', "/api/cachuelo/conversaciones/{$c}/archivos?nombre=".rawurlencode($nombre), [], [], [],
            ['HTTP_X_AUTOGRAFLOW' => '1', 'CONTENT_TYPE' => $tipo, 'HTTP_ACCEPT' => 'application/json'], $bytes);
    }

    public function test_postular_invitar_lista_y_no_leidos(): void
    {
        $ana = $this->usuario('Ana Pérez Soto');
        $t = $this->publicar($ana);
        $beto = $this->profesional('Beto Ramos Díaz');
        $carla = $this->usuario('Carla Núñez');

        // Para postular hace falta el perfil de profesional; a su propio trabajo, no.
        $this->actingAs($carla)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", ['texto' => 'Hola'], self::H)
            ->assertStatus(409)->assertJsonPath('perfil', 'profesional');
        $this->actingAs($ana)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", [], self::H)->assertStatus(409);
        $this->actingAs($beto)->postJson('/api/cachuelo/trabajos/99999/conversacion', [], self::H)->assertStatus(404);
        $this->app['auth']->forgetGuards();
        $this->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", [], self::H)->assertStatus(401);

        // Y saldo en la cuenta, que no se gasta al escribir.
        $this->recargar($beto, 100);
        $c = $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", ['texto' => 'Hola, puedo ir hoy'], self::H)
            ->assertStatus(201)->assertJsonPath('nueva', true)->json('id');
        $this->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", ['texto' => 'Otra vez'], self::H)
            ->assertStatus(201)->assertJsonPath('id', $c)->assertJsonPath('nueva', false);

        // El cliente invita a otro profesional: solo a profesionales y con uno de sus trabajos publicados.
        $dani = $this->profesional('Daniel Soto', self::SURCO);
        $this->actingAs($ana)->postJson("/api/cachuelo/profesionales/{$carla->id}/invitar", ['trabajoId' => $t['id']], self::H)->assertStatus(404);
        $this->postJson("/api/cachuelo/profesionales/{$dani->id}/invitar", ['trabajoId' => 99999], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['trabajoId']]);
        $this->postJson("/api/cachuelo/profesionales/{$ana->id}/invitar", ['trabajoId' => $t['id']], self::H)->assertStatus(409);
        $this->actingAs($beto)->postJson("/api/cachuelo/profesionales/{$dani->id}/invitar", ['trabajoId' => $t['id']], self::H)->assertStatus(400);
        $cd = $this->actingAs($ana)->postJson("/api/cachuelo/profesionales/{$dani->id}/invitar", ['trabajoId' => $t['id'], 'texto' => '¿Puedes mañana?'], self::H)
            ->assertStatus(201)->json('id');

        // La lista del cliente: el aviso de su propia invitación no le cuenta como «sin leer».
        $l = $this->actingAs($ana)->getJson('/api/cachuelo/conversaciones', self::H)->assertOk()->json();
        $this->assertSame(2, $l['noLeidos']);
        $this->assertSame([$cd, $c], array_column($l['conversaciones'], 'id'));
        $porId = array_column($l['conversaciones'], null, 'id');
        $this->assertSame(['Beto R.', 'Gasfitero', 2, 'cliente'], [$porId[$c]['otro']['nombre'], $porId[$c]['otro']['oficio'], $porId[$c]['noLeidos'], $porId[$c]['rol']]);
        $this->assertSame(['texto', 'Hola, puedo ir hoy', false], [$porId[$c]['ultimo']['tipo'], $porId[$c]['ultimo']['texto'], $porId[$c]['ultimo']['mio']]);
        $this->assertSame(0, $porId[$cd]['noLeidos']);
        $this->getJson('/api/cachuelo/conversaciones/no-leidos', self::H)->assertOk()->assertJsonPath('noLeidos', 2);

        // Abrir la conversación la marca como leída.
        $d = $this->ver($ana, $c);
        $this->assertSame(['sistema', 'texto'], array_column($d['mensajes'], 'tipo'));
        $this->assertSame('Beto R. se postuló al trabajo «Arreglar caño».', $d['mensajes'][0]['texto']);
        $this->assertSame(['otro', 'Beto R.', true, null], [$d['mensajes'][1]['autor'], $d['conversacion']['otro']['nombre'], $d['conversacion']['puedeProponer'], $d['saldo']]);
        $this->assertNull($d['contacto']);
        $this->getJson('/api/cachuelo/conversaciones/no-leidos', self::H)->assertJsonPath('noLeidos', 0);

        // El profesional ve al cliente con su nombre corto y su saldo (para la comisión).
        $b = $this->actingAs($beto)->getJson('/api/cachuelo/conversaciones', self::H)->json();
        $this->assertSame(['Ana P.', 'profesional', 0], [$b['conversaciones'][0]['otro']['nombre'], $b['conversaciones'][0]['rol'], $b['noLeidos']]);
        $this->assertSame(1, $this->ver($beto, $c)['saldo'], 'escribir no gastó su S/ 1');
        // A Daniel lo invitaron: responde aunque no tenga saldo.
        $this->actingAs($dani)->postJson("/api/cachuelo/conversaciones/{$cd}/mensajes", ['texto' => 'Sí, mañana puedo'], self::H)->assertStatus(201);

        // Nadie más la ve; el detalle del trabajo le dice al profesional cuál es su conversación y al cliente cuántos escribieron.
        $this->actingAs($carla)->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->assertStatus(404);
        $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertJsonPath('conversacionId', $c);
        $this->actingAs($ana)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertJsonPath('interesados', 2);
        $this->getJson('/api/cachuelo/mis-trabajos', self::H)->assertJsonPath('trabajos.0.interesados', 2);

        // Con conversaciones, el trabajo no se elimina (se cierra).
        $this->deleteJson("/api/cachuelo/trabajos/{$t['id']}", [], self::H)->assertStatus(409);
    }

    public function test_antispam_de_conversaciones_nuevas_por_dia(): void
    {
        $beto = $this->profesional('Beto Ramos');
        $this->recargar($beto, 100);
        $ana = $this->usuario('Ana Pérez');
        $eva = $this->usuario('Eva Ríos');
        $ids = [];
        for ($i = 0; $i < 21; $i++) {
            $ids[] = $this->publicar($i < 20 ? $ana : $eva, ['titulo' => "Trabajo número {$i}"])['id'];
        }
        foreach (array_slice($ids, 0, 20) as $id) {
            $this->postular($beto, $id);
        }
        // (Pasado un minuto, para no chocar con el límite por minuto de la ruta.)
        $this->travel(2)->minutes();
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$ids[20]}/conversacion", [], self::H)->assertStatus(429)
            ->assertJsonPath('error', 'Ya empezaste 20 conversaciones en las últimas 24 horas. Podrás empezar otras mañana; mientras, sigue las que tienes.');
        // Volver a una conversación que ya existe no cuenta.
        $this->postJson("/api/cachuelo/trabajos/{$ids[0]}/conversacion", [], self::H)->assertStatus(201)->assertJsonPath('nueva', false);
        // Al día siguiente, sí.
        $this->travel(25)->hours();
        $this->postular($beto, $ids[20]);
    }

    public function test_mensajes_archivos_y_llamadas(): void
    {
        Storage::fake('local');
        config(['autograflow.cloudinary' => ['nube' => '', 'clave' => '', 'secreto' => '', 'carpeta' => '', 'api' => '']]);
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $carla = $this->usuario('Carla Núñez');
        $c = $this->postular($beto, $this->publicar($ana)['id']);

        $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => "  Hola\n\n\n\nAna  "], self::H)
            ->assertStatus(201)->assertJsonPath('texto', "Hola\n\nAna")->assertJsonPath('autor', 'yo')->assertJsonPath('tipo', 'texto');
        $this->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => '   '], self::H)->assertStatus(400)->assertJsonPath('campos.texto', 'Escribe un mensaje');
        $this->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => str_repeat('a', 2001)], self::H)->assertStatus(400);
        $this->actingAs($carla)->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => 'Hola'], self::H)->assertStatus(404);

        // Consultar solo lo nuevo (?desde=) y ver hasta dónde leyó la otra persona.
        $d = $this->ver($ana, $c);
        $ultimo = end($d['mensajes'])['id'];
        $this->assertSame($ultimo, $this->ver($beto, $c)['leidoPorOtro']);
        $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => '¿A qué hora?'], self::H)->assertStatus(201);
        $nuevos = $this->ver($ana, $c, ['desde' => $ultimo])['mensajes'];
        $this->assertSame([['¿A qué hora?', 'otro']], array_map(fn ($m) => [$m['texto'], $m['autor']], $nuevos));
        $this->assertSame([], $this->ver($ana, $c, ['desde' => $nuevos[0]['id']])['mensajes']);

        // Fotos y PDF, comprobados por su contenido; solo los participantes los descargan.
        $png = file_get_contents(base_path('tests/fixtures/firma.png'));
        $this->actingAs($beto);
        $foto = $this->adjuntar($c, $png, 'baño/terminado.png', 'image/png')->assertStatus(201)->json();
        $this->assertSame(['archivo', 'bañoterminado.png', 'image/png', true], [$foto['tipo'], $foto['archivo']['nombre'], $foto['archivo']['tipo'], $foto['archivo']['imagen']]);
        $this->actingAs($ana)->get($foto['archivo']['url'], self::H)->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->actingAs($carla)->get($foto['archivo']['url'], self::H)->assertStatus(404);
        $this->actingAs($ana);
        $pdf = $this->adjuntar($c, "%PDF-1.4\n%prueba\n", 'presupuesto.pdf', 'application/pdf')->assertStatus(201)->json();
        $this->assertFalse($pdf['archivo']['imagen']);
        $r = $this->actingAs($beto)->get($pdf['archivo']['url'], self::H)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('attachment;', $r->headers->get('Content-Disposition'));
        $this->adjuntar($c, '<html>hola</html>', 'x.html', 'text/html')->assertStatus(400)->assertJsonPath('error', 'Puedes enviar fotos (JPG o PNG) o documentos PDF');
        $this->adjuntar($c, '', 'vacio.png', 'image/png')->assertStatus(400);

        // Llamada o videollamada por Jitsi.
        $l = $this->postJson("/api/cachuelo/conversaciones/{$c}/llamada", ['video' => false], self::H)->assertStatus(201)->json();
        $this->assertStringStartsWith("https://meet.jit.si/cachuelo-{$c}-", $l['llamada']['url']);
        $this->assertFalse($l['llamada']['video']);
        $v = $this->postJson("/api/cachuelo/conversaciones/{$c}/llamada", ['video' => true], self::H)->assertStatus(201)->json();
        $this->assertTrue($v['llamada']['video']);
        $this->assertNotSame($l['llamada']['url'], $v['llamada']['url']);
        $this->assertSame('📹 Videollamada', $this->actingAs($ana)->getJson('/api/cachuelo/conversaciones', self::H)->json('conversaciones.0.ultimo.texto'));
    }

    public function test_propuestas_contraofertas_y_acuerdo_con_comision(): void
    {
        $ana = $this->usuario('Ana Pérez Soto');
        $t = $this->publicar($ana, ['direccion' => 'Av. Larco 123', 'direccionVisible' => 'acuerdo']);
        $beto = $this->profesional('Beto Ramos Díaz', self::MIRAFLORES, ['telefono' => '987654321', 'direccion' => 'Jr. Lima 9', 'direccionVisible' => 'privada']);
        $dani = $this->profesional('Daniel Soto', self::SURCO);
        $eva = $this->profesional('Eva Ríos', self::MIRAFLORES);
        $c = $this->postular($beto, $t['id']);
        $cd = $this->postular($dani, $t['id']);

        // Validación: sin «a convenir», cantidad para hora, semana o mes.
        $this->proponer($ana, $c, ['precio' => 0, 'formaPago' => 'fijo'], 400)->assertJsonStructure(['campos' => ['precio']]);
        $this->proponer($ana, $c, ['precio' => 40, 'formaPago' => 'hora'], 400)->assertJsonPath('campos.cantidad', 'Escribe cuántas horas calculas');
        $this->proponer($ana, $c, ['precio' => 40, 'formaPago' => 'convenir'], 400)->assertJsonStructure(['campos' => ['formaPago']]);
        $this->proponer($ana, $c, ['precio' => 60000, 'formaPago' => 'semana', 'cantidad' => 2], 400)->assertJsonStructure(['campos' => ['cantidad']]);

        // El profesional sin saldo para la comisión no puede proponer (402 con lo que falta).
        $this->proponer($beto, $c, ['precio' => 150, 'formaPago' => 'fijo'], 402)
            ->assertJsonPath('saldo.costo', 7.5)->assertJsonPath('saldo.disponible', 0)->assertJsonPath('saldo.falta', 7.5);

        // El cliente propone gratis; el profesional sin saldo tampoco puede aceptar.
        $p1 = $this->proponer($ana, $c, ['precio' => 120, 'formaPago' => 'fijo', 'nota' => 'Incluye materiales'])
            ->assertJsonPath('propuesta.estado', 'pendiente')->assertJsonPath('propuesta.total', 120)->assertJsonPath('texto', 'Incluye materiales')->json('id');
        $this->accion($beto, $c, $p1, 'aceptar', 402)->assertJsonPath('saldo.costo', 6);
        $this->accion($ana, $c, $p1, 'aceptar', 409);

        // Contraoferta: con 6.50 de saldo alcanza para 130 (6.50) pero no para 150 (7.50).
        $this->recargar($beto, 650);
        $this->proponer($beto, $c, ['precio' => 150, 'formaPago' => 'fijo'], 402);
        $p2 = $this->proponer($beto, $c, ['precio' => 130, 'formaPago' => 'fijo'])->json('id');
        $p3 = $this->proponer($beto, $c, ['precio' => 25, 'formaPago' => 'hora', 'cantidad' => 5])->assertJsonPath('propuesta.total', 125)->json('id');
        $this->assertSame([$p1 => 'contraofertada', $p2 => 'reemplazada', $p3 => 'pendiente'], $this->ver($ana, $c)['propuestas']);
        $this->accion($ana, $c, $p1, 'aceptar', 409);
        $this->accion($beto, $c, $p3, 'aceptar', 409);

        // Otra conversación del mismo trabajo, con una propuesta pendiente.
        $this->recargar($dani, 1000);
        $pd = $this->proponer($dani, $cd, ['precio' => 140, 'formaPago' => 'fijo'])->json('id');

        // El cliente acepta: se cobra la comisión (5 % de 125 = 6.25) y el acuerdo queda activo.
        $a = $this->accion($ana, $c, $p3, 'aceptar')->json();
        $this->assertSame(['activo', 125, 'hora', 5, null], [$a['estado'], $a['precio'], $a['formaPago'], $a['cantidad'], $a['comision']]);
        $this->assertSame(25, $this->saldo($beto));
        $mov = DB::table('movimientos')->where('clave', "comision:acuerdo-{$a['id']}")->first();
        $this->assertSame([-6.25, 'Comisión Cachuelo: Arreglar caño'], [(float) $mov->monto, $mov->concepto]);
        $this->assertSame('acordado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));

        // Se comparten los datos: nombre completo, teléfono y la dirección que cada uno permitió.
        $vistaAna = $this->ver($ana, $c);
        $this->assertSame(['Beto Ramos Díaz', '987654321', null, 'Miraflores, Lima', false], array_values($vistaAna['contacto']));
        $this->assertSame('Beto Ramos Díaz', $vistaAna['conversacion']['otro']['nombre']);
        $this->assertFalse($vistaAna['conversacion']['puedeProponer']);
        $this->assertStringStartsWith('🤝 ¡Acuerdo cerrado por S/ 125.00!', end($vistaAna['mensajes'])['texto']);
        $vistaBeto = $this->ver($beto, $c);
        $this->assertSame(['Ana Pérez Soto', null, 'Av. Larco 123', 'Miraflores, Lima', true], array_values($vistaBeto['contacto']));
        $this->assertSame([6.25, 5], [$vistaBeto['acuerdo']['comision'], $vistaBeto['acuerdo']['porcentaje']]);
        $this->proponer($ana, $c, ['precio' => 100, 'formaPago' => 'fijo'], 409);

        // El trabajo sale del feed; lo ven el cliente y quienes conversaron, y el profesional del acuerdo ve la dirección.
        $this->assertSame([], $this->actingAs($eva)->getJson('/api/cachuelo/trabajos', self::H)->json('trabajos'));
        $this->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertStatus(404);
        $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertOk()->assertJsonPath('estado', 'acordado')->assertJsonPath('direccion', 'Av. Larco 123');
        $this->actingAs($dani)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertOk()->assertJsonMissingPath('direccion');

        // La otra conversación: su propuesta se cerró y recibió un aviso.
        $vistaDani = $this->ver($dani, $cd);
        $this->assertSame('cerrada', $vistaDani['propuestas'][$pd]);
        $this->assertStringStartsWith('El cliente cerró un acuerdo con otro profesional', end($vistaDani['mensajes'])['texto']);
        $this->assertSame('El trabajo ya tiene un acuerdo con otro profesional.', $vistaDani['conversacion']['motivo']);
        $this->accion($ana, $cd, $pd, 'aceptar', 409);

        // «Mis acuerdos» de cada uno (la comisión, solo para el profesional).
        $mios = $this->actingAs($beto)->getJson('/api/cachuelo/acuerdos', self::H)->json('acuerdos');
        $this->assertSame([1, 'profesional', 'Ana Pérez Soto', 6.25, 'Arreglar caño'], [count($mios), $mios[0]['rol'], $mios[0]['otro']['nombre'], $mios[0]['comision'], $mios[0]['trabajo']['titulo']]);
        $this->assertNull($this->actingAs($ana)->getJson('/api/cachuelo/acuerdos', self::H)->json('acuerdos.0.comision'));

        // Si cancela el cliente, la comisión vuelve al profesional y el trabajo se publica otra vez.
        $this->actingAs($dani)->postJson("/api/cachuelo/acuerdos/{$a['id']}/cancelar", [], self::H)->assertStatus(404);
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/cancelar", ['motivo' => 'Ya no lo necesito'], self::H)->assertOk()
            ->assertJsonPath('estado', 'cancelado')->assertJsonPath('canceladoPor', 'cliente')->assertJsonPath('devuelto', true);
        $this->assertSame(650, $this->saldo($beto));
        $this->assertSame('publicado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $this->assertSame('cancelada', $this->ver($beto, $c)['propuestas'][$p3]);
        $this->assertStringStartsWith('El trabajo «Arreglar caño» volvió a estar disponible', end($this->ver($dani, $cd)['mensajes'])['texto']);
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/cancelar", [], self::H)->assertStatus(409);
        $this->assertCount(1, DB::table('movimientos')->where('clave', 'like', 'devolucion:%')->get());
    }

    public function test_rechazar_y_retirar(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $c = $this->postular($beto, $this->publicar($ana)['id']);
        $p = $this->proponer($ana, $c, ['precio' => 100, 'formaPago' => 'fijo'])->json('id');
        $this->accion($ana, $c, $p, 'rechazar', 409);
        $this->accion($beto, $c, $p, 'retirar', 403);
        $this->accion($beto, $c, $p, 'rechazar')->assertJsonPath('estado', 'rechazada');
        $this->accion($beto, $c, $p, 'rechazar', 409);
        $p2 = $this->proponer($ana, $c, ['precio' => 90, 'formaPago' => 'fijo'])->json('id');
        $this->accion($ana, $c, $p2, 'retirar')->assertJsonPath('estado', 'retirada');
        $this->assertSame([$p => 'rechazada', $p2 => 'retirada'], $this->ver($beto, $c)['propuestas']);
        $this->assertSame('Ana P. retiró su propuesta.', $this->actingAs($beto)->getJson('/api/cachuelo/conversaciones', self::H)->json('conversaciones.0.ultimo.texto'));
        $this->accion($beto, $c, 99999, 'aceptar', 404);
    }

    public function test_esperando_saldo_pagar_vencer_y_cancelar_el_profesional(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $t = $this->publicar($ana);
        $c = $this->postular($beto, $t['id']);
        $this->recargar($beto, 1000);
        $p = $this->proponer($beto, $c, ['precio' => 150, 'formaPago' => 'fijo'])->json('id');
        // Después de proponer, el profesional gasta su saldo en otra cosa.
        Saldo::cobrar($beto->cuenta_id, $beto->id, 500, 'Otro uso', 'gasto:'.uniqid());

        // El cliente acepta y al profesional no le alcanza: el acuerdo espera su saldo 24 horas.
        $a = $this->accion($ana, $c, $p, 'aceptar')->assertJsonPath('estado', 'esperando_saldo')->json();
        $this->assertNotNull($a['venceEn']);
        $this->assertSame('acordado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $vista = $this->ver($beto, $c);
        $this->assertSame(['esperando_saldo', 7.5], [$vista['acuerdo']['estado'], $vista['acuerdo']['comision']]);
        $this->assertNull($vista['contacto']);
        $this->assertStringStartsWith('⏳ Ana P. aceptó la propuesta de S/ 150.00.', end($vista['mensajes'])['texto']);
        $this->assertSame('Hay un acuerdo por confirmar en esta conversación.', $vista['conversacion']['motivo']);

        // Paga cuando recarga (solo el profesional del acuerdo).
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/pagar", [], self::H)->assertStatus(404);
        $this->actingAs($beto)->postJson("/api/cachuelo/acuerdos/{$a['id']}/pagar", [], self::H)->assertStatus(402)->assertJsonPath('saldo.falta', 2.5);
        $this->recargar($beto, 300);
        $this->postJson("/api/cachuelo/acuerdos/{$a['id']}/pagar", [], self::H)->assertOk()->assertJsonPath('estado', 'activo');
        $this->postJson("/api/cachuelo/acuerdos/{$a['id']}/pagar", [], self::H)->assertOk()->assertJsonPath('estado', 'activo');
        $this->assertSame(50, $this->saldo($beto));
        $this->assertNotNull($this->ver($ana, $c)['contacto']);

        // Si cancela el profesional, la comisión no se devuelve.
        $this->actingAs($beto)->postJson("/api/cachuelo/acuerdos/{$a['id']}/cancelar", [], self::H)->assertOk()->assertJsonPath('devuelto', false);
        $this->assertSame(50, $this->saldo($beto));
        $this->assertSame('publicado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));

        // Otra vez: el cliente acepta sin saldo del profesional y pasan las 24 horas.
        $p2 = $this->proponer($ana, $c, ['precio' => 200, 'formaPago' => 'fijo'])->json('id');
        $a2 = $this->accion($beto, $c, $p2, 'aceptar', 402);
        $p3 = $this->proponer($ana, $c, ['precio' => 200, 'formaPago' => 'fijo'])->json('id');
        $this->assertSame('reemplazada', $this->ver($ana, $c)['propuestas'][$p2]);
        $this->recargar($beto, 1000);
        $p4 = $this->proponer($beto, $c, ['precio' => 200, 'formaPago' => 'fijo'])->json('id');
        $this->assertSame('contraofertada', $this->ver($ana, $c)['propuestas'][$p3]);
        Saldo::cobrar($beto->cuenta_id, $beto->id, 1000, 'Otro uso', 'gasto:'.uniqid());
        $a3 = $this->accion($ana, $c, $p4, 'aceptar')->assertJsonPath('estado', 'esperando_saldo')->json();

        $this->travel(25)->hours();
        $this->artisan('cachuelo:mantenimiento')->assertSuccessful();
        $this->assertSame('vencido', DB::table('acuerdos')->where('id', $a3['id'])->value('estado'));
        $this->assertSame('publicado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $vista = $this->ver($ana, $c);
        $this->assertSame('vencida', $vista['propuestas'][$p4]);
        $this->assertStringStartsWith('⌛ El acuerdo venció', end($vista['mensajes'])['texto']);
        $this->assertTrue($vista['conversacion']['puedeProponer']);
        $this->actingAs($beto)->postJson("/api/cachuelo/acuerdos/{$a3['id']}/pagar", [], self::H)->assertStatus(409);
        $this->assertSame(50, $this->saldo($beto));
    }

    public function test_comision_minima_y_vencimiento_al_abrir_sin_cron(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $t = $this->publicar($ana);
        $c = $this->postular($beto, $t['id']);

        // 5 % de 10 es 0.50, pero la comisión mínima es S/ 1.
        $this->recargar($beto, 100);
        $p = $this->proponer($beto, $c, ['precio' => 10, 'formaPago' => 'fijo'])->json('id');
        $this->accion($ana, $c, $p, 'aceptar')->assertJsonPath('estado', 'activo');
        $this->assertSame(0, $this->saldo($beto));
        $id = DB::table('acuerdos')->value('id');
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$id}/cancelar", [], self::H)->assertOk();
        $this->assertSame(100, $this->saldo($beto));

        // Sin saldo: espera; si el cron se atrasa, abrir la lista o la conversación lo vence igual.
        $p2 = $this->proponer($beto, $c, ['precio' => 20, 'formaPago' => 'fijo'])->json('id');
        Saldo::cobrar($beto->cuenta_id, $beto->id, 100, 'Otro uso', 'gasto:'.uniqid());
        $a = $this->accion($ana, $c, $p2, 'aceptar')->assertJsonPath('estado', 'esperando_saldo')->json();
        $this->travel(23)->hours();
        $this->actingAs($ana)->getJson('/api/cachuelo/conversaciones', self::H)->assertOk();
        $this->assertSame('esperando_saldo', DB::table('acuerdos')->where('id', $a['id'])->value('estado'));
        $this->travel(2)->hours();
        $this->assertSame('vencido', $this->ver($beto, $c)['acuerdo']['estado']);
        $this->assertSame('publicado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
    }
}
