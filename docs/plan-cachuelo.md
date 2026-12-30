# Plan: Cachuelo al frente, herramientas con saldo

> Estado: **borrador para aprobar** · 2026-12-22

## 1. La idea en una frase

**Cachuelo** (encontrar trabajos ocasionales cerca y a quien los haga) pasa a ser lo principal de la app. Las herramientas de AutograFlow (firma de documentos, PDF, escáner, EX-Trae, pizarra) quedan como **complementos**. Los planes desaparecen: cada cuenta tiene un **saldo** que recarga cuando quiere. El saldo se gasta poco a poco con las herramientas que usan el servidor y con la **comisión** que paga el profesional cuando consigue un trabajo.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Comisión | **% del precio acordado**, descontado del saldo del **profesional** cuando se cierra el acuerdo. El cliente le paga directo (efectivo, Yape, Plin). La app no guarda el dinero del trabajo. |
| Conectar con un cliente | **Gratis**. Hoy en Cachuelo cuesta S/ 3; ese cobro se elimina. *Desde el 2026-12-30 hay que tener saldo en la cuenta para ver los anuncios y escribir, aunque no se gasta: ver [plan-saldo-exposicion-y-catalogo.md](plan-saldo-exposicion-y-catalogo.md).* |
| Quién paga | Solo el **profesional** paga comisión. Publicar requerimientos es **gratis** para el cliente. Cualquiera recarga saldo si usa herramientas de pago. |
| Herramientas locales | **Gratis**: unir, dividir, quitar, extraer, ordenar y escanear PDF, y la pizarra (incluido compartirla, que exporta un archivo). |
| Herramientas con servidor | **Cobran poco**: enviar a firmar, enviar a varios destinatarios y EX-Trae. |

## 3. Tarifas propuestas (se pueden ajustar)

Vivirán en `resources/shared/tarifas.json`, que leen Laravel y la página, igual que hoy `planes.json`. Cambiar un precio no exigirá tocar código.

| Concepto | Monto propuesto |
|---|---|
| Comisión por trabajo conseguido | **5 %** del precio acordado · mínimo S/ 1.00 · máximo S/ 40.00 |
| Iniciar conversación | S/ 0.00 (límite antispam: 20 conversaciones nuevas al día) |
| Enviar un documento a firmar | S/ 0.50, incluye hasta 5 firmantes, sello, huella y logo propio |
| Firmante adicional (del 6.º al 20.º) | S/ 0.10 cada uno |
| Envío a varios destinatarios (plantilla) | S/ 0.30 por destinatario |
| EX-Trae: texto enviado a otro dispositivo | S/ 0.05 |
| Recordatorios, descargas, verificación, firmar como firmante | Gratis |
| Bono de bienvenida (cuenta nueva) | S/ 5.00 |
| Recargas | S/ 5, 10, 20 o 50, o monto libre (mínimo S/ 5, máximo S/ 500) |
| Referidos | S/ 3 para quien invita y S/ 2 para el invitado, cuando el invitado hace su primera recarga |

Para dar una idea: con S/ 10 se envían 20 documentos a firmar, o se paga la comisión de un trabajo de S/ 200.

## 4. Reglas del saldo

- **Libro de movimientos.** Cada cambio de saldo es una fila: bono, recarga, comisión, devolución, herramienta, referido o ajuste del administrador. El saldo de la cuenta se actualiza en la misma transacción, con bloqueo de fila.
- **Nunca queda negativo.** Si no alcanza, la acción se detiene y se ofrece recargar con el monto que falta.
- **Sin cobros dobles.** Cada cobro lleva una clave única (por ejemplo `envio:doc-123`). Repetir la petición no vuelve a cobrar.
- **Recarga con Mercado Pago Checkout Pro**, que ya está integrado. El saldo se acredita solo cuando Mercado Pago confirma el pago, por el monto y la moneda correctos, igual que hoy con los planes. El comprobante del perfil se reutiliza.
- El saldo **no vence**. Los bonos promocionales sí pueden vencer, y se gastan antes que el saldo recargado.
- La cuenta (`cuentas`) es dueña del saldo. Los usuarios que hoy comparten una cuenta de equipo siguen compartiendo saldo.

## 5. Comisión: cómo funciona

1. El profesional conversa gratis con el cliente y negocia: propuesta, contraoferta y aceptar o rechazar. Esto ya existe en Cachuelo.
2. Para **enviar o aceptar una propuesta**, el profesional necesita saldo suficiente para la comisión de ese precio. La app le muestra antes: «Si el cliente acepta, se descontarán S/ 4.00 (5 %)».
3. Cuando se **cierra el acuerdo**, se cobra la comisión y recién entonces se revelan los teléfonos y la dirección (si el cliente lo autorizó). Que los datos de contacto aparezcan solo después del acuerdo es lo que motiva a cerrar dentro de la app.
4. Si el profesional gastó su saldo entre la propuesta y la aceptación, el acuerdo queda «esperando saldo» por 24 horas y se le avisa para que recargue.
5. **Devoluciones:** si el cliente cancela antes de que el profesional pulse «Iniciar», la comisión vuelve sola. Después de iniciado, solo con un reporte que revisa el administrador.
6. Para los pagos por hora o por día, la comisión se calcula sobre el total estimado de la propuesta.

## 6. Qué se elimina

| Parte | Archivos o lugares |
|---|---|
| Catálogo de planes | `resources/shared/planes.json`, `planes.ts`, `app/Servicios/Planes.php` (lo reemplazan `tarifas.json` y `Saldo.php`) |
| Suscripción Básico | `app/Servicios/Suscripciones.php`, tabla `suscripciones`, rutas `suscripciones/*`, página `/app/suscripcion` |
| Plan Empresarial y equipos | `app/Servicios/Equipo.php`, `Equipo.tsx`, rutas `cuenta/equipo*`, registro con código de equipo |
| Página de planes | `/planes`, `Planes.tsx` (MiPlan), `planes.css`, chip del plan en la cabecera, entradas «Mi Plan» y «Planes» del menú |
| Cupos y límites por plan | Cupo diario y mensual, «solo firma» en Gratis, límite de firmantes por plan, bloqueo de texto propio, tabla `consumos` (la reemplazan los movimientos) |
| Marca de agua de plan Gratis | `marcaAgua` y `esGratis`. Ya no hay plan gratis: el logo propio queda incluido para todos. **Se mantiene** la página de certificado y verificación del PDF. |
| Envío sin cuenta | `auth/invitado` y la página `/sin-cuenta` para *enviar*. Los firmantes siguen firmando sin cuenta, y el bono de bienvenida reemplaza a esa puerta de entrada. |
| Avisos de pago en herramientas | «Compartir es parte de los planes de pago» en la pizarra; «cupo de tu plan» en las herramientas PDF |
| Activar plan (administrador) | Se cambia por **ajustar saldo**, con motivo, y queda en el libro de movimientos |
| Cachuelo: PHP propio y localStorage | `api/` de CACHUELO-JOBS y los datos en el navegador. Se usa la cuenta y la base de Laravel. |
| Cachuelo: contrapartes simuladas | Los bots de demo no pasan a la versión real; en su lugar habrá datos de demo en un *seeder* |

El repositorio CACHUELO-JOBS **no se toca**: queda como referencia y se archiva cuando la migración termine.

## 7. Qué se conserva y adapta

- **Cuentas y sesión de Laravel.** El registro suma lo que pedía Cachuelo: modo profesional o cliente (se puede cambiar), oficio, rubro, ubicación y radio.
- **Firma de documentos, herramientas PDF, escáner, EX-Trae y pizarra**, con los cobros de la sección 3.
- **Referidos**: el premio pasa de documentos a saldo.
- **Libro de reclamaciones, perfil, datos de facturación, comprobantes, temas de color e idioma.**
- **Catálogo geográfico de Cachuelo** (`geo-data.js`, unos 48 000 lugares): se pasa a JSON y se carga solo cuando hace falta. `geo.js` se pasa a TypeScript en `resources/shared/geo.ts` (búsqueda tolerante a tildes, distancia Haversine, alcance y cercanía).
- **Textos legales de Cachuelo** (Ley 29733 y Ley 29571), unidos a los de AutograFlow y actualizados con saldo y comisiones.

## 8. Datos nuevos (MySQL)

| Tabla | Para qué |
|---|---|
| `cuentas.saldo` (columna) | Saldo actual, `DECIMAL(10,2)`, nunca negativo |
| `movimientos` | Libro del saldo: cuenta, usuario, tipo, monto con signo, saldo después, concepto, referencia y clave única |
| `perfiles_cachuelo` | Modo, oficio, rubro, tarifa desde, descripción, ubicación (`place_id`, lat, lng, json), radio, acepta remoto, alertas, verificado |
| `trabajos` | Requerimientos: cliente, título, descripción, rubro, tipo, modalidad, presupuesto, forma de pago, urgencia, ubicación, alcance, dirección y su visibilidad, estado |
| `conversaciones` | Trabajo, cliente, profesional, quién inició, último mensaje, lecturas |
| `mensajes` | Texto, propuesta (precio, forma de pago, estado), archivo, sistema o llamada |
| `acuerdos` | Precio, % y monto de la comisión, movimiento de cobro, estado y fechas (iniciado, entregado, completado, cancelado) |
| `resenas` | Estrellas, texto, etiquetas y respuesta pública |
| `guardados`, `notificaciones`, `reportes`, `portafolio` | Lo mismo que ya hace Cachuelo, ahora en el servidor |

El feed «por cercanía» se calcula en MySQL: primero un recuadro de lat y lng para filtrar rápido, después la distancia exacta. Así funciona en el hosting compartido sin extensiones. El chat se actualiza consultando cada pocos segundos, porque el hosting compartido no admite WebSockets. La videollamada sigue con una sala de Jitsi.

## 9. Fases

Cada fase deja la app funcionando y se puede subir a producción por separado.

### Fase 1: monedero y fin de los planes
Primero, porque es independiente y ya cambia el modelo de cobro.
- `tarifas.json` y `tarifas.ts`, servicio `Saldo.php` (cobrar, acreditar, devolver, con idempotencia) y migración `cuentas.saldo` + `movimientos`.
- Recarga con Mercado Pago (montos fijos y libre) y webhook que acredita saldo.
- Enviar a firmar, enviar a varios y EX-Trae cobran según la tarifa. Se quitan los cupos, los límites por plan y la marca de agua.
- Página **Mi saldo** (`/app/saldo`): saldo, recargar, movimientos y tarifas. Chip de saldo en la cabecera en lugar del chip del plan.
- Se eliminan los planes, la suscripción, los equipos y el envío sin cuenta (sección 6). Los referidos pasan a saldo.
- Administración: ajustar saldo en lugar de activar plan.
- Pruebas (PHPUnit y Vitest): cobro, saldo insuficiente, sin cobro doble, webhook repetido, devolución.

**Estado (22 de diciembre de 2026): hecha** en la rama `fase-1-saldo` (commit `3b86d0b`). Detalles de lo construido:
- Dos bolsillos: `cuentas.saldo` (recargado, no vence) y la tabla `bonos` (bienvenida, referidos, ajustes y conversión; vencen y se gastan primero). Cada cambio queda en `movimientos` con una `clave` única, así que un reintento nunca cobra dos veces.
- Sin saldo, el servidor responde 402 con `saldo: {costo, disponible, falta}`; la página muestra «Recargar saldo» con el monto que falta (`/app/saldo?falta=…`).
- La migración convierte los planes de pago vigentes (los días que quedaban, prorrateados desde el último pago) y los créditos comprados (S/ 0.50 cada uno) en saldo, y da el bono de bienvenida a las cuentas existentes. Las suscripciones del Básico se cancelan con `php artisan saldo:cerrar-suscripciones` o desde `/admin`.
- Gratis para todos: el logo propio, compartir la pizarra y el sello, la huella, el DNI y la foto del rostro (incluidos en el envío). Se quitó la marca de agua.
- Las columnas y tablas antiguas (`plan`, `plan_vence`, `creditos`, `codigo_equipo`, `consumos`, `suscripciones`) siguen en la base hasta la Fase 6.

### Fase 2: base de Cachuelo en el servidor
- `geo.ts` + catálogo en JSON, tablas de la sección 8, perfil profesional o cliente y ubicación.
- API: publicar, editar, cerrar o eliminar requerimientos; feed por cercanía con radio, rubro, remoto y prioridad; profesionales cercanos; guardados.

**Estado (22 de diciembre de 2026): hecha** en la rama `fase-2-cachuelo` (commit «Fase 2: base de Cachuelo en el servidor»). Detalles de lo construido:
- **Catálogo de lugares** (`resources/shared/geo/lugares.json`, 48 282 lugares de 36 países): lo genera `scripts/geo-a-json.mjs` desde `CACHUELO-JOBS/js/geo-data.js`. Los ids son rutas (`PE/lima/lima-metropolitana/miraflores`), así que las áreas que contienen a un lugar son los prefijos de su id. `geo.ts` (página) y `App\Servicios\Geo` (Laravel) leen el mismo archivo; las pruebas de los dos comprueban la misma huella (cantidad y SHA-1 de los ids). En la página el catálogo se carga aparte, solo cuando hace falta.
- **Tablas**: `lugares` (la llena la migración en unos segundos; se recarga con `php artisan cachuelo:lugares`), `perfiles_cachuelo`, `trabajos` y `trabajos_guardados`. Cada perfil y cada trabajo guardan su ubicación ya resuelta (punto, provincia, región, área del alcance y texto), así que el feed no consulta lugares.
- **Catálogo de Cachuelo** (`resources/shared/cachuelo.json`): rubros, tipos, modalidades, formas de pago, urgencias, alcances, visibilidad de la dirección, órdenes, radio y límites. Lo usan Laravel y la página.
- **API** (`/api/cachuelo`): el feed y el detalle de un trabajo son públicos (sin sesión se elige un lugar con `?lugar=`). Con sesión: perfil, publicar, editar, cerrar, eliminar, mis trabajos, guardados, profesionales cercanos y alcance estimado. Máximo 20 trabajos abiertos por persona. Las antiguas cuentas de invitado no publican.
- **Feed**: recuadro de lat y lng en SQL, más los trabajos cuya área incluye a quien mira y los remotos. Después, en PHP, la distancia exacta, la franja (distrito, ≤ 5 km, ≤ 15 km, provincia, región, país, remoto, lejos), la prioridad con sus razones y cuántos quedan fuera del radio.
- **Privacidad**: el GPS se guarda redondeado (~110 m) y solo sirve para medir las distancias de su dueño. Los trabajos no guardan GPS, y la distancia a un trabajo o a un profesional se mide hasta el centro de su lugar: pedir el feed desde varios puntos no revela dónde vive nadie. A los demás se les muestra el nombre corto («Ana P.»), nunca el teléfono ni las coordenadas, y la dirección solo si es pública.
- **Pendiente para las fases siguientes**: las tablas de conversaciones, mensajes y acuerdos (Fase 4), reseñas, notificaciones y reportes (Fase 5) y el portafolio (Fase 3) se crean con el código que las usa. Las pantallas de Cachuelo llegan en la Fase 3.
- **Atribución obligatoria**: los lugares fuera del Perú vienen de countries-states-cities-database (licencia ODbL) y los del Perú del INEI. La página debe mencionarlo donde se elige la ubicación o en los créditos (Fase 3).

### Fase 3: la app con Cachuelo al frente
- **Portada nueva**: «Encuentra cachuelos cerca de ti / Encuentra quién lo haga», con búsqueda por lugar y rubro. Las herramientas aparecen como «Incluido en tu cuenta».
- **Navegación principal**: Inicio (feed), Explorar, Publicar, Mensajes, Mis trabajos y Perfil. Un apartado secundario, **Herramientas**, reúne Documentos y firma, PDF y Flow Tools. En la cabecera: ubicación, saldo y campana.
- Pantallas de Cachuelo pasadas a React: asistente para publicar con alcance y alcance estimado en vivo, feed agrupado por cercanía, radar y perfil público con portafolio.

**Estado (22 de diciembre de 2026): hecha** en la rama `fase-3-app-cachuelo` (commit `079af13`). Detalles de lo construido:
- **Direcciones**: `/` es la portada de Cachuelo (con sesión lleva a `/app`); la portada anterior de las herramientas pasa a `/herramientas`. `/cachuelos` (explorar sin sesión), `/t/:id` (un trabajo) y `/p/:id` (perfil público) se abren sin cuenta, para compartirlos por WhatsApp. Con sesión: `/app` (inicio de Cachuelo), `/app/explorar`, `/app/publicar` y `/app/publicar/:id` (editar) y `/app/mis-trabajos`. **«Mis documentos» pasa de `/app` a `/app/documentos`**; se actualizaron todos los enlaces internos (editor, guía, asistente, pie de página…).
- **Inicio** (`/app`): la primera vez pide el modo (busco cachuelos o necesito a alguien), el distrito y, si trabaja, el oficio y el rubro. El profesional ve sus 5 trabajos de mayor prioridad, el radar, su saldo con la nota de la comisión y las herramientas. El cliente ve el botón para publicar, sus publicaciones abiertas y los profesionales cercanos.
- **Explorar**: pestañas Trabajos y Profesionales (esta solo con sesión). Los filtros (lugar, distancia, rubro, búsqueda, orden, remotos y guardados) viven en la dirección, así se pueden compartir. Los resultados se agrupan por franja de cercanía, avisan cuántos quedan fuera del radio y cargan de 30 en 30.
- **Publicar**: asistente de 3 pasos (qué, dónde, cuánto y cuándo) con alcances según el lugar elegido, alcance estimado en vivo, vista previa y los errores del servidor llevados al paso que corresponde.
- **Radar**: el servidor devuelve el `rumbo` (grados hacia el centro del lugar del trabajo), así la página dibuja el radar sin descargar el catálogo de lugares.
- **Perfil**: «Mi perfil» suma la sección de Cachuelo (modo, oficio, rubro, tarifa, habilidades, ubicación con GPS opcional, radio, remotos, teléfono privado, dirección y quién la ve) y el **portafolio** (hasta 12 fotos; se reducen en el navegador a JPG de 1600 px antes de subir). Tabla nueva `portafolio`; las fotos de otros se ven solo si su dueño es profesional.
- **Navegación**: la barra lateral se ordena en Cachuelo (Inicio, Explorar, Publicar, Mis trabajos, Mi perfil), Herramientas (Documentos y firma, Organizar PDF, Flow Tools, Verificar, Reembolso) y Cuenta. La barra superior muestra la ubicación y el saldo; el botón de la guía solo aparece en las páginas de documentos.
- **Atribución ODbL / INEI**: debajo de cada buscador de lugares.
- **Pendiente**: la campana, en la Fase 5. **Conviene publicar las Fases 3 y 4 juntas**: la portada ya promete que los profesionales te escriben.

### Fase 4: conversaciones, propuestas y comisión
- Chat con archivos e imágenes, propuestas, contraofertas, aceptar o rechazar, llamada y videollamada.
- Cierre del acuerdo con cobro de la comisión (sección 5), datos de contacto revelados y estado «esperando saldo».

**Estado (22 de diciembre de 2026): hecha** en la rama `fase-4-mensajes` (commit `2807711`). Detalles de lo construido:
- **Tablas** `conversaciones` (una por trabajo y profesional), `mensajes` (texto, propuesta, archivo, llamada o aviso del sistema) y `acuerdos`. Los trabajos suman el estado `acordado`: salen del feed y solo los ven el cliente y quienes conversaron por ellos.
- **Empezar a conversar**: el profesional postula desde el trabajo (necesita su perfil de profesional completo) o el cliente lo invita desde su perfil público a uno de sus trabajos publicados. Antispam: 20 conversaciones nuevas cada 24 horas por persona. Un trabajo con conversaciones ya no se elimina: se cierra, así no se pierden los mensajes.
- **Chat** (`/app/mensajes` y `/app/mensajes/:id`): la conversación abierta consulta lo nuevo cada 4 segundos y la lista cada 30, solo con la pestaña visible (no hay WebSockets en el hosting compartido). Marca de «Visto», mensajes anteriores por páginas, fotos (se reducen en el navegador) y PDF de hasta 5 MB, comprobados por su contenido y servidos solo a quienes participan. Llamada y videollamada con una sala de Jitsi Meet difícil de adivinar (`llamadas` en `cachuelo.json` permite cambiar el servidor). El menú muestra un globo con los mensajes sin leer.
- **Propuestas**: precio fijo, por hitos o por hora, semana o mes con una cantidad estimada; la comisión se calcula sobre el total (precio × cantidad). Una propuesta nueva reemplaza la propia pendiente y deja «contraofertada» la de la otra persona. Rechazar, retirar y contraofertar. Antes de enviar o aceptar, el profesional ve cuánto se le descontará; sin saldo suficiente, el servidor responde 402 y la página ofrece recargar.
- **Comisión** (`Saldo::comision` y `comision()` de `tarifas.ts`, probadas con los mismos casos): 5 % del total, mínimo S/ 1, máximo S/ 40 y nunca más que el total. Se cobra con la clave `comision:acuerdo-{id}`, así nunca se cobra dos veces.
- **Acuerdo**: al aceptar se cobra la comisión y el acuerdo queda activo; se cierran las propuestas de las demás conversaciones del trabajo (con un aviso) y se comparten el nombre completo, el teléfono del perfil y la dirección permitida (la del trabajo para el profesional y la del perfil del profesional para el cliente, si eligieron «al confirmar un acuerdo» o «visible para todos»). Si acepta el cliente y al profesional no le alcanza, el acuerdo **espera saldo 24 horas** con el trabajo reservado; el profesional paga desde el chat o desde «Mis trabajos → Acuerdos». Si no paga, vence: lo revisa `cachuelo:mantenimiento` cada 5 minutos y también la lista y cada conversación al abrirse.
- **Cancelar** (adelanto mínimo de la Fase 5): si cancela el cliente, la comisión vuelve sola al profesional (`Saldo::devolver`); si cancela el profesional, no. El trabajo vuelve a publicarse y las demás conversaciones reciben el aviso.
- **Mis trabajos** suma la pestaña «Acuerdos» (como cliente o profesional, con la comisión solo para el profesional) y cuántos interesados tiene cada publicación.
- **Límites por minuto**: cada ruta de Cachuelo lleva su propio prefijo de `throttle`; sin él, Laravel suma todas las rutas en un solo contador por persona y la consulta del chat agotaría el de las demás.
- **Pendiente para la Fase 5**: «Iniciar», «Entregar» y «Confirmar» (la devolución automática solo antes de «Iniciar»), reseñas, la campana de notificaciones y los reportes.

### Fase 5: ciclo del trabajo y confianza
- Iniciar, entregar y confirmar; cancelación con devolución automática; reseñas mutuas con respuesta; notificaciones; reportes y su revisión en administración.

**Estado (22 de diciembre de 2026): hecha** en la rama `fase-5-confianza` (commit `749efd2`). Detalles de lo construido:
- **Ciclo del trabajo**: el acuerdo pasa de *activo* a *iniciado* (el profesional pulsa «Iniciar»), *entregado* («Marcar como terminado») y *completado* (el cliente lo confirma, o se completa solo a los 7 días de entregado). El chat muestra los pasos y el botón que le toca a cada uno; el trabajo pasa a `completado`.
- **Devoluciones**: la comisión vuelve sola **solo si el cliente cancela antes de «Iniciar»**. Después de iniciar, cancelar pide un motivo y la comisión no se devuelve sola: el profesional la pide con «Reportar → Pido la devolución de la comisión» y la decide la administración.
- **Reseñas ciegas** (tabla `resenas`): al completarse, cada uno califica al otro (1 a 5 estrellas, hasta 4 etiquetas de su papel y un comentario) en 14 días. Ninguno ve la del otro hasta que califican los dos o termina el plazo. Quien recibe una reseña la responde una vez, en público. La calificación (promedio, cantidad y trabajos completados) se ve en el perfil público, en las tarjetas de profesionales, en el chat y, como cliente, en el detalle del trabajo. Página «Reseñas» (`/app/resenas`) con lo pendiente, lo recibido y lo escrito.
- **Campana** (tabla `notificaciones`): propuestas, acuerdos, inicio y entrega, cancelaciones, reseñas, respuestas a reportes y **trabajos nuevos de su rubro cerca** (hasta 100 profesionales por publicación, con la casilla «Avisarme en la campana» del perfil). Se consulta con el globo de mensajes cada 30 s. Los avisos con plazo (acuerdo por confirmar, trabajo entregado) también van por correo si `MAIL_*` está configurado. Se borran a los 90 días.
- **Reportes y moderación** (tabla `reportes`, `/admin/cachuelo` con la contraseña de administración): se reporta una publicación, un perfil, una conversación, un acuerdo o una reseña (10 al día, uno abierto por motivo y objeto). La administración ve el contexto (la publicación, los últimos 150 mensajes, el acuerdo, la reseña y el historial de las dos personas) y resuelve o descarta con una respuesta que llega a la campana. Acciones: devolver la comisión, retirar la publicación, ocultar la reseña y suspender de Cachuelo (no publica, no escribe ni propone y sus publicaciones abiertas se cierran; su perfil deja de mostrarse). La suspensión se puede levantar.
- **Tarea programada**: `cachuelo:vencer-acuerdos` pasa a llamarse `cachuelo:mantenimiento` (vence acuerdos, completa los entregados sin respuesta y poda notificaciones), cada 5 minutos.
- **A tener en cuenta**: la administración lee las conversaciones reportadas (debe decirlo la política de privacidad de la Fase 6); un cliente y un profesional que se pongan de acuerdo pueden inflar reseñas, como en cualquier plataforma; un cliente suspendido con un acuerdo en curso ya no puede confirmarlo, pero el trabajo entregado se completa solo a los 7 días.

### Fase 6: textos legales, producción y limpieza
- Términos y privacidad unidos, con saldo, comisión y devoluciones. **Debe revisarlos un abogado**, sobre todo «saldo no reembolsable» frente al Código de Protección al Consumidor.
- Script `deploy/actualizar-AAAA-MM-DD.sql` para phpMyAdmin y conversión de las cuentas de pago que existan en producción (sección 10).
- Se quitan las migraciones, estilos y textos sobrantes. Se actualizan el README y las guías de `deploy/`.

**Estado (23 de diciembre de 2026): hecha** en la rama `fase-6-legal` (sin commit todavía). Detalles de lo construido:
- **Textos legales** (`resources/web/src/componentes/Legal.tsx`, versión `2026-12-23.1`):
  - Los Términos suman Cachuelo en las secciones 4 a 12: qué es y qué no es, publicaciones, ubicación, conversaciones y acuerdos, comisión, cancelaciones y devolución, reseñas, y seguridad, reportes y suspensión.
  - También suman los avisos y el permiso sobre el contenido publicado. El referido y el Libro de Reclamaciones quedan numerados.
  - Arriba de los Términos va un resumen en lenguaje simple. La comisión, los plazos y los límites salen de `tarifas.json` y `cachuelo.json`.
  - La Privacidad suma los datos de Cachuelo, quién ve qué y la **revisión de reportes**: la administración lee lo reportado, incluida la conversación. También suma Jitsi Meet como proveedor y los plazos de conservación. La traducción al inglés se actualizó igual.
  - Se agregó la foto del rostro del firmante, que faltaba.
  - La primera configuración de Cachuelo muestra la nota «Al continuar aceptas…» con los enlaces. Así la ven también las cuentas creadas antes de Cachuelo.
- **Para el abogado**, además del saldo no reembolsable:
  - Compromisos nuevos que hay que confirmar: responder las devoluciones de comisión en 15 días hábiles (sección 10) y devolver el saldo recargado si se cierra una cuenta sin incumplimiento (sección 21).
  - El papel de intermediario frente al Código de Protección y Defensa del Consumidor (secciones 5 y 25).
  - La transferencia internacional a Jitsi Meet y Cloudinary.
  - La inscripción del banco de datos (sigue el texto entre corchetes en `TITULAR`).
- **Limpieza**:
  - Migración `2026_12_23_000001_quitar_columnas_de_los_planes`: quita `cuentas.plan`, `plan_vence`, `creditos` y `codigo_equipo` y la tabla `consumos`.
  - Se conservan `cuentas.invitado` y `suscripciones`, que el código todavía usa.
  - No se borraron migraciones: producción y las instalaciones nuevas las necesitan.
  - Se quitaron los estilos de las tarjetas de planes, la insignia de pago, el botón de invitado y la elección de espacio del registro.
  - En `deploy/` se quitaron los SQL, zips y guías de un solo uso de octubre. Sus copias de código viejo habrían pisado el actual.
- **SQL para phpMyAdmin**: `deploy/generar-actualizacion.php` genera `deploy/actualizar-2026-12-23.sql` (desde el 2026-12-30, `actualizar-2026-12-30.sql`) y `deploy/lugares-de-cachuelo.sql.gz`.
  - Las sentencias salen de las migraciones (pretend), cada una con su comprobación en `information_schema`.
  - La conversión de los planes a saldo es la de `ConversionPlanes`, en SQL y dentro de una transacción.
  - Con `--verificar` compara en bases temporales el resultado con el de `php artisan migrate`: desde la base de octubre, importando dos veces y sobre una base que ya tenía las migraciones de diciembre. Comprueba además que la base de la aplicación no cambie.
  - `deploy/base-de-datos.sql` (instalación nueva) se regeneró: 36 tablas y 26 migraciones.
  - `diagnosticar-produccion.sql` muestra lo que se va a convertir.
- **Documentación**: README nuevo (el anterior quedó cortado en octubre), `deploy/HOSTING-COMPARTIDO.md` e `IMPORTAR-BASE-DE-DATOS.md`.
- **Sigue pendiente de decidir** (sección 10): la marca y el dominio, si se avisa por correo a las cuentas que tenían un plan de pago, el uso gratis diario y las tarifas finales.

## 10. Pendiente de decidir

1. **Nombre y marca.** Propuesta: la marca es **CACHUELO** y las herramientas se llaman «Herramientas Cachuelo (por AutograFlow)». Hay que definir el dominio, el texto que aparece en el estado de cuenta de Mercado Pago (hoy `AUTOGRAFLOW`) y los correos.
2. **Cuentas de pago en producción.** En la base local las 5 cuentas son Gratis y no hay pagos. En producción hay que revisarlo con `deploy/diagnosticar-produccion.sql`. Propuesta: los días que queden y los créditos se convierten en saldo, a S/ 0.50 por documento (precio de un envío) y en proporción a los días pagados, y se avisa por correo.
3. **Uso gratis diario.** Propuesta: no habrá documentos gratis al día; el bono de bienvenida cumple esa función. Si se prefiere un gancho permanente, se puede dejar 1 envío gratis al día.
4. **Porcentaje exacto de la comisión y tarifas finales** (sección 3).
