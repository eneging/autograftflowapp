<?php

namespace App\Servicios;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use setasign\Fpdi\PdfParser\StreamReader;
use setasign\Fpdi\Tcpdf\Fpdi;

/** Plataforma AutograFlow: documentos, firmantes, campos, firma y PDF final con certificado. */
class Documentos
{
    public const TIPOS = ['firma', 'texto', 'fecha', 'casilla', 'sello', 'huella', 'calculo'];
    public const TIPOS_IMAGEN = ['firma', 'sello', 'huella'];
    /** Datos que puede llenar quien prepara el documento (el resto lo llena un firmante o lo calcula el PDF). */
    public const TIPOS_DATO = ['texto', 'fecha', 'casilla'];
    /** «Firmante» de los campos sin firmante: los llena quien prepara el documento o los calcula el PDF. */
    public const PREPARADOR = 'preparador';
    public const COLORES = ['#4d148c', '#ff6200', '#0e9f6e', '#2563eb', '#c026d3', '#b45309', '#0891b2', '#be123c'];
    private const ETIQUETA = ['firma' => 'firma', 'texto' => 'texto', 'fecha' => 'fecha', 'casilla' => 'casilla', 'sello' => 'sello', 'huella' => 'huella', 'calculo' => 'cálculo'];

    private static function disco()
    {
        return Storage::disk('local');
    }

    public static function evento(int $documentoId, string $tipo, string $detalle, ?array $origen = null, ?int $firmanteId = null): void
    {
        DB::table('eventos')->insert([
            'documento_id' => $documentoId, 'firmante_id' => $firmanteId, 'tipo' => $tipo, 'detalle' => Str::limit($detalle, 497),
            'ip' => $origen['ip'] ?? null, 'agente' => isset($origen['agente']) ? Str::limit($origen['agente'], 297) : null, 'creado_en' => now(),
        ]);
    }

    // ---------------------------------------------------------------- dueño del documento

    /**
     * Guarda un PDF subido. La página ya lo preparó (enderezó las páginas y lo guardó sin «object streams»
     * para que FPDI pueda leerlo); aquí se comprueba que se pueda leer y se toman sus medidas reales.
     */
    public static function crear(User $u, string $nombre, string $original, string $preparado, array $detectados, array $origen, ?string $formulario = null, string $idioma = 'es'): array
    {
        $idioma = in_array($idioma, ['es', 'en'], true) ? $idioma : 'es';
        // Campos y scripts de cálculo del PDF (los lee la página con pdf.js): se guardan tal cual si son JSON válido.
        if ($formulario !== null && (strlen($formulario) > 3_000_000 || ! is_array(json_decode($formulario, true)['objects'] ?? null))) {
            $formulario = null;
        }
        foreach ([$original, $preparado] as $pdf) {
            if (! str_starts_with($pdf, '%PDF-')) {
                throw new ErrorUso('El archivo no es un PDF');
            }
        }
        try {
            $lector = new Fpdi('P', 'pt'); // medidas en puntos PDF, como las coordenadas de los campos
            $n = $lector->setSourceFile(StreamReader::createByString($preparado));
            $paginas = [];
            for ($i = 1; $i <= $n; $i++) {
                $t = $lector->getTemplateSize($lector->importPage($i));
                $paginas[] = ['ancho' => round($t['width'], 3), 'alto' => round($t['height'], 3)];
            }
        } catch (\Throwable) {
            throw new ErrorUso('No se pudo leer el PDF. Si está protegido con contraseña, quita la protección y vuelve a subirlo.');
        }
        if (! $paginas) {
            throw new ErrorUso('El PDF no tiene páginas.');
        }
        if (count($paginas) > config('autograflow.limites.paginas')) {
            throw new ErrorUso('El PDF tiene más de '.config('autograflow.limites.paginas').' páginas.');
        }

        // Campos detectados en el PDF (texto, casillas, firmas): son sugerencias, se validan y se recortan a la página.
        // Los de una plantilla frecuente («Docs Plantillas frecuentes») traen además el firmante de cada firma, sello o
        // huella (1, 2…) y el valor inicial de algunos datos (la fecha de hoy…), que quien prepara puede cambiar.
        $campos = [];
        foreach (array_slice($detectados, 0, config('autograflow.limites.campos')) as $c) {
            $p = $paginas[(int) ($c['pagina'] ?? 0) - 1] ?? null;
            if (! $p || ! in_array($c['tipo'] ?? '', self::TIPOS, true)) {
                continue;
            }
            $nombrePdf = Str::limit((string) ($c['nombrePdf'] ?? ''), 197, '');
            $campo = self::recortar(['tipo' => $c['tipo'], 'pagina' => (int) $c['pagina'], 'x' => (float) $c['x'], 'y' => (float) $c['y'],
                'w' => (float) $c['w'], 'h' => (float) $c['h'], 'etiqueta' => Str::limit((string) ($c['etiqueta'] ?? ''), 117), 'nombre_pdf' => $nombrePdf ?: null], $p);
            $firmante = null;
            if (in_array($c['tipo'], self::TIPOS_IMAGEN, true)) {
                $firmante = filter_var($c['firmante'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => count(self::COLORES)]]) ?: 1;
            } elseif (in_array($c['tipo'], ['texto', 'fecha'], true) && ($valor = self::valorInicial($c)) !== null) {
                $campo['valor'] = $valor;
            }
            $campos[] = [$campo, $firmante];
        }
        // Firmantes: el 1 o los que pida la plantilla, numerados seguidos (1, 2…) y cada uno con su color.
        $numeros = array_values(array_unique(array_filter(array_column($campos, 1)))) ?: [1];
        sort($numeros);

        $id = DB::transaction(function () use ($u, $nombre, $original, $preparado, $paginas, $campos, $numeros, $origen, $formulario, $idioma) {
            $id = DB::table('documentos')->insertGetId([
                'cuenta_id' => $u->cuenta_id, 'user_id' => $u->id, 'nombre' => Str::limit($nombre, 157), 'archivo' => '', 'idioma' => $idioma,
                'sha256_original' => hash('sha256', $original), 'paginas' => json_encode($paginas), 'formulario' => $formulario, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $ruta = "documentos/{$id}/original.pdf";
            self::disco()->put($ruta, $preparado);
            DB::table('documentos')->where('id', $id)->update(['archivo' => $ruta]);
            $ids = [];
            foreach ($numeros as $i => $k) {
                $ids[$k] = DB::table('firmantes')->insertGetId(['documento_id' => $id, 'orden' => $i + 1, 'nombre' => 'Firmante '.($i + 1), 'color' => self::COLORES[$i]]);
            }
            // Como en el prototipo: los datos detectados los llena quien prepara el documento (puede asignarlos a un
            // firmante en el editor); las firmas, sellos y huellas, a su firmante (el 1 si no dice); los calculados, el PDF.
            foreach ($campos as [$c, $k]) {
                DB::table('campos')->insert($c + ['documento_id' => $id, 'firmante_id' => $k ? $ids[$k] : null, 'obligatorio' => $c['tipo'] === 'firma']);
            }
            self::evento($id, 'creado', "Documento creado por {$u->name} ({$u->email})", $origen);
            return $id;
        });
        return ['id' => $id, 'camposDetectados' => count($campos)];
    }

    /** Valor inicial de un dato que viene con el PDF: se acepta como lo que escribe quien prepara; si no sirve, sin valor. */
    private static function valorInicial(array $c): ?string
    {
        try {
            return self::valorDelPreparador(['tipo' => $c['tipo'], 'valor' => $c['valor'] ?? null]);
        } catch (ErrorUso) {
            return null;
        }
    }

    private static function recortar(array $c, array $p): array
    {
        $c['w'] = min(max($c['w'], 6), $p['ancho']);
        $c['h'] = min(max($c['h'], 6), $p['alto']);
        $c['x'] = min(max(0, $c['x']), $p['ancho'] - $c['w']);
        $c['y'] = min(max(0, $c['y']), $p['alto'] - $c['h']);
        return $c;
    }

    public static function documentoDe(int $cuentaId, int $id): object
    {
        return DB::table('documentos')->where('id', $id)->where('cuenta_id', $cuentaId)->first() ?? throw new ErrorUso('Documento no encontrado', 404);
    }

    public static function listar(int $cuentaId): array
    {
        return DB::table('documentos as d')->leftJoin('firmantes as f', 'f.documento_id', '=', 'd.id')
            ->where('d.cuenta_id', $cuentaId)
            ->groupBy('d.id', 'd.nombre', 'd.estado', 'd.es_plantilla', 'd.created_at', 'd.enviado_en', 'd.completado_en')
            ->orderByDesc('d.id')->limit(500)
            ->get(['d.id', 'd.nombre', 'd.estado', 'd.es_plantilla', 'd.created_at', 'd.enviado_en', 'd.completado_en',
                DB::raw('COUNT(f.id) as firmantes'), DB::raw("SUM(CASE WHEN f.estado = 'firmado' THEN 1 ELSE 0 END) as firmados")])
            ->map(fn ($f) => [
                'id' => $f->id, 'nombre' => $f->nombre, 'estado' => $f->estado, 'creadoEn' => Fechas::iso($f->created_at),
                'enviadoEn' => Fechas::iso($f->enviado_en), 'completadoEn' => Fechas::iso($f->completado_en),
                'firmantes' => (int) $f->firmantes, 'firmados' => (int) $f->firmados, 'esPlantilla' => (bool) $f->es_plantilla,
            ])->all();
    }

    public static function detalle(int $cuentaId, int $id): array
    {
        $d = self::documentoDe($cuentaId, $id);
        if ($d->estado === 'en_firma' && ! DB::table('firmantes')->where('documento_id', $id)->where('estado', '<>', 'firmado')->exists()) {
            self::completarSinFallar($id);
            $d = self::documentoDe($cuentaId, $id);
        }
        $clave = fn ($fid) => $fid ? "f{$fid}" : self::PREPARADOR;
        return [
            'id' => $d->id, 'nombre' => $d->nombre, 'estado' => $d->estado, 'esPlantilla' => (bool) $d->es_plantilla, 'orden' => $d->orden,
            'bloquearDibujo' => (bool) $d->bloquear_dibujo, 'bloquearSello' => (bool) $d->bloquear_sello,
            'flujo' => (bool) $d->flujo, 'certificado' => (bool) $d->certificado_evidencias, 'idioma' => $d->idioma ?? 'es',
            'mensaje' => $d->mensaje, 'paginas' => json_decode($d->paginas, true), 'sha256Original' => $d->sha256_original, 'sha256Final' => $d->sha256_final,
            'creadoEn' => Fechas::iso($d->created_at), 'enviadoEn' => Fechas::iso($d->enviado_en), 'completadoEn' => Fechas::iso($d->completado_en),
            'firmantes' => DB::table('firmantes')->where('documento_id', $id)->orderBy('orden')->get()->map(fn ($f) => [
                'id' => $f->id, 'clave' => $clave($f->id), 'orden' => $f->orden, 'nombre' => $f->nombre, 'telefono' => $f->telefono, 'email' => $f->email,
                'pedirDni' => (bool) $f->pedir_dni, 'pedirRostro' => (bool) $f->pedir_rostro, 'modoTexto' => $f->modo_texto ?? 'asignados', 'color' => $f->color, 'token' => $f->token, 'estado' => $f->estado, 'abiertoEn' => Fechas::iso($f->abierto_en),
                'firmadoEn' => Fechas::iso($f->firmado_en), 'motivoRechazo' => $f->motivo_rechazo,
            ])->all(),
            'campos' => DB::table('campos')->where('documento_id', $id)->orderBy('id')->get()->map(fn ($c) => [
                'id' => $c->id, 'firmante' => $clave($c->firmante_id), 'tipo' => $c->tipo, 'pagina' => $c->pagina,
                'x' => (float) $c->x, 'y' => (float) $c->y, 'w' => (float) $c->w, 'h' => (float) $c->h,
                'etiqueta' => $c->etiqueta, 'obligatorio' => (bool) $c->obligatorio, 'lleno' => (bool) ($c->imagen || ($c->valor !== null && $c->valor !== '' && $c->valor !== '0')),
                'valor' => $c->tipo === 'casilla' ? ($c->valor === null ? null : $c->valor === '1') : $c->valor, 'nombrePdf' => $c->nombre_pdf ?? '',
                'bloqueado' => (bool) ($c->bloqueado ?? false), 'libre' => (bool) ($c->libre ?? false),
            ])->all(),
            'formulario' => $d->formulario ? json_decode($d->formulario, true) : null,
            'eventos' => DB::table('eventos as e')->leftJoin('firmantes as f', 'f.id', '=', 'e.firmante_id')->where('e.documento_id', $id)->orderBy('e.id')
                ->get(['e.tipo', 'e.detalle', 'e.creado_en', 'f.nombre as firmante'])
                ->map(fn ($e) => ['tipo' => $e->tipo, 'detalle' => $e->detalle, 'firmante' => $e->firmante, 'creadoEn' => Fechas::iso($e->creado_en)])->all(),
        ];
    }

    /** Lo hecho en el editor (solo en borrador): reemplaza firmantes y campos. */
    public static function guardar(int $cuentaId, int $id, array $datos): void
    {
        $d = self::documentoDe($cuentaId, $id);
        if ($d->estado !== 'borrador') {
            throw new ErrorUso('El documento ya fue enviado y no se puede modificar', 409);
        }
        $paginas = json_decode($d->paginas, true);
        $claves = array_column($datos['firmantes'], 'clave');
        if (count(array_unique($claves)) !== count($claves)) {
            throw new ErrorUso('Hay firmantes repetidos');
        }
        $modos = array_column($datos['firmantes'], 'modoTexto', 'clave');
        foreach ($datos['campos'] as &$c) {
            // Bloqueado: queda vacío y nadie lo llena (solo campos de texto, fecha o casilla).
            $c['bloqueado'] = ($c['bloqueado'] ?? false) && in_array($c['tipo'], self::TIPOS_DATO, true);
            if ($c['bloqueado']) {
                $c['firmante'] = self::PREPARADOR;
            }
            if ($c['tipo'] === 'calculo') {
                $c['firmante'] = self::PREPARADOR; // lo calcula el PDF, nadie lo llena
            } elseif ($c['firmante'] === self::PREPARADOR) {
                if (! in_array($c['tipo'], self::TIPOS_DATO, true)) {
                    throw new ErrorUso('La firma, el sello y la huella deben asignarse a un firmante');
                }
            } elseif (! in_array($c['firmante'], $claves, true)) {
                throw new ErrorUso('Hay un campo asignado a un firmante que no existe');
            } elseif (in_array($c['tipo'], self::TIPOS_DATO, true) && ($modos[$c['firmante']] ?? 'asignados') === 'solo') {
                throw new ErrorUso('Hay campos de texto asignados a un firmante que solo firma, sella o pone su huella');
            }
            $p = $paginas[$c['pagina'] - 1] ?? throw new ErrorUso('Hay un campo en una página que no existe');
            $c = self::recortar($c, $p);
            $c['valor'] = $c['firmante'] === self::PREPARADOR && $c['tipo'] !== 'calculo' && ! $c['bloqueado'] ? self::valorDelPreparador($c) : null;
        }
        unset($c);
        DB::transaction(function () use ($id, $datos) {
            DB::table('documentos')->where('id', $id)->update(['nombre' => $datos['nombre'], 'orden' => $datos['orden'], 'mensaje' => $datos['mensaje'],
                'bloquear_dibujo' => $datos['bloquearDibujo'] ?? false, 'bloquear_sello' => $datos['bloquearSello'] ?? false,
                'flujo' => $datos['flujo'] ?? false, 'certificado_evidencias' => $datos['certificado'] ?? false, 'updated_at' => now()] + (isset($datos['idioma']) ? ['idioma' => $datos['idioma']] : []));
            DB::table('campos')->where('documento_id', $id)->delete();
            DB::table('firmantes')->where('documento_id', $id)->delete();
            $ids = [];
            foreach ($datos['firmantes'] as $i => $f) {
                $ids[$f['clave']] = DB::table('firmantes')->insertGetId([
                    'documento_id' => $id, 'orden' => $i + 1, 'nombre' => $f['nombre'], 'telefono' => $f['telefono'], 'email' => $f['email'],
                    'color' => self::COLORES[$i % count(self::COLORES)], 'pedir_dni' => $f['pedirDni'] ?? false, 'pedir_rostro' => $f['pedirRostro'] ?? false, 'modo_texto' => $f['modoTexto'] ?? 'asignados',
                ]);
            }
            foreach ($datos['campos'] as $c) {
                $preparador = $c['firmante'] === self::PREPARADOR;
                DB::table('campos')->insert([
                    'documento_id' => $id, 'firmante_id' => $preparador ? null : $ids[$c['firmante']], 'tipo' => $c['tipo'], 'pagina' => $c['pagina'],
                    'x' => $c['x'], 'y' => $c['y'], 'w' => $c['w'], 'h' => $c['h'], 'etiqueta' => $c['etiqueta'], 'obligatorio' => ! $preparador && $c['obligatorio'],
                    'valor' => $c['valor'], 'nombre_pdf' => ($c['nombrePdf'] ?? '') ?: null, 'bloqueado' => $c['bloqueado'],
                ]);
            }
        });
    }

    /** Lo que escribió quien prepara el documento: queda impreso tal cual; vacío (o casilla sin marcar) → null. */
    private static function valorDelPreparador(array $c): ?string
    {
        $v = $c['valor'] ?? null;
        if ($c['tipo'] === 'casilla') {
            return $v === true || $v === '1' ? '1' : null;
        }
        if (! is_string($v) || trim($v) === '') {
            return null;
        }
        $s = Str::limit(trim($v), config('autograflow.limites.texto'), '');
        if ($c['tipo'] === 'fecha' && ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) {
            throw new ErrorUso('Hay una fecha inválida en los campos que llenas tú');
        }
        return $s;
    }

    /**
     * Envía a firmar: cobra el envío del saldo (tarifa «envio», o «envioVarios» si viene de una plantilla enviada a varios, más los
     * firmantes después de los incluidos) y crea el enlace de cada firmante. Si no alcanza el saldo, no se envía nada (402).
     */
    public static function enviar(User $u, int $id, array $origen, bool $varios = false): void
    {
        $det = self::detalle($u->cuenta_id, $id);
        if ($det['estado'] !== 'borrador') {
            throw new ErrorUso('El documento ya fue enviado', 409);
        }
        if ($det['esPlantilla']) {
            throw new ErrorUso('Es una plantilla: usa «Usar plantilla» para crear un documento nuevo y enviarlo', 409);
        }
        if (! $det['firmantes']) {
            throw new ErrorUso('Agrega al menos un firmante');
        }
        $sinCampos = array_filter($det['firmantes'], fn ($f) => ! array_filter($det['campos'], fn ($c) => $c['firmante'] === $f['clave']));
        if ($sinCampos) {
            throw new ErrorUso(implode(', ', array_column($sinCampos, 'nombre')).' no tiene campos para llenar o firmar');
        }
        // Con DNI, la firma sale de una foto de la firma en papel y la huella del reverso del DNI: necesita los dos espacios.
        foreach ($det['firmantes'] as $f) {
            $tipos = array_column(array_filter($det['campos'], fn ($c) => $c['firmante'] === $f['clave']), 'tipo');
            if ($f['pedirDni'] && (! in_array('firma', $tipos, true) || ! in_array('huella', $tipos, true))) {
                throw new ErrorUso("Marca un espacio para la firma y otro para la huella de {$f['nombre']}: se tomarán con su DNI");
            }
        }
        DB::transaction(function () use ($u, $id, $det, $origen, $varios) {
            $firmantes = count($det['firmantes']);
            Saldo::cobrar($u->cuenta_id, $u->id, Saldo::costoEnvio($firmantes, $varios),
                ($varios ? 'Envío a varios' : 'Envío a firmar').": {$det['nombre']} ({$firmantes} ".($firmantes === 1 ? 'firmante' : 'firmantes').')', "envio:{$id}", "documento:{$id}");
            foreach ($det['firmantes'] as $f) {
                DB::table('firmantes')->where('id', $f['id'])->update(['token' => Str::random(32)]);
            }
            DB::table('documentos')->where('id', $id)->update(['estado' => 'en_firma', 'enviado_en' => now(), 'updated_at' => now()]);
            self::evento($id, 'enviado', 'Enviado a firmar a '.implode(', ', array_column($det['firmantes'], 'nombre')).' ('.($det['orden'] === 'secuencial' ? 'en orden' : 'en paralelo').')', $origen);
        });
        // Aviso por correo: a todos si firman a la vez, o solo al primero si firman en orden.
        self::despues(fn () => Avisos::turno($id, $det['orden'] === 'paralelo' ? 'todos' : 'siguiente'));
    }

    /** Reenvía por correo la invitación a un firmante pendiente (como máximo una vez cada 10 minutos). */
    public static function recordar(int $cuentaId, int $id, int $firmanteId): void
    {
        $d = self::documentoDe($cuentaId, $id);
        if ($d->estado !== 'en_firma') {
            throw new ErrorUso('El documento ya no está en firma', 409);
        }
        $f = DB::table('firmantes')->where('id', $firmanteId)->where('documento_id', $id)->first() ?? throw new ErrorUso('Firmante no encontrado', 404);
        if ($f->estado !== 'pendiente') {
            throw new ErrorUso("{$f->nombre} ya respondió", 409);
        }
        if (! $f->email) {
            throw new ErrorUso("{$f->nombre} no tiene correo: envíale el enlace por WhatsApp");
        }
        if ($d->orden === 'secuencial' && DB::table('firmantes')->where('documento_id', $id)->where('orden', '<', $f->orden)->where('estado', '<>', 'firmado')->exists()) {
            throw new ErrorUso("Todavía no es el turno de {$f->nombre}", 409);
        }
        if (! \Illuminate\Support\Facades\Cache::add("recordar:{$f->id}", true, now()->addMinutes(10))) {
            throw new ErrorUso('Ya le enviaste un recordatorio hace poco. Espera unos minutos.', 429);
        }
        if (! Avisos::recordar($id, $f->id)) {
            \Illuminate\Support\Facades\Cache::forget("recordar:{$f->id}");
            throw new ErrorUso('No se pudo enviar el correo. Revisa la configuración de correo del servidor.', 502);
        }
    }

    public static function marcarPlantilla(int $cuentaId, int $id, bool $es): void
    {
        if (self::documentoDe($cuentaId, $id)->estado !== 'borrador') {
            throw new ErrorUso('Solo un borrador puede ser plantilla', 409);
        }
        DB::table('documentos')->where('id', $id)->update(['es_plantilla' => $es]);
    }

    /** Borrador nuevo con el mismo PDF, firmantes (sin contactos si es plantilla) y campos. */
    public static function duplicar(User $u, int $id, array $origen): array
    {
        $d = self::documentoDe($u->cuenta_id, $id);
        $det = self::detalle($u->cuenta_id, $id);
        $nuevo = DB::transaction(function () use ($u, $d, $det, $origen) {
            $nuevo = DB::table('documentos')->insertGetId([
                'cuenta_id' => $u->cuenta_id, 'user_id' => $u->id, 'nombre' => $d->nombre, 'orden' => $d->orden, 'mensaje' => $d->mensaje,
                'bloquear_dibujo' => $d->bloquear_dibujo, 'bloquear_sello' => $d->bloquear_sello,
                'flujo' => $d->flujo, 'certificado_evidencias' => $d->certificado_evidencias, 'idioma' => $d->idioma ?? 'es',
                'archivo' => '', 'sha256_original' => $d->sha256_original, 'paginas' => $d->paginas, 'formulario' => $d->formulario, 'created_at' => now(), 'updated_at' => now(),
                // Los documentos creados desde una plantilla quedan en su historial de envíos.
                'plantilla_id' => $d->es_plantilla ? $d->id : null,
            ]);
            $ruta = "documentos/{$nuevo}/original.pdf";
            self::disco()->put($ruta, self::disco()->get($d->archivo));
            DB::table('documentos')->where('id', $nuevo)->update(['archivo' => $ruta]);
            $ids = [];
            foreach ($det['firmantes'] as $f) {
                $ids[$f['clave']] = DB::table('firmantes')->insertGetId([
                    'documento_id' => $nuevo, 'orden' => $f['orden'], 'nombre' => $f['nombre'], 'color' => $f['color'], 'pedir_dni' => $f['pedirDni'], 'pedir_rostro' => $f['pedirRostro'], 'modo_texto' => $f['modoTexto'],
                    'telefono' => $det['esPlantilla'] ? '' : $f['telefono'], 'email' => $det['esPlantilla'] ? '' : $f['email'],
                ]);
            }
            foreach (array_filter($det['campos'], fn ($c) => ! $c['libre']) as $c) {
                // Se copia lo que escribió quien preparó el documento (no lo que llenaron los firmantes ni los cálculos).
                $preparador = $c['firmante'] === self::PREPARADOR;
                $valor = $preparador && $c['tipo'] !== 'calculo' ? ($c['tipo'] === 'casilla' ? ($c['valor'] ? '1' : null) : $c['valor']) : null;
                DB::table('campos')->insert([
                    'documento_id' => $nuevo, 'firmante_id' => $preparador ? null : $ids[$c['firmante']], 'tipo' => $c['tipo'], 'pagina' => $c['pagina'],
                    'x' => $c['x'], 'y' => $c['y'], 'w' => $c['w'], 'h' => $c['h'], 'etiqueta' => $c['etiqueta'], 'obligatorio' => $c['obligatorio'],
                    'valor' => $valor, 'nombre_pdf' => $c['nombrePdf'] ?: null, 'bloqueado' => $c['bloqueado'],
                ]);
            }
            self::evento($nuevo, 'creado', "Creado por {$u->name} a partir de «{$d->nombre}»".($det['esPlantilla'] ? ' (plantilla)' : ''), $origen);
            return $nuevo;
        });
        return ['id' => $nuevo];
    }

    /**
     * «Enviar a varios» desde una plantilla: por cada destinatario se crea un documento propio (con su nombre) en el que
     * ese destinatario ocupa el lugar del firmante elegido, y se envía. Los demás firmantes conservan los datos de la
     * plantilla. Cada documento cobra la tarifa «envioVarios» del saldo; si el saldo se acaba (o la plantilla tiene un problema), se
     * detiene y los que faltan se marcan como no enviados.
     *
     * @param  array<int, array{nombre?: string, telefono?: string, email?: string}>  $destinatarios
     */
    public static function enviarAVarios(User $u, int $plantillaId, int $ordenFirmante, array $destinatarios, array $origen): array
    {
        $p = self::documentoDe($u->cuenta_id, $plantillaId);
        if (! $p->es_plantilla) {
            throw new ErrorUso('Solo se puede enviar a varios desde una plantilla', 409);
        }
        $plantillaFirmantes = DB::table('firmantes')->where('documento_id', $plantillaId)->orderBy('orden')->get();
        if (! $plantillaFirmantes->firstWhere('orden', $ordenFirmante)) {
            throw new ErrorUso('Elige qué firmante cambia en cada envío');
        }
        if (! $destinatarios) {
            throw new ErrorUso('Agrega al menos un destinatario');
        }
        if (count($destinatarios) > 50) {
            throw new ErrorUso('Puedes enviar a 50 personas como máximo por vez');
        }
        $lista = [];
        $errores = [];
        foreach (array_values($destinatarios) as $i => $d) {
            $nombre = trim(preg_replace('/\s+/u', ' ', (string) ($d['nombre'] ?? '')));
            $telefono = trim((string) ($d['telefono'] ?? ''));
            $email = trim((string) ($d['email'] ?? ''));
            if (mb_strlen($nombre) < 2 || mb_strlen($nombre) > 120) {
                $errores["destinatarios.{$i}.nombre"] = 'Escribe su nombre';
            }
            if ($telefono !== '' && (mb_strlen($telefono) > 30 || ! preg_match('/^[+\d][\d\s()-]{6,}$/', $telefono))) {
                $errores["destinatarios.{$i}.telefono"] = 'WhatsApp inválido';
            }
            if ($email !== '' && (mb_strlen($email) > 160 || ! filter_var($email, FILTER_VALIDATE_EMAIL))) {
                $errores["destinatarios.{$i}.email"] = 'Correo inválido';
            }
            if ($telefono === '' && $email === '') {
                $errores["destinatarios.{$i}.telefono"] = 'Falta su WhatsApp o su correo';
            }
            $lista[] = ['nombre' => $nombre, 'telefono' => $telefono, 'email' => $email];
        }
        if ($errores) {
            throw new ErrorUso('Revisa los datos de los destinatarios', 400, $errores);
        }

        $resultados = [];
        $detenido = null;
        $sinSaldo = false; // se detuvo por saldo insuficiente (402): la página ofrece recargar
        foreach ($lista as $dest) {
            if ($detenido) {
                $resultados[] = $dest + ['documentoId' => null, 'token' => null, 'esperaTurno' => false, 'error' => "No se envió: {$detenido}", 'sinSaldo' => $sinSaldo];
                continue;
            }
            $nuevo = null;
            try {
                $nuevo = self::duplicar($u, $plantillaId, $origen)['id'];
                DB::table('documentos')->where('id', $nuevo)->update(['nombre' => Str::limit("{$p->nombre} — {$dest['nombre']}", 157)]);
                foreach ($plantillaFirmantes as $pf) {
                    DB::table('firmantes')->where('documento_id', $nuevo)->where('orden', $pf->orden)->update((int) $pf->orden === $ordenFirmante
                        ? $dest : ['telefono' => (string) $pf->telefono, 'email' => (string) $pf->email]);
                }
                self::enviar($u, $nuevo, $origen, true);
                $resultados[] = $dest + [
                    'documentoId' => $nuevo,
                    'token' => DB::table('firmantes')->where('documento_id', $nuevo)->where('orden', $ordenFirmante)->value('token'),
                    // En orden, si no es el primero, su enlace se activa cuando firmen los anteriores.
                    'esperaTurno' => $p->orden === 'secuencial' && $ordenFirmante > 1,
                    'error' => null,
                    'sinSaldo' => false,
                ];
            } catch (ErrorUso $e) {
                if ($nuevo) {
                    DB::table('documentos')->where('id', $nuevo)->delete();
                    self::disco()->deleteDirectory("documentos/{$nuevo}");
                }
                $detenido = $e->getMessage();
                $sinSaldo = $e->estado === 402;
                $resultados[] = $dest + ['documentoId' => null, 'token' => null, 'esperaTurno' => false, 'error' => $detenido, 'sinSaldo' => $sinSaldo];
            }
        }
        return $resultados;
    }

    /** Historial de una plantilla: los documentos creados desde ella, con sus firmantes y su estado. */
    public static function enviosDePlantilla(int $cuentaId, int $plantillaId): array
    {
        self::documentoDe($cuentaId, $plantillaId);
        $docs = DB::table('documentos')->where('cuenta_id', $cuentaId)->where('plantilla_id', $plantillaId)->orderByDesc('id')->limit(500)
            ->get(['id', 'nombre', 'estado', 'created_at', 'enviado_en', 'completado_en', 'archivo_final']);
        $firmantes = DB::table('firmantes')->whereIn('documento_id', $docs->pluck('id'))->orderBy('orden')
            ->get(['documento_id', 'nombre', 'estado', 'firmado_en'])->groupBy('documento_id');
        return $docs->map(fn ($d) => [
            'id' => $d->id, 'nombre' => $d->nombre, 'estado' => $d->estado, 'creadoEn' => Fechas::iso($d->created_at),
            'enviadoEn' => Fechas::iso($d->enviado_en), 'completadoEn' => Fechas::iso($d->completado_en),
            // Completado sin PDF final todavía (se genera al abrir el documento).
            'pdfListo' => (bool) $d->archivo_final,
            'firmantes' => ($firmantes[$d->id] ?? collect())->map(fn ($f) => ['nombre' => $f->nombre, 'estado' => $f->estado, 'firmadoEn' => Fechas::iso($f->firmado_en)])->values()->all(),
        ])->all();
    }

    /** ZIP con los PDF firmados (con su certificado) de todos los documentos completados de una plantilla. */
    public static function zipFirmados(int $cuentaId, int $plantillaId): array
    {
        $p = self::documentoDe($cuentaId, $plantillaId);
        $ids = DB::table('documentos')->where('cuenta_id', $cuentaId)->where('plantilla_id', $plantillaId)->where('estado', 'completado')->orderBy('id')->pluck('id');
        if ($ids->isEmpty()) {
            throw new ErrorUso('Todavía no hay documentos firmados por todos', 404);
        }
        $tmp = tempnam(sys_get_temp_dir(), 'af');
        $zip = new \ZipArchive;
        $zip->open($tmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $agregados = 0;
        foreach ($ids as $id) {
            $d = self::documentoDe($cuentaId, $id);
            if (! $d->archivo_final) {
                self::detalle($cuentaId, $id); // genera el PDF final si quedó pendiente
                $d = self::documentoDe($cuentaId, $id);
            }
            if ($d->archivo_final) {
                $nombre = substr(preg_replace('/[^\w.-]+/', '_', Str::ascii($d->nombre)), 0, 90) ?: 'documento';
                $zip->addFromString("{$nombre}_{$d->id}_firmado.pdf", self::disco()->get($d->archivo_final));
                $agregados++;
            }
        }
        $zip->close();
        $bytes = (string) file_get_contents($tmp);
        @unlink($tmp);
        if (! $agregados) {
            throw new ErrorUso('Los PDF firmados todavía no se pudieron generar. Inténtalo de nuevo más tarde.', 503);
        }
        return [$bytes, "{$p->nombre}_firmados"];
    }

    /**
     * Quita una página del borrador: el PDF que se enviará ya no la tiene, se borran los campos que había en ella y los
     * de las páginas siguientes suben una página. La huella SHA-256 del original no cambia (es la del archivo subido).
     */
    public static function eliminarPagina(int $cuentaId, int $id, int $pagina, array $origen): void
    {
        self::eliminarPaginas($cuentaId, $id, [$pagina], $origen);
    }

    /**
     * Quita varias páginas del borrador a la vez (p. ej. «2-5» o «2,5» en el editor): se rearma el PDF con las demás,
     * se borran los campos de las quitadas y los de las siguientes pasan a su nuevo número.
     */
    public static function eliminarPaginas(int $cuentaId, int $id, array $quitar, array $origen): void
    {
        $d = self::documentoDe($cuentaId, $id);
        if ($d->estado !== 'borrador') {
            throw new ErrorUso('El documento ya fue enviado y no se puede modificar', 409);
        }
        $paginas = json_decode($d->paginas, true);
        $quitar = array_values(array_unique(array_map('intval', $quitar)));
        sort($quitar);
        if (! $quitar || $quitar[0] < 1 || end($quitar) > count($paginas)) {
            throw new ErrorUso('Esa página no existe', 404);
        }
        if (count($quitar) >= count($paginas)) {
            throw new ErrorUso('El documento debe tener al menos una página');
        }
        $quitadas = array_flip($quitar);
        $pdf = PdfFinal::nuevo();
        $total = $pdf->setSourceFile(StreamReader::createByString(self::disco()->get($d->archivo)));
        // Nuevo número de cada página que queda (las quitadas no tienen).
        $nuevo = [];
        for ($i = 1; $i <= $total; $i++) {
            if (isset($quitadas[$i])) {
                continue;
            }
            $nuevo[$i] = count($nuevo) + 1;
            $tpl = $pdf->importPage($i);
            $t = $pdf->getTemplateSize($tpl);
            $pdf->AddPage($t['orientation'], [$t['width'], $t['height']]);
            $pdf->useTemplate($tpl, 0, 0, $t['width'], $t['height']);
        }
        $paginas = array_values(array_filter($paginas, fn ($i) => ! isset($quitadas[$i + 1]), ARRAY_FILTER_USE_KEY));
        DB::transaction(function () use ($id, $quitar, $nuevo, $paginas, $pdf, $d, $origen) {
            self::disco()->put($d->archivo, $pdf->Output('', 'S'));
            DB::table('documentos')->where('id', $id)->update(['paginas' => json_encode($paginas), 'updated_at' => now()]);
            DB::table('campos')->where('documento_id', $id)->whereIn('pagina', $quitar)->delete();
            // En orden ascendente: cada página baja a un número que ya quedó libre (quitado o ya renumerado).
            foreach ($nuevo as $antes => $despues) {
                if ($antes !== $despues) {
                    DB::table('campos')->where('documento_id', $id)->where('pagina', $antes)->update(['pagina' => $despues]);
                }
            }
            $texto = count($quitar) === 1 ? "Se quitó la página {$quitar[0]}" : 'Se quitaron las páginas '.self::rangoTexto($quitar);
            self::evento($id, 'pagina', "{$texto} antes de enviarlo", $origen);
        });
    }

    /**
     * «Añadir otro PDF»: las páginas de otro PDF (preparado por la página, como en la subida) van después de las del
     * borrador y todo queda en un solo PDF. Sus campos detectados se suman en sus nuevas páginas. La huella SHA-256 del
     * original sigue siendo la del primer archivo subido; la del añadido queda en el historial, que va en el certificado.
     */
    public static function anexar(int $cuentaId, int $id, string $nombre, string $original, string $preparado, array $detectados, array $origen): void
    {
        $d = self::documentoDe($cuentaId, $id);
        if ($d->estado !== 'borrador') {
            throw new ErrorUso('El documento ya fue enviado y no se puede modificar', 409);
        }
        foreach ([$original, $preparado] as $bytes) {
            if (! str_starts_with($bytes, '%PDF-')) {
                throw new ErrorUso('El archivo no es un PDF');
            }
        }
        $pdf = PdfFinal::nuevo();
        // Primero se leen las páginas del PDF añadido: si no se puede, el documento queda como estaba.
        try {
            $n = $pdf->setSourceFile(StreamReader::createByString($preparado));
            $nuevas = [];
            for ($i = 1; $i <= $n; $i++) {
                $tpl = $pdf->importPage($i);
                $nuevas[] = [$tpl, $pdf->getTemplateSize($tpl)];
            }
        } catch (\Throwable) {
            throw new ErrorUso('No se pudo leer el PDF que quieres añadir. Si está protegido con contraseña, quita la protección y vuelve a intentarlo.');
        }
        if (! $nuevas) {
            throw new ErrorUso('El PDF que quieres añadir no tiene páginas.');
        }
        $total = $pdf->setSourceFile(StreamReader::createByString(self::disco()->get($d->archivo)));
        $max = config('autograflow.limites.paginas');
        if ($total + $n > $max) {
            throw new ErrorUso('Con ese PDF el documento tendría '.($total + $n)." páginas y el máximo es {$max}.");
        }

        // Un solo PDF: las páginas que ya tenía, tal cual, y después las del añadido (con sus medidas, para el editor).
        $paginas = [];
        $poner = function ($tpl, array $t) use ($pdf, &$paginas) {
            $pdf->AddPage($t['orientation'], [$t['width'], $t['height']]);
            $pdf->useTemplate($tpl, 0, 0, $t['width'], $t['height']);
            $paginas[] = ['ancho' => round($t['width'], 3), 'alto' => round($t['height'], 3)];
        };
        for ($i = 1; $i <= $total; $i++) {
            $tpl = $pdf->importPage($i);
            $poner($tpl, $pdf->getTemplateSize($tpl));
        }
        foreach ($nuevas as [$tpl, $t]) {
            $poner($tpl, $t);
        }
        $unido = $pdf->Output('', 'S');
        $maxBytes = config('autograflow.limites.pdf_bytes');
        if (strlen($unido) > $maxBytes) {
            throw new ErrorUso('Con ese PDF el documento pesaría '.round(strlen($unido) / 1024 / 1024, 1).' MB y el máximo es '.($maxBytes / 1024 / 1024).' MB. Prueba con un PDF más liviano.');
        }

        // Sus campos detectados (sugerencias, como en la subida), en sus nuevas páginas y sin pasar del máximo del documento.
        // Sus cálculos no se pueden hacer (los scripts guardados son los del primer PDF): quedan como texto que se llena a
        // mano. Un nombre interno que ya usa el formulario del primer PDF se cambia, para no mezclarse en sus cálculos.
        $libres = config('autograflow.limites.campos') - DB::table('campos')->where('documento_id', $id)->count();
        $objetos = $d->formulario ? json_decode($d->formulario, true)['objects'] ?? null : null;
        $delFormulario = is_array($objetos) ? array_flip(array_map('strval', array_keys($objetos))) : [];
        $campos = [];
        foreach ($detectados as $c) {
            if (count($campos) >= $libres) {
                break;
            }
            if (! is_array($c)) {
                continue;
            }
            $pagina = (int) ($c['pagina'] ?? 0);
            $tipo = ($c['tipo'] ?? '') === 'calculo' ? 'texto' : ($c['tipo'] ?? '');
            if ($pagina < 1 || $pagina > $n || ! in_array($tipo, self::TIPOS_DATO, true)) {
                continue;
            }
            $nombrePdf = Str::limit((string) ($c['nombrePdf'] ?? ''), 187, '');
            if ($nombrePdf !== '' && isset($delFormulario[$nombrePdf])) {
                $nombrePdf .= ' (añadido)';
            }
            $campos[] = self::recortar(['tipo' => $tipo, 'pagina' => $total + $pagina, 'x' => (float) ($c['x'] ?? 0), 'y' => (float) ($c['y'] ?? 0),
                'w' => (float) ($c['w'] ?? 0), 'h' => (float) ($c['h'] ?? 0), 'etiqueta' => Str::limit((string) ($c['etiqueta'] ?? ''), 117), 'nombre_pdf' => $nombrePdf ?: null], $paginas[$total + $pagina - 1]);
        }

        $nombre = Str::limit(trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $nombre)), 120);
        $donde = $n === 1 ? 'la página '.($total + 1) : 'las páginas '.($total + 1).'-'.($total + $n);
        DB::transaction(function () use ($id, $d, $unido, $paginas, $campos, $nombre, $donde, $original, $origen) {
            DB::table('documentos')->where('id', $id)->update(['paginas' => json_encode($paginas), 'updated_at' => now()]);
            foreach ($campos as $c) {
                DB::table('campos')->insert($c + ['documento_id' => $id, 'firmante_id' => null, 'obligatorio' => false]);
            }
            self::evento($id, 'pagina', ($nombre !== '' ? "Se añadió el PDF «{$nombre}»" : 'Se añadió otro PDF')." al final ({$donde}) antes de enviarlo. Huella SHA-256 del PDF añadido: ".hash('sha256', $original), $origen);
            // El archivo, al final: si algo falla antes, el documento queda como estaba.
            self::disco()->put($d->archivo, $unido);
        });
    }

    /** [2,3,4,5,9] → «2-5, 9» (para el historial). */
    private static function rangoTexto(array $paginas): string
    {
        $partes = [];
        foreach ($paginas as $p) {
            $u = count($partes) - 1;
            if ($u >= 0 && $partes[$u][1] === $p - 1) {
                $partes[$u][1] = $p;
            } else {
                $partes[] = [$p, $p];
            }
        }
        return implode(', ', array_map(fn ($r) => $r[0] === $r[1] ? (string) $r[0] : "{$r[0]}-{$r[1]}", $partes));
    }

    public static function eliminar(User $u, int $id, array $origen): string
    {
        $d = self::documentoDe($u->cuenta_id, $id);
        if ($d->estado === 'borrador') {
            DB::table('documentos')->where('id', $id)->delete();
            self::disco()->deleteDirectory("documentos/{$id}");
            return 'eliminado';
        }
        if ($d->estado !== 'en_firma') {
            // Completado, rechazado o anulado: se borra del todo (PDF, firmas, fotos del DNI e historial) para no
            // acumular espacio. Lo cobrado al enviarlo no se devuelve: su movimiento queda en el saldo.
            $imagenes = DB::table('campos')->where('documento_id', $id)->whereNotNull('imagen')->pluck('imagen')
                ->merge(DB::table('firmantes')->where('documento_id', $id)->get(['dni_frente', 'dni_reverso', 'foto_rostro'])->flatMap(fn ($f) => [$f->dni_frente, $f->dni_reverso, $f->foto_rostro]))
                ->filter()->unique();
            DB::table('documentos')->where('id', $id)->delete();
            self::disco()->deleteDirectory("documentos/{$id}");
            foreach ($imagenes as $ref) {
                rescue(fn () => Imagenes::borrar($ref), report: false);
            }
            return 'eliminado';
        }
        DB::table('documentos')->where('id', $id)->update(['estado' => 'anulado']);
        self::evento($id, 'anulado', "Anulado por {$u->name}", $origen);
        return 'anulado';
    }

    public static function archivo(object $d, string $cual): string
    {
        $ruta = $cual === 'final' ? $d->archivo_final : $d->archivo;
        if (! $ruta) {
            throw new ErrorUso('El documento firmado todavía no está listo', 404);
        }
        return self::disco()->get($ruta);
    }

    public static function imagenCampo(int $documentoId, int $campoId): string
    {
        $ref = DB::table('campos')->where('id', $campoId)->where('documento_id', $documentoId)->value('imagen') ?? throw new ErrorUso('Imagen no encontrada', 404);
        return Imagenes::leer($ref);
    }

    /**
     * Directorio: los contactos creados a mano y las personas a las que la cuenta ya envió documentos
     * (sin repetir), para completar nombre, WhatsApp y correo al preparar uno nuevo. Si un nombre está
     * guardado a mano, sus datos mandan sobre los que se usaron en los documentos.
     */
    public static function contactos(int $cuentaId): array
    {
        $vistos = [];
        foreach (DB::table('contactos')->where('cuenta_id', $cuentaId)->orderBy('nombre')->get() as $g) {
            $vistos[mb_strtolower(Str::ascii($g->nombre))] = ['id' => $g->id, 'nombre' => $g->nombre, 'telefono' => $g->telefono, 'email' => $g->email,
                'categoria' => $g->categoria, 'documentos' => 0, 'firmados' => 0, 'ultimo' => null];
        }
        $filas = DB::table('firmantes as f')->join('documentos as d', 'd.id', '=', 'f.documento_id')->where('d.cuenta_id', $cuentaId)
            ->orderByDesc('f.id')->limit(3000)->get(['f.nombre', 'f.telefono', 'f.email', 'f.firmado_en', 'd.created_at']);
        foreach ($filas as $f) {
            $nombre = trim($f->nombre);
            if (preg_match('/^Firmante \d+$/u', $nombre)) {
                continue;
            }
            $k = mb_strtolower(Str::ascii($nombre));
            $c = $vistos[$k] ?? ['id' => null, 'nombre' => $nombre, 'telefono' => '', 'email' => '', 'categoria' => '', 'documentos' => 0, 'firmados' => 0, 'ultimo' => null];
            $c['ultimo'] ??= Fechas::iso($f->created_at);
            if ($c['id'] === null) {
                $c['telefono'] = $c['telefono'] ?: (string) $f->telefono;
                $c['email'] = $c['email'] ?: (string) $f->email;
            }
            $c['documentos']++;
            $c['firmados'] += $f->firmado_en ? 1 : 0;
            $vistos[$k] = $c;
        }
        return array_values($vistos);
    }

    /** Crea o edita un contacto del Directorio. Un nombre ya guardado se actualiza en vez de repetirse. */
    public static function guardarContacto(int $cuentaId, ?int $id, array $d): array
    {
        $nombre = trim(preg_replace('/\s+/u', ' ', (string) ($d['nombre'] ?? '')));
        $telefono = trim((string) ($d['telefono'] ?? ''));
        $email = trim((string) ($d['email'] ?? ''));
        $categoria = Str::limit(trim(preg_replace('/\s+/u', ' ', (string) ($d['categoria'] ?? ''))), 57, '');
        $errores = [];
        if (mb_strlen($nombre) < 2 || mb_strlen($nombre) > 120 || preg_match('/^Firmante \d+$/u', $nombre)) {
            $errores['nombre'] = 'Escribe el nombre del contacto (de 2 a 120 caracteres)';
        }
        if ($telefono !== '' && (mb_strlen($telefono) > 30 || ! preg_match('/^[+\d][\d\s()-]{6,}$/', $telefono))) {
            $errores['telefono'] = 'El número de WhatsApp no parece válido. Escríbelo con al menos 7 dígitos; si no es de Perú, incluye el código de país.';
        }
        if ($email !== '' && (mb_strlen($email) > 160 || ! filter_var($email, FILTER_VALIDATE_EMAIL))) {
            $errores['email'] = 'El correo electrónico no parece válido.';
        }
        if (! $errores && $telefono === '' && $email === '') {
            $errores['telefono'] = 'Escribe su WhatsApp o su correo para poder enviarle documentos.';
        }
        if ($errores) {
            throw new ErrorUso('Revisa los datos del contacto', 400, $errores);
        }
        $clave = mb_strtolower(Str::ascii($nombre));
        $mismo = DB::table('contactos')->where('cuenta_id', $cuentaId)->get(['id', 'nombre'])
            ->first(fn ($c) => mb_strtolower(Str::ascii($c->nombre)) === $clave && $c->id !== $id);
        if ($id !== null) {
            DB::table('contactos')->where('cuenta_id', $cuentaId)->where('id', $id)->exists() ?: throw new ErrorUso('Contacto no encontrado', 404);
            if ($mismo) {
                throw new ErrorUso('Ya tienes otro contacto con ese nombre', 400, ['nombre' => 'Ya tienes otro contacto con ese nombre']);
            }
        } elseif ($mismo) {
            $id = $mismo->id; // el nombre ya estaba guardado: se actualizan sus datos
        }
        $datos = ['nombre' => $nombre, 'telefono' => $telefono, 'email' => $email, 'categoria' => $categoria, 'updated_at' => now()];
        if ($id === null) {
            $id = DB::table('contactos')->insertGetId($datos + ['cuenta_id' => $cuentaId, 'created_at' => now()]);
        } else {
            DB::table('contactos')->where('id', $id)->update($datos);
        }
        return ['id' => $id, 'nombre' => $nombre, 'telefono' => $telefono, 'email' => $email, 'categoria' => $categoria];
    }

    /** Quita un contacto guardado a mano (las personas de documentos ya enviados siguen apareciendo). */
    public static function eliminarContacto(int $cuentaId, int $id): void
    {
        DB::table('contactos')->where('cuenta_id', $cuentaId)->where('id', $id)->delete() ?: throw new ErrorUso('Contacto no encontrado', 404);
    }

    // ---------------------------------------------------------------- firmantes

    public static function firmantePorToken(string $t, bool $bloquear = false): object
    {
        if (! preg_match('/^[A-Za-z0-9_-]{32}$/', $t)) {
            throw new ErrorUso('Enlace no válido', 404);
        }
        $q = DB::table('firmantes as f')->join('documentos as d', 'd.id', '=', 'f.documento_id')->join('users as u', 'u.id', '=', 'd.user_id')
            ->join('cuentas as c', 'c.id', '=', 'd.cuenta_id')->where('f.token', $t)
            ->select('f.*', 'd.nombre as doc_nombre', 'd.estado as doc_estado', 'd.orden as doc_orden', 'd.mensaje as doc_mensaje',
                'd.paginas as doc_paginas', 'd.bloquear_dibujo', 'd.bloquear_sello', 'd.flujo', 'd.certificado_evidencias', 'd.idioma as doc_idioma', 'd.archivo', 'd.archivo_final', 'd.cuenta_id', 'u.name as remitente', 'c.nombre as empresa', 'c.logo as cuenta_logo');
        return ($bloquear ? $q->lockForUpdate() : $q)->first() ?? throw new ErrorUso('Enlace no válido', 404);
    }

    private static function turno(object $f): array
    {
        if ($f->doc_orden !== 'secuencial') {
            return [true, null];
        }
        $antes = DB::table('firmantes')->where('documento_id', $f->documento_id)->where('orden', '<', $f->orden)->where('estado', '<>', 'firmado')->orderBy('orden')->value('nombre');
        return [$antes === null, $antes];
    }

    public static function vista(string $t, array $origen): array
    {
        $f = self::firmantePorToken($t);
        if ($f->doc_estado === 'anulado') {
            throw new ErrorUso('Este documento fue anulado por quien lo envió', 410);
        }
        if (! $f->abierto_en) {
            if (DB::table('firmantes')->where('id', $f->id)->whereNull('abierto_en')->update(['abierto_en' => now()])) {
                self::evento($f->documento_id, 'abierto', 'Abrió el documento', $origen, $f->id);
            }
        }
        [$turno, $esperando] = self::turno($f);
        $firmantes = DB::table('firmantes')->where('documento_id', $f->documento_id)->orderBy('orden')->get();
        $colores = $firmantes->pluck('color', 'id');
        $siguiente = $f->doc_orden === 'secuencial' && $f->estado === 'firmado' ? $firmantes->first(fn ($x) => $x->orden > $f->orden && $x->estado === 'pendiente') : null;
        return [
            'documento' => [
                'nombre' => $f->doc_nombre, 'estado' => $f->doc_estado, 'mensaje' => $f->doc_mensaje, 'paginas' => json_decode($f->doc_paginas, true),
                'remitente' => $f->remitente, 'empresa' => $f->empresa, 'logo' => (bool) $f->cuenta_logo,
                'bloquearDibujo' => (bool) $f->bloquear_dibujo || (bool) $f->pedir_dni, 'bloquearSello' => (bool) $f->bloquear_sello,
                'flujo' => (bool) $f->flujo, 'certificado' => (bool) $f->certificado_evidencias, 'idioma' => $f->doc_idioma ?? 'es',
            ],
            'yo' => ['orden' => $f->orden, 'nombre' => $f->nombre, 'estado' => $f->estado, 'color' => $f->color, 'total' => $firmantes->count(), 'pedirDni' => (bool) $f->pedir_dni, 'pedirRostro' => (bool) $f->pedir_rostro, 'modoTexto' => $f->modo_texto ?? 'asignados',
                'copiaHasta' => Fechas::iso(self::copiaHasta($f))],
            'turno' => $turno, 'esperando' => $esperando,
            // Sus campos, los ya llenados por otros (o por quien preparó el documento) y los que calcula el PDF.
            'campos' => DB::table('campos')->where('documento_id', $f->documento_id)
                ->where(fn ($q) => $q->where('firmante_id', $f->id)->orWhereNotNull('imagen')->orWhereNotNull('valor')->orWhere('tipo', 'calculo'))
                ->orderBy('pagina')->orderBy('y')->orderBy('x')->get()->map(fn ($c) => [
                    'id' => $c->id, 'tipo' => $c->tipo, 'pagina' => $c->pagina, 'x' => (float) $c->x, 'y' => (float) $c->y, 'w' => (float) $c->w, 'h' => (float) $c->h,
                    'etiqueta' => $c->etiqueta, 'obligatorio' => (bool) $c->obligatorio, 'mio' => $c->firmante_id === $f->id,
                    'valor' => $c->tipo === 'casilla' ? ($c->valor === null ? null : $c->valor === '1') : $c->valor,
                    'imagen' => (bool) $c->imagen, 'color' => $colores[$c->firmante_id] ?? '#4d148c', 'nombrePdf' => $c->nombre_pdf ?? '',
                ])->all(),
            // Scripts de cálculo del PDF: solo si tiene campos calculados (la página los ejecuta en el entorno aislado de pdf.js).
            'formulario' => DB::table('campos')->where('documento_id', $f->documento_id)->where('tipo', 'calculo')->exists()
                ? json_decode((string) DB::table('documentos')->where('id', $f->documento_id)->value('formulario'), true) : null,
            'siguiente' => $siguiente ? ['nombre' => $siguiente->nombre, 'telefono' => $siguiente->telefono, 'enlace' => $siguiente->token] : null,
        ];
    }

    /** Momentos que registra la página del firmante (hora de su dispositivo), en el orden en que se muestran. */
    public const MOMENTOS = ['rostro' => 'Foto del rostro', 'dniFrente' => 'Foto del frente del DNI', 'firma' => 'Firma', 'sello' => 'Sello', 'dniReverso' => 'Foto del reverso del DNI', 'huella' => 'Huella'];

    /** Momentos de captura y ubicación enviados por la página, limpios. Null si no hay nada. */
    private static function limpiarEvidencias(array $e): ?string
    {
        $momentos = [];
        foreach (array_keys(self::MOMENTOS) as $k) {
            $v = $e['momentos'][$k] ?? null;
            if (is_string($v) && strlen($v) <= 40 && ($ts = strtotime($v)) !== false) {
                $momentos[$k] = gmdate('Y-m-d\TH:i:s\Z', $ts);
            }
        }
        $u = $e['ubicacion'] ?? null;
        $ubicacion = null;
        if (is_array($u) && is_numeric($u['lat'] ?? null) && is_numeric($u['lng'] ?? null) && abs((float) $u['lat']) <= 90 && abs((float) $u['lng']) <= 180) {
            $ubicacion = ['lat' => round((float) $u['lat'], 5), 'lng' => round((float) $u['lng'], 5),
                'precision' => is_numeric($u['precision'] ?? null) ? (int) round(max(0, (float) $u['precision'])) : null];
        } elseif (is_array($u) && in_array($u['estado'] ?? '', ['denegada', 'no_disponible'], true)) {
            $ubicacion = ['estado' => $u['estado']];
        }
        return $momentos || $ubicacion ? json_encode(['momentos' => $momentos, 'ubicacion' => $ubicacion]) : null;
    }

    /**
     * Guarda lo que llenó un firmante; si era el último, genera el PDF final.
     *
     * @param  array  $evidencias  dni: {frente, reverso} (fotos «data:image/…», si el documento las pide),
     *                             momentos: {firma, sello, huella, dniFrente, dniReverso} (ISO 8601), ubicacion: {lat, lng, precision} o {estado}
     * @param  array  $calculos  id del campo calculado → texto: lo que dieron los scripts del PDF en el navegador del firmante,
     *                           con todo lo llenado hasta ese momento (quien firma al último los calcula con todos los datos)
     */
    public static function firmar(string $t, array $valores, array $origen, array $evidencias = [], array $calculos = [], array $libres = [], ?string $versionLegal = null): array
    {
        $subidas = [];
        try {
            $resultado = DB::transaction(function () use ($t, $valores, $origen, $evidencias, $calculos, $libres, $versionLegal, &$subidas) {
                $f = self::firmantePorToken($t, true);
                if ($f->doc_estado !== 'en_firma') {
                    throw new ErrorUso('Este documento ya no se puede firmar', 409);
                }
                if ($f->estado !== 'pendiente') {
                    throw new ErrorUso('Ya firmaste este documento', 409);
                }
                [$turno, $esperando] = self::turno($f);
                if (! $turno) {
                    throw new ErrorUso("Todavía no es tu turno: falta que firme {$esperando}", 409);
                }
                $faltan = [];
                // La misma imagen usada en varios campos se sube una sola vez.
                $porImagen = [];
                foreach (DB::table('campos')->where('firmante_id', $f->id)->get() as $c) {
                    $v = $valores[(string) $c->id] ?? null;
                    $nombre = $c->etiqueta ?: self::ETIQUETA[$c->tipo];
                    if (in_array($c->tipo, self::TIPOS_IMAGEN, true)) {
                        if (is_string($v) && str_starts_with($v, 'data:image/')) {
                            $clave = sha1($v);
                            if (! isset($porImagen[$clave])) {
                                $bytes = Imagenes::desdeDataUrl($v, config('autograflow.limites.imagen_bytes'));
                                $subidas[] = $porImagen[$clave] = Imagenes::guardar($bytes, "documentos/{$f->documento_id}");
                            }
                            DB::table('campos')->where('id', $c->id)->update(['imagen' => $porImagen[$clave]]);
                        } elseif ($c->obligatorio) {
                            $faltan[$c->id] = "Falta: {$nombre}";
                        }
                    } elseif ($c->tipo === 'casilla') {
                        $marcado = $v === true;
                        if ($c->obligatorio && ! $marcado) {
                            $faltan[$c->id] = "Debes marcar: {$nombre}";
                        }
                        DB::table('campos')->where('id', $c->id)->update(['valor' => $marcado ? '1' : '0']);
                    } else {
                        $s = is_string($v) ? Str::limit(trim($v), config('autograflow.limites.texto'), '') : '';
                        if ($c->tipo === 'fecha' && $s !== '' && ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) {
                            $faltan[$c->id] = "Fecha inválida: {$nombre}";
                        }
                        if ($c->obligatorio && $s === '') {
                            $faltan[$c->id] = "Falta: {$nombre}";
                        }
                        DB::table('campos')->where('id', $c->id)->update(['valor' => $s === '' ? null : $s]);
                    }
                }
                $dni = [];
                if ($f->pedir_dni) {
                    foreach (['frente' => 'dni_frente', 'reverso' => 'dni_reverso'] as $lado => $columna) {
                        $v = $evidencias['dni'][$lado] ?? null;
                        if (is_string($v) && str_starts_with($v, 'data:image/')) {
                            $subidas[] = $dni[$columna] = Imagenes::guardar(Imagenes::desdeDataUrl($v, config('autograflow.limites.dni_bytes')), "documentos/{$f->documento_id}/dni");
                        } else {
                            $faltan["dni_{$lado}"] = "Falta la foto del {$lado} del DNI";
                        }
                    }
                }
                // Foto del rostro tomada con la cámara al firmar (se compara a simple vista con el DNI en la hoja de evidencias).
                if ($f->pedir_rostro) {
                    $v = $evidencias['rostro'] ?? null;
                    if (is_string($v) && str_starts_with($v, 'data:image/')) {
                        $subidas[] = $dni['foto_rostro'] = Imagenes::guardar(Imagenes::desdeDataUrl($v, config('autograflow.limites.dni_bytes')), "documentos/{$f->documento_id}/rostro");
                    } else {
                        $faltan['rostro'] = 'Falta la foto de tu rostro';
                    }
                }
                if ($faltan) {
                    throw new ErrorUso('Completa los campos obligatorios', 400, $faltan);
                }
                self::guardarTextoLibre($f, $libres);
                foreach (DB::table('campos')->where('documento_id', $f->documento_id)->where('tipo', 'calculo')->pluck('id') as $campoId) {
                    $v = $calculos[(string) $campoId] ?? null;
                    if (is_string($v)) {
                        $v = Str::limit(trim($v), 100, '');
                        DB::table('campos')->where('id', $campoId)->update(['valor' => $v === '' ? null : $v]);
                    }
                }
                DB::table('firmantes')->where('id', $f->id)->update($dni + [
                    'estado' => 'firmado', 'firmado_en' => now(), 'ip' => $origen['ip'], 'agente' => Str::limit((string) $origen['agente'], 297),
                    'evidencias' => self::limpiarEvidencias($evidencias),
                ]);
                if ($versionLegal) {
                    self::evento($f->documento_id, 'aceptacion', "Aceptó los Términos para firmantes y la Política de Privacidad (versión {$versionLegal})", $origen, $f->id);
                }
                self::evento($f->documento_id, 'firmado', 'Firmó el documento', $origen, $f->id);
                $pendientes = DB::table('firmantes')->where('documento_id', $f->documento_id)->where('estado', '<>', 'firmado')->count();
                return ['documentoId' => $f->documento_id, 'completo' => $pendientes === 0];
            });
        } catch (\Throwable $e) {
            // Si no se pudo guardar, se borran las imágenes que ya se habían subido.
            foreach ($subidas as $ref) {
                rescue(fn () => Imagenes::borrar($ref), report: false);
            }
            throw $e;
        }
        if ($resultado['completo']) {
            self::completarSinFallar($resultado['documentoId']);
            self::despues(fn () => Avisos::completado($resultado['documentoId']));
        } else {
            self::despues(fn () => Avisos::turno($resultado['documentoId'], 'siguiente'));
        }
        return $resultado;
    }

    /** Texto libre que agregó el firmante: queda como campos de texto suyos, ya llenos. Solo con «Completar campos y agregar texto libre». */
    private static function guardarTextoLibre(object $f, array $libres): void
    {
        $libres = array_values(array_filter($libres, fn ($l) => is_array($l) && is_string($l['texto'] ?? null) && trim($l['texto']) !== ''));
        if (! $libres) {
            return;
        }
        if (($f->modo_texto ?? 'asignados') !== 'libre') {
            throw new ErrorUso('Este documento no permite agregar texto libre');
        }
        if (count($libres) > 30) {
            throw new ErrorUso('Agregaste demasiados textos libres');
        }
        $paginas = json_decode($f->doc_paginas, true);
        foreach ($libres as $l) {
            $pagina = (int) ($l['pagina'] ?? 0);
            $p = $paginas[$pagina - 1] ?? throw new ErrorUso('Hay un texto en una página que no existe');
            $c = self::recortar(['x' => (float) ($l['x'] ?? 0), 'y' => (float) ($l['y'] ?? 0), 'w' => (float) ($l['w'] ?? 120), 'h' => (float) ($l['h'] ?? 20)], $p);
            DB::table('campos')->insert($c + [
                'documento_id' => $f->documento_id, 'firmante_id' => $f->id, 'tipo' => 'texto', 'pagina' => $pagina, 'etiqueta' => 'Texto adicional',
                'obligatorio' => false, 'libre' => true, 'valor' => Str::limit(trim($l['texto']), config('autograflow.limites.texto'), ''),
            ]);
        }
    }

    public static function rechazar(string $t, string $motivo, array $origen): void
    {
        $f = DB::transaction(function () use ($t, $motivo, $origen) {
            $f = self::firmantePorToken($t, true);
            if ($f->doc_estado !== 'en_firma' || $f->estado !== 'pendiente') {
                throw new ErrorUso('Este documento ya no se puede rechazar', 409);
            }
            DB::table('firmantes')->where('id', $f->id)->update([
                'estado' => 'rechazado', 'motivo_rechazo' => $motivo, 'firmado_en' => now(), 'ip' => $origen['ip'], 'agente' => Str::limit((string) $origen['agente'], 297),
            ]);
            DB::table('documentos')->where('id', $f->documento_id)->update(['estado' => 'rechazado']);
            self::evento($f->documento_id, 'rechazado', "Rechazó el documento: {$motivo}", $origen, $f->id);
            return $f;
        });
        self::despues(fn () => Avisos::dueno($f->documento_id, "{$f->nombre} rechazó «{$f->doc_nombre}»", ["Motivo: «{$motivo}»", 'El documento quedó rechazado y ya no se puede firmar.']));
    }

    /** Si falla la generación del PDF final, el documento queda «en firma» con todos firmados y se reintenta al consultarlo. */
    private static function completarSinFallar(int $id): void
    {
        try {
            self::completar($id);
        } catch (\Throwable $e) {
            report($e);
        }
    }

    /** PDF final con todo lo firmado y el certificado de auditoría. */
    private static function completar(int $id): void
    {
        $completadoEn = now();
        $final = self::armarPdf($id, $completadoEn);
        $ruta = "documentos/{$id}/firmado.pdf";
        self::disco()->put($ruta, $final);
        DB::table('documentos')->where('id', $id)->update(['estado' => 'completado', 'completado_en' => $completadoEn, 'archivo_final' => $ruta, 'sha256_final' => hash('sha256', $final)]);
        self::evento($id, 'completado', 'Documento completado por todos los firmantes');
    }

    /**
     * PDF con lo firmado hasta ahora y el certificado. Con $completadoEn es el PDF final; sin él, una copia parcial
     * (los firmantes que faltan aparecen como pendientes y sus campos quedan vacíos).
     */
    private static function armarPdf(int $id, ?Carbon $completadoEn): string
    {
        // Las firmas son PNG con transparencia: TCPDF necesita GD o Imagick para incrustarlas.
        if (! extension_loaded('gd') && ! extension_loaded('imagick')) {
            report(new \RuntimeException('PHP sin GD ni Imagick: no se puede generar el PDF con firmas'));
            throw new ErrorUso('No se pudo generar el PDF en este momento. Inténtalo de nuevo más tarde.', 503);
        }
        $d = DB::table('documentos as d')->join('users as u', 'u.id', '=', 'd.user_id')->join('cuentas as c', 'c.id', '=', 'd.cuenta_id')
            ->where('d.id', $id)->first(['d.*', 'u.name as u_nombre', 'u.email as u_email', 'c.logo as cuenta_logo']);
        $firmantes = DB::table('firmantes')->where('documento_id', $id)->orderBy('orden')->get();
        $campos = DB::table('campos')->where('documento_id', $id)->get();
        $imagenes = [];
        $leer = function (?string $ref) use (&$imagenes) {
            return $ref ? ($imagenes[$ref] ??= Imagenes::leer($ref)) : null;
        };
        $eventos = DB::table('eventos as e')->leftJoin('firmantes as f', 'f.id', '=', 'e.firmante_id')->where('e.documento_id', $id)->orderBy('e.id')
            ->get(['e.creado_en', 'e.detalle', 'e.ip', 'f.nombre as firmante'])
            ->map(fn ($e) => ['creadoEn' => $e->creado_en, 'detalle' => $e->detalle, 'firmante' => $e->firmante, 'ip' => $e->ip])->all();
        if ($completadoEn) {
            $eventos[] = ['creadoEn' => $completadoEn, 'detalle' => 'Documento completado por todos los firmantes', 'firmante' => null, 'ip' => null];
        }

        return PdfFinal::generar(self::disco()->get($d->archivo), [
            'id' => $id, 'nombre' => $d->nombre, 'remitente' => "{$d->u_nombre} ({$d->u_email})", 'sha256Original' => $d->sha256_original,
            'enviadoEn' => $d->enviado_en, 'completadoEn' => $completadoEn,
            'logo' => $d->cuenta_logo ? rescue(fn () => Imagenes::leer($d->cuenta_logo), null, false) : null,
            'urlVerificacion' => rtrim(config('app.url'), '/').'/verificar',
            'evidencias' => (bool) $d->certificado_evidencias,
            'campos' => $campos->map(fn ($c) => ['tipo' => $c->tipo, 'pagina' => $c->pagina, 'x' => $c->x, 'y' => $c->y, 'w' => $c->w, 'h' => $c->h, 'valor' => $c->valor, 'imagen' => $leer($c->imagen)])->all(),
            'firmantes' => $firmantes->map(function ($f) use ($campos, $leer) {
                $imagen = fn (string $tipo) => $leer($campos->first(fn ($c) => $c->firmante_id === $f->id && $c->tipo === $tipo && $c->imagen)?->imagen);
                $ev = json_decode((string) $f->evidencias, true) ?: [];
                return [
                    'orden' => $f->orden, 'nombre' => $f->nombre, 'telefono' => $f->telefono, 'email' => $f->email, 'estado' => $f->estado,
                    'abiertoEn' => $f->abierto_en, 'firmadoEn' => $f->firmado_en, 'ip' => $f->ip, 'agente' => $f->agente,
                    'firma' => $imagen('firma'), 'sello' => $imagen('sello'), 'huella' => $imagen('huella'),
                    'dniFrente' => $leer($f->dni_frente), 'dniReverso' => $leer($f->dni_reverso), 'rostro' => $leer($f->foto_rostro),
                    'momentos' => $ev['momentos'] ?? [], 'ubicacion' => $ev['ubicacion'] ?? null,
                ];
            })->all(),
            'eventos' => $eventos,
        ]);
    }

    /** Hasta cuándo el firmante puede descargar su copia (null si todavía no firmó). */
    public static function copiaHasta(object $f): ?Carbon
    {
        return $f->estado === 'firmado' && $f->firmado_en ? Carbon::parse($f->firmado_en, 'UTC')->addDays(config('autograflow.copia_dias')) : null;
    }

    /**
     * «Descargar una copia» del firmante: el PDF firmado si ya firmaron todos o, si no, una copia con lo firmado hasta
     * ahora. Solo durante los días de copia_dias después de firmar; luego hay que pedirla a quien envió el documento.
     *
     * @return array{0: string, 1: string} bytes del PDF y nombre del archivo
     */
    public static function copiaFirmante(string $t): array
    {
        $f = self::firmantePorToken($t);
        if ($f->doc_estado === 'anulado') {
            throw new ErrorUso('Este documento fue anulado por quien lo envió', 410);
        }
        $hasta = self::copiaHasta($f);
        if (! $hasta) {
            throw new ErrorUso('Primero firma el documento para descargar tu copia.', 409);
        }
        if ($hasta->isPast()) {
            $fecha = $hasta->copy()->setTimezone(config('autograflow.zona'))->format('d/m/Y');
            throw new ErrorUso("La copia se podía descargar hasta el {$fecha}. Pídele una copia a {$f->remitente}, quien te envió el documento.", 410);
        }
        if ($f->doc_estado === 'completado' && $f->archivo_final) {
            return [self::disco()->get($f->archivo_final), "{$f->doc_nombre}_firmado"];
        }
        return [self::armarPdf($f->documento_id, null), "{$f->doc_nombre}_copia"];
    }

    // ---------------------------------------------------------------- verificación pública

    /** Busca un PDF por su huella SHA-256 (del documento firmado o del original). */
    public static function verificar(string $sha): array
    {
        if (! preg_match('/^[a-f0-9]{64}$/', $sha)) {
            throw new ErrorUso('Huella inválida');
        }
        $d = DB::table('documentos as d')->join('cuentas as c', 'c.id', '=', 'd.cuenta_id')
            ->where(fn ($q) => $q->where('d.sha256_final', $sha)->orWhere(fn ($q) => $q->where('d.sha256_original', $sha)->where('d.estado', '<>', 'borrador')))
            ->orderByRaw('CASE WHEN d.sha256_final = ? THEN 0 ELSE 1 END', [$sha])->orderByDesc('d.id')
            ->first(['d.id', 'd.nombre', 'd.estado', 'd.enviado_en', 'd.completado_en', 'd.sha256_final', 'c.nombre as empresa']);
        if (! $d) {
            return ['encontrado' => false];
        }
        return [
            'encontrado' => true, 'tipo' => $d->sha256_final === $sha ? 'firmado' : 'original',
            'documento' => ['nombre' => $d->nombre, 'estado' => $d->estado, 'empresa' => $d->empresa, 'enviadoEn' => Fechas::iso($d->enviado_en), 'completadoEn' => Fechas::iso($d->completado_en)],
            'firmantes' => DB::table('firmantes')->where('documento_id', $d->id)->orderBy('orden')->get()
                ->map(fn ($f) => ['nombre' => $f->nombre, 'estado' => $f->estado, 'firmadoEn' => Fechas::iso($f->firmado_en)])->all(),
        ];
    }

    /** Tareas que no deben demorar la respuesta (correos). En hosting compartido se ejecutan al terminar la petición. */
    public static function despues(\Closure $tarea): void
    {
        // Una sola vez: si la aplicación atiende varias peticiones seguidas, no se repite el envío.
        $hecho = false;
        app()->terminating(function () use ($tarea, &$hecho) {
            if (! $hecho) {
                $hecho = true;
                rescue($tarea);
            }
        });
    }
}
