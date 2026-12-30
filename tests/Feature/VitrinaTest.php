<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Imagenes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as PeticionHttp;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** El catálogo del perfil (productos y servicios con fotos, que solo se ven al entrar al perfil) y dónde se guardan sus fotos. */
class VitrinaTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const ADMIN = ['X-AutograFlow' => '1', 'Accept' => 'application/json', 'x-admin-password' => 'clave-admin-prueba'];

    private const MIRAFLORES = 'PE/lima/lima-metropolitana/miraflores';

    private string $png;

    protected function setUp(): void
    {
        parent::setUp();
        Geo::cargarCatalogo(['PE']);
        Storage::fake('local');
        $this->png = file_get_contents(base_path('tests/fixtures/firma.png'));
        config(['autograflow.admin_password' => 'clave-admin-prueba', 'autograflow.fotos_en_base' => false,
            'autograflow.cloudinary' => ['nube' => '', 'clave' => '', 'secreto' => '', 'carpeta' => '', 'api' => '']]);
    }

    private function usuario(string $nombre): User
    {
        $cuenta = DB::table('cuentas')->insertGetId(['nombre' => $nombre, 'created_at' => now(), 'updated_at' => now()]);
        return User::create(['cuenta_id' => $cuenta, 'name' => $nombre, 'email' => uniqid().'@ejemplo.test', 'password' => 'clave-de-prueba']);
    }

    private function perfil(User $u, array $datos): void
    {
        $this->actingAs($u)->putJson('/api/cachuelo/perfil', $datos, self::H)->assertOk();
    }

    private function profesional(string $nombre, array $mas = []): User
    {
        $u = $this->usuario($nombre);
        $this->perfil($u, ['modo' => 'profesional', 'oficio' => 'Repostera', 'rubro' => 'eventos', 'ubicacion' => ['placeId' => self::MIRAFLORES], ...$mas]);
        return $u;
    }

    private function guardar(array $datos, ?int $id = null): TestResponse
    {
        return $id ? $this->putJson("/api/cachuelo/catalogo/{$id}", $datos, self::H) : $this->postJson('/api/cachuelo/catalogo', $datos, self::H);
    }

    /** Sube una foto con el cuerpo de la petición, como hace la página. */
    private function foto(int $articulo, ?string $bytes = null): TestResponse
    {
        return $this->call('POST', "/api/cachuelo/catalogo/{$articulo}/fotos", [], [], [],
            ['HTTP_X_AUTOGRAFLOW' => '1', 'CONTENT_TYPE' => 'image/png', 'HTTP_ACCEPT' => 'application/json'], $bytes ?? $this->png);
    }

    private function perfilPublico(int $id, int $estado = 200): TestResponse
    {
        return $this->getJson("/api/cachuelo/profesionales/{$id}", self::H)->assertStatus($estado);
    }

    private function archivos(): int
    {
        return count(Storage::disk('local')->allFiles('imagenes'));
    }

    public function test_armar_el_catalogo_agregar_editar_y_eliminar(): void
    {
        $beto = $this->profesional('Beto Ramos Díaz');
        $this->getJson('/api/cachuelo/catalogo', self::H)->assertOk()->assertExactJson(['articulos' => []]);

        $torta = $this->guardar(['tipo' => 'producto', 'titulo' => "  Torta de\nchocolate ", 'descripcion' => "Para 20 personas.\n\nCon <b>fudge</b>.", 'precio' => 60, 'precioDesde' => true])
            ->assertStatus(201)->json();
        $this->assertSame(['producto', 'Torta de chocolate', "Para 20 personas.\n\nCon <b>fudge</b>.", 60, true, []],
            [$torta['tipo'], $torta['titulo'], $torta['descripcion'], $torta['precio'], $torta['precioDesde'], $torta['fotos']]);
        // Sin precio es «consultar»: no hay «desde».
        $clase = $this->guardar(['tipo' => 'servicio', 'titulo' => 'Clase de repostería', 'precio' => '', 'precioDesde' => true])->assertStatus(201)->json();
        $this->assertSame([null, false, ''], [$clase['precio'], $clase['precioDesde'], $clase['descripcion']]);

        // Editar conserva lo que no viene.
        $r = $this->guardar(['precio' => 75.5], $torta['id'])->assertOk()->json();
        $this->assertSame(['Torta de chocolate', 75.5, true], [$r['titulo'], $r['precio'], $r['precioDesde']]);
        $this->assertSame([$torta['id'], $clase['id']], array_column($this->getJson('/api/cachuelo/catalogo', self::H)->json('articulos'), 'id'));

        // Lo que no se acepta, con el campo que hay que corregir.
        foreach ([['titulo' => 'ab'], ['titulo' => str_repeat('a', 101)], ['tipo' => 'otro'], ['descripcion' => str_repeat('a', 801)], ['precio' => -1], ['precio' => 'mucho'],
            ['precioDesde' => 'quizá']] as $mal) {
            $this->guardar(['titulo' => 'Pie de limón', ...$mal])->assertStatus(400)->assertJsonStructure(['campos' => [array_key_first($mal)]]);
        }
        $this->guardar([])->assertStatus(400);

        // Solo su dueño lo cambia.
        $this->foto($torta['id'])->assertStatus(201);
        $this->actingAs($this->profesional('Carla Díaz'));
        $this->guardar(['titulo' => 'Ahora es mía'], $torta['id'])->assertStatus(404);
        $this->foto($torta['id'])->assertStatus(404);
        $this->deleteJson("/api/cachuelo/catalogo/{$torta['id']}", [], self::H)->assertStatus(404);
        $this->assertSame([], $this->getJson('/api/cachuelo/catalogo', self::H)->json('articulos'));

        // Eliminar quita también sus fotos.
        $this->assertSame(1, $this->archivos());
        $this->actingAs($beto)->deleteJson("/api/cachuelo/catalogo/{$torta['id']}", [], self::H)->assertOk();
        $this->assertSame([0, 0, 1], [$this->archivos(), DB::table('vitrina_fotos')->count(), DB::table('vitrina')->count()]);

        // Hasta 20.
        for ($i = 2; $i <= 20; $i++) {
            $this->guardar(['titulo' => "Torta {$i}"])->assertStatus(201);
        }
        $this->guardar(['titulo' => 'Torta 21'])->assertStatus(409);
        $this->guardar(['titulo' => 'Clase de tortas'], $clase['id'])->assertOk();
    }

    public function test_hace_falta_un_perfil_de_profesional_completo(): void
    {
        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana);
        $this->guardar(['titulo' => 'Torta de chocolate'])->assertStatus(409)->assertJsonPath('perfil', 'profesional');
        $this->perfil($ana, ['modo' => 'cliente', 'ubicacion' => ['placeId' => self::MIRAFLORES]]);
        $this->guardar(['titulo' => 'Torta de chocolate'])->assertStatus(409);
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/cachuelo/catalogo', self::H)->assertStatus(401);
        $this->guardar(['titulo' => 'Torta de chocolate'])->assertStatus(401);
    }

    public function test_fotos_portada_orden_y_limite(): void
    {
        $this->profesional('Beto Ramos Díaz');
        $id = $this->guardar(['titulo' => 'Torta de chocolate'])->json('id');
        $this->foto($id, 'no es una imagen')->assertStatus(400);
        $this->foto($id, '')->assertStatus(400);
        $this->foto($id, $this->png.str_repeat('0', 500 * 1024))->assertStatus(400);
        for ($i = 1; $i <= 4; $i++) {
            $r = $this->foto($id)->assertStatus(201)->json();
            $this->assertCount($i, $r['fotos']);
        }
        $this->foto($id)->assertStatus(409);
        [$a, $b, $c, $d] = array_column($r['fotos'], 'id');

        // Las que se quedan, en el orden nuevo: la primera es la portada; la que falta se borra.
        $r = $this->guardar(['fotos' => [$c, $a, $d]], $id)->assertOk()->json();
        $this->assertSame([$c, $a, $d], array_column($r['fotos'], 'id'));
        $this->assertSame([3, 3], [$this->archivos(), DB::table('vitrina_fotos')->count()]);
        // Una nueva va al final.
        $this->assertSame([$c, $a, $d], array_slice(array_column($this->foto($id)->assertStatus(201)->json('fotos'), 'id'), 0, 3));
        // Sin «fotos», las que hay no se tocan; una lista vacía las quita todas.
        $this->assertCount(4, $this->guardar(['titulo' => 'Torta de vainilla'], $id)->json('fotos'));
        $this->assertSame([], $this->guardar(['fotos' => []], $id)->assertOk()->json('fotos'));
        $this->assertSame(0, $this->archivos());

        // Solo fotos de ese producto, sin repetir; si algo no cuadra, no se quita ninguna.
        $otro = $this->guardar(['titulo' => 'Pie de limón'])->json('id');
        $ajena = $this->foto($otro)->json('fotos.0.id');
        $mia = $this->foto($id)->json('fotos.0.id');
        foreach ([[$ajena], [$mia, $mia], [$mia, 999999], ['x'], 'x'] as $mal) {
            $this->guardar(['fotos' => $mal], $id)->assertStatus(400);
        }
        $this->assertSame(2, $this->archivos());
    }

    public function test_solo_se_ve_al_entrar_al_perfil(): void
    {
        $beto = $this->profesional('Beto Ramos Díaz');
        $id = $this->guardar(['titulo' => 'Torta de chocolate', 'precio' => 60])->json('id');
        $url = $this->foto($id)->json('fotos.0.url');
        $this->postJson('/api/cachuelo/servicios', ['titulo' => 'Tortas a pedido', 'rubro' => 'eventos', 'enLocal' => true], self::H)->assertStatus(201);

        // En su perfil lo ve cualquiera, también sin cuenta.
        $this->app['auth']->forgetGuards();
        $pub = $this->perfilPublico($beto->id)->json();
        $this->assertSame(['Torta de chocolate', 60, $url], [$pub['catalogo'][0]['titulo'], $pub['catalogo'][0]['precio'], $pub['catalogo'][0]['fotos'][0]['url']]);
        $foto = $this->get($url, self::H)->assertOk()->assertHeader('Content-Type', 'image/png')->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame($this->png, $foto->getContent());

        // Fuera del perfil, no: ni en los profesionales, ni en los servicios (ni buscándolo), ni en el detalle de uno.
        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana);
        foreach (['profesionales', 'servicios', 'profesionales?q=chocolate', 'servicios?q=chocolate', 'trabajos'] as $ruta) {
            $this->assertStringNotContainsString('chocolate', $this->getJson("/api/cachuelo/{$ruta}", self::H)->assertOk()->content(), $ruta);
        }
        $this->assertSame([1, 0], [$this->getJson('/api/cachuelo/profesionales', self::H)->json('total'), $this->getJson('/api/cachuelo/profesionales?q=chocolate', self::H)->json('total')]);
        $servicio = $this->getJson('/api/cachuelo/servicios', self::H)->json('servicios.0.id');
        $this->assertStringNotContainsString('chocolate', $this->getJson("/api/cachuelo/servicios/{$servicio}", self::H)->assertOk()->content());

        // Si pasa a cliente, deja de verse para los demás; su dueño lo conserva.
        $this->perfil($beto, ['modo' => 'cliente']);
        $this->assertCount(1, $this->getJson('/api/cachuelo/catalogo', self::H)->json('articulos'));
        $this->get($url, self::H)->assertOk();
        $this->actingAs($ana);
        $this->perfilPublico($beto->id, 404);
        $this->get($url, self::H)->assertStatus(404);

        // Suspendido por la administración: tampoco, y no puede cambiarlo.
        $this->perfil($beto, ['modo' => 'profesional']);
        DB::table('users')->where('id', $beto->id)->update(['cachuelo_suspendido_en' => now()]);
        $this->actingAs($beto->fresh());
        $this->guardar(['titulo' => 'Otra torta'], $id)->assertStatus(403);
        $this->foto($id)->assertStatus(403);
        $this->app['auth']->forgetGuards();
        $this->get($url, self::H)->assertStatus(404);
    }

    public function test_el_catalogo_de_un_negocio_se_ve_cuando_esta_verificado(): void
    {
        $dina = $this->profesional('Dina Paz', ['tipo' => 'negocio', 'nombreNegocio' => 'Dulces Dina', 'ruc' => '20123456786']);
        $id = $this->guardar(['titulo' => 'Torta de chocolate'])->assertStatus(201)->json('id');
        $url = $this->foto($id)->json('fotos.0.url');
        $this->assertCount(1, $this->perfilPublico($dina->id)->json('catalogo'), 'lo prepara mientras lo revisan');

        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana);
        $this->perfilPublico($dina->id, 404);
        $this->get($url, self::H)->assertStatus(404);

        $this->actingAs($dina)->postJson('/api/cachuelo/verificacion', ['detalle' => 'RUC activo y licencia municipal vigente.'], self::H)->assertOk();
        $this->postJson("/api/admin/cachuelo/verificaciones/{$dina->id}", ['aprobar' => true], self::ADMIN)->assertOk();
        $this->actingAs($ana);
        $this->assertSame('Torta de chocolate', $this->perfilPublico($dina->id)->json('catalogo.0.titulo'));
        $this->get($url, self::H)->assertOk();
    }

    public function test_preguntar_abre_una_conversacion_privada_con_quien_lo_ofrece(): void
    {
        $beto = $this->profesional('Beto Ramos Díaz');
        $id = $this->guardar(['titulo' => 'Torta de chocolate', 'precio' => 60])->json('id');
        $preguntar = fn (mixed $texto = '¿La tienes para el sábado?', ?int $articulo = null) => $this->postJson('/api/cachuelo/catalogo/'.($articulo ?? $id).'/preguntar', ['texto' => $texto], self::H);
        $preguntar()->assertStatus(409);
        $this->app['auth']->forgetGuards();
        $preguntar()->assertStatus(401);

        // La clienta pregunta gratis, sin publicar nada ni tener saldo.
        $ana = $this->usuario('Ana Pérez');
        $this->actingAs($ana);
        $preguntar('  ')->assertStatus(400)->assertJsonStructure(['campos' => ['texto']]);
        $preguntar(articulo: 999)->assertStatus(404);
        $c = $preguntar()->assertStatus(201)->assertJsonPath('nueva', true)->json('id');
        $d = $this->getJson("/api/cachuelo/conversaciones/{$c}", self::H)->assertOk()->json();
        $this->assertSame(['cliente', 'Torta de chocolate', 60, 'fijo', true, null], [$d['conversacion']['rol'], ...array_map(fn ($k) => $d['conversacion']['trabajo'][$k],
            ['titulo', 'presupuesto', 'formaPago', 'solicitud', 'servicioId'])]);
        $this->assertSame(['Ana P. preguntó por «Torta de chocolate», del catálogo.', '¿La tienes para el sábado?'], array_column($d['mensajes'], 'texto'));
        $mio = $this->getJson('/api/cachuelo/mis-trabajos', self::H)->json('trabajos.0');
        $this->assertSame([null, 'Beto R.'], [$mio['solicitud']['servicioId'], $mio['solicitud']['proveedor']]);

        // A Beto le llega a la campana y responde aunque no tenga saldo; solo le hace falta para la comisión, al proponer un precio.
        $this->actingAs($beto);
        $this->assertSame('🛍️ Ana P. preguntó por «Torta de chocolate», de tu catálogo', $this->getJson('/api/cachuelo/notificaciones', self::H)->json('notificaciones.0.titulo'));
        $this->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => 'Sí, ¿a qué hora?'], self::H)->assertStatus(201);
        $this->postJson("/api/cachuelo/conversaciones/{$c}/propuestas", ['precio' => 65, 'formaPago' => 'fijo'], self::H)->assertStatus(402)->assertJsonPath('saldo.falta', 3.25);
        // Nadie más lo ve.
        $this->actingAs($this->profesional('Carla Díaz'));
        $this->getJson('/api/cachuelo/trabajos/'.$mio['id'], self::H)->assertStatus(404);
        $this->assertSame(0, $this->getJson('/api/cachuelo/trabajos', self::H)->json('total'));

        // Volver a preguntar por lo mismo sigue en la misma conversación; por otra cosa, abre otra.
        $this->actingAs($ana);
        $preguntar('¿Y sin azúcar?')->assertStatus(201)->assertExactJson(['id' => $c, 'nueva' => false]);
        $this->assertSame('¿Y sin azúcar?', DB::table('mensajes')->orderByDesc('id')->value('texto'));
        $otra = $this->actingAs($beto)->guardar(['titulo' => 'Pie de limón'])->json('id');
        $this->actingAs($ana);
        $this->assertNotSame($c, $preguntar(articulo: $otra)->assertStatus(201)->assertJsonPath('nueva', true)->json('id'));
        $this->assertSame('convenir', DB::table('trabajos')->orderByDesc('id')->value('forma_pago'));

        // Si su perfil deja de verse, ya no se puede preguntar.
        $this->perfil($beto, ['modo' => 'cliente']);
        $this->actingAs($ana);
        $preguntar(articulo: $otra)->assertStatus(404);
    }

    public function test_donde_el_disco_se_borra_las_fotos_del_perfil_van_a_la_base(): void
    {
        config(['autograflow.fotos_en_base' => true, 'autograflow.fotos_en_base_mb' => 1]);
        $this->profesional('Beto Ramos Díaz');
        $id = $this->guardar(['titulo' => 'Torta de chocolate'])->json('id');
        $catalogo = $this->foto($id)->assertStatus(201)->json('fotos.0.url');
        $portafolio = $this->call('POST', '/api/cachuelo/portafolio', [], [], [],
            ['HTTP_X_AUTOGRAFLOW' => '1', 'CONTENT_TYPE' => 'image/png', 'HTTP_ACCEPT' => 'application/json'], $this->png)->assertStatus(201)->json();
        $this->assertSame([0, 2], [$this->archivos(), DB::table('imagenes')->count()]);
        $this->assertStringStartsWith('bd:', DB::table('vitrina_fotos')->value('imagen'));

        // El servidor se reinicia y pierde su disco: las dos siguen ahí.
        Storage::fake('local');
        $this->app['auth']->forgetGuards();
        foreach ([$catalogo, $portafolio['url']] as $url) {
            $this->assertSame($this->png, $this->get($url, self::H)->assertOk()->getContent());
        }

        // Con un tope, para no llenar la base: avisa y no guarda nada.
        $grande = $this->png.str_repeat('0', 450 * 1024);
        $this->actingAs(User::first());
        $this->foto($id, $grande)->assertStatus(201);
        $this->foto($id, $grande)->assertStatus(507)->assertJsonPath('error', 'Por ahora no hay espacio para más fotos. Inténtalo más adelante.');
        $this->assertSame([2, 3], [DB::table('vitrina_fotos')->count(), DB::table('imagenes')->count()]);

        // Quitarlas libera el espacio.
        $this->guardar(['fotos' => []], $id)->assertOk();
        $this->deleteJson("/api/cachuelo/portafolio/{$portafolio['id']}", [], self::H)->assertOk();
        $this->assertSame(0, DB::table('imagenes')->count());
        $this->foto($id, $grande)->assertStatus(201);
    }

    public function test_con_cloudinary_las_fotos_van_primero_ahi(): void
    {
        config(['autograflow.fotos_en_base' => true, 'autograflow.cloudinary' => ['nube' => 'demo', 'clave' => 'clave123', 'secreto' => 'secreto456', 'carpeta' => 'autograflow', 'api' => 'https://api.cloudinary.com']]);
        Http::fake(fn (PeticionHttp $r) => str_contains($r->url(), 'image/download') ? Http::response($this->png)
            : Http::response(['public_id' => 'autograflow/vitrina/1/abc', 'format' => 'png']));
        $this->profesional('Beto Ramos Díaz');
        $id = $this->guardar(['titulo' => 'Torta de chocolate'])->json('id');
        $url = $this->foto($id)->assertStatus(201)->json('fotos.0.url');
        $this->assertSame(['cld:autograflow/vitrina/1/abc.png', 0, 0], [DB::table('vitrina_fotos')->value('imagen'), DB::table('imagenes')->count(), $this->archivos()]);
        $this->assertSame($this->png, $this->get($url, self::H)->assertOk()->getContent());
        // Las firmas y sellos no pasan por la base: siguen yendo al disco cuando no hay Cloudinary.
        config(['autograflow.cloudinary' => ['nube' => '', 'clave' => '', 'secreto' => '', 'carpeta' => '', 'api' => '']]);
        $this->assertStringStartsWith('local:', Imagenes::guardar($this->png, 'firmas'));
    }
}
