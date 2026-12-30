<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Servicios especializados de Cachuelo (docs/plan-servicios.md): perfil de negocio y su verificación, «Mis servicios»,
 * la búsqueda por modalidad y distancia, y la solicitud, que reutiliza la conversación, el acuerdo y la comisión.
 */
class ServiciosTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const ADMIN = ['X-AutograFlow' => '1', 'Accept' => 'application/json', 'x-admin-password' => 'clave-admin-prueba'];

    private const LIMA = 'PE/lima/lima-metropolitana';

    // Distancias desde Surco (centro a centro): Barranco 1.9 km, Miraflores 3.7, Comas 21.5 y Puente Piedra 31.9.
    private const SURCO = self::LIMA.'/santiago-de-surco';

    private const MIRAFLORES = self::LIMA.'/miraflores';

    private const BARRANCO = self::LIMA.'/barranco';

    private const COMAS = self::LIMA.'/comas';

    private const PUENTE_PIEDRA = self::LIMA.'/puente-piedra';

    private const CAYMA = 'PE/arequipa/arequipa/cayma';

    /** Un RUC con dígito verificador válido (módulo 11 de SUNAT). */
    private const RUC = '20123456786';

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

    private function perfil(User $u, array $datos, int $estado = 200): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->putJson('/api/cachuelo/perfil', $datos, self::H)->assertStatus($estado);
    }

    private function cliente(string $nombre, string $lugar = self::SURCO): User
    {
        $u = $this->usuario($nombre);
        $this->perfil($u, ['modo' => 'cliente', 'ubicacion' => ['placeId' => $lugar]]);
        return $u;
    }

    private function profesional(string $nombre, string $lugar, array $mas = []): User
    {
        $u = $this->usuario($nombre);
        $this->perfil($u, ['modo' => 'profesional', 'oficio' => 'Gasfitero', 'rubro' => 'oficios', 'ubicacion' => ['placeId' => $lugar], ...$mas]);
        return $u;
    }

    /** Un negocio que ya pasó la verificación de la administración. */
    private function negocio(string $nombre, string $negocio, string $lugar = self::MIRAFLORES): User
    {
        $u = $this->profesional($nombre, $lugar, ['tipo' => 'negocio', 'nombreNegocio' => $negocio, 'ruc' => self::RUC, 'oficio' => 'Notaría', 'rubro' => 'tramites']);
        $this->actingAs($u)->postJson('/api/cachuelo/verificacion', ['detalle' => 'RUC activo y licencia municipal vigente.'], self::H)->assertOk();
        $this->postJson("/api/admin/cachuelo/verificaciones/{$u->id}", ['aprobar' => true], self::ADMIN)->assertOk();
        return $u;
    }

    private function servicio(User $u, array $datos, int $estado = 201): \Illuminate\Testing\TestResponse
    {
        return $this->actingAs($u)->postJson('/api/cachuelo/servicios', ['titulo' => 'Legalización de firmas', 'enLocal' => true, ...$datos], self::H)->assertStatus($estado);
    }

    private function buscar(?User $u, array $q = []): array
    {
        if ($u) {
            $this->actingAs($u);
        } else {
            $this->app['auth']->forgetGuards();
        }
        return $this->getJson('/api/cachuelo/servicios?'.http_build_query($q), self::H)->assertOk()->json();
    }

    private function titulos(array $r): array
    {
        return array_column($r['servicios'], 'titulo');
    }

    private function recargar(User $u, int $centavos): void
    {
        Saldo::acreditar($u->cuenta_id, $u->id, $centavos, 'ajuste', 'Prueba', 'prueba:'.uniqid());
    }

    public function test_un_negocio_se_muestra_solo_despues_de_verificarse(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $juan = $this->usuario('Juan Quispe');
        $base = ['modo' => 'profesional', 'oficio' => 'Notaría', 'rubro' => 'tramites', 'ubicacion' => ['placeId' => self::MIRAFLORES], 'tipo' => 'negocio'];

        // El nombre comercial es obligatorio y el RUC se comprueba con su dígito verificador.
        $this->perfil($juan, $base, 400)->assertJsonPath('campos.nombreNegocio', 'Escribe el nombre de tu negocio');
        $this->perfil($juan, [...$base, 'nombreNegocio' => 'Notaría Quispe', 'ruc' => '20123456789'], 400)->assertJsonStructure(['campos' => ['ruc']]);
        $this->perfil($juan, [...$base, 'tipo' => 'empresa', 'nombreNegocio' => 'Notaría Quispe'], 400)->assertJsonStructure(['campos' => ['tipo']]);
        $p = $this->perfil($juan, [...$base, 'nombreNegocio' => '  Notaría   Quispe ', 'ruc' => '20-1234567-86', 'horario' => 'Lun a vie 9:00 a 18:00',
            'direccion' => 'Av. Larco 123', 'direccionVisible' => 'publica', 'verificado' => true])->json();
        $this->assertSame(['negocio', 'Notaría Quispe', self::RUC, 'Lun a vie 9:00 a 18:00'], [$p['tipo'], $p['nombreNegocio'], $p['ruc'], $p['horario']]);
        $this->assertNull($p['verificacion']['estado']);
        $this->assertFalse($p['verificado'], 'verificado no lo cambia la persona');

        // Puede preparar sus servicios, pero nadie los ve todavía: ni el servicio, ni su perfil, ni en «Profesionales cerca».
        $s = $this->servicio($juan, ['precio' => 30, 'descripcion' => 'Con DNI vigente.', 'rubro' => 'tramites'])->json();
        $this->assertSame(0, $this->buscar($ana)['total']);
        $this->actingAs($ana)->getJson("/api/cachuelo/servicios/{$s['id']}", self::H)->assertStatus(404);
        $this->actingAs($ana)->getJson("/api/cachuelo/profesionales/{$juan->id}", self::H)->assertStatus(404);
        $this->assertSame([], $this->actingAs($ana)->getJson('/api/cachuelo/profesionales', self::H)->assertOk()->json('profesionales'));
        $mio = $this->actingAs($juan)->getJson("/api/cachuelo/servicios/{$s['id']}", self::H)->assertOk()->json();
        $this->assertTrue($mio['esMio']);
        $this->assertSame('Notaría Quispe', $mio['proveedor']['nombre']);
        $this->actingAs($juan)->getJson('/api/cachuelo/mis-servicios', self::H)->assertOk()->assertJsonPath('servicios.0.id', $s['id'])
            ->assertJsonPath('aviso', 'Pide la verificación de tu negocio: tus servicios aparecen en las búsquedas cuando la aprobamos.');
        $this->actingAs($juan)->getJson("/api/cachuelo/profesionales/{$juan->id}", self::H)->assertOk()->assertJsonPath('nombre', 'Notaría Quispe');
        // Tampoco escribe a clientes hasta que se apruebe.
        $t = $this->actingAs($ana)->postJson('/api/cachuelo/trabajos', ['titulo' => 'Legalizar un contrato', 'rubro' => 'tramites',
            'ubicacion' => ['placeId' => self::SURCO]], self::H)->assertStatus(201)->json();
        $this->actingAs($juan)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", [], self::H)->assertStatus(409)
            ->assertJsonPath('error', 'Tu negocio todavía no está verificado: podrás escribir a los clientes cuando lo aprobemos.');

        // Pide la verificación.
        $this->actingAs($juan)->postJson('/api/cachuelo/verificacion', ['detalle' => 'corto'], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['detalle']]);
        $this->actingAs($juan)->postJson('/api/cachuelo/verificacion', ['detalle' => 'RUC activo, licencia municipal y colegiatura del notario.'], self::H)
            ->assertOk()->assertJsonPath('verificacion.estado', 'pendiente');
        $this->actingAs($juan)->getJson('/api/cachuelo/mis-servicios', self::H)
            ->assertJsonPath('aviso', 'Estamos revisando tu negocio: tus servicios aparecerán en cuanto lo aprobemos.');

        // La administración: con su clave; rechazar pide una nota; aprobar lo muestra.
        $this->getJson('/api/admin/cachuelo/verificaciones', self::H)->assertStatus(401);
        $lista = $this->getJson('/api/admin/cachuelo/verificaciones', self::ADMIN)->assertOk()->assertJsonPath('pendientes', 1)->json();
        $this->assertSame([$juan->id, 'Notaría Quispe', self::RUC, 1], [$lista['perfiles'][0]['id'], $lista['perfiles'][0]['nombreNegocio'],
            $lista['perfiles'][0]['ruc'], $lista['perfiles'][0]['servicios']]);
        $this->postJson("/api/admin/cachuelo/verificaciones/{$juan->id}", ['aprobar' => false], self::ADMIN)->assertStatus(400)->assertJsonStructure(['campos' => ['nota']]);
        $this->postJson("/api/admin/cachuelo/verificaciones/{$juan->id}", ['aprobar' => true], self::ADMIN)->assertOk()
            ->assertJsonPath('estado', 'aprobada')->assertJsonPath('verificado', true);
        $this->assertSame('✓ Verificamos tu negocio: ya aparece en las búsquedas', DB::table('notificaciones')->where('user_id', $juan->id)->value('titulo'));
        $this->actingAs($juan)->postJson('/api/cachuelo/verificacion', ['detalle' => 'Otra vez, por si acaso.'], self::H)->assertStatus(409);

        $r = $this->buscar($ana);
        $this->assertSame(1, $r['total']);
        $this->assertSame(['Notaría Quispe', 'negocio', true], [$r['servicios'][0]['proveedor']['nombre'], $r['servicios'][0]['proveedor']['tipo'],
            $r['servicios'][0]['proveedor']['verificado']]);
        $pub = $this->actingAs($ana)->getJson("/api/cachuelo/profesionales/{$juan->id}", self::H)->assertOk()->json();
        $this->assertSame(['Notaría Quispe', 'negocio', 'Av. Larco 123', 'Lun a vie 9:00 a 18:00'], [$pub['nombre'], $pub['tipo'], $pub['direccion'], $pub['horario']]);
        $this->assertSame([$s['id']], array_column($pub['servicios'], 'id'));
        $this->assertSame('Notaría Quispe', $this->actingAs($ana)->getJson('/api/cachuelo/profesionales', self::H)->json('profesionales.0.nombre'));
        $this->recargar($juan, 100);
        $this->actingAs($juan)->postJson("/api/cachuelo/trabajos/{$t['id']}/conversacion", [], self::H)->assertStatus(201);

        // Si cambia el nombre del negocio, vuelve a revisión y deja de mostrarse hasta que se apruebe otra vez.
        $this->perfil($juan, ['nombreNegocio' => 'Notaría Oficial del Perú'])->assertJsonPath('verificacion.estado', 'pendiente')->assertJsonPath('verificado', false);
        $this->assertSame(0, $this->buscar($ana)['total']);
        // Pasar a «por mi cuenta» reinicia la verificación; como persona aparece con su nombre corto.
        $this->perfil($juan, ['tipo' => 'persona'])->assertJsonPath('verificacion.estado', null);
        $this->assertSame('Juan Q.', $this->buscar($ana)['servicios'][0]['proveedor']['nombre']);
    }

    public function test_busqueda_por_modalidad_distancia_y_orden(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $notaria = $this->negocio('Juan Quispe', 'Notaría Quispe');
        $this->servicio($notaria, ['titulo' => 'Legalización de firmas', 'rubro' => 'tramites', 'precio' => 30]);
        $this->servicio($notaria, ['titulo' => 'Consulta notarial virtual', 'rubro' => 'tramites', 'enLocal' => false, 'aDistancia' => true]);
        $this->servicio($notaria, ['titulo' => 'Testamento', 'rubro' => 'tramites', 'estado' => 'pausado']);
        // Atiende a domicilio hasta 25 km desde Comas (a 21.5 km de Surco).
        $limpia = $this->profesional('Rosa Huamán', self::COMAS, ['rubro' => 'limpieza', 'oficio' => 'Limpieza', 'radioKm' => 25]);
        $this->servicio($limpia, ['titulo' => 'Limpieza profunda de casa', 'rubro' => 'limpieza', 'enLocal' => false, 'aDomicilio' => true,
            'precio' => 150, 'precioDesde' => true, 'unidad' => 'servicio']);
        // A domicilio solo hasta 10 km; su local queda a 31.9 km.
        $lejos = $this->profesional('Pedro Salas', self::PUENTE_PIEDRA, ['rubro' => 'limpieza', 'oficio' => 'Lavado', 'radioKm' => 10]);
        $this->servicio($lejos, ['titulo' => 'Lavado de muebles', 'rubro' => 'limpieza', 'aDomicilio' => true, 'precio' => 80]);
        // A distancia desde Arequipa.
        $arequipa = $this->profesional('Lucía Mamani', self::CAYMA, ['rubro' => 'tramites', 'oficio' => 'Contadora']);
        $this->servicio($arequipa, ['titulo' => 'Asesoría tributaria en línea', 'rubro' => 'tramites', 'enLocal' => false, 'aDistancia' => true, 'precio' => 50]);

        // Radio por defecto (15 km): el local cerca, el domicilio que llega y lo que es a distancia (después de lo cercano).
        $r = $this->buscar($ana);
        $this->assertSame(['Legalización de firmas', 'Limpieza profunda de casa', 'Consulta notarial virtual', 'Asesoría tributaria en línea'], $this->titulos($r));
        $this->assertSame(['cerca', ['enLocal']], [$r['servicios'][0]['cercania']['franja'], $r['servicios'][0]['cercania']['como']]);
        $this->assertSame(['aDomicilio'], $r['servicios'][1]['cercania']['como']);
        $this->assertSame(['aDistancia'], $r['servicios'][3]['cercania']['como']);
        $this->assertArrayNotHasKey('rumbo', $r['servicios'][0]['cercania']);
        $this->assertSame(['Surco', 15], [explode(',', str_replace('Santiago de ', '', $r['origen']['lugarTexto']))[0], $r['origen']['radioKm']]);

        $this->assertSame(['Limpieza profunda de casa'], $this->titulos($this->buscar($ana, ['modalidad' => 'aDomicilio'])));
        $this->assertSame(['Consulta notarial virtual', 'Asesoría tributaria en línea'], $this->titulos($this->buscar($ana, ['modalidad' => 'aDistancia'])));
        $this->assertSame(['Legalización de firmas', 'Lavado de muebles'], $this->titulos($this->buscar($ana, ['modalidad' => 'enLocal', 'radio' => 50])));
        $this->assertSame(5, $this->buscar($ana, ['radio' => 0])['total'], 'sin límite: también el local lejano');
        $this->assertSame(['Legalización de firmas', 'Consulta notarial virtual', 'Asesoría tributaria en línea'], $this->titulos($this->buscar($ana, ['rubro' => 'tramites'])));
        $this->assertSame(['Lavado de muebles'], $this->titulos($this->buscar($ana, ['radio' => 0, 'q' => 'muebles'])));
        $this->assertSame(['Notaría Quispe'], array_unique(array_column(array_column($this->buscar($ana, ['q' => 'quispe'])['servicios'], 'proveedor'), 'nombre')));
        $this->assertSame(['Legalización de firmas', 'Asesoría tributaria en línea', 'Limpieza profunda de casa', 'Consulta notarial virtual'],
            $this->titulos($this->buscar($ana, ['orden' => 'precio-asc'])), 'a cotizar, al final');
        $this->actingAs($ana)->getJson('/api/cachuelo/servicios?modalidad=volando', self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['modalidad']]);

        // Sin sesión y sin lugar: todo lo activo, sin distancias. Con un lugar, como Ana.
        $todos = $this->buscar(null);
        $this->assertSame(5, $todos['total']);
        $this->assertNull($todos['servicios'][0]['cercania']);
        $this->assertSame(4, $this->buscar(null, ['lugar' => self::SURCO])['total']);
        // Quien ofrece no se ve a sí mismo; un suspendido desaparece.
        $this->assertNotContains('Legalización de firmas', $this->titulos($this->buscar($notaria, ['radio' => 0])));
        $this->postJson("/api/admin/cachuelo/usuarios/{$arequipa->id}/suspension", ['suspender' => true], self::ADMIN)->assertOk();
        $this->assertNotContains('Asesoría tributaria en línea', $this->titulos($this->buscar($ana)));
    }

    public function test_mis_servicios_validaciones_pausar_y_eliminar(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $this->servicio($ana, [], 409);
        $beto = $this->profesional('Beto Ramos', self::BARRANCO);
        $this->servicio($beto, ['titulo' => 'Ay'], 400)->assertJsonStructure(['campos' => ['titulo']]);
        $this->servicio($beto, ['enLocal' => false], 400)->assertJsonStructure(['campos' => ['modalidades']]);
        $this->servicio($beto, ['precio' => -5, 'unidad' => 'kilo', 'rubro' => 'nada'], 400)->assertJsonStructure(['campos' => ['precio', 'unidad', 'rubro']]);

        $s = $this->servicio($beto, ['titulo' => 'Instalación de termas', 'precioDesde' => true, 'tiempo' => '2 horas', 'requisitos' => "Tener la terma.\n\n\n\nY el permiso."])->json();
        $this->assertSame(['oficios', null, false, 'servicio', '2 horas', "Tener la terma.\n\nY el permiso."], [$s['rubro'], $s['precio'], $s['precioDesde'], $s['unidad'], $s['tiempo'], $s['requisitos']],
            'el rubro del perfil por defecto; sin precio no es «desde»');
        $this->assertSame(['aDistancia' => false, 'aDomicilio' => false, 'enLocal' => true], $s['modalidades']);

        // Pausar enviando solo el estado conserva lo demás y lo saca de la búsqueda.
        $this->actingAs($beto)->putJson("/api/cachuelo/servicios/{$s['id']}", ['estado' => 'pausado'], self::H)->assertOk()
            ->assertJsonPath('estado', 'pausado')->assertJsonPath('titulo', 'Instalación de termas')->assertJsonPath('tiempo', '2 horas');
        $this->assertSame(0, $this->buscar($ana)['total']);
        $this->actingAs($beto)->getJson("/api/cachuelo/servicios/{$s['id']}", self::H)->assertOk()
            ->assertJsonPath('aviso', 'Este servicio está pausado: no aparece en las búsquedas.');
        $this->actingAs($beto)->putJson("/api/cachuelo/servicios/{$s['id']}", ['estado' => 'activo', 'precio' => 90], self::H)->assertOk();
        $this->assertSame(1, $this->buscar($ana)['total']);
        $this->assertNull($this->actingAs($beto)->getJson('/api/cachuelo/mis-servicios', self::H)->json('aviso'));

        // Lo ajeno no se toca.
        $carla = $this->profesional('Carla Díaz', self::SURCO);
        $this->actingAs($carla)->putJson("/api/cachuelo/servicios/{$s['id']}", ['estado' => 'pausado'], self::H)->assertStatus(404);
        $this->actingAs($carla)->deleteJson("/api/cachuelo/servicios/{$s['id']}", [], self::H)->assertStatus(404);
        $this->actingAs($beto)->deleteJson("/api/cachuelo/servicios/{$s['id']}", [], self::H)->assertOk();
        $this->actingAs($ana)->getJson("/api/cachuelo/servicios/{$s['id']}", self::H)->assertStatus(404);
    }

    public function test_solicitar_un_servicio_abre_una_conversacion_privada_con_acuerdo_y_comision(): void
    {
        Storage::fake('local');
        $ana = $this->cliente('Ana Pérez');
        $notaria = $this->negocio('Juan Quispe', 'Notaría Quispe');
        $s = $this->servicio($notaria, ['titulo' => 'Legalización de firmas', 'rubro' => 'tramites', 'precio' => 30, 'aDistancia' => true])->json();
        // Un profesional del mismo rubro y zona, con las alertas encendidas: no debe enterarse de la solicitud.
        $beto = $this->profesional('Beto Ramos', self::SURCO, ['rubro' => 'tramites', 'oficio' => 'Tramitador']);

        // Un documento firmado de la cuenta de Ana (y uno de otra cuenta).
        $doc = DB::table('documentos')->insertGetId(['cuenta_id' => $ana->cuenta_id, 'user_id' => $ana->id, 'nombre' => 'Carta poder', 'estado' => 'completado',
            'archivo' => 'documentos/original.pdf', 'archivo_final' => 'documentos/final.pdf', 'sha256_original' => str_repeat('a', 64), 'paginas' => '[]',
            'created_at' => now(), 'updated_at' => now()]);
        Storage::disk('local')->put('documentos/original.pdf', '%PDF-1.4 original');
        Storage::disk('local')->put('documentos/final.pdf', '%PDF-1.4 firmado');
        $ajeno = DB::table('documentos')->insertGetId(['cuenta_id' => $beto->cuenta_id, 'user_id' => $beto->id, 'nombre' => 'Ajeno', 'estado' => 'borrador',
            'archivo' => 'documentos/ajeno.pdf', 'sha256_original' => str_repeat('b', 64), 'paginas' => '[]', 'created_at' => now(), 'updated_at' => now()]);

        $url = "/api/cachuelo/servicios/{$s['id']}/solicitar";
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'enLocal'], self::H)->assertStatus(400)->assertJsonPath('campos.texto', 'Cuéntale qué necesitas');
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'aDomicilio', 'texto' => 'Hola'], self::H)->assertStatus(400)->assertJsonStructure(['campos' => ['modalidad']]);
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'enLocal', 'texto' => 'Hola', 'documentoId' => $ajeno], self::H)->assertStatus(400)
            ->assertJsonPath('campos.documentoId', 'Ese documento no está en tu cuenta');
        $this->actingAs($notaria)->postJson($url, ['modalidad' => 'enLocal', 'texto' => 'Hola'], self::H)->assertStatus(409);
        $this->assertSame(0, DB::table('trabajos')->where('privado', true)->count(), 'un error no deja solicitudes a medias');

        $r = $this->actingAs($ana)->postJson($url, ['modalidad' => 'enLocal', 'texto' => 'Necesito legalizar mi firma en una carta poder.',
            'urgencia' => 'hoy', 'documentoId' => $doc, 'proponer' => true], self::H)->assertStatus(201)->json();
        $this->assertTrue($r['nueva']);
        $this->assertTrue($r['propuesta']);
        $c = $r['id'];

        // La conversación: el aviso, el pedido, el PDF firmado y la propuesta con el precio publicado.
        $v = $this->actingAs($notaria)->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->assertOk()->json();
        $this->assertSame([true, $s['id'], 'Legalización de firmas', 'Ana P.'], [$v['conversacion']['trabajo']['solicitud'], $v['conversacion']['trabajo']['servicioId'],
            $v['conversacion']['trabajo']['titulo'], $v['conversacion']['otro']['nombre']]);
        $this->assertSame(['sistema', 'texto', 'archivo', 'propuesta'], array_column($v['mensajes'], 'tipo'));
        $this->assertSame('Ana P. solicitó el servicio «Legalización de firmas» (en su local).', $v['mensajes'][0]['texto']);
        $this->assertSame('Carta poder_firmado.pdf', $v['mensajes'][2]['archivo']['nombre']);
        $this->assertSame('%PDF-1.4 firmado', $this->actingAs($notaria)->get($v['mensajes'][2]['archivo']['url'])->assertOk()->getContent());
        $this->assertEquals(30, $v['mensajes'][3]['propuesta']['total']);
        $this->assertSame('🛎️ Ana P. solicitó tu servicio «Legalización de firmas»', DB::table('notificaciones')->where('user_id', $notaria->id)->where('tipo', 'conversacion')->value('titulo'));
        $lista = $this->actingAs($ana)->getJson('/api/cachuelo/conversaciones', self::H)->assertOk()->json('conversaciones.0');
        $this->assertSame(['Notaría Quispe', true], [$lista['otro']['nombre'], $lista['trabajo']['solicitud']]);

        // Es privada: no sale en el feed ni se puede ver, guardar, postular o reportar desde fuera.
        $tid = $v['conversacion']['trabajo']['id'];
        $this->assertSame(0, $this->actingAs($beto)->getJson('/api/cachuelo/trabajos', self::H)->assertOk()->json('total'));
        $this->actingAs($beto)->getJson("/api/cachuelo/trabajos/{$tid}", self::H)->assertStatus(404);
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$tid}/conversacion", [], self::H)->assertStatus(404);
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$tid}/guardado", [], self::H)->assertStatus(404);
        $this->actingAs($beto)->postJson('/api/cachuelo/reportes', ['motivo' => 'estafa', 'trabajoId' => $tid], self::H)->assertStatus(404);
        $this->assertSame(0, DB::table('notificaciones')->where('user_id', $beto->id)->count(), 'sin alertas de trabajos cerca');
        $this->actingAs($notaria)->getJson("/api/cachuelo/trabajos/{$tid}", self::H)->assertOk();
        // Ana la ve en «Mis trabajos», no la edita y no puede invitar a otros a ella.
        $mio = $this->actingAs($ana)->getJson('/api/cachuelo/mis-trabajos', self::H)->assertOk()->json('trabajos.0');
        $this->assertSame(['servicioId' => $s['id'], 'proveedorId' => $notaria->id, 'proveedor' => 'Notaría Quispe'], $mio['solicitud']);
        $this->actingAs($ana)->putJson("/api/cachuelo/trabajos/{$tid}", ['titulo' => 'Otra cosa'], self::H)->assertStatus(409);
        $this->actingAs($ana)->postJson("/api/cachuelo/profesionales/{$beto->id}/invitar", ['trabajoId' => $tid], self::H)->assertStatus(400);
        // Volver a solicitarlo lleva a la misma conversación; el detalle del servicio la recuerda.
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'enLocal', 'texto' => 'Otra vez'], self::H)->assertStatus(201)->assertJsonPath('id', $c)->assertJsonPath('nueva', false);
        $this->actingAs($ana)->getJson("/api/cachuelo/servicios/{$s['id']}", self::H)->assertOk()->assertJsonPath('conversacionId', $c);

        // La notaría acepta: paga la comisión (5 %, mínimo S/ 1) con su saldo, como en cualquier trabajo.
        $propuesta = $v['mensajes'][3]['id'];
        $this->actingAs($notaria)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$propuesta}/aceptar", [], self::H)->assertStatus(402);
        $this->recargar($notaria, 1000);
        $a = $this->actingAs($notaria)->postJson("/api/cachuelo/conversaciones/{$c}/propuestas/{$propuesta}/aceptar", [], self::H)->assertOk()
            ->assertJsonPath('estado', 'activo')->json();
        $this->assertEquals(1.5, $a['comision']);
        $this->assertSame(850, Saldo::disponible($notaria->cuenta_id)['total']);
        $this->assertSame('Notaría Quispe · Juan Quispe', $this->actingAs($ana)->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->json('contacto.nombre'));
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'enLocal', 'texto' => 'Otra vez'], self::H)->assertJsonPath('id', $c);

        // Completado, una solicitud nueva abre otra conversación.
        $this->actingAs($ana)->postJson("/api/cachuelo/acuerdos/{$a['id']}/confirmar", [], self::H)->assertOk()->assertJsonPath('estado', 'completado');
        $otra = $this->actingAs($ana)->postJson($url, ['modalidad' => 'aDistancia', 'texto' => 'Ahora otro documento.'], self::H)->assertStatus(201)->json();
        $this->assertTrue($otra['nueva']);
        $this->assertFalse($otra['propuesta']);
        $this->assertSame('remoto', DB::table('trabajos')->where('privado', true)->orderByDesc('id')->value('modalidad'));
    }

    public function test_a_domicilio_dentro_del_radio_de_atencion(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $rosa = $this->profesional('Rosa Huamán', self::COMAS, ['rubro' => 'limpieza', 'oficio' => 'Limpieza', 'radioKm' => 10]);
        $s = $this->servicio($rosa, ['titulo' => 'Limpieza profunda', 'rubro' => 'limpieza', 'enLocal' => false, 'aDomicilio' => true, 'precio' => 120, 'unidad' => 'hora'])->json();
        $url = "/api/cachuelo/servicios/{$s['id']}/solicitar";
        // Surco queda a 21 km de Comas: fuera de sus 10 km.
        $this->actingAs($ana)->postJson($url, ['modalidad' => 'aDomicilio', 'texto' => 'Para el sábado'], self::H)->assertStatus(400)
            ->assertJsonPath('campos.ubicacion', 'Rosa H. atiende a domicilio hasta 10 km de Comas, Lima, y ese lugar queda a 21 km.');
        $r = $this->actingAs($ana)->postJson($url, ['modalidad' => 'aDomicilio', 'texto' => 'Es en casa de mi mamá', 'ubicacion' => ['placeId' => self::COMAS],
            'direccion' => 'Jr. Los Pinos 456', 'proponer' => true], self::H)->assertStatus(201)->json();
        $this->assertFalse($r['propuesta'], 'por hora no se propone solo');
        $t = DB::table('trabajos')->where('privado', true)->first();
        $this->assertSame([self::COMAS, 'presencial', 'hora', 'Jr. Los Pinos 456', 'acuerdo'], [$t->place_id, $t->modalidad, $t->forma_pago, $t->direccion, $t->direccion_visible]);

        // Si Rosa elimina el servicio, la solicitud conserva su conversación.
        $c = DB::table('conversaciones')->where('trabajo_id', $t->id)->value('id');
        $this->actingAs($rosa)->deleteJson("/api/cachuelo/servicios/{$s['id']}", [], self::H)->assertOk();
        $this->assertNull(DB::table('trabajos')->where('id', $t->id)->value('servicio_id'));
        $this->actingAs($rosa)->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->assertOk()->assertJsonPath('conversacion.trabajo.solicitud', true);

        // Las solicitudes cuentan para el límite de conversaciones nuevas por día (20).
        $otro = $this->servicio($rosa, ['titulo' => 'Lavado de alfombras', 'rubro' => 'limpieza', 'enLocal' => false, 'aDomicilio' => true])->json();
        $copia = (array) $t;
        unset($copia['id']);
        for ($i = 0; $i < 19; $i++) {
            $tid = DB::table('trabajos')->insertGetId([...$copia, 'servicio_id' => null]);
            DB::table('conversaciones')->insert(['trabajo_id' => $tid, 'cliente_id' => $ana->id, 'profesional_id' => $rosa->id, 'iniciada_por' => 'cliente',
                'created_at' => now(), 'updated_at' => now()]);
        }
        $this->actingAs($ana)->postJson("/api/cachuelo/servicios/{$otro['id']}/solicitar", ['modalidad' => 'aDomicilio', 'texto' => 'Hola',
            'ubicacion' => ['placeId' => self::COMAS]], self::H)->assertStatus(429);
        $this->assertSame(20, DB::table('trabajos')->where('privado', true)->count(), 'sin trabajos a medias');
    }
}
