# AutograFlow + Cachuelo (Laravel + React)

**Cachuelo** es lo principal: quien necesita un servicio publica lo que busca y los profesionales cercanos le escriben, conversan, cierran un acuerdo y se califican. También al revés: personas y negocios verificados (notarías, talleres, empresas de limpieza…) publican los servicios que ofrecen, a distancia, a domicilio o en su local, y el cliente los solicita. Las **herramientas de AutograFlow** (firma electrónica, plantillas de documentos frecuentes, PDF, EX-Trae y pizarra) vienen incluidas en la misma cuenta.

No hay planes: cada cuenta **recarga saldo** cuando quiere. Del saldo salen la comisión del profesional al cerrar un acuerdo y las funciones que usan el servidor. Para ver los anuncios de trabajo y escribirles a los clientes hay que tener saldo en la cuenta, pero eso no lo gasta. Publicar, ofrecer y solicitar servicios, conversar y las herramientas que funcionan en el dispositivo son gratis.

El proyecto está pensado para un **hosting compartido**:
- **Laravel 12 (PHP 8.2):** API, sesiones, MySQL o MariaDB, Mercado Pago, correo y PDF final.
- **React 19 + TypeScript:** la página, compilada con Vite en tu computadora. El hosting solo ejecuta PHP.
- **Cloudinary (opcional):** las imágenes privadas (firmas, sellos, huellas, fotos del chat, del portafolio y del catálogo).

## Qué incluye

- **Cachuelo**
  - Publicar un requerimiento en 3 pasos, con su alcance (distrito, provincia, región, país o remoto) y una estimación de cuántos lo verán.
  - Feed por cercanía con radio, rubro, remotos y prioridad; radar; profesionales cercanos; trabajos guardados.
  - Perfil de profesional con portafolio y perfil público para compartir (`/p/:id`); cada trabajo también tiene su enlace (`/t/:id`).
  - Servicios especializados (`docs/plan-servicios.md`): quien trabaja por su cuenta o como negocio publica sus servicios en «Mis servicios» (`/app/mis-servicios`), con precio o «a cotizar» y modalidades (a distancia, a domicilio dentro de su radio, en su local). Se buscan en la pestaña 🏪 Servicios y cada uno tiene su página (`/s/:id`), desde donde el cliente lo solicita: eso abre una conversación privada y, si hay acuerdo, se cobra la misma comisión al proveedor.
  - Anuncios con saldo (`docs/plan-saldo-exposicion-y-catalogo.md`): quien tiene saldo en su cuenta, recargado o de regalo, ve todos los anuncios de trabajo. Sin saldo solo se ve cuántos hay; sin cuenta, los 6 más recientes.
  - Orden «Recomendados» en servicios y profesionales: primero la zona y, dentro de ella, quien tiene más saldo en su cuenta. El monto nunca se muestra.
  - Catálogo del perfil: productos y servicios con descripción, precio y hasta 4 fotos cada uno. Solo se ve al entrar al perfil público, y desde ahí el cliente pregunta en privado.
  - Verificación: un negocio (nombre comercial y RUC) no aparece hasta que la administración lo aprueba en `/admin/cachuelo#verificaciones`; una persona puede pedirla para mostrar el ✓.
  - Nexo con AutograFlow: un documento ya firmado ofrece «Buscar una notaría» y deja su PDF elegido para adjuntarlo a la solicitud; las plantillas de carta poder y de autorización de viaje de menores también llevan a las notarías.
  - Mensajes con fotos, PDF, llamada y videollamada (Jitsi Meet). Propuestas y contraofertas.
  - Acuerdo con cobro de la comisión, datos de contacto compartidos y ciclo del trabajo (iniciar, terminado, confirmar).
  - Reseñas mutuas y ciegas con respuesta, campana de notificaciones, reportes y moderación en `/admin/cachuelo`.
  - Catálogo de lugares de 36 países (`resources/shared/geo/lugares.json`). Fuera del Perú los lugares vienen de countries-states-cities-database (ODbL) y los del Perú, del INEI.
- **Saldo** (`/app/saldo`): recargas con Mercado Pago, bono de bienvenida, bonos con vencimiento y el historial de movimientos. Las tarifas y la comisión están en `resources/shared/tarifas.json`, que usan Laravel y la página.
- **Herramientas**
  - Firma electrónica: editor de campos, varios firmantes con su enlace, sello, huella, DNI y foto del rostro.
  - PDF final con certificado de firmas y verificación pública en `/verificar`.
  - Docs Plantillas frecuentes (`/app/plantillas`): declaraciones juradas, constancias, autorización de viaje de menores y carta poder, listas para llenar y enviar a firmar (`resources/shared/plantillasDocs.ts`).
  - Herramientas para PDF y escáner con la cámara, EX-Trae y la pizarra Pro Marker.
- **Cuenta:** perfil y comprobantes, programa de referidos, Libro de Reclamaciones virtual y guía de introducción.
- **Textos legales:** Términos, Términos para firmantes y Política de Privacidad en `resources/web/src/componentes/Legal.tsx`. **Debe revisarlos un abogado antes de publicar.**

## Cómo está armado

```
app/Servicios/            Saldo (monedero), MercadoPago, Documentos, PdfFinal, Imagenes, Avisos, Geo, Referidos…
app/Servicios/Cachuelo/   Perfiles, Trabajos, Servicios, Verificaciones, Cercania, Portafolio, Vitrina (el catálogo del perfil), Conversaciones, Acuerdos, Resenas, Notificaciones, Reportes
app/Http/Controllers/     API JSON (routes/web.php, prefijo /api)
database/migrations/      tablas (la de Cachuelo carga el catálogo de lugares)
routes/console.php        tareas programadas y comandos (cachuelo:mantenimiento, saldo:cerrar-suscripciones…)
resources/web/src/        página React (plataforma/cachuelo: las pantallas de Cachuelo)
resources/shared/         datos y código compartidos: tarifas.json, cachuelo.json, geo, cálculos, tipos
deploy/                   guía para hosting compartido, SQL para phpMyAdmin y sus generadores
docs/                     plan de la integración de Cachuelo y notas de cada función
```

## Desarrollo en tu PC

Guía completa para Windows y XAMPP (programas, Git, base de datos y problemas frecuentes): **[docs/INSTALACION-LOCAL.md](docs/INSTALACION-LOCAL.md)**. Resumen:

```bash
composer install
npm install
cp .env.example .env && php artisan key:generate   # completa DB_*, MP_*, CLOUDINARY_URL, ADMIN_PASSWORD
php artisan migrate    # carga también los ~48 000 lugares de Cachuelo (unos segundos)
npm run build          # o «npm run dev» para recarga automática
php artisan serve      # http://localhost:8000
```

Si `php` no está en el PATH, usa `C:\xampp\php\php.exe`. Para que venzan los acuerdos y lleguen los avisos, ejecuta de vez en cuando `php artisan schedule:run` (o `php artisan cachuelo:mantenimiento`).

## Pruebas

```bash
php artisan test     # PHP: saldo, Cachuelo, mensajes y acuerdos, reseñas y reportes, firma, PDF, seguridad, Mercado Pago simulado
npx vitest run       # TypeScript: tarifas, cálculos, geo, herramientas PDF, EX-Trae…
npx tsc --noEmit -p .   # tipos de la página
```

## Publicarlo

Genera el paquete con `powershell -ExecutionPolicy Bypass -File deploy/empaquetar.ps1` y sigue **[deploy/HOSTING-COMPARTIDO.md](deploy/HOSTING-COMPARTIDO.md)** (cPanel, Mercado Pago, Cloudinary y tareas programadas).

- **Con Terminal:** `php artisan migrate --force`.
- **Sin Terminal:** importa en phpMyAdmin [deploy/actualizar-2026-12-30.sql](deploy/actualizar-2026-12-30.sql) y después `deploy/lugares-de-cachuelo.sql.gz`. Para una base vacía, usa [deploy/base-de-datos.sql](deploy/base-de-datos.sql) y luego el archivo de lugares.
- Si cambias una migración, vuelve a generar esos SQL con `php deploy/generar-actualizacion.php --verificar` y `php deploy/exportar-estructura.php --verificar`. Los dos comprueban el resultado en bases temporales y no tocan tu base.
