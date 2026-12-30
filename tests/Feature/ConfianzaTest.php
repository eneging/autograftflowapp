<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Cachuelo, Fase 5: ciclo del trabajo, devoluciones, reseñas, notificaciones, reportes y suspensión. */
class ConfianzaTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const ADMIN = ['X-AutograFlow' => '1', 'Accept' => 'application/json', 'x-admin-password' => 'clave-admin-prueba'];

    private const MIRAFLORES = 'PE/lima/lima-metropolitana/miraflores';

    private const SURCO = 'PE/lima/lima-metropolitana/santiago-de-surco';

    private const AREQUIPA = 'PE/arequipa/arequipa/cayma';

    protected function setUp(): void
    {
        parent::setUp();
        Geo::cargarCatalogo(['PE']);
        config(['autograflow.admin_password' => 'clave-admin-prueba']);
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

    private function recargar(User $u, int $centavos): void
    {
        Saldo::acreditar($u->cuenta_id, $u->id, $centavos, 'ajuste', 'Prueba', 'prueba:'.uniqid());
    }

    private function saldo(User $u): int
    {
        return Saldo::disponible($u->cuenta_id)['total'];
    }

    /** Publica, postula y cierra un acuerdo (el profesional propone y el cliente acepta). Devuelve [trabajo, conversación, acuerdo]. */
    private function acuerdo(User $cliente, User $pro, float $precio = 100, ?array $trabajo = null): array
    {
        $t = $trabajo ?? $this->publicar($cliente);
        $c = $this->actingAs($pro)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", [], self::H)->assertStatus(201)->json('id');
        $p = $this->actingAs($pro)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", ['precio' => $precio, 'formaPago' => 'fijo'], self::H)->assertStatus(201)->json('id');
        $a = $this->actingAs($cliente)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$p}/aceptar", [], self::H)->assertOk()->assertJsonPath('estado', 'activo')->json();
        return [$t, $c, $a];
    }

    private function paso(User $u, int $acuerdo, string $accion, int $estado = 200, array $datos = []): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->postJson("/api/cachuelo/acuerdos/{$acuerdo}/{$accion}", $datos, self::H)->assertStatus($estado);
    }

    private function ver(User $u, int $c): array
    {
        return $this->actingAs($u)->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->assertOk()->json();
    }

    private function titulos(User $u): array
    {
        return array_column($this->actingAs($u)->getJson('/api/cachuelo/notificaciones', self::H)->assertOk()->json('notificaciones'), 'titulo');
    }

    public function test_ciclo_del_trabajo_y_devolucion_solo_antes_de_iniciar(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $this->recargar($beto, 1000);
        [$t, $c, $a] = $this->acuerdo($ana, $beto, 150);
        $this->assertSame(250, $this->saldo($beto));
        $this->assertContains('🙋 Beto R. se postuló a «Arreglar caño»', $this->titulos($ana));
        $this->assertContains('💲 Beto R. te envió una propuesta: S/ 150.00', $this->titulos($ana));
        $this->assertContains('🤝 ¡Acuerdo cerrado por S/ 150.00!', $this->titulos($beto));

        // «Iniciar» lo marca el profesional; repetirlo no cambia nada.
        $this->paso($ana, $a['id'], 'iniciar', 403);
        $this->paso($beto, $a['id'], 'confirmar', 403);
        $this->paso($beto, $a['id'], 'iniciar')->assertJsonPath('estado', 'iniciado');
        $this->paso($beto, $a['id'], 'iniciar')->assertJsonPath('estado', 'iniciado');
        $this->assertContains('▶ Beto R. inició «Arreglar caño»', $this->titulos($ana));
        $vista = $this->ver($ana, $c);
        $this->assertNotNull($vista['contacto']);
        $this->assertSame('Beto Ramos', $vista['conversacion']['otro']['nombre']);
        $this->assertSame('acordado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));

        // Ya empezó: cancelar pide motivo y la comisión no vuelve sola.
        $this->paso($ana, $a['id'], 'cancelar', 400)->assertJsonPath('campos.motivo', 'El trabajo ya empezó: cuéntale a la otra persona por qué cancelas');
        $this->paso($ana, $a['id'], 'cancelar', 200, ['motivo' => 'No vino el día acordado'])->assertJsonPath('devuelto', false);
        $this->assertSame(250, $this->saldo($beto));
        $this->assertStringContainsString('la comisión no se devuelve sola', end($this->ver($beto, $c)['mensajes'])['texto']);
        $this->assertSame('publicado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));

        // El profesional pide la devolución con un reporte; la administración la revisa.
        $this->actingAs($ana)->postJson('/api/cachuelo/reportes', ['motivo' => 'devolucion', 'acuerdoId' => $a['id'], 'detalle' => 'x'], self::H)->assertStatus(403);
        $this->actingAs($beto)->postJson('/api/cachuelo/reportes', ['motivo' => 'devolucion', 'acuerdoId' => $a['id']], self::H)->assertStatus(400);
        $rep = $this->postJson('/api/cachuelo/reportes', ['motivo' => 'devolucion', 'acuerdoId' => $a['id'], 'detalle' => 'Fui y el cliente no estaba.'], self::H)->assertStatus(201)->json('id');
        $this->postJson('/api/cachuelo/reportes', ['motivo' => 'devolucion', 'acuerdoId' => $a['id'], 'detalle' => 'Otra vez'], self::H)->assertStatus(409);
        $this->getJson('/api/admin/cachuelo/reportes', self::H)->assertStatus(401);
        $this->getJson('/api/admin/cachuelo/reportes', self::ADMIN)->assertOk()->assertJsonPath('pendientes', 1)->assertJsonPath('reportes.0.objeto', 'acuerdo');
        $detalle = $this->getJson("/api/admin/cachuelo/reportes/{$rep}", self::ADMIN)->assertOk()->json();
        $this->assertSame(['Beto Ramos', 'Ana Pérez', 'cancelado'], [$detalle['quien']['nombre'], $detalle['reportado']['nombre'], $detalle['acuerdo']['estado']]);
        $this->assertNotNull($detalle['acuerdo']['iniciadoEn']);
        $this->assertNotEmpty($detalle['mensajes']);
        $this->postJson("/api/admin/cachuelo/reportes/{$rep}/resolver", ['estado' => 'resuelto', 'devolver' => true], self::ADMIN)->assertStatus(400);
        $this->postJson("/api/admin/cachuelo/reportes/{$rep}/resolver", ['estado' => 'resuelto', 'devolver' => true, 'respuesta' => 'Te devolvimos la comisión.'], self::ADMIN)
            ->assertOk()->assertJsonPath('reporte.estado', 'resuelto')->assertJsonPath('reporte.acciones', ['devolver']);
        $this->assertSame(1000, $this->saldo($beto));
        $this->assertTrue((bool) DB::table('acuerdos')->where('id', $a['id'])->value('devuelto'));
        $this->assertContains('💸 Te devolvimos la comisión', $this->titulos($beto));
        $this->assertContains('🛡️ Revisamos tu reporte', $this->titulos($beto));
        $this->postJson("/api/admin/cachuelo/reportes/{$rep}/resolver", ['estado' => 'resuelto', 'devolver' => true, 'respuesta' => 'Otra vez'], self::ADMIN)->assertStatus(409);
        $this->assertSame(1000, $this->saldo($beto));

        // Segundo acuerdo: «Terminado» directo (sin «Iniciar») y el cliente confirma.
        $p = $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", ['precio' => 100, 'formaPago' => 'fijo'], self::H)->assertStatus(201)->json('id');
        $a2 = $this->actingAs($ana)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$p}/aceptar", [], self::H)->assertOk()->json();
        $this->paso($ana, $a2['id'], 'entregar', 403);
        $e = $this->paso($beto, $a2['id'], 'entregar')->assertJsonPath('estado', 'entregado')->json();
        $this->assertNotNull($e['iniciadoEn']);
        $this->assertNotNull($e['confirmarAntes']);
        $this->assertContains('📦 Beto R. terminó «Arreglar caño»', $this->titulos($ana));
        $this->paso($beto, $a2['id'], 'iniciar', 409);
        $this->paso($ana, $a2['id'], 'confirmar')->assertJsonPath('estado', 'completado')->assertJsonPath('completadoPor', 'cliente');
        $this->assertSame('completado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $this->assertStringStartsWith('✅ Ana P. confirmó que el trabajo se completó.', end($this->ver($beto, $c)['mensajes'])['texto']);
        $this->assertContains('⭐ «Arreglar caño» se completó: califica a Ana P.', $this->titulos($beto));
        $this->paso($ana, $a2['id'], 'cancelar', 409);
        $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", ['precio' => 90, 'formaPago' => 'fijo'], self::H)->assertStatus(409);
        $vista = $this->ver($beto, $c);
        $this->assertNotNull($vista['contacto']);
        $this->assertNull($vista['conversacion']['motivo']);
        $this->assertTrue($vista['resenas']['puedo']);
        $lista = $this->actingAs($ana)->getJson('/api/cachuelo/conversaciones', self::H)->json('conversaciones.0');
        $this->assertSame(['completado', 'Beto Ramos'], [$lista['acuerdo'], $lista['otro']['nombre']]);
    }

    public function test_cancelar_antes_de_iniciar_devuelve_y_la_entrega_sin_respuesta_se_completa_sola(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $this->recargar($beto, 500);
        [$t, $c, $a] = $this->acuerdo($ana, $beto, 100);
        $this->paso($ana, $a['id'], 'cancelar')->assertJsonPath('devuelto', true);
        $this->assertSame(500, $this->saldo($beto));
        $this->assertContains('✖ Ana P. canceló el acuerdo de «Arreglar caño»', $this->titulos($beto));

        $p = $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", ['precio' => 100, 'formaPago' => 'fijo'], self::H)->json('id');
        $a2 = $this->actingAs($ana)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$p}/aceptar", [], self::H)->assertOk()->json();
        $this->paso($beto, $a2['id'], 'iniciar');
        $this->paso($beto, $a2['id'], 'entregar');
        $this->travel(6)->days();
        $this->artisan('cachuelo:mantenimiento')->assertSuccessful();
        $this->assertSame('entregado', DB::table('acuerdos')->where('id', $a2['id'])->value('estado'));
        $this->travel(2)->days();
        // Aunque el cron se atrase, abrir la conversación lo completa.
        $vista = $this->ver($beto, $c);
        $this->assertSame(['completado', 'sistema'], [$vista['acuerdo']['estado'], $vista['acuerdo']['completadoPor']]);
        $this->assertStringStartsWith('✅ Pasaron 7 días', end($vista['mensajes'])['texto']);
        $this->assertSame('completado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $this->assertSame(0, (int) DB::table('acuerdos')->where('id', $a2['id'])->value('devuelto'));
    }

    public function test_resenas_ciegas_respuesta_y_calificaciones(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $carla = $this->profesional('Carla Díaz');
        $this->recargar($beto, 2000);
        [$t, $c, $a] = $this->acuerdo($ana, $beto, 100);
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 5], self::H)->assertStatus(409);
        $this->paso($beto, $a['id'], 'entregar');
        $this->paso($ana, $a['id'], 'confirmar');

        // Ana califica primero: su reseña espera a la de Beto (o al plazo).
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 5, 'etiquetas' => ['pago-puntual']], self::H)->assertStatus(400);
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 6], self::H)->assertStatus(400);
        $r1 = $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena",
            ['estrellas' => 5, 'etiquetas' => ['puntual', 'recomendado'], 'texto' => 'Muy prolijo, llegó a la hora.'], self::H)
            ->assertStatus(201)->assertJsonPath('publicada', false)->json();
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 4], self::H)->assertStatus(409);
        $this->actingAs($carla)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 1], self::H)->assertStatus(404);
        $vista = $this->ver($beto, $c);
        $this->assertSame([null, true, true], [$vista['resenas']['deOtro'], $vista['resenas']['otroEscribio'], $vista['resenas']['puedo']]);
        $this->assertContains('⭐ Ana P. ya te calificó por «Arreglar caño»', $this->titulos($beto));
        $this->assertSame(0, $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->json('calificacion.total'));
        $this->actingAs($beto)->postJson("/api/cachuelo/resenas/{$r1['id']}/respuesta", ['texto' => '¡Gracias!'], self::H)->assertStatus(409);

        // Beto califica: se publican las dos.
        $this->actingAs($beto)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 4, 'etiquetas' => ['pago-puntual']], self::H)
            ->assertStatus(201)->assertJsonPath('publicada', true);
        $perfil = $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->assertOk()->json();
        $this->assertSame(['promedio' => 5, 'total' => 1, 'completados' => 1], $perfil['calificacion']);
        $this->assertSame(['puntual', 'recomendado'], $perfil['resenas']['resenas'][0]['etiquetas']);
        $this->assertSame('Ana P.', $perfil['resenas']['resenas'][0]['autor']['nombre']);
        // Quien mira sabe cuáles escribió (la página no le ofrece reportarlas) y cuáles son sobre sí.
        $this->assertSame([false, true], [$perfil['resenas']['resenas'][0]['mia'], $perfil['resenas']['resenas'][0]['paraMi']]);
        $deAna = $this->actingAs($ana)->getJson("/api/cachuelo/profesionales/{$beto->id}/resenas", self::H)->assertOk()->json('resenas.0');
        $this->assertSame([true, false], [$deAna['mia'], $deAna['paraMi']]);
        $this->assertSame(1, $perfil['resenas']['desglose'][5]);
        $this->assertSame('Muy prolijo, llegó a la hora.', $this->ver($beto, $c)['resenas']['deOtro']['texto']);

        // Beto responde una vez, en público.
        $this->actingAs($ana)->postJson("/api/cachuelo/resenas/{$r1['id']}/respuesta", ['texto' => 'Yo no'], self::H)->assertStatus(404);
        $this->actingAs($beto)->postJson("/api/cachuelo/resenas/{$r1['id']}/respuesta", ['texto' => '¡Gracias, Ana!'], self::H)->assertOk()->assertJsonPath('respuesta', '¡Gracias, Ana!');
        $this->actingAs($beto)->postJson("/api/cachuelo/resenas/{$r1['id']}/respuesta", ['texto' => 'Otra'], self::H)->assertStatus(409);
        $this->assertContains('💬 Beto R. respondió a tu reseña', $this->titulos($ana));
        $mias = $this->actingAs($ana)->getJson('/api/cachuelo/resenas', self::H)->assertOk()->json();
        $this->assertSame([0, 1, 1], [count($mias['pendientes']), count($mias['recibidas']), count($mias['escritas'])]);
        $this->assertSame('¡Gracias, Ana!', $mias['escritas'][0]['respuesta']);
        $this->assertSame(4.0, (float) $mias['calificacion']['cliente']['promedio']);

        // La calificación del cliente se ve en sus trabajos y la del profesional en «cerca de ti».
        $t2 = $this->publicar($ana, ['titulo' => 'Pintar una pared']);
        $this->assertSame(4, $this->actingAs($carla)->getJson("/api/cachuelo/trabajos/{$t2['id']}", self::H)->json('cliente.calificacion.promedio'));
        $cerca = collect($this->actingAs($ana)->getJson('/api/cachuelo/profesionales?lugar='.urlencode(self::MIRAFLORES), self::H)->json('profesionales'))->keyBy('id');
        $this->assertSame(5, $cerca[$beto->id]['calificacion']['promedio']);
        $this->assertNull($cerca[$carla->id]['calificacion']['promedio']);

        // Si solo califica uno, se publica al terminar el plazo; después ya no se puede calificar.
        $this->recargar($carla, 500);
        [, $c2, $b] = $this->acuerdo($ana, $carla, 50, $t2);
        $this->paso($ana, $b['id'], 'confirmar');
        $this->actingAs($carla)->postJson("/api/cachuelo/acuerdos/{$b['id']}/resena", ['estrellas' => 2, 'texto' => 'No pagó lo acordado.'], self::H)->assertStatus(201);
        $this->assertSame(1, $this->actingAs($ana)->getJson('/api/cachuelo/resenas', self::H)->json('porPublicar'));
        $this->travel(15)->days();
        $this->assertSame(3.0, (float) $this->actingAs($ana)->getJson('/api/cachuelo/resenas', self::H)->json('calificacion.cliente.promedio'));
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$b['id']}/resena", ['estrellas' => 1], self::H)->assertStatus(409);
        $this->assertSame(0, count($this->actingAs($ana)->getJson('/api/cachuelo/resenas', self::H)->json('pendientes')));
        $this->assertFalse($this->ver($ana, $c2)['resenas']['puedo']);
    }

    public function test_notificaciones_y_alertas_de_trabajos_cerca(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $carla = $this->profesional('Carla Díaz', self::SURCO, ['alertas' => false]);
        $dani = $this->profesional('Dani Torres', self::MIRAFLORES, ['rubro' => 'tecnologia']);
        $eva = $this->profesional('Eva Quispe', self::AREQUIPA);
        foreach ([$beto, $carla, $dani, $eva] as $u) {
            $this->recargar($u, 100);
        }
        $fabi = $this->profesional('Fabi León');
        $t = $this->publicar($ana);

        // Solo Beto: Carla apagó las alertas, Dani es de otro rubro, Eva está lejos y Fabi no tiene saldo.
        $this->assertSame(['📣 Trabajo nuevo cerca: Arreglar caño'], $this->titulos($beto));
        $this->assertSame([[], [], [], []], [$this->titulos($carla), $this->titulos($dani), $this->titulos($eva), $this->titulos($fabi)]);
        $n = $this->actingAs($beto)->getJson('/api/cachuelo/notificaciones', self::H)->assertOk()->json('notificaciones.0');
        $this->assertSame(["/t/{$t['id']}", false], [$n['url'], $n['leida']]);
        $this->getJson('/api/cachuelo/conversaciones/no-leidos', self::H)->assertOk()->assertJsonPath('notificaciones', 1);

        // Leer una o todas.
        $this->actingAs($beto)->postJson('/api/cachuelo/trabajos/'.$t['id'].'/conversacion', [], self::H)->assertStatus(201);
        $this->assertSame(1, $this->actingAs($ana)->getJson('/api/cachuelo/notificaciones', self::H)->json('noLeidas'));
        $this->actingAs($beto)->postJson('/api/cachuelo/notificaciones/leidas', ['id' => $n['id']], self::H)->assertOk()->assertJsonPath('noLeidas', 0);
        $this->actingAs($ana)->postJson('/api/cachuelo/notificaciones/leidas', ['id' => $n['id']], self::H)->assertOk()->assertJsonPath('noLeidas', 1);
        $this->actingAs($ana)->postJson('/api/cachuelo/notificaciones/leidas', [], self::H)->assertOk()->assertJsonPath('noLeidas', 0);

        // Las de más de 90 días se borran con la tarea programada.
        $this->travel(91)->days();
        $this->artisan('cachuelo:mantenimiento')->assertSuccessful();
        $this->assertSame(0, DB::table('notificaciones')->count());
    }

    public function test_reportes_retirar_ocultar_y_suspender(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos');
        $carla = $this->profesional('Carla Díaz');
        $t = $this->publicar($ana);

        // Validaciones del reporte.
        $this->actingAs($ana)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'trabajoId' => $t['id']], self::H)->assertStatus(409);
        $this->actingAs($ana)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'perfilId' => $ana->id], self::H)->assertStatus(409);
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'spam', 'trabajoId' => $t['id']], self::H)->assertStatus(400);
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa'], self::H)->assertStatus(400);
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'trabajoId' => $t['id'], 'perfilId' => $ana->id], self::H)->assertStatus(400);
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'otro', 'trabajoId' => $t['id']], self::H)->assertStatus(400);
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'devolucion', 'trabajoId' => $t['id'], 'detalle' => 'x'], self::H)->assertStatus(400);
        $rep = $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'trabajoId' => $t['id'], 'detalle' => 'Pide un adelanto por Yape.'], self::H)
            ->assertStatus(201)->json('id');
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'trabajoId' => $t['id']], self::H)->assertStatus(409);
        // Reportar su perfil es otra cosa (no choca con el de la publicación).
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'perfilId' => $ana->id], self::H)->assertStatus(201);

        // La administración retira la publicación y suspende a Ana.
        $this->postJson("/api/admin/cachuelo/reportes/{$rep}/resolver", ['estado' => 'resuelto', 'ocultar' => true, 'respuesta' => 'Listo'], self::ADMIN)->assertStatus(409);
        $this->postJson("/api/admin/cachuelo/reportes/{$rep}/resolver", ['estado' => 'resuelto', 'retirar' => true, 'suspender' => true,
            'motivoSuspension' => 'Pedir pagos por adelantado', 'respuesta' => 'Retiramos la publicación. Gracias por avisar.'], self::ADMIN)
            ->assertOk()->assertJsonPath('reporte.acciones', ['retirar', 'suspender'])->assertJsonPath('reportado.suspension', 'Pedir pagos por adelantado');
        $this->assertSame('cerrado', DB::table('trabajos')->where('id', $t['id'])->value('estado'));
        $this->assertContains('Retiramos tu publicación «Arreglar caño»', $this->titulos($ana));
        $this->assertContains('🛡️ Revisamos tu reporte', $this->titulos($carla));
        $this->actingAs($ana)->postJson('/api/cachuelo/trabajos', ['titulo' => 'Otro trabajo', 'rubro' => 'oficios', 'ubicacion' => ['placeId' => self::MIRAFLORES]], self::H)
            ->assertStatus(403)->assertJsonPath('error', fn ($e) => str_contains($e, 'Pedir pagos por adelantado'));
        // Mirar sí puede.
        $this->actingAs($ana)->getJson('/api/cachuelo/mis-trabajos', self::H)->assertOk();

        // Un profesional suspendido no aparece ni recibe invitaciones; al levantarla, vuelve.
        $t2 = $this->publicar($carla, ['titulo' => 'Cambiar foco']);
        $this->postJson("/api/admin/cachuelo/usuarios/{$beto->id}/suspension", ['suspender' => true, 'motivo' => 'Prueba'], self::ADMIN)->assertOk();
        $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->assertStatus(404);
        $this->actingAs($carla)->postJson("/api/cachuelo/profesionales/{$beto->id}/invitar", ['trabajoId' => $t2['id']], self::H)->assertStatus(404);
        $this->assertNotContains($beto->id, array_column($this->actingAs($carla)->getJson('/api/cachuelo/profesionales?lugar='.urlencode(self::MIRAFLORES), self::H)->json('profesionales'), 'id'));
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$t2['id']}/conversacion", [], self::H)->assertStatus(403);
        $this->postJson("/api/admin/cachuelo/usuarios/{$beto->id}/suspension", ['suspender' => false], self::ADMIN)->assertOk();
        $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->assertOk();
        $this->assertContains('Ya puedes volver a usar Cachuelo', $this->titulos($beto));

        // Reseña ofensiva: se reporta y se oculta.
        $this->recargar($beto, 1000);
        [, , $a] = $this->acuerdo($carla, $beto, 100, $t2);
        $this->paso($carla, $a['id'], 'confirmar');
        $r = $this->actingAs($carla)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 1, 'texto' => 'Insulto'], self::H)->json('id');
        $this->actingAs($beto)->postJson("/api/cachuelo/acuerdos/{$a['id']}/resena", ['estrellas' => 5], self::H)->assertStatus(201);
        $this->assertSame(1, $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->json('calificacion.total'));
        $this->actingAs($carla)->postJson('/api/cachuelo/reportes', ['motivo' => 'ofensivo', 'resenaId' => $r], self::H)->assertStatus(409);
        $rep2 = $this->actingAs($beto)->postJson('/api/cachuelo/reportes', ['motivo' => 'ofensivo', 'resenaId' => $r], self::H)->assertStatus(201)->json('id');
        $this->getJson('/api/admin/cachuelo/reportes?estado=recibido', self::ADMIN)->assertOk()->assertJsonPath('pendientes', 2);
        $this->postJson("/api/admin/cachuelo/reportes/{$rep2}/resolver", ['estado' => 'resuelto', 'ocultar' => true, 'respuesta' => 'Ocultamos la reseña.'], self::ADMIN)->assertOk();
        $this->assertSame(0, $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->json('calificacion.total'));
        $this->getJson('/api/admin/cachuelo/reportes?estado=resuelto', self::ADMIN)->assertOk()->assertJsonCount(2, 'reportes');
    }
}
