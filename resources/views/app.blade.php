<!doctype html>
{{-- Cachuelo o AutograFlow según la ruta (resources/shared/marca.json): título, descripción e ícono de la pestaña. --}}
@php($pagina = \App\Servicios\Marca::pagina(request()->path()))
<html lang="es" data-marca="{{ $pagina['marca'] }}" data-paleta="autograflow">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#ffffff" />
    <meta name="description" content="{{ $pagina['descripcion'] }}" />
    <title>{{ $pagina['titulo'] }}</title>
    <link rel="icon" href="{{ $pagina['icono'] }}" />
    {{-- Tema y paleta antes de dibujar (sin parpadeo de colores). La paleta propia trae sus variables ya calculadas (apariencia.ts). --}}
    <script>try{var h=document.documentElement,s=localStorage;h.setAttribute("data-theme",s.getItem("autograflow_tema")==="dark"?"dark":"light");var p=s.getItem("autograflow_paleta");if(/^(urban|frosted|autumn|propia)$/.test(p||"")){h.setAttribute("data-paleta",p);var v=p==="propia"?JSON.parse(s.getItem("autograflow_paleta_vars")||"{}"):{};for(var k in v)if(/^--[a-zA-Z0-9]+$/.test(k)&&/^#[0-9a-fA-F]{6,8}$/.test(v[k]))h.style.setProperty(k,v[k])}}catch(e){}</script>
    @viteReactRefresh
    @vite('resources/web/src/main.tsx')
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
