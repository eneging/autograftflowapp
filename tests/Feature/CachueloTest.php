<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** API de Cachuelo: perfil, publicar y administrar trabajos, feed por cercanía, guardados, profesionales, alcance estimado y portafolio. */
class CachueloTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const LIMA = 'PE/lima/lima-metropolitana';

    private const MIRAFLORES = self::LIMA.'/miraflores';

    private const SURCO = self::LIMA.'/santiago-de-surco';

    private const BARRANCO = self::LIMA.'/barranco';

    private const SJL = self::LIMA.'/san-juan-de-lurigancho';

    private const CAYMA = 'PE/arequipa/arequipa/cayma';

    private const ALMAGRO = 'AR/autonomous-city-of-buenos-aires/almagro';

    protected function setUp(): void
    {
        parent::setUp();
        // La migración no carga el catálogo en las pruebas (tarda): solo los países que se usan aquí.
        Geo::cargarCatalogo(['PE', 'AR']);
    }

    private function usuario(string $nombre, bool $invitado = false): User
    {
        $cuenta = DB::table('cuentas')->insertGetId(['nombre' => $nombre, 'invitado' => $invitado, 'created_at' => now(), 'updated_at' => now()]);
        return User::create(['cuenta_id' => $cuenta, 'name' => $nombre, 'email' => uniqid().'@ejemplo.test', 'password' => 'clave-de-prueba']);
    }

    /** Un profesional con saldo: sin él no vería los anuncios (AnunciosTest). */
    private function profesional(string $nombre, string $lugar, array $mas = []): User
    {
        $u = $this->usuario($nombre);
        Saldo::acreditar($u->cuenta_id, $u->id, 500, 'ajuste', 'Prueba', 'prueba:'.uniqid());
        $this->actingAs($u)->putJson('/api/cachuelo/perfil', ['modo' => 'profesional', 'oficio' => 'Gasfitero', 'rubro' => 'oficios',
            'ubicacion' => ['placeId' => $lugar], ...$mas], self::H)->assertOk();
        return $u;
    }

    private function publicar(User $u, array $datos, int $estado = 201): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->postJson('/api/cachuelo/trabajos', ['titulo' => 'Arreglar caño', 'rubro' => 'oficios', ...$datos], self::H)->assertStatus($estado);
    }

    private function feed(?User $u, array $q = []): array
    {
        if ($u) {
            $this->actingAs($u);
        } else {
            $this->app['auth']->forgetGuards();
        }
        return $this->getJson('/api/cachuelo/trabajos?'.http_build_query($q), self::H)->assertOk()->json();
    }

    public function test_perfil_profesional_o_cliente(): void
    {
        $u = $this->usuario('Beto Ramos');
        $this->getJson('/api/cachuelo/perfil', self::H)->assertStatus(401);
        $this->actingAs($u)->getJson('/api/cachuelo/perfil', self::H)->assertOk()
            ->assertJsonPath('modo', 'cliente')->assertJsonPath('ubicacion', null)->assertJsonPath('radioKm', 15)->assertJsonPath('habilidades', []);

        // Profesional: oficio, rubro y lugar obligatorios.
        $this->putJson('/api/cachuelo/perfil', ['modo' => 'profesional'], self::H)->assertStatus(400)
            ->assertJsonPath('campos.oficio', 'Escribe tu oficio o lo que haces')->assertJsonPath('campos.rubro', 'Elige tu rubro');
        $this->putJson('/api/cachuelo/perfil', ['modo' => 'profesional', 'oficio' => 'Gasfitero', 'rubro' => 'oficios'], self::H)
            ->assertStatus(400)->assertJsonStructure(['campos' => ['ubicacion']]);

        $p = $this->putJson('/api/cachuelo/perfil', [
            'modo' => 'profesional', 'oficio' => "  Gasfitero\tcertificado ", 'rubro' => 'oficios', 'tarifaDesde' => '35.5',
            'habilidades' => ['Tuberías', 'tuberias', '', 'Termas'], 'telefono' => '+51 987 654 321', 'verificado' => true,
            'ubicacion' => ['placeId' => self::MIRAFLORES, 'lat' => -12.12134, 'lng' => -77.03021],
        ], self::H)->assertOk()->json();
        $this->assertSame('Gasfitero certificado', $p['oficio']);
        $this->assertSame(35.5, $p['tarifaDesde']);
        $this->assertSame(['Tuberías', 'Termas'], $p['habilidades']);
        $this->assertSame(['placeId' => self::MIRAFLORES, 'lat' => -12.121, 'lng' => -77.03], $p['ubicacion']);
        $this->assertSame('Miraflores, Lima', $p['lugarTexto']);
        $this->assertFalse($p['verificado'], 'verificado no lo cambia la persona');

        // Lo que no se envía se conserva; el radio va de 2 a 50 (0: sin límite).
        $this->putJson('/api/cachuelo/perfil', ['radioKm' => 1], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['radioKm']]);
        $this->putJson('/api/cachuelo/perfil', ['radioKm' => 0, 'aceptaRemoto' => false], self::H)->assertOk()
            ->assertJsonPath('radioKm', 0)->assertJsonPath('aceptaRemoto', false)->assertJsonPath('oficio', 'Gasfitero certificado')
            ->assertJsonPath('ubicacion.placeId', self::MIRAFLORES);
        $this->putJson('/api/cachuelo/perfil', ['telefono' => 'llámame'], self::H)->assertStatus(400)->assertJsonPath('campos.telefono', 'Escribe un teléfono válido');
        $this->putJson('/api/cachuelo/perfil', ['ubicacion' => ['placeId' => 'PE/no-existe']], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['ubicacion']]);

        // Las antiguas cuentas de invitado no tienen perfil.
        $this->actingAs($this->usuario('Invitado', true))->putJson('/api/cachuelo/perfil', ['modo' => 'cliente'], self::H)->assertStatus(403);
    }

    public function test_publicar_editar_cerrar_y_eliminar(): void
    {
        $ana = $this->usuario('Ana Pérez Soto');
        $this->publicar($ana, [], 400)->assertJsonPath('campos.ubicacion', 'Elige dónde es el trabajo');
        $this->publicar($ana, ['titulo' => 'Ay', 'rubro' => 'nada', 'ubicacion' => ['placeId' => self::SURCO]], 400)
            ->assertJsonStructure(['campos' => ['titulo', 'rubro']]);
        // «Solo mi distrito» no corresponde a una provincia ni a una ciudad de Buenos Aires.
        $this->publicar($ana, ['ubicacion' => ['placeId' => self::LIMA], 'alcance' => 'distrito'], 400)->assertJsonStructure(['campos' => ['alcance']]);
        $this->publicar($ana, ['ubicacion' => ['placeId' => self::ALMAGRO], 'alcance' => 'distrito'], 400)->assertJsonStructure(['campos' => ['alcance']]);

        $t = $this->publicar($ana, [
            'descripcion' => "Gotea el caño de la cocina.\n\n\n\nUrgente.", 'presupuesto' => 80, 'formaPago' => 'fijo', 'urgencia' => 'hoy',
            'ubicacion' => ['placeId' => self::SURCO, 'lat' => -12.1451, 'lng' => -77.0052], 'alcance' => 'provincia',
            'direccion' => 'Av. Caminos del Inca 123', 'direccionVisible' => 'privada',
        ])->json();
        $this->assertSame("Gotea el caño de la cocina.\n\nUrgente.", $t['descripcion']);
        $this->assertSame(['placeId' => self::SURCO], $t['ubicacion'], 'los trabajos no guardan GPS');
        $this->assertSame('Todo Lima Metropolitana (provincia)', $t['alcanceTexto']);
        $this->assertSame('Santiago de Surco, Lima', $t['lugarTexto']);
        $this->assertEquals(80, $t['presupuesto']);
        $this->assertSame('Av. Caminos del Inca 123', $t['direccion'], 'quien publica ve su dirección');
        $this->assertSame('Ana Pérez Soto', $t['cliente']['nombre']);
        $this->assertTrue($t['esMio']);
        $this->assertNull($t['cercania']);
        $fila = DB::table('trabajos')->find($t['id']);
        $this->assertSame([self::LIMA, self::LIMA, 'PE/lima', -12.145], [$fila->area_id, $fila->provincia_id, $fila->region_id, (float) $fila->lat]);

        // Otra persona: nombre corto y sin la dirección privada.
        $beto = $this->profesional('Beto Ramos', self::MIRAFLORES);
        $visto = $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertOk()->json();
        $this->assertSame('Ana P.', $visto['cliente']['nombre']);
        $this->assertArrayNotHasKey('direccion', $visto);
        $this->assertFalse($visto['esMio']);
        $this->assertSame('cerca', $visto['cercania']['franja']);
        $this->assertContains('urgente', $visto['razones']);
        $this->assertContains('de tu rubro', $visto['razones']);
        $this->assertContains('buscan en tu zona', $visto['razones']);

        // Solo quien publicó puede editar, cerrar o eliminar.
        $this->putJson("/api/cachuelo/trabajos/{$t['id']}", ['titulo' => 'Mío'], self::H)->assertStatus(404);
        $this->postJson("/api/cachuelo/trabajos/{$t['id']}/cerrar", [], self::H)->assertStatus(404);
        $this->deleteJson("/api/cachuelo/trabajos/{$t['id']}", [], self::H)->assertStatus(404);

        // Editar cambia solo lo enviado. «A convenir» quita el monto; remoto busca en todo el país.
        $e = $this->actingAs($ana)->putJson("/api/cachuelo/trabajos/{$t['id']}", ['titulo' => 'Arreglar caño de cocina', 'direccionVisible' => 'publica'], self::H)
            ->assertOk()->json();
        $this->assertEquals(['Arreglar caño de cocina', 80, 'provincia', 'publica'], [$e['titulo'], $e['presupuesto'], $e['alcance'], $e['direccionVisible']]);
        $e = $this->putJson("/api/cachuelo/trabajos/{$t['id']}", ['formaPago' => 'convenir', 'modalidad' => 'remoto'], self::H)->assertOk()->json();
        $this->assertSame([null, 'pais', 'Remoto · desde cualquier lugar'], [$e['presupuesto'], $e['alcance'], $e['alcanceTexto']]);
        $this->assertSame('Av. Caminos del Inca 123', $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->json('direccion'), 'dirección pública');

        // Cerrado: deja de verse para los demás y ya no se edita.
        $this->actingAs($ana)->postJson("/api/cachuelo/trabajos/{$t['id']}/cerrar", [], self::H)->assertOk()->assertJsonPath('estado', 'cerrado');
        $this->putJson("/api/cachuelo/trabajos/{$t['id']}", ['titulo' => 'Otra vez'], self::H)->assertStatus(409);
        $this->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertOk()->assertJsonPath('estado', 'cerrado');
        $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$t['id']}", self::H)->assertStatus(404);
        $this->assertCount(1, $this->actingAs($ana)->getJson('/api/cachuelo/mis-trabajos', self::H)->json('trabajos'));

        $this->deleteJson("/api/cachuelo/trabajos/{$t['id']}", [], self::H)->assertOk();
        $this->assertSame(0, DB::table('trabajos')->count());

        // Invitados: no publican. Límite de trabajos abiertos.
        $this->publicar($this->usuario('Invitado', true), ['ubicacion' => ['placeId' => self::SURCO]], 403);
        DB::table('trabajos')->insert(array_fill(0, 20, [...$this->filaTrabajo($ana), 'created_at' => now()]));
        $this->publicar($ana, ['ubicacion' => ['placeId' => self::SURCO]], 409);
    }

    /** Un trabajo publicado en Surco (para llenar la base sin pasar por la API). */
    private function filaTrabajo(User $u): array
    {
        $ub = ['placeId' => self::SURCO];
        return ['user_id' => $u->id, 'titulo' => 'Trabajo', 'descripcion' => '', 'rubro' => 'otro', 'tipo' => 'ocasional', 'modalidad' => 'presencial',
            'forma_pago' => 'convenir', 'urgencia' => 'semana', ...Geo::columnas($ub), 'alcance' => 'distrito', 'area_id' => self::SURCO,
            'alcance_texto' => 'Solo Santiago de Surco (distrito)', 'estado' => 'publicado'];
    }

    public function test_feed_por_cercania_radio_remotos_y_prioridad(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos', self::MIRAFLORES, ['radioKm' => 15]);
        $id = fn (array $datos) => $this->publicar($ana, $datos)->json('id');
        $enMiraflores = $id(['titulo' => 'En Miraflores', 'ubicacion' => ['placeId' => self::MIRAFLORES], 'presupuesto' => 50, 'formaPago' => 'fijo']);
        $enBarranco = $id(['titulo' => 'En Barranco', 'ubicacion' => ['placeId' => self::BARRANCO], 'rubro' => 'limpieza', 'presupuesto' => 300, 'formaPago' => 'fijo']);
        $enSjl = $id(['titulo' => 'En SJL', 'ubicacion' => ['placeId' => self::SJL]]);
        $caymaDistrito = $id(['titulo' => 'Cayma, solo distrito', 'ubicacion' => ['placeId' => self::CAYMA]]);
        $caymaPais = $id(['titulo' => 'Cayma, todo el Perú', 'ubicacion' => ['placeId' => self::CAYMA], 'alcance' => 'pais']);
        $remoto = $id(['titulo' => 'Diseñar logo', 'rubro' => 'diseno', 'modalidad' => 'remoto', 'ubicacion' => ['placeId' => self::CAYMA]]);
        $argentina = $id(['titulo' => 'En Almagro', 'ubicacion' => ['placeId' => self::ALMAGRO], 'alcance' => 'ciudad']);
        $cerrado = $id(['titulo' => 'Cerrado', 'ubicacion' => ['placeId' => self::MIRAFLORES]]);
        $this->actingAs($ana)->postJson("/api/cachuelo/trabajos/{$cerrado}/cerrar", [], self::H)->assertOk();
        // Los suyos no le aparecen.
        $this->publicar($beto, ['titulo' => 'Trabajo mío', 'ubicacion' => ['placeId' => self::MIRAFLORES]]);

        $f = $this->feed($beto);
        $franjas = array_column(array_map(fn ($t) => ['id' => $t['id'], 'f' => $t['cercania']['franja']], $f['trabajos']), 'f', 'id');
        $this->assertEquals([$enMiraflores => 'distrito', $enBarranco => 'cerca', $enSjl => 'ciudad', $caymaPais => 'pais', $remoto => 'remoto'],
            array_intersect_key($franjas, array_flip([$enMiraflores, $enBarranco, $enSjl, $caymaPais, $remoto])));
        $this->assertEqualsCanonicalizing([$enMiraflores, $enBarranco, $enSjl, $caymaPais, $remoto], array_keys($franjas));
        // Fuera del radio: Cayma «solo distrito» y Almagro.
        $this->assertSame(2, $f['ocultosPorRadio']);
        $this->assertSame(['placeId' => self::MIRAFLORES, 'lugarTexto' => 'Miraflores, Lima', 'radioKm' => 15, 'remotos' => true], $f['origen']);
        $this->assertSame($enMiraflores, $f['trabajos'][0]['id'], 'prioridad: primero su distrito');
        $this->assertSame('En tu distrito', $f['trabajos'][0]['cercania']['texto']);
        $this->assertArrayNotHasKey('lat', $f['trabajos'][0]);
        // Rumbo para el radar: Barranco queda al sur de Miraflores; en el mismo lugar o remoto, sin rumbo.
        $cercania = fn (int $id) => collect($f['trabajos'])->firstWhere('id', $id)['cercania'];
        $this->assertSame(166, $cercania($enBarranco)['rumbo']);
        $this->assertNull($cercania($enMiraflores)['rumbo']);
        $this->assertNull($cercania($remoto)['rumbo']);

        // Sin radio: todo, también Argentina («lejos»).
        $todo = $this->feed($beto, ['radio' => 0]);
        $this->assertSame(7, $todo['total']);
        $this->assertSame(0, $todo['ocultosPorRadio']);
        $this->assertSame('lejos', collect($todo['trabajos'])->firstWhere('id', $argentina)['cercania']['franja']);

        // Filtros y orden.
        $this->assertNotContains($remoto, array_column($this->feed($beto, ['remotos' => 0])['trabajos'], 'id'));
        $this->assertSame([$enBarranco], array_column($this->feed($beto, ['rubro' => 'limpieza'])['trabajos'], 'id'));
        $this->assertSame([$enSjl], array_column($this->feed($beto, ['q' => 'sjl'])['trabajos'], 'id'));
        // Tampoco distingue tildes, como en MySQL (en PostgreSQL lo hace App\Servicios\Buscar). SQLite, la base de las
        // pruebas, sí las distingue: esto se comprueba al correrlas sobre PostgreSQL o MySQL.
        if (DB::getDriverName() !== 'sqlite') {
            $this->assertSame([$remoto], array_column($this->feed($beto, ['q' => 'disenar'])['trabajos'], 'id'));
            $this->assertSame([$remoto], array_column($this->feed($beto, ['q' => 'DISEÑAR'])['trabajos'], 'id'));
        }
        $this->assertSame([$enBarranco, $enMiraflores], array_slice(array_column($this->feed($beto, ['orden' => 'precio-desc'])['trabajos'], 'id'), 0, 2));
        $this->assertSame([$enMiraflores, $enBarranco, $enSjl], array_slice(array_column($this->feed($beto, ['orden' => 'distancia'])['trabajos'], 'id'), 0, 3));
        $this->assertSame([$remoto, $caymaPais], array_slice(array_column($this->feed($beto, ['orden' => 'recientes'])['trabajos'], 'id'), 0, 2));
        $this->getJson('/api/cachuelo/trabajos?orden=raro', self::H)->assertStatus(400);

        // Sin sesión: desde un lugar elegido, o todo sin cercanía.
        $publico = $this->feed(null, ['lugar' => self::BARRANCO]);
        $this->assertSame('distrito', collect($publico['trabajos'])->firstWhere('id', $enBarranco)['cercania']['franja']);
        $sinLugar = $this->feed(null);
        $this->assertSame(8, $sinLugar['total'], 'sin ubicación: todos los publicados, también el de Beto (aunque sin cuenta solo se ve una muestra)');
        $this->assertNull(collect($sinLugar['trabajos'])->firstWhere('id', $enSjl)['cercania']);
        $this->assertSame('Beto R.', collect($sinLugar['trabajos'])->firstWhere('titulo', 'Trabajo mío')['cliente']['nombre']);
        $this->getJson('/api/cachuelo/trabajos?lugar=PE/no-existe', self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['lugar']]);
    }

    public function test_guardados(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $beto = $this->profesional('Beto Ramos', self::MIRAFLORES);
        $t = $this->publicar($ana, ['ubicacion' => ['placeId' => self::SURCO]])->json('id');
        $otro = $this->publicar($ana, ['titulo' => 'Pintar pared', 'ubicacion' => ['placeId' => self::SURCO]])->json('id');

        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$t}/guardado", [], self::H)->assertOk()->assertJsonPath('guardado', true);
        $this->postJson("/api/cachuelo/trabajos/{$t}/guardado", [], self::H)->assertOk();
        $this->assertSame([$t], array_column($this->getJson('/api/cachuelo/guardados', self::H)->json('trabajos'), 'id'));
        $this->assertTrue($this->getJson("/api/cachuelo/trabajos/{$t}", self::H)->json('guardado'));
        $soloGuardados = $this->feed($beto, ['guardados' => 1]);
        $this->assertSame([$t], array_column($soloGuardados['trabajos'], 'id'));
        $this->assertTrue($soloGuardados['trabajos'][0]['guardado']);
        $this->assertFalse(collect($this->feed($beto)['trabajos'])->firstWhere('id', $otro)['guardado']);

        // Cerrado: sale de la lista y ya no se puede guardar; eliminado: se borra el guardado.
        $this->actingAs($ana)->postJson("/api/cachuelo/trabajos/{$t}/cerrar", [], self::H)->assertOk();
        $this->actingAs($beto)->getJson('/api/cachuelo/guardados', self::H)->assertOk()->assertJsonPath('trabajos', []);
        $this->postJson("/api/cachuelo/trabajos/{$otro}/guardado", [], self::H)->assertOk();
        $this->deleteJson("/api/cachuelo/trabajos/{$otro}/guardado", [], self::H)->assertOk()->assertJsonPath('guardado', false);
        $this->postJson("/api/cachuelo/trabajos/{$t}/guardado", [], self::H)->assertStatus(404);
        $this->postJson('/api/cachuelo/trabajos/9999/guardado', [], self::H)->assertStatus(404);
        $this->actingAs($ana)->deleteJson("/api/cachuelo/trabajos/{$t}", [], self::H)->assertOk();
        $this->assertSame(0, DB::table('trabajos_guardados')->count());
    }

    public function test_profesionales_cercanos_y_alcance_estimado(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana)->putJson('/api/cachuelo/perfil', ['modo' => 'cliente', 'ubicacion' => ['placeId' => self::SURCO]], self::H)->assertOk();
        $beto = $this->profesional('Beto Ramos', self::MIRAFLORES, ['telefono' => '987654321', 'ubicacion' => ['placeId' => self::MIRAFLORES, 'lat' => -12.12, 'lng' => -77.03]]);
        $this->profesional('Carla Díaz', self::CAYMA, ['rubro' => 'limpieza', 'oficio' => 'Limpieza de casas']);
        $this->profesional('Dante Paz', self::SJL, ['aceptaRemoto' => false, 'radioKm' => 5]);

        $r = $this->actingAs($ana)->getJson('/api/cachuelo/profesionales?radio=50', self::H)->assertOk()->json();
        $this->assertSame(['Beto R.', 'Dante P.'], array_column($r['profesionales'], 'nombre'));
        $p = $r['profesionales'][0];
        // Distancia al centro de Miraflores (no a su GPS); sin coordenadas ni teléfono.
        $this->assertSame(round(Geo::haversine(['lat' => -12.145, 'lng' => -77.005], ['lat' => -12.122, 'lng' => -77.029]), 1), $p['km']);
        $this->assertSame($beto->id, $p['id']);
        $this->assertArrayNotHasKey('telefono', $p);
        $this->assertArrayNotHasKey('lat', $p);
        $this->assertSame(['Beto R.', 'Dante P.', 'Carla D.'], array_column($this->getJson('/api/cachuelo/profesionales?radio=0', self::H)->json('profesionales'), 'nombre'));
        $this->assertSame(['Carla D.'], array_column($this->getJson('/api/cachuelo/profesionales?radio=0&rubro=limpieza', self::H)->json('profesionales'), 'nombre'));
        $this->assertSame(['Carla D.'], array_column($this->getJson('/api/cachuelo/profesionales?radio=5&lugar='.self::CAYMA, self::H)->json('profesionales'), 'nombre'));
        // Un profesional no se ve a sí mismo.
        $this->assertNotContains('Beto R.', array_column($this->actingAs($beto)->getJson('/api/cachuelo/profesionales?radio=0', self::H)->json('profesionales'), 'nombre'));

        // Alcance estimado: Surco «solo distrito» llega a Beto (a 3.7 km, radio 15) pero no a Dante (radio 5, a más de 5 km) ni a Carla.
        $alcance = fn (array $q) => $this->actingAs($ana)->getJson('/api/cachuelo/alcance?'.http_build_query($q), self::H)->assertOk()->json();
        $this->assertSame(['total' => 1, 'mismoRubro' => 1], $alcance(['placeId' => self::SURCO, 'alcance' => 'distrito', 'rubro' => 'oficios']));
        // Todo Lima Metropolitana: también Dante (está dentro del área).
        $this->assertSame(['total' => 2, 'mismoRubro' => 0], $alcance(['placeId' => self::SURCO, 'alcance' => 'provincia', 'rubro' => 'limpieza']));
        $this->assertSame(['total' => 3, 'mismoRubro' => 1], $alcance(['placeId' => self::SURCO, 'alcance' => 'pais', 'rubro' => 'limpieza']));
        // Remoto: quienes aceptan remotos.
        $this->assertSame(['total' => 2, 'mismoRubro' => 1], $alcance(['placeId' => self::SURCO, 'modalidad' => 'remoto', 'rubro' => 'oficios']));
        $this->getJson('/api/cachuelo/alcance', self::H)->assertStatus(400);
    }

    /** Sube una foto con el cuerpo de la petición, como hace la página. */
    private function subirFoto(string $bytes, string $titulo = ''): \Illuminate\Testing\TestResponse
    {
        return $this->call('POST', '/api/cachuelo/portafolio?titulo='.rawurlencode($titulo), [], [], [],
            ['HTTP_X_AUTOGRAFLOW' => '1', 'CONTENT_TYPE' => 'image/png', 'HTTP_ACCEPT' => 'application/json'], $bytes);
    }

    public function test_portafolio_y_perfil_publico(): void
    {
        Storage::fake('local');
        config(['autograflow.cloudinary' => ['nube' => '', 'clave' => '', 'secreto' => '', 'carpeta' => '', 'api' => '']]);
        $png = file_get_contents(base_path('tests/fixtures/firma.png'));
        $beto = $this->profesional('Beto Ramos Díaz', self::MIRAFLORES, ['sobreMi' => 'Diez años de experiencia', 'habilidades' => ['Termas'], 'telefono' => '987654321']);

        $this->actingAs($beto);
        $foto = $this->subirFoto($png, "  Baño\nnuevo ")->assertStatus(201)->json();
        $this->assertSame('Baño nuevo', $foto['titulo']);
        $this->assertStringStartsWith("/api/cachuelo/portafolio/{$foto['id']}/imagen?v=", $foto['url']);
        $this->subirFoto('no es una imagen')->assertStatus(400);
        $this->subirFoto('')->assertStatus(400);
        $this->putJson("/api/cachuelo/portafolio/{$foto['id']}", ['titulo' => 'Baño remodelado'], self::H)->assertOk()->assertJsonPath('titulo', 'Baño remodelado');
        $this->assertCount(1, $this->getJson('/api/cachuelo/portafolio', self::H)->json('fotos'));

        // Perfil público: sin sesión, con nombre corto, sin teléfono ni coordenadas; la foto se ve.
        $this->app['auth']->forgetGuards();
        $pub = $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->assertOk()->json();
        $this->assertSame(['Beto R.', 'Gasfitero', 'Miraflores, Lima', ['Termas'], null], [$pub['nombre'], $pub['oficio'], $pub['lugarTexto'], $pub['habilidades'], $pub['km']]);
        $this->assertSame('Baño remodelado', $pub['portafolio'][0]['titulo']);
        $this->assertArrayNotHasKey('telefono', $pub);
        $this->assertFalse($pub['esMio']);
        $imagen = $this->get($pub['portafolio'][0]['url'], self::H)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertSame($png, $imagen->getContent());
        $this->assertStringContainsString('public', $imagen->headers->get('Cache-Control'));

        // Con sesión y ubicación: la distancia hasta el centro de su lugar.
        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana)->putJson('/api/cachuelo/perfil', ['modo' => 'cliente', 'ubicacion' => ['placeId' => self::SURCO]], self::H)->assertOk();
        $this->assertEqualsWithDelta(3.7, $this->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->json('km'), 0.1);
        // Solo su dueño cambia o quita sus fotos. Una cliente no tiene perfil público.
        $this->putJson("/api/cachuelo/portafolio/{$foto['id']}", ['titulo' => 'Mío'], self::H)->assertStatus(404);
        $this->deleteJson("/api/cachuelo/portafolio/{$foto['id']}", [], self::H)->assertStatus(404);
        $this->getJson("/api/cachuelo/profesionales/{$ana->id}", self::H)->assertStatus(404);

        // Si deja de trabajar como profesional, su perfil y sus fotos dejan de verse (él sigue viéndolas).
        $this->actingAs($beto)->putJson('/api/cachuelo/perfil', ['modo' => 'cliente'], self::H)->assertOk();
        $this->get($foto['url'], self::H)->assertOk();
        $this->actingAs($ana)->getJson("/api/cachuelo/profesionales/{$beto->id}", self::H)->assertStatus(404);
        $this->get($foto['url'], self::H)->assertStatus(404);

        // Hasta 12 fotos; quitar una borra también el archivo.
        $this->actingAs($beto);
        for ($i = 1; $i < 12; $i++) {
            $this->subirFoto($png)->assertStatus(201);
        }
        $this->subirFoto($png)->assertStatus(409);
        $this->assertCount(12, Storage::disk('local')->allFiles('imagenes'));
        $this->deleteJson("/api/cachuelo/portafolio/{$foto['id']}", [], self::H)->assertOk();
        $this->assertCount(11, Storage::disk('local')->allFiles('imagenes'));
    }
}
