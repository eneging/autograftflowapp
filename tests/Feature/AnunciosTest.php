<?php

namespace Tests\Feature;

use App\Models\User;
use App\Servicios\Geo;
use App\Servicios\Saldo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Lo que da tener saldo en Cachuelo, sin gastarlo: ver los anuncios de trabajo y escribirles a los clientes, y salir antes
 * en «Recomendados» dentro de cada zona.
 */
class AnunciosTest extends TestCase
{
    use RefreshDatabase;

    private const H = ['X-AutograFlow' => '1', 'Accept' => 'application/json'];

    private const LIMA = 'PE/lima/lima-metropolitana';

    // Distancias desde Surco (centro a centro): Barranco 1.9 km, Miraflores 3.7, Comas 21.5.
    private const SURCO = self::LIMA.'/santiago-de-surco';

    private const BARRANCO = self::LIMA.'/barranco';

    private const MIRAFLORES = self::LIMA.'/miraflores';

    private const COMAS = self::LIMA.'/comas';

    protected function setUp(): void
    {
        parent::setUp();
        Geo::cargarCatalogo(['PE']);
    }

    private function usuario(string $nombre, bool $invitado = false, ?int $cuenta = null): User
    {
        $cuenta ??= DB::table('cuentas')->insertGetId(['nombre' => $nombre, 'invitado' => $invitado, 'created_at' => now(), 'updated_at' => now()]);
        return User::create(['cuenta_id' => $cuenta, 'name' => $nombre, 'email' => uniqid().'@ejemplo.test', 'password' => 'clave-de-prueba']);
    }

    private function profesional(string $nombre, int $centavos = 0, string $lugar = self::MIRAFLORES, array $mas = []): User
    {
        $u = $this->usuario($nombre);
        $this->perfil($u, ['modo' => 'profesional', 'oficio' => 'Gasfitero', 'rubro' => 'oficios', 'ubicacion' => ['placeId' => $lugar], ...$mas]);
        if ($centavos) {
            $this->recargar($u, $centavos);
        }
        return $u;
    }

    private function cliente(string $nombre): User
    {
        $u = $this->usuario($nombre);
        $this->perfil($u, ['modo' => 'cliente', 'ubicacion' => ['placeId' => self::SURCO]]);
        return $u;
    }

    private function perfil(User $u, array $datos): void
    {
        $this->actingAs($u)->putJson('/api/cachuelo/perfil', $datos, self::H)->assertOk();
    }

    private function recargar(User $u, int $centavos): void
    {
        Saldo::acreditar($u->cuenta_id, $u->id, $centavos, 'ajuste', 'Prueba', 'prueba:'.uniqid());
    }

    private function publicar(User $u, string $titulo = 'Arreglar caño', array $mas = []): int
    {
        return $this->actingAs($u)->postJson('/api/cachuelo/trabajos', ['titulo' => $titulo, 'rubro' => 'oficios', 'ubicacion' => ['placeId' => self::MIRAFLORES], ...$mas], self::H)
            ->assertStatus(201)->json('id');
    }

    private function servicio(User $u, string $titulo, array $mas = []): int
    {
        return $this->actingAs($u)->postJson('/api/cachuelo/servicios', ['titulo' => $titulo, 'rubro' => 'oficios', 'enLocal' => true, ...$mas], self::H)->assertStatus(201)->json('id');
    }

    private function pedir(?User $u, string $ruta): array
    {
        if ($u) {
            $this->actingAs($u);
        } else {
            $this->app['auth']->forgetGuards();
        }
        return $this->getJson("/api/cachuelo/{$ruta}", self::H)->assertOk()->json();
    }

    private function titulos(array $r, string $lista = 'trabajos', string $campo = 'titulo'): array
    {
        return array_column($r[$lista], $campo);
    }

    // ------------------------------------------------------------------ ver los anuncios

    public function test_sin_saldo_no_se_ven_los_anuncios(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $a = $this->publicar($ana, 'Arreglar caño');
        $b = $this->publicar($ana, 'Pintar pared');
        $this->publicar($ana, 'Muy lejos', ['ubicacion' => ['placeId' => 'PE/arequipa/arequipa/cayma']]);
        $beto = $this->profesional('Beto Ramos');

        // Sin saldo: ningún anuncio, solo cuántos hay en su zona y cuántos más lejos.
        $r = $this->pedir($beto, 'trabajos');
        $this->assertSame(['saldo', [], 2, 1], [$r['bloqueo'], $r['trabajos'], $r['total'], $r['ocultosPorRadio']]);
        $this->assertSame([[], 1], [$this->pedir($beto, 'trabajos?q=pintar')['trabajos'], $this->pedir($beto, 'trabajos?q=pintar&pagina=2')['total']]);

        // Los guardados tampoco se ven, pero no se pierden.
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$a}/guardado", [], self::H)->assertOk();
        $this->assertSame(['trabajos' => [], 'total' => 1, 'bloqueo' => 'saldo'], $this->pedir($beto, 'guardados'));

        // Un enlace compartido abre el trabajo, pero escribir pide saldo.
        $d = $this->pedir($beto, "trabajos/{$a}");
        $this->assertSame(['Arreglar caño', true], [$d['titulo'], $d['requiereSaldo']]);
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$a}/conversacion", ['texto' => 'Hola'], self::H)->assertStatus(402)
            ->assertJsonPath('error', 'Para escribirles a los clientes necesitas saldo en tu cuenta. Escribir no lo gasta: recarga y envía tu mensaje.')
            ->assertJsonPath('saldo.falta', 0);
        $this->assertSame(0, DB::table('conversaciones')->count());

        // Lo suyo sigue igual: publica gratis y ve sus publicaciones.
        $suyo = $this->publicar($beto, 'Necesito un electricista');
        $this->assertSame([$suyo], $this->titulos($this->pedir($beto, 'mis-trabajos'), campo: 'id'));

        // Con un céntimo ya los ve, y escribir no lo gasta.
        $this->recargar($beto, 1);
        $r = $this->pedir($beto, 'trabajos');
        $this->assertSame([null, 2], [$r['bloqueo'], $r['total']]);
        $this->assertEqualsCanonicalizing([$a, $b], $this->titulos($r, campo: 'id'));
        $this->assertSame([$a], $this->titulos($this->pedir($beto, 'guardados'), campo: 'id'));
        $this->assertFalse($this->pedir($beto, "trabajos/{$b}")['requiereSaldo']);
        $c = $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$a}/conversacion", ['texto' => 'Hola'], self::H)->assertStatus(201)->json('id');
        $this->assertSame(1, Saldo::disponible($beto->cuenta_id)['total']);

        // Se queda sin saldo: la conversación que ya empezó sigue abierta.
        Saldo::cobrar($beto->cuenta_id, $beto->id, 1, 'Otro uso', 'gasto:1');
        $this->assertSame('saldo', $this->pedir($beto, 'trabajos')['bloqueo']);
        $d = $this->pedir($beto, "trabajos/{$a}");
        $this->assertSame([$c, false], [$d['conversacionId'], $d['requiereSaldo']]);
        $this->actingAs($beto)->postJson("/api/cachuelo/trabajos/{$a}/conversacion", [], self::H)->assertStatus(201)->assertJsonPath('nueva', false);
        $this->actingAs($beto)->postJson("/api/cachuelo/conversaciones/{$c}/mensajes", ['texto' => '¿A qué hora?'], self::H)->assertStatus(201);
        // A quien publicó no le cambia nada, tenga o no saldo.
        $this->assertArrayNotHasKey('requiereSaldo', $this->pedir($ana, "trabajos/{$a}"));
    }

    public function test_cuentan_los_bonos_vigentes_y_la_cuenta_compartida(): void
    {
        $this->publicar($this->cliente('Ana Pérez'));
        $beto = $this->profesional('Beto Ramos');
        $bloqueo = fn (User $u) => $this->pedir($u, 'trabajos')['bloqueo'];
        $this->assertSame('saldo', $bloqueo($beto));

        // El bono de bienvenida cuenta hasta que vence; uno anulado, no.
        Saldo::bienvenida($beto->cuenta_id);
        $this->assertNull($bloqueo($beto));
        // Alguien de su equipo comparte la cuenta y el saldo.
        $companera = $this->usuario('Bety Ramos', cuenta: $beto->cuenta_id);
        $this->assertNull($bloqueo($companera));
        $this->travel(91)->days();
        $this->assertSame('saldo', $bloqueo($beto));
        $bono = Saldo::bono($beto->cuenta_id, 300, 'ajuste', 'Compensación', null, 'bono:prueba');
        $this->assertNull($bloqueo($beto));
        Saldo::anularBono($bono, 'prueba');
        $this->assertSame('saldo', $bloqueo($beto));

        // Un bono por invitar que ya cumplió su espera se acredita en ese momento.
        $invitada = $this->usuario('Carla Díaz');
        $pago = DB::table('pagos')->insertGetId(['cuenta_id' => $invitada->cuenta_id, 'user_id' => $invitada->id, 'producto' => 'recarga', 'titulo' => 'Recarga',
            'monto' => 10, 'moneda' => 'PEN', 'estado' => 'aprobado', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('referidos')->insert(['referidor_id' => $beto->cuenta_id, 'referido_id' => $invitada->cuenta_id, 'codigo' => 'AF-PRUEBA', 'reglas' => '{}',
            'pago_id' => $pago, 'monto_referidor' => 2, 'estado' => 'en_espera', 'liberar_en' => now()->subHour(), 'created_at' => now(), 'updated_at' => now()]);
        $this->assertNull($bloqueo($beto));
    }

    public function test_sin_cuenta_solo_una_muestra_de_los_mas_recientes(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $ids = [];
        for ($i = 1; $i <= 8; $i++) {
            $ids[] = $this->publicar($ana, "Trabajo {$i}", ['urgencia' => $i === 1 ? 'hoy' : 'semana']);
        }
        $ultimos = array_slice(array_reverse($ids), 0, 6);
        $r = $this->pedir(null, 'trabajos');
        $this->assertSame(['cuenta', $ultimos, 8], [$r['bloqueo'], $this->titulos($r, campo: 'id'), $r['total']]);
        // Ni con otro orden, ni pasando de página, ni con un lugar se ven los demás.
        foreach (['orden=precio-desc', 'pagina=2', 'lugar='.self::MIRAFLORES] as $q) {
            $this->assertSame($ultimos, $this->titulos($this->pedir(null, "trabajos?{$q}"), campo: 'id'), $q);
        }
        // Los filtros sí se aplican, y el enlace directo de cualquiera sigue abriendo.
        $this->assertSame([[$ids[0]], 1], [$this->titulos($this->pedir(null, 'trabajos?q=Trabajo 1'), campo: 'id'), $this->pedir(null, 'trabajos?q=Trabajo 1')['total']]);
        $this->assertSame('Trabajo 1', $this->pedir(null, "trabajos/{$ids[0]}")['titulo']);
        $this->assertFalse($this->pedir(null, "trabajos/{$ids[0]}")['requiereSaldo'], 'primero, su cuenta');
        // Una antigua cuenta de invitado, igual.
        $this->assertSame(['cuenta', 6], [$this->pedir($this->usuario('Invitado', true), 'trabajos')['bloqueo'], count($this->pedir($this->usuario('Otro', true), 'trabajos')['trabajos'])]);
    }

    public function test_el_alcance_estimado_cuenta_solo_a_quienes_ven_los_anuncios(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $this->profesional('Beto Ramos');
        $this->profesional('Carla Díaz', 100);
        Saldo::bienvenida($this->profesional('Dante Paz')->cuenta_id);
        $vencido = $this->profesional('Eva Ríos');
        Saldo::bono($vencido->cuenta_id, 500, 'ajuste', 'Ya venció', now()->subDay(), 'bono:vencido');

        $alcance = fn (string $q) => $this->pedir($ana, "alcance?{$q}");
        $this->assertSame(['total' => 2, 'mismoRubro' => 2], $alcance('rubro=oficios&placeId='.self::SURCO));
        $this->assertSame(['total' => 2, 'mismoRubro' => 0], $alcance('modalidad=remoto&rubro=limpieza&placeId='.self::SURCO));
        // Los clientes los encuentran a todos: tener saldo solo cambia el orden.
        $this->assertSame(4, $this->pedir($ana, 'profesionales')['total']);
    }

    // ------------------------------------------------------------------ más saldo, más exposición

    public function test_profesionales_primero_la_zona_y_despues_el_saldo(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $this->profesional('Miraflores Sin', 0, self::MIRAFLORES);
        $this->profesional('Miraflores Cien', 10000, self::MIRAFLORES);
        $this->profesional('Barranco Diez', 1000, self::BARRANCO);
        $conBono = $this->profesional('Barranco Bono', 0, self::BARRANCO);
        Saldo::bono($conBono->cuenta_id, 2000, 'ajuste', 'Compensación', null, 'bono:exposicion');
        $this->profesional('Surco Sin', 0, self::SURCO);
        $rico = $this->profesional('Comas Quinientos', 50000, self::COMAS);

        // Su distrito; hasta 5 km, de más a menos saldo (los bonos cuentan); y la provincia, aunque tenga más que todos.
        $r = $this->pedir($ana, 'profesionales');
        $this->assertSame(['Surco S.', 'Miraflores C.', 'Barranco B.', 'Barranco D.', 'Miraflores S.', 'Comas Q.'], $this->titulos($r, 'profesionales', 'nombre'));
        // El saldo de los demás no viaja a la página.
        $this->assertArrayNotHasKey('saldo', $r['profesionales'][0]);
        $this->assertStringNotContainsStringIgnoringCase('cuenta', json_encode($r));

        // «Más cercanos» ordena solo por distancia, y «Mejor calificados», por sus reseñas.
        $this->assertSame(['Surco S.', 'Barranco D.', 'Barranco B.', 'Miraflores S.', 'Miraflores C.', 'Comas Q.'],
            $this->titulos($this->pedir($ana, 'profesionales?orden=distancia'), 'profesionales', 'nombre'));
        $this->resenar($ana, $rico, 5);
        $this->resenar($ana, $conBono, 3);
        $this->assertSame(['Comas Q.', 'Barranco B.', 'Surco S.'],
            array_slice($this->titulos($this->pedir($ana, 'profesionales?orden=calificacion'), 'profesionales', 'nombre'), 0, 3));
        $this->actingAs($ana)->getJson('/api/cachuelo/profesionales?orden=saldo', self::H)->assertStatus(400);

        // Sin un lugar desde donde mirar, todos están en la misma zona: decide el saldo.
        $sinLugar = $this->usuario('Zoe Paz');
        $this->assertSame(['Comas Q.', 'Miraflores C.', 'Barranco B.', 'Barranco D.'],
            array_slice($this->titulos($this->pedir($sinLugar, 'profesionales'), 'profesionales', 'nombre'), 0, 4));
        // Al gastar, baja: el orden sigue al saldo de ese momento.
        Saldo::cobrar($rico->cuenta_id, $rico->id, 49500, 'Otro uso', 'gasto:exposicion');
        $this->assertSame('Miraflores C.', $this->pedir($sinLugar, 'profesionales')['profesionales'][0]['nombre']);
    }

    public function test_servicios_primero_la_zona_y_despues_el_saldo(): void
    {
        $ana = $this->cliente('Ana Pérez');
        $this->servicio($this->profesional('Uno', 0, self::MIRAFLORES), 'Miraflores sin saldo');
        $this->servicio($this->profesional('Dos', 3000, self::MIRAFLORES), 'Miraflores con treinta');
        $this->servicio($this->profesional('Tres', 1000, self::BARRANCO), 'Barranco con diez');
        $this->servicio($this->profesional('Cuatro', 0, self::SURCO), 'Surco sin saldo');
        $this->servicio($this->profesional('Cinco', 90000, self::COMAS, ['radioKm' => 25]), 'Comas a domicilio', ['enLocal' => false, 'aDomicilio' => true]);
        // Solo a distancia: después de lo que está cerca; entre ellos ya no importa dónde están, decide el saldo.
        $this->servicio($this->profesional('Seis', 100, self::SURCO), 'A distancia desde Surco', ['enLocal' => false, 'aDistancia' => true]);
        $this->servicio($this->profesional('Siete', 200000, 'PE/arequipa/arequipa/cayma'), 'A distancia desde Arequipa', ['enLocal' => false, 'aDistancia' => true]);

        $zonas = ['Surco sin saldo', 'Miraflores con treinta', 'Barranco con diez', 'Miraflores sin saldo', 'Comas a domicilio', 'A distancia desde Arequipa', 'A distancia desde Surco'];
        $r = $this->pedir($ana, 'servicios');
        $this->assertSame($zonas, $this->titulos($r, 'servicios'));
        $this->assertSame($zonas, $this->titulos($this->pedir($ana, 'servicios?orden=recomendados'), 'servicios'));
        $this->assertArrayNotHasKey('saldo', $r['servicios'][0]['proveedor']);
        $this->assertStringNotContainsStringIgnoringCase('cuenta', json_encode($r));

        $this->assertSame(['Surco sin saldo', 'Barranco con diez', 'Miraflores con treinta', 'Miraflores sin saldo', 'Comas a domicilio', 'A distancia desde Surco', 'A distancia desde Arequipa'],
            $this->titulos($this->pedir($ana, 'servicios?orden=distancia'), 'servicios'));
        // Sin cuenta y sin lugar: el saldo y, a igual saldo, el más reciente.
        $this->assertSame(['A distancia desde Arequipa', 'Comas a domicilio', 'Miraflores con treinta', 'Barranco con diez', 'A distancia desde Surco', 'Surco sin saldo', 'Miraflores sin saldo'],
            $this->titulos($this->pedir(null, 'servicios'), 'servicios'));
        $this->assertSame('Surco sin saldo', $this->pedir(null, 'servicios?lugar='.self::SURCO)['servicios'][0]['titulo']);
    }

    /** Una reseña ya publicada de un trabajo completado. */
    private function resenar(User $cliente, User $pro, int $estrellas): void
    {
        $t = $this->publicar($cliente);
        $fechas = ['created_at' => now(), 'updated_at' => now()];
        $c = DB::table('conversaciones')->insertGetId(['trabajo_id' => $t, 'cliente_id' => $cliente->id, 'profesional_id' => $pro->id, 'iniciada_por' => 'cliente', ...$fechas]);
        $m = DB::table('mensajes')->insertGetId(['conversacion_id' => $c, 'user_id' => $pro->id, 'tipo' => 'propuesta', ...$fechas]);
        $a = DB::table('acuerdos')->insertGetId(['conversacion_id' => $c, 'trabajo_id' => $t, 'mensaje_id' => $m, 'cliente_id' => $cliente->id, 'profesional_id' => $pro->id,
            'precio' => 100, 'forma_pago' => 'fijo', 'cantidad' => 1, 'comision' => 5, 'porcentaje' => 5, 'estado' => 'completado', ...$fechas]);
        DB::table('resenas')->insert(['acuerdo_id' => $a, 'trabajo_id' => $t, 'autor_id' => $cliente->id, 'sujeto_id' => $pro->id, 'rol_sujeto' => 'profesional',
            'estrellas' => $estrellas, 'visible_desde' => now()->subDay(), ...$fechas]);
    }
}
