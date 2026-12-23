<?php

namespace Tests\Feature;

use App\Servicios\ErrorUso;
use App\Servicios\Geo;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Catálogo de lugares en el servidor: los mismos ids que geo.ts, la cadena de cada lugar y la validación de ubicaciones. */
class GeoTest extends TestCase
{
    use RefreshDatabase;

    private const LIMA = 'PE/lima/lima-metropolitana';

    private const SURCO = self::LIMA.'/santiago-de-surco';

    private const MIRAFLORES = self::LIMA.'/miraflores';

    public function test_carga_el_catalogo_completo_con_los_mismos_ids_que_la_pagina(): void
    {
        $datos = json_decode(file_get_contents(Geo::archivo()), true);
        // La huella la calcula también geo.test.ts: si los dos llegan a ella, arman los mismos ids.
        $this->assertSame($datos['huella']['total'], Geo::cargarCatalogo());
        $this->assertSame($datos['huella']['total'], DB::table('lugares')->count());
        $this->assertSame(36, DB::table('lugares')->where('nivel', 'pais')->count());
        foreach ([self::SURCO, self::MIRAFLORES, 'PE/arequipa/arequipa/cayma', 'PE/callao/callao/bellavista', 'PE/la-libertad/trujillo/trujillo'] as $id) {
            $this->assertNotNull(Geo::lugar($id), $id);
        }
        // Volver a cargar reemplaza (no duplica).
        $this->assertSame($datos['huella']['total'], Geo::cargarCatalogo());
    }

    public function test_cadena_ancestros_y_textos(): void
    {
        Geo::cargarCatalogo(['PE', 'AR']);
        $this->assertSame([self::SURCO, self::LIMA, 'PE/lima', 'PE'], array_map(fn ($l) => $l->id, Geo::cadena(self::SURCO)));
        $this->assertSame([], Geo::cadena('PE/lima/no-existe'));
        $this->assertSame(self::LIMA, Geo::ancestro(self::SURCO, 'provincia')->id);
        $this->assertSame('PE/lima', Geo::ancestro(self::SURCO, 'region')->id);
        // Perú no tiene nodos de ciudad: el siguiente nivel más general.
        $this->assertSame(self::LIMA, Geo::ancestro(self::SURCO, 'ciudad')->id);
        // Un lugar más general que el nivel pedido: el mismo lugar.
        $this->assertSame(self::LIMA, Geo::ancestro(self::LIMA, 'distrito')->id);

        $this->assertSame('Santiago de Surco, Lima', Geo::corto(['placeId' => self::SURCO]));
        $this->assertSame('Lima, Perú', Geo::corto(['placeId' => 'PE/lima']));
        $this->assertSame(['pais' => 'PE', 'region' => 'Arequipa', 'provincia' => 'Arequipa', 'ciudad' => 'Arequipa', 'distrito' => 'Cayma'],
            Geo::camposDeLugar(Geo::lugar('PE/arequipa/arequipa/cayma')));
        $this->assertSame('Todo Lima Metropolitana (provincia)', Geo::textoAlcance('presencial', ['placeId' => self::SURCO], 'provincia'));
        $this->assertSame('Solo Santiago de Surco (distrito)', Geo::textoAlcance('presencial', ['placeId' => self::SURCO], 'distrito'));
        $this->assertSame('Todo Perú', Geo::textoAlcance('presencial', ['placeId' => self::SURCO], 'pais'));
        $this->assertSame('Remoto · desde cualquier lugar', Geo::textoAlcance('remoto', ['placeId' => self::SURCO], 'pais'));
        $this->assertSame('Departamento / Región', Geo::etiquetaNivel(Geo::lugar('PE/lima')));
        $this->assertSame('Barrio', Geo::etiquetas('AR')['distrito']);

        $this->assertSame(['distrito', 'provincia', 'region', 'pais'], Geo::alcancesPara(['placeId' => self::SURCO]));
        $this->assertSame(['ciudad', 'region', 'pais'], Geo::alcancesPara(['placeId' => 'AR/autonomous-city-of-buenos-aires/almagro']));
        $manual = ['placeId' => self::LIMA, 'manual' => true, 'pais' => 'PE', 'region' => 'Lima', 'distrito' => 'Nuevo Distrito'];
        $this->assertSame(['distrito', 'provincia', 'region', 'pais'], Geo::alcancesPara($manual));
        $this->assertSame('Solo Nuevo Distrito (distrito)', Geo::textoAlcance('presencial', $manual, 'distrito'));
        $this->assertSame('Nuevo Distrito, Lima', Geo::corto($manual));
    }

    public function test_valida_y_normaliza_la_ubicacion(): void
    {
        Geo::cargarCatalogo(['PE']);
        // GPS cerca del lugar: se redondea a 3 decimales.
        $this->assertSame(['placeId' => self::MIRAFLORES, 'lat' => -12.121, 'lng' => -77.03],
            Geo::ubicacion(['placeId' => self::MIRAFLORES, 'lat' => -12.12134, 'lng' => '-77.03021']));
        // GPS que no coincide con el lugar (Cusco para Miraflores) o sin GPS para trabajos: no se guarda.
        $this->assertSame(['placeId' => self::MIRAFLORES], Geo::ubicacion(['placeId' => self::MIRAFLORES, 'lat' => -13.53, 'lng' => -71.97]));
        $this->assertSame(['placeId' => self::MIRAFLORES], Geo::ubicacion(['placeId' => self::MIRAFLORES, 'lat' => -12.12, 'lng' => -77.03], 'u', false));
        // Lo escrito a mano: limpio y con el país del lugar.
        $this->assertSame(['placeId' => self::LIMA, 'manual' => true, 'pais' => 'PE', 'distrito' => 'Mi distrito nuevo'],
            Geo::ubicacion(['placeId' => self::LIMA, 'manual' => true, 'pais' => 'AR', 'distrito' => "  Mi\u{200B}  distrito nuevo\n"]));
        foreach ([null, 'PE', ['placeId' => ''], ['placeId' => 'PE/inventado']] as $malo) {
            try {
                Geo::ubicacion($malo, 'ubicacion');
                $this->fail('Debía rechazar '.json_encode($malo));
            } catch (ErrorUso $e) {
                $this->assertSame(400, $e->estado);
                $this->assertArrayHasKey('ubicacion', $e->campos);
            }
        }

        $c = Geo::columnas(Geo::ubicacion(['placeId' => self::SURCO]));
        $this->assertSame(['place_id' => self::SURCO, 'nivel' => 'distrito', 'pais' => 'PE', 'lat' => -12.145, 'lng' => -77.005,
            'lugar_texto' => 'Santiago de Surco, Lima', 'provincia_id' => self::LIMA, 'region_id' => 'PE/lima',
            'clave_distrito' => 'PE|lima|lima|santiago de surco', 'ubicacion' => '{"placeId":"'.str_replace('/', '\/', self::SURCO).'"}'], $c);
    }

    public function test_utilidades_iguales_a_geo_ts(): void
    {
        $this->assertSame(['PE', 'PE/lima', self::LIMA], Geo::areasDe(self::LIMA));
        $this->assertTrue(Geo::dentroDe(self::SURCO, 'PE/lima'));
        $this->assertFalse(Geo::dentroDe('PE/lima-2', 'PE/lima'));
        $this->assertEqualsWithDelta(3.6534807767, Geo::haversine(['lat' => -12.122, 'lng' => -77.029], ['lat' => -12.145, 'lng' => -77.005]), 1e-9); // el mismo valor que haversine() en geo.ts
        $this->assertSame('900 m', Geo::formatoKm(0.85));
        $this->assertSame('3.2 km', Geo::formatoKm(3.24));
        $this->assertSame('24 km', Geo::formatoKm(23.6));
        $this->assertSame(16, Geo::minutosHasta(3));
        $this->assertSame('surco', Geo::norm(' SÚRCO '));
        $this->assertSame('pena nieto', Geo::norm('Peña Nieto'));
    }
}
