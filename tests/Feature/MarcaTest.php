<?php

namespace Tests\Feature;

use App\Servicios\Avisos;
use App\Servicios\Marca;
use Tests\TestCase;

/** La página sale con la marca de su ruta (resources/shared/marca.json): Cachuelo o AutograFlow. */
class MarcaTest extends TestCase
{
    public function test_marca_por_ruta(): void
    {
        foreach (['/', '', 't/5', '/p/9', '/cachuelos', '/tarifas', '/ingresar', '/registro', '/referidos', '/app', '/app/explorar',
            '/app/mensajes/3', '/app/mis-trabajos', '/app/saldo', '/app/perfil', '/admin/cachuelo', '/herramientasx', '/f/'] as $ruta) {
            $this->assertSame('cachuelo', Marca::deRuta($ruta), $ruta);
        }
        foreach (['/herramientas', 'herramientas/', '/como-funciona', '/como-funciona?desde=panel', '/verificar', '/reembolso', '/admin',
            '/app/documentos', '/app/d/12', '/app/pdf/unir', '/app/flow-tools/ex-trae', '/app/estadisticas', '/f/abc', 's/tok', '/a/tok'] as $ruta) {
            $this->assertSame('autograflow', Marca::deRuta($ruta), $ruta);
        }
    }

    public function test_la_pagina_sale_con_titulo_descripcion_e_icono_de_su_marca(): void
    {
        $this->withoutVite();

        $cachuelo = $this->get('/t/5')->assertOk();
        $cachuelo->assertSee('data-marca="cachuelo"', false);
        $cachuelo->assertSee('<title>Cachuelo · Trabajos cerca de ti</title>', false);
        $cachuelo->assertSee('Encuentra cachuelos cerca de ti', false);
        $cachuelo->assertSee('href="data:image/svg+xml,'.rawurlencode('<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 64 64\'><rect width=\'64\' height=\'64\' rx=\'16\' fill=\'#19251b\'/>'), false);

        $autograflow = $this->get('/app/documentos')->assertOk();
        $autograflow->assertSee('data-marca="autograflow"', false);
        $autograflow->assertSee('<title>AutograFlow · Firma tus documentos</title>', false);
        $autograflow->assertSee('recibe firmas desde el celular con AutograFlow', false);
        $autograflow->assertSee(rawurlencode('>A</text>'), false);

        $this->get('/')->assertOk()->assertSee('data-marca="cachuelo"', false);
        $this->get('/f/un-token')->assertOk()->assertSee('data-marca="autograflow"', false);
    }

    public function test_los_correos_llevan_la_marca_de_lo_que_avisan(): void
    {
        Avisos::enviar('ana@ejemplo.com', 'Aviso de Cachuelo', 'Título', ['Hola'], ['texto' => 'Abrir', 'url' => 'https://ejemplo.com/app'], 'cachuelo');
        Avisos::enviar('ana@ejemplo.com', 'Aviso de AutograFlow', 'Título', ['Hola']);
        [$cachuelo, $autograflow] = app('mail.manager')->mailer()->getSymfonyTransport()->messages()
            ->map(fn ($m) => $m->getOriginalMessage()->getHtmlBody())->all();

        $this->assertStringContainsString('/marca/cachuelo-correo.png" width="165" height="40" alt="Cachuelo"', $cachuelo);
        $this->assertStringContainsString('Enviado por Cachuelo.', $cachuelo);
        $this->assertStringContainsString('background:#19251b', $cachuelo);
        $this->assertStringNotContainsString('cachuelo-correo.png', $autograflow);
        $this->assertStringContainsString('Enviado por AutograFlow.', $autograflow);
        $this->assertFileExists(public_path('marca/cachuelo-correo.png'));
    }

    public function test_cada_marca_tiene_sus_datos_y_un_svg_valido(): void
    {
        $datos = json_decode((string) file_get_contents(resource_path('shared/marca.json')), true, 512, JSON_THROW_ON_ERROR);
        foreach (['cachuelo', 'autograflow'] as $marca) {
            foreach (['nombre', 'titulo', 'descripcion', 'icono'] as $campo) {
                $this->assertNotSame('', trim((string) ($datos['marcas'][$marca][$campo] ?? '')), "{$marca}.{$campo}");
            }
            $svg = simplexml_load_string($datos['marcas'][$marca]['icono']);
            $this->assertNotFalse($svg, "{$marca}: el ícono no es un SVG bien formado");
        }
        foreach ($datos['rutas'] as $nombre => $expresion) {
            $this->assertNotFalse(@preg_match('~'.$expresion.'~', ''), "rutas.{$nombre} no es una expresión válida en PHP");
        }
    }
}
