# Plan: servicios especializados en Cachuelo

> Estado: **terminado** (fases 1, 2 y 3) · 2026-12-23

## 1. La idea en una frase

Hoy en Cachuelo el cliente publica lo que necesita y los profesionales le escriben. Con **servicios**, también funciona al revés: un negocio (una notaría, un taller, una empresa de limpieza) o un profesional publica **lo que ofrece**, con precio y modalidad, y el cliente lo encuentra **cerca o en su ciudad** y lo solicita en un toque. Sirve sobre todo cuando uno viaja o se muda y no sabe a quién acudir. Los que ofrecen ganan clientes; los que buscan resuelven una necesidad concreta.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Verificación | **Obligatoria para todo negocio.** Un perfil de negocio (notaría, taller, empresa de limpieza…) no aparece en las búsquedas, ni con sus servicios ni en «Profesionales cerca», hasta que la administración lo revisa y aprueba. Las personas que trabajan por su cuenta aparecen como hoy; pueden pedir la verificación de su identidad (✓). |
| Cobro | **Comisión como los trabajos.** Publicar servicios es gratis. Cuando se cierra un acuerdo, quien ofrece el servicio paga el 5 % del precio con su saldo (mínimo S/ 1, máximo S/ 40). El cliente no paga comisión. |
| Rubros nuevos | Notarías y trámites, Talleres y vehículos, Belleza y cuidado, Mudanzas y transporte, Eventos y fiestas y Mascotas. Limpieza ya existía. Los «id» son permanentes; los nombres se pueden cambiar. |

## 3. Qué ve cada uno

**Quien ofrece** (en «Mi perfil», modo profesional):

- Elige si trabaja **por su cuenta** o como **negocio**. El negocio escribe su nombre comercial (se muestra en lugar del nombre de la persona), su RUC (se comprueba el dígito verificador de SUNAT), su horario y, si atiende en local, su dirección (pública).
- **Pide la verificación** contando qué puede mostrar (RUC, licencia municipal, colegiatura, web, ficha en Google Maps). Ve el estado: en revisión, aprobado o rechazado con el motivo. Si cambia el nombre del negocio o el RUC, la verificación vuelve a revisión.
- **Mis servicios** (hasta 30): título, rubro, descripción, precio (o «a cotizar»; «desde» si varía), unidad (por servicio, por hora, por día, por m², por persona…), modalidades (**a distancia**, **a domicilio**, **en su local**), tiempo estimado y requisitos. Cada rubro trae **servicios sugeridos** para empezar rápido (la notaría: legalización de firmas, copia legalizada, carta notarial, autorización de viaje de menores, poder fuera de registro…). Puede pausar o eliminar cada servicio.

**Quien busca:**

- En **Explorar → Servicios** (también sin cuenta, en «/cachuelos»): filtros de lugar, distancia, rubro, modalidad, texto y orden (recomendados, más cercanos, mejor calificados, precio, recientes). Desde el 2026-12-30 empieza en «Recomendados»: primero la zona y, dentro de ella, quien tiene más saldo (ver [plan-saldo-exposicion-y-catalogo.md](plan-saldo-exposicion-y-catalogo.md)).
- **Página del servicio** («/s/:id», se comparte por WhatsApp): precio, modalidades, requisitos, tiempo, el negocio con su ✓, calificación, horario y dirección (si atiende en local), y sus otros servicios.
- **«Solicitar este servicio»**: escribe qué necesita, elige la modalidad (entre las que ofrece), para cuándo, dónde (si es a domicilio), puede adjuntar un documento de AutograFlow y, si el servicio tiene precio fijo, proponerlo de una vez.
- El perfil público del negocio muestra sus servicios; el inicio del cliente muestra servicios cerca.

## 4. Cuándo aparece un servicio en la búsqueda

Las distancias se miden, como en todo Cachuelo, entre el lugar elegido por quien busca y el **centro del lugar** del perfil de quien ofrece, nunca con un GPS.

| Modalidad | Aparece si… |
|---|---|
| A distancia | quien ofrece es del mismo país que el lugar de búsqueda (sin importar los km). |
| A domicilio | el lugar de búsqueda está dentro del radio de atención de quien ofrece (el «radio» de su perfil; sin límite = todo el país). |
| En su local | el local está dentro de la distancia elegida en la búsqueda. |

Un servicio con varias modalidades aparece si cumple alguna, y la tarjeta dice por qué: «📍 A 2.1 km · en su local», «🛵 Llega a tu zona», «💻 A distancia». Siempre se exige: servicio activo, perfil profesional completo, cuenta no suspendida y, si es negocio, verificado.

## 5. Solicitar un servicio reutiliza todo lo que ya funciona

Al solicitar, se crea un **trabajo privado** dirigido a quien ofrece el servicio (columnas nuevas `privado`, `servicio_id` y `dirigido_a` en `trabajos`) y su conversación, iniciada por el cliente. Desde ahí sigue el flujo de siempre: propuestas y contraofertas, acuerdo, comisión del 5 % (la paga el negocio), «Iniciar», «Terminado», confirmación y reseñas ciegas.

El trabajo privado:

- no sale en el feed, ni en las alertas, ni en los guardados, y nadie más puede verlo ni postular;
- no cuenta para el límite de publicaciones abiertas y no se edita (los cambios se conversan en el chat);
- sí cuenta para el antispam de conversaciones nuevas por día;
- si el cliente vuelve a solicitar el mismo servicio mientras su solicitud sigue abierta, vuelve a la misma conversación.

## 6. Notarías: lo que se puede hacer a distancia (y lo que no)

En el Perú:

- La **legalización de firmas** exige que la firma se ponga o se reconozca **ante el notario** (art. 97 del D. Leg. 1049). Las **escrituras públicas y los poderes** se firman en papel ante el notario, en su oficio o a domicilio. La comparecencia por videollamada todavía no está regulada (hay proyectos de ley, como el PL 2987/2022-CP).
- El notario actúa **dentro de su provincia** (art. 7 del reglamento).
- Lo que sí es digital hoy: SUNARP recibe **partes notariales con firma digital** del notario por el SID (obligatorio desde el 2 de noviembre de 2023, Res. 169-2023-SUNARP/SN).
- Lo que se puede hacer a distancia: **consultas, cotizaciones, revisión y redacción de minutas, citas** y, según la notaría, el trámite de **cartas notariales**.

Por eso el rubro «Notarías y trámites» muestra un aviso con esto en la búsqueda, en la página del servicio y al solicitarlo, y los servicios sugeridos separan lo presencial de lo virtual. La plataforma no presta servicios notariales: solo pone en contacto.

Fuentes: [D. Leg. 1049 y firma digital](https://mifirmadigital.pe/blog/notario-firma-digital-escritura-publica-dleg-1049) · [Protocolo electrónico](https://lpderecho.pe/tenemos-firma-digital-protocolo-electronico/) · [SUNARP, partes con firma digital](https://www.sunarp.gob.pe/seccion/servicios/detalles/0/a2.html) · [Congreso, firma remota](https://comunicaciones.congreso.gob.pe/?p=372596) · [Proyecto de escrituras a distancia](https://lpderecho.pe/proponen-escrituras-publicas-instrumentos-notariales-puedan-suscritos-remota-firma-digital/) · [Legalizar firmas: requisitos](https://laley.pe/como-legalizar-firmas-y-documentos-ante-notario-requisitos-y-precios/) · [Reglamento del notariado](https://lpderecho.pe/reglamento-decreto-legislativo-notariado/) · [Legalización de firmas, costos](https://modelo.pe/blog/legalizacion-de-firmas-en-notaria-peru-costo-cuando-sirve/) · [Firma digital en notaría](https://acepta.com/pe/blog/2024/12/23/firma-digital-en-notaria/)

## 7. El nexo con AutograFlow

- En la página de un documento firmado: **«⚖️ ¿Necesitas legalizarlo? Busca una notaría cerca»**, que abre Servicios con el rubro de notarías y tu ubicación.
- En «Docs Plantillas frecuentes», las plantillas que suelen pedir firma legalizada (permiso de viaje de menores, carta poder) llevan el mismo enlace.
- Al solicitar un servicio se puede **adjuntar un documento de tu cuenta** (el PDF firmado si ya se completó; si no, el original). El servidor comprueba que el documento sea de tu cuenta y lo envía como archivo de la conversación (hasta 5 MB).

## 8. Datos

**`perfiles_cachuelo`** (columnas nuevas): `tipo` (persona | negocio), `nombre_negocio`, `ruc`, `horario`, `verificacion` (null | pendiente | aprobada | rechazada), `verificacion_detalle` (lo que cuenta el negocio), `verificacion_nota` (respuesta de la administración), `verificacion_pedida_en`, `verificado_en`. `verificado` sigue siendo el ✓ que se muestra.

**`servicios`** (tabla nueva): `user_id`, `titulo`, `descripcion`, `rubro`, `precio` (null: a cotizar), `precio_desde`, `unidad`, `a_distancia`, `a_domicilio`, `en_local`, `tiempo`, `requisitos`, `estado` (activo | pausado), `orden`, fechas. Se ubica con el perfil de quien lo ofrece.

**`trabajos`** (columnas nuevas): `privado`, `servicio_id`, `dirigido_a`.

**Catálogo** (`cachuelo.json`): los rubros nuevos, `unidadesServicio`, `modalidadesServicio`, `serviciosSugeridos` por rubro, `avisosRubro` (el aviso notarial) y los límites nuevos.

## 9. API

| Ruta | Qué hace |
|---|---|
| `GET /api/cachuelo/servicios` | Búsqueda pública (lugar, radio, rubro, modalidad, q, orden, pagina). |
| `GET /api/cachuelo/servicios/{id}` | Página pública de un servicio. |
| `GET /api/cachuelo/mis-servicios` | Los servicios propios (también los pausados). |
| `POST /api/cachuelo/servicios` · `PUT …/{id}` · `DELETE …/{id}` | Crear, editar (o pausar) y eliminar. |
| `POST /api/cachuelo/servicios/{id}/solicitar` | Crea el trabajo privado y la conversación. |
| `POST /api/cachuelo/verificacion` | Pedir la verificación. |
| `GET /api/admin/cachuelo/verificaciones` · `POST …/{id}` | La administración aprueba o rechaza, con nota. |

## 10. Fases

1. **Datos y servidor:** migración, catálogo, perfil de negocio, servicios, búsqueda, solicitud, verificación y exclusiones del trabajo privado. Pruebas PHPUnit.
2. **Páginas:** pestaña Servicios en Explorar, página del servicio, «Mis servicios» y verificación en «Mi perfil», servicios en el perfil público y en el inicio, y verificaciones en `/admin/cachuelo`.
3. **AutograFlow y textos:** enlaces «Buscar notaría», adjuntar documento, Términos y Privacidad (versión legal nueva), README.
