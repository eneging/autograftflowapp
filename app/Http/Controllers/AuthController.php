<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Servicios\ErrorUso;
use App\Servicios\Referidos;
use App\Servicios\Saldo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use App\Servicios\Avisos;

/** Cuentas: registro, ingreso y salida (sesión de Laravel en cookie HttpOnly). */
class AuthController extends Controlador
{
    public static function usuario(User $u): array
    {
        $c = DB::table('cuentas')->find($u->cuenta_id);
        $invitado = (bool) ($c->invitado ?? false);
        return ['id' => $u->id, 'cuentaId' => $u->cuenta_id, 'nombre' => $u->name, 'email' => $invitado ? '' : $u->email, 'cuenta' => $c->nombre,
            'saldo' => Saldo::soles(Saldo::disponible($c->id)['total']), 'moneda' => config('autograflow.moneda'), 'invitado' => $invitado, 'avatar' => $u->avatar,
            'guia' => ['estado' => $u->guia_estado ?? 'pendiente', 'paso' => (int) ($u->guia_paso ?? 1),
                'documentoId' => $u->guia_documento_id ? (int) $u->guia_documento_id : null]];
    }

    /**
     * Cookie de las antiguas cuentas de invitado («entrar sin cuenta», ya retirado): se borra al crear la cuenta.
     * Quien todavía tenga una sesión de invitado puede crear su cuenta y conserva sus documentos.
     */
    private const COOKIE_INVITADO = 'af_invitado';

    public static function esInvitado(?User $u): bool
    {
        return $u !== null && (bool) DB::table('cuentas')->where('id', $u->cuenta_id)->value('invitado');
    }

    private function limitar(string $clave): void
    {
        if (RateLimiter::tooManyAttempts($clave, 10)) {
            throw new ErrorUso('Demasiados intentos. Espera unos minutos.', 429);
        }
        RateLimiter::hit($clave, 600);
    }

    public function registro(Request $r)
    {
        $d = $this->validar([...$r->all(), 'email' => strtolower(trim((string) $r->input('email')))], [
            'nombre' => 'required|string|min:2|max:120', 'empresa' => 'nullable|string|max:120',
            'email' => 'required|email|max:160', 'clave' => 'required|string|min:8|max:200',
            'acepto' => 'accepted', 'codigoReferido' => 'nullable|string|max:20',
        ], ['acepto.*' => 'Debes aceptar los Términos y Condiciones y la Política de Privacidad', 'nombre.*' => 'Escribe tu nombre', 'email.*' => 'Correo inválido', 'clave.min' => 'La contraseña debe tener al menos 8 caracteres']);
        $this->limitar('registro:'.$r->ip());
        if (User::where('email', $d['email'])->exists()) {
            throw new ErrorUso('Ya existe una cuenta con ese correo', 409, ['email' => 'Ya registrado']);
        }
        // Quien todavía tiene una sesión de invitado (acceso sin cuenta ya retirado) conserva sus documentos: su cuenta pasa a ser la suya.
        $actual = $r->user();
        if (self::esInvitado($actual)) {
            DB::transaction(function () use ($actual, $d) {
                DB::table('cuentas')->where('id', $actual->cuenta_id)->update(['nombre' => trim($d['empresa'] ?? '') ?: trim($d['nombre']), 'invitado' => false, 'updated_at' => now()]);
                $actual->forceFill(['name' => trim($d['nombre']), 'email' => $d['email'], 'password' => $d['clave'], 'terminos_aceptados_en' => now(), 'remember_token' => Str::random(60)])->save();
                Referidos::asociar((int) $actual->cuenta_id, $d['codigoReferido'] ?? '', $d['email']);
                Saldo::bienvenida((int) $actual->cuenta_id);
            });
            Auth::login($actual, true);
            $r->session()->regenerate();
            return response()->json(['ok' => true], 201)->withoutCookie(self::COOKIE_INVITADO);
        }
        $u = DB::transaction(function () use ($d) {
            $cuenta = DB::table('cuentas')->insertGetId(['nombre' => trim($d['empresa'] ?? '') ?: $d['nombre'], 'created_at' => now(), 'updated_at' => now()]);
            $u = User::create(['cuenta_id' => $cuenta, 'name' => trim($d['nombre']), 'email' => $d['email'], 'password' => $d['clave']]);
            $u->forceFill(['terminos_aceptados_en' => now()])->save();
            Referidos::asociar((int) $cuenta, $d['codigoReferido'] ?? '', $d['email']);
            Saldo::bienvenida((int) $cuenta);
            return $u;
        });
        Auth::login($u, true);
        $r->session()->regenerate();
        return response()->json(['ok' => true], 201);
    }

    public function ingresar(Request $r)
    {
        $email = strtolower(trim((string) $r->input('email')));
        $this->validar(['email' => $email, 'clave' => $r->input('clave')], ['email' => 'required|email', 'clave' => 'required|string'],
            ['email.*' => 'Correo inválido', 'clave.*' => 'Escribe tu contraseña']);
        $this->limitar("ingreso:{$r->ip()}:{$email}");
        if (! Auth::attempt(['email' => $email, 'password' => (string) $r->input('clave')], true)) {
            throw new ErrorUso('Correo o contraseña incorrectos', 401);
        }
        $r->session()->regenerate();
        return ['ok' => true];
    }

    /**
     * «¿Olvidaste tu contraseña?»: envía un enlace para crear una nueva (vence en 60 minutos).
     * Responde lo mismo exista o no el correo, para no revelar quién tiene cuenta.
     */
    public function olvide(Request $r)
    {
        $email = strtolower(trim((string) $r->input('email')));
        $this->validar(['email' => $email], ['email' => 'required|email'], ['email.*' => 'Correo inválido']);
        $this->limitar('olvide:'.$r->ip());
        $u = User::where('email', $email)->first();
        if ($u) {
            $token = Password::broker()->createToken($u);
            $url = rtrim(config('app.url'), '/').'/restablecer?'.http_build_query(['token' => $token, 'email' => $email]);
            // La cuenta es la misma para Cachuelo y para las herramientas de AutograFlow: el correo nombra a las dos.
            Avisos::enviar($email, 'Crea una nueva contraseña para Cachuelo y AutograFlow', "Hola {$u->name}", [
                'Recibimos un pedido para cambiar la contraseña de tu cuenta, la misma con la que usas Cachuelo y las herramientas de AutograFlow.',
                'El enlace vence en 60 minutos. Si no lo pediste, ignora este correo: tu contraseña no cambia.',
            ], ['texto' => 'Crear nueva contraseña', 'url' => $url], 'cachuelo');
        }
        return ['ok' => true];
    }

    public function restablecer(Request $r)
    {
        $d = $this->validar([...$r->all(), 'email' => strtolower(trim((string) $r->input('email')))], [
            'email' => 'required|email', 'token' => 'required|string', 'clave' => 'required|string|min:8|max:200',
        ], ['email.*' => 'Correo inválido', 'token.*' => 'Enlace inválido', 'clave.min' => 'La contraseña debe tener al menos 8 caracteres']);
        $this->limitar('restablecer:'.$r->ip());
        $estado = Password::broker()->reset(['email' => $d['email'], 'token' => $d['token'], 'password' => $d['clave']], function (User $u, string $clave) {
            $u->forceFill(['password' => $clave, 'remember_token' => Str::random(60)])->save();
            Auth::login($u, true);
        });
        if ($estado !== Password::PASSWORD_RESET) {
            throw new ErrorUso('El enlace venció o ya se usó. Pide uno nuevo.', 400);
        }
        $r->session()->regenerate();
        return ['ok' => true];
    }

    public function salir(Request $r)
    {
        Auth::guard('web')->logout();
        $r->session()->invalidate();
        $r->session()->regenerateToken();
        return ['ok' => true];
    }

    public function yo(Request $r)
    {
        return $r->user() ? self::usuario($r->user()) : response()->json(['error' => 'Sin sesión'], 401);
    }
}
