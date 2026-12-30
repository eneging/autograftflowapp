<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\CachueloController;
use App\Http\Controllers\CuentaController;
use App\Http\Controllers\DocumentosController;
use App\Http\Controllers\ExTraeController;
use App\Http\Controllers\FirmaController;
use App\Http\Controllers\PerfilController;
use App\Http\Controllers\ReclamacionesController;
use App\Http\Controllers\ReferidosController;
use App\Http\Middleware\CabeceraAutograFlow;
use App\Http\Middleware\ClaveAdmin;
use App\Http\Middleware\ConSesion;
use Illuminate\Support\Facades\Route;

/*
 * API de AutograFlow (JSON). Usa la sesión de Laravel (cookie HttpOnly); la protección CSRF es la cabecera
 * X-AutograFlow (ver CabeceraAutograFlow), por eso «api/*» está excluido del token CSRF en bootstrap/app.php.
 */
Route::prefix('api')->middleware(CabeceraAutograFlow::class)->group(function () {
    Route::get('salud', fn () => ['ok' => true]);
    Route::get('referidos/reglas', [ReferidosController::class, 'reglas']);
    Route::get('reclamaciones/configuracion', [ReclamacionesController::class, 'configuracion']);
    Route::post('reclamaciones', [ReclamacionesController::class, 'crear'])->middleware('throttle:20,1');
    Route::get('reclamaciones/{token}/constancia', [ReclamacionesController::class, 'constancia'])->middleware('throttle:30,1');

    // Cuentas
    Route::post('auth/registro', [AuthController::class, 'registro']);
    Route::post('auth/ingresar', [AuthController::class, 'ingresar']);
    Route::post('auth/salir', [AuthController::class, 'salir']);
    Route::get('auth/yo', [AuthController::class, 'yo']);
    Route::post('auth/olvide', [AuthController::class, 'olvide']);
    Route::post('auth/restablecer', [AuthController::class, 'restablecer']);

    // Flow Tools · EX-Trae: textos enviados de un dispositivo a otro con la misma cuenta.
    Route::middleware(ConSesion::class)->prefix('flow/ex-trae/textos')->group(function () {
        Route::get('/', [ExTraeController::class, 'recibir']);
        Route::post('/', [ExTraeController::class, 'enviar'])->middleware('throttle:30,1');
        Route::delete('/', [ExTraeController::class, 'limpiar']);
        Route::delete('{id}', [ExTraeController::class, 'borrar'])->whereNumber('id');
    });

    // Documentos (dueño)
    Route::middleware(ConSesion::class)->prefix('documentos')->group(function () {
        Route::get('/', [DocumentosController::class, 'index']);
        Route::post('/', [DocumentosController::class, 'store']);
        Route::get('{id}', [DocumentosController::class, 'show'])->whereNumber('id');
        Route::put('{id}', [DocumentosController::class, 'update'])->whereNumber('id');
        Route::post('{id}/enviar', [DocumentosController::class, 'enviar'])->whereNumber('id');
        Route::post('{id}/plantilla', [DocumentosController::class, 'plantilla'])->whereNumber('id');
        Route::post('{id}/recordar/{firmante}', [DocumentosController::class, 'recordar'])->whereNumber(['id', 'firmante']);
        Route::post('{id}/duplicar', [DocumentosController::class, 'duplicar'])->whereNumber('id');
        Route::post('{id}/enviar-a-varios', [DocumentosController::class, 'enviarAVarios'])->whereNumber('id');
        Route::get('{id}/envios', [DocumentosController::class, 'envios'])->whereNumber('id');
        Route::get('{id}/firmados.zip', [DocumentosController::class, 'zipFirmados'])->whereNumber('id');
        Route::post('{id}/paginas/eliminar', [DocumentosController::class, 'eliminarPaginas'])->whereNumber('id');
        Route::post('{id}/paginas/anexar', [DocumentosController::class, 'anexar'])->whereNumber('id');
        Route::delete('{id}/paginas/{pagina}',[DocumentosController::class, 'eliminarPagina'])->whereNumber(['id', 'pagina']);
        Route::delete('{id}', [DocumentosController::class, 'destroy'])->whereNumber('id');
        Route::get('{id}/archivo', [DocumentosController::class, 'archivo'])->whereNumber('id');
        Route::get('{id}/final', [DocumentosController::class, 'final'])->whereNumber('id');
        Route::get('{id}/campos/{campo}/imagen', [DocumentosController::class, 'imagenCampo'])->whereNumber(['id', 'campo']);
    });

    // Firmantes (con su enlace)
    Route::prefix('firmar/{token}')->group(function () {
        Route::get('/', [FirmaController::class, 'vista']);
        Route::post('/', [FirmaController::class, 'firmar']);
        Route::post('rechazar', [FirmaController::class, 'rechazar']);
        Route::get('archivo', [FirmaController::class, 'archivo']);
        Route::get('final', [FirmaController::class, 'final']);
        Route::get('copia', [FirmaController::class, 'copia']);
        Route::get('campos/{campo}/imagen', [FirmaController::class, 'imagenCampo'])->whereNumber('campo');
        Route::get('logo', [FirmaController::class, 'logo']);
    });

    // Saldo, recargas (Mercado Pago), logo y verificación
    Route::get('tarifas', [CuentaController::class, 'tarifas']);
    Route::get('verificar/{sha}', [CuentaController::class, 'verificar']);
    Route::post('pagos/webhook', [CuentaController::class, 'webhook']);
    Route::middleware(ConSesion::class)->group(function () {
        Route::get('cuenta', [CuentaController::class, 'cuenta']);
        Route::put('cuenta/guia', [CuentaController::class, 'guia']);
        Route::get('cuenta/referidos', [ReferidosController::class, 'estado']);
        Route::get('contactos', [DocumentosController::class, 'contactos']);
        Route::post('contactos', [DocumentosController::class, 'guardarContacto']);
        Route::put('contactos/{id}', [DocumentosController::class, 'guardarContacto'])->whereNumber('id');
        Route::delete('contactos/{id}', [DocumentosController::class, 'eliminarContacto'])->whereNumber('id');
        Route::get('cuenta/logo', [CuentaController::class, 'logo']);
        Route::put('cuenta/logo', [CuentaController::class, 'subirLogo']);
        Route::delete('cuenta/logo', [CuentaController::class, 'quitarLogo']);
        Route::post('recargas', [CuentaController::class, 'recargar'])->middleware('throttle:20,1');
        Route::post('pagos/{id}/verificar', [CuentaController::class, 'verificarPago'])->whereNumber('id');
        Route::get('pagos/{id}/comprobante', [PerfilController::class, 'comprobante'])->whereNumber('id')->middleware('throttle:30,1');
        Route::get('perfil', [PerfilController::class, 'ver']);
        Route::put('perfil', [PerfilController::class, 'guardar'])->middleware('throttle:30,1');
    });

    // Cachuelo: el feed, el detalle de un trabajo y los servicios son públicos; lo demás, con sesión.
    // Cada límite lleva su propio prefijo: sin él, Laravel suma en un solo contador por persona todas las rutas con
    // «throttle», y la consulta del chat cada pocos segundos agotaría el límite de las demás.
    Route::prefix('cachuelo')->controller(CachueloController::class)->group(function () {
        Route::get('trabajos', 'feed')->middleware('throttle:60,1,cch-feed');
        Route::get('trabajos/{id}', 'trabajo')->whereNumber('id')->middleware('throttle:120,1,cch-ver');
        Route::get('servicios', 'servicios')->middleware('throttle:60,1,cch-servicios');
        Route::get('servicios/{id}', 'servicio')->whereNumber('id')->middleware('throttle:120,1,cch-ver');
        Route::get('profesionales/{id}', 'profesional')->whereNumber('id')->middleware('throttle:120,1,cch-ver');
        Route::get('portafolio/{id}/imagen', 'foto')->whereNumber('id')->middleware('throttle:240,1,cch-fotos');
        Route::get('catalogo/fotos/{id}/imagen', 'fotoCatalogo')->whereNumber('id')->middleware('throttle:400,1,cch-fotos-catalogo');
        Route::get('profesionales/{id}/resenas', 'resenasDe')->whereNumber('id')->middleware('throttle:60,1,cch-resenas');
        Route::middleware(ConSesion::class)->group(function () {
            Route::get('portafolio', 'portafolio');
            Route::post('portafolio', 'subirFoto')->middleware('throttle:30,1,cch-portafolio');
            Route::put('portafolio/{id}', 'titularFoto')->whereNumber('id');
            Route::delete('portafolio/{id}', 'quitarFoto')->whereNumber('id');
            // El catálogo del perfil: productos y servicios con fotos (solo se ven en el perfil público)
            Route::get('catalogo', 'catalogo');
            Route::post('catalogo', 'crearArticulo')->middleware('throttle:40,1,cch-catalogo');
            Route::put('catalogo/{id}', 'editarArticulo')->whereNumber('id')->middleware('throttle:60,1,cch-catalogo');
            Route::delete('catalogo/{id}', 'eliminarArticulo')->whereNumber('id');
            Route::post('catalogo/{id}/fotos', 'subirFotoCatalogo')->whereNumber('id')->middleware('throttle:60,1,cch-subir-catalogo');
            Route::post('catalogo/{id}/preguntar', 'preguntarArticulo')->whereNumber('id')->middleware('throttle:20,1,cch-empezar');
            Route::get('perfil', 'perfil');
            Route::put('perfil', 'guardarPerfil')->middleware('throttle:30,1,cch-perfil');
            Route::post('trabajos', 'publicar')->middleware('throttle:20,1,cch-publicar');
            Route::put('trabajos/{id}', 'editar')->whereNumber('id')->middleware('throttle:30,1,cch-editar');
            Route::post('trabajos/{id}/cerrar', 'cerrar')->whereNumber('id');
            Route::delete('trabajos/{id}', 'eliminar')->whereNumber('id');
            Route::post('trabajos/{id}/guardado', 'guardar')->whereNumber('id')->middleware('throttle:60,1,cch-guardar');
            Route::delete('trabajos/{id}/guardado', 'quitarGuardado')->whereNumber('id');
            Route::get('mis-trabajos', 'misTrabajos');
            Route::get('guardados', 'guardados');
            Route::get('profesionales', 'profesionales')->middleware('throttle:60,1,cch-profesionales');
            Route::get('alcance', 'alcance')->middleware('throttle:60,1,cch-alcance');
            // Servicios y verificación (docs/plan-servicios.md)
            Route::get('mis-servicios', 'misServicios');
            Route::post('servicios', 'crearServicio')->middleware('throttle:30,1,cch-servicio');
            Route::put('servicios/{id}', 'editarServicio')->whereNumber('id')->middleware('throttle:60,1,cch-servicio');
            Route::delete('servicios/{id}', 'eliminarServicio')->whereNumber('id');
            Route::post('servicios/{id}/solicitar', 'solicitarServicio')->whereNumber('id')->middleware('throttle:20,1,cch-empezar');
            Route::post('verificacion', 'pedirVerificacion')->middleware('throttle:10,1,cch-verificacion');

            // Conversaciones (el antispam de conversaciones nuevas por día está en Cachuelo\Conversaciones)
            Route::post('trabajos/{id}/conversacion', 'postular')->whereNumber('id')->middleware('throttle:20,1,cch-empezar');
            Route::post('profesionales/{id}/invitar', 'invitar')->whereNumber('id')->middleware('throttle:20,1,cch-empezar');
            Route::get('conversaciones', 'conversaciones')->middleware('throttle:60,1,cch-lista');
            Route::get('conversaciones/no-leidos', 'noLeidos')->middleware('throttle:60,1,cch-globo');
            Route::get('conversaciones/{id}', 'conversacion')->whereNumber('id')->middleware('throttle:120,1,cch-chat');
            Route::post('conversaciones/{id}/mensajes', 'escribir')->whereNumber('id')->middleware('throttle:40,1,cch-escribir');
            Route::post('conversaciones/{id}/archivos', 'adjuntar')->whereNumber('id')->middleware('throttle:15,1,cch-archivos');
            Route::get('conversaciones/{id}/archivos/{mensaje}', 'archivo')->whereNumber(['id', 'mensaje'])->middleware('throttle:120,1,cch-ver-archivo');
            Route::post('conversaciones/{id}/llamada', 'llamar')->whereNumber('id')->middleware('throttle:6,1,cch-llamada');
            // Propuestas y acuerdos
            Route::post('conversaciones/{id}/propuestas', 'proponer')->whereNumber('id')->middleware('throttle:20,1,cch-propuesta');
            Route::post('conversaciones/{id}/propuestas/{mensaje}/aceptar', 'aceptar')->whereNumber(['id', 'mensaje'])->middleware('throttle:20,1,cch-propuesta');
            Route::post('conversaciones/{id}/propuestas/{mensaje}/rechazar', 'rechazar')->whereNumber(['id', 'mensaje'])->middleware('throttle:20,1,cch-propuesta');
            Route::post('conversaciones/{id}/propuestas/{mensaje}/retirar', 'retirar')->whereNumber(['id', 'mensaje'])->middleware('throttle:20,1,cch-propuesta');
            Route::get('acuerdos', 'acuerdos');
            Route::post('acuerdos/{id}/pagar', 'pagarAcuerdo')->whereNumber('id')->middleware('throttle:20,1,cch-acuerdo');
            Route::post('acuerdos/{id}/cancelar', 'cancelarAcuerdo')->whereNumber('id')->middleware('throttle:20,1,cch-acuerdo');
            // Ciclo del trabajo, reseñas, notificaciones y reportes (Fase 5)
            Route::post('acuerdos/{id}/{accion}', 'avanzarAcuerdo')->whereNumber('id')->whereIn('accion', ['iniciar', 'entregar', 'confirmar'])->middleware('throttle:20,1,cch-acuerdo');
            Route::post('acuerdos/{id}/resena', 'resenar')->whereNumber('id')->middleware('throttle:10,1,cch-resena');
            Route::get('resenas', 'misResenas');
            Route::post('resenas/{id}/respuesta', 'responderResena')->whereNumber('id')->middleware('throttle:10,1,cch-resena');
            Route::get('notificaciones', 'notificaciones')->middleware('throttle:60,1,cch-notificaciones');
            Route::post('notificaciones/leidas', 'marcarNotificaciones')->middleware('throttle:60,1,cch-notificaciones');
            Route::post('reportes', 'reportar')->middleware('throttle:10,1,cch-reporte');
        });
    });

    // Administración (contraseña ADMIN_PASSWORD)
    Route::middleware(ClaveAdmin::class)->prefix('admin')->group(function () {
        Route::get('reclamaciones', [ReclamacionesController::class, 'listar']);
        Route::post('reclamaciones/{id}/respuesta', [ReclamacionesController::class, 'responder'])->whereNumber('id');
        Route::post('reclamaciones/{id}/reintentar', [ReclamacionesController::class, 'reintentar'])->whereNumber('id');
        Route::get('reclamaciones/{id}/pdf', [ReclamacionesController::class, 'pdfAdmin'])->whereNumber('id');
        Route::get('cuentas', [CuentaController::class, 'adminCuentas']);
        Route::post('cuentas/{id}/recarga', [CuentaController::class, 'adminRecarga'])->whereNumber('id');
        Route::post('cuentas/{id}/ajuste', [CuentaController::class, 'adminAjuste'])->whereNumber('id');
        Route::post('suscripciones/cerrar', [CuentaController::class, 'adminCerrarSuscripciones']);
        Route::get('cachuelo/reportes', [CachueloController::class, 'adminReportes']);
        Route::get('cachuelo/reportes/{id}', [CachueloController::class, 'adminReporte'])->whereNumber('id');
        Route::post('cachuelo/reportes/{id}/resolver', [CachueloController::class, 'adminResolver'])->whereNumber('id');
        Route::post('cachuelo/usuarios/{id}/suspension', [CachueloController::class, 'adminSuspension'])->whereNumber('id');
        Route::get('cachuelo/verificaciones', [CachueloController::class, 'adminVerificaciones']);
        Route::post('cachuelo/verificaciones/{id}', [CachueloController::class, 'adminVerificar'])->whereNumber('id');
    });

    Route::any('{resto}', fn () => response()->json(['error' => 'No encontrado'], 404))->where('resto', '.*');
});

// Todo lo demás es la página React (React Router decide qué mostrar).
Route::view('/{ruta?}', 'app')->where('ruta', '^(?!api/|build/).*$');
