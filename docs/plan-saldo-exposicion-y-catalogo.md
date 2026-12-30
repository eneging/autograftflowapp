# Plan: anuncios con saldo, exposición y catálogo del perfil

> Estado: **terminado** · 2026-12-30

## 1. La idea en una frase

Tener saldo en la cuenta ahora sirve también **sin gastarlo**: con saldo se ven los anuncios de trabajo, y quien tiene más sale antes en los resultados. Además, cada profesional o negocio arma en su perfil un **catálogo** de productos y servicios con fotos, que solo se ve al entrar a ese perfil.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Sin saldo | A quien no tiene saldo en su cuenta no le aparecen los anuncios de trabajo. |
| Sin cuenta | **Solo una muestra:** los 6 anuncios más recientes y cuántos hay en total. Los enlaces compartidos por WhatsApp siguen abriendo. |
| Exposición | **Primero la zona, luego el saldo.** Se mantiene el «cerca de ti»; dentro de cada zona, quien tiene más saldo sale arriba. Nadie ve el saldo de los demás. |
| Catálogo | Productos y servicios con descripción y fotos, dentro del perfil. No es una red social: no tiene «me gusta», comentarios, fechas ni un listado general, y no sale en las búsquedas. |

## 3. Quién ve los anuncios

Cuenta como saldo todo lo que la cuenta puede gastar: lo recargado y los bonos vigentes. Basta con tener S/ 0.01 (`anuncios.saldoMinimo` en `resources/shared/tarifas.json`). Toda cuenta nueva recibe S/ 5 que vencen a los 90 días, así que empieza viéndolos.

| Quién mira | Qué ve |
|---|---|
| Sin cuenta | Los 6 más recientes de su búsqueda, cuántos hay en total y la invitación a crear su cuenta. |
| Con cuenta y sin saldo | Ningún anuncio, solo cuántos hay y cómo recargar. Los que tenía guardados no se pierden: vuelven a verse cuando tenga saldo. |
| Con saldo | Todos, y puede escribirles a los clientes. Ver y escribir no gasta el saldo. |

Sin saldo, una cuenta conserva lo demás: sus publicaciones, las conversaciones que ya tenía, las invitaciones, las solicitudes de sus servicios y las preguntas de su catálogo. También puede publicar lo que necesita y buscar servicios y profesionales.

El enlace directo de un anuncio (`/t/:id`) lo abre cualquiera. Para escribirle al cliente hace falta saldo: sin él, el servidor responde 402 y la página ofrece recargar.

Tampoco les llegan las alertas de trabajos nuevos a las cuentas sin saldo, y la estimación «cuántos lo verán» de quien publica solo cuenta a quienes tienen.

## 4. El orden «Recomendados»

Es el orden inicial de **Servicios** y **Profesionales**. Compara, en este orden:

1. **La zona:** mismo distrito → hasta 5 km → hasta 15 km → misma provincia → misma región → mismo país → más lejos. Lo que solo se atiende a distancia va al final.
2. **El saldo** de la cuenta, de mayor a menor.
3. **La distancia**, de menor a mayor.
4. **La verificación** (✓).

Si no se eligió un lugar, todos están en la misma zona y manda el saldo.

- La página explica este criterio junto al orden, y los Términos también. El monto nunca se envía a los demás.
- Quien busca puede cambiar el orden: más cercanos, mejor calificados y, en servicios, también precio y más recientes.
- El orden de los **anuncios de trabajo** no cambia: el saldo del cliente no influye.

## 5. El catálogo del perfil

**Quien ofrece** lo arma en «Mi perfil», con el perfil de profesional completo (oficio, rubro y lugar):

- Hasta 20 productos o servicios, cada uno con nombre, descripción de hasta 800 caracteres, precio («desde» si varía, o vacío para «Consultar precio») y hasta 4 fotos. La primera foto es la portada, y se puede elegir otra.
- La página reduce cada foto antes de subirla (1280 px de lado mayor). El servidor acepta PNG y JPG de hasta 500 KB.

**Quien mira** lo encuentra solo en el perfil público (`/p/:id`). Al tocar un artículo se abre una hoja con sus fotos y su descripción.

**«Preguntar»** abre una conversación privada con quien ofrece, con la misma maquinaria que la solicitud de un servicio: un trabajo privado que nadie más ve. Es gratis para el cliente. Si llegan a un acuerdo, quien ofrece paga la comisión de siempre. Si el cliente vuelve a preguntar por lo mismo, el mensaje va a la misma conversación.

El catálogo deja de verse, con sus fotos, cuando el perfil deja de ser público: si pasa a modo cliente, si queda suspendido o si es un negocio sin verificar.

| | Servicios (`/s/:id`) | Catálogo |
|---|---|---|
| Sale en las búsquedas | Sí | No |
| Tiene fotos | No | Hasta 4 |
| Modalidades, tiempo y requisitos | Sí | No |
| Se comparte | Con su enlace | Con el enlace del perfil |

## 6. Las fotos no se pierden al reiniciar

El plan gratuito de Render borra el disco cada vez que el servicio se reinicia, se publica o se duerme. Por eso las fotos del perfil (portafolio y catálogo) se guardan así (`Imagenes::guardarDuradera`):

1. En **Cloudinary**, si está `CLOUDINARY_URL`. Es lo recomendable.
2. Si no, y el servidor es Render (o `FOTOS_EN_BASE=true`), en la **base de datos**, tabla `imagenes`, hasta 250 MB en total (`FOTOS_EN_BASE_MB`). Al llegar al tope no se aceptan más fotos y queda un aviso en el registro, para que las fotos no llenen la base y detengan lo demás.
3. Si no, en el disco, como siempre.

Las demás imágenes (firmas, sellos, huellas, logos y fotos de los mensajes) no cambian.

## 7. Datos

| Tabla nueva | Columnas |
|---|---|
| `vitrina` | `user_id`, `tipo` (producto \| servicio), `titulo`, `descripcion`, `precio` (null: consultar), `precio_desde`, `orden`, fechas |
| `vitrina_fotos` | `articulo_id`, `imagen` (referencia), `orden`, fechas |
| `imagenes` | `carpeta`, `datos` (base64), `bytes`, `created_at` |

En el código, el catálogo del perfil se llama **`Vitrina`**, porque `Cachuelo\Catalogo` ya son las listas de `cachuelo.json` (rubros, límites…).

Los límites están en `cachuelo.json` → `limites`: `muestraSinCuenta`, `articulos`, `fotosArticulo` y `descripcionArticulo`.

## 8. API

| Ruta | Qué hace |
|---|---|
| `GET /api/cachuelo/trabajos` | Agrega `bloqueo`: `"cuenta"` (muestra), `"saldo"` (ninguno) o `null` (todos). `total` siempre dice cuántos hay. |
| `GET /api/cachuelo/guardados` | Agrega `total` y `bloqueo`. |
| `GET /api/cachuelo/trabajos/{id}` | Agrega `requiereSaldo`: para escribir hace falta saldo. |
| `GET /api/cachuelo/servicios` · `…/profesionales` | `orden=recomendados`, el inicial. Profesionales admite también `distancia` y `calificacion`. |
| `GET` · `POST /api/cachuelo/catalogo` | El catálogo propio y agregar un artículo. |
| `PUT` · `DELETE /api/cachuelo/catalogo/{id}` | Editar (también quitar y ordenar sus fotos con `fotos: [ids]`) y eliminar. |
| `POST /api/cachuelo/catalogo/{id}/fotos` | Subir una foto: el cuerpo de la petición es la imagen. |
| `POST /api/cachuelo/catalogo/{id}/preguntar` | Abrir la conversación con quien ofrece. |
| `GET /api/cachuelo/catalogo/fotos/{id}/imagen` | La foto, mientras el perfil sea público. |

El catálogo de otra persona viene en `GET /api/cachuelo/profesionales/{id}` (`catalogo`).

## 9. Textos legales

Términos y Privacidad, versión `2026-12-30.1`: el saldo que hace falta para ver los anuncios, el criterio del orden y que se tiene en cuenta el saldo, el catálogo y sus fotos. **Debe revisarlos un abogado**, sobre todo el requisito de saldo y el orden por saldo. La sección 27 promete avisar los cambios importantes por correo o en la plataforma antes de que entren en vigor.

## 10. Para tener en cuenta

- **Recargar solo es posible con Mercado Pago activo** (`MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`). Mientras no lo esté, «Mi saldo» ofrece escribir al correo de contacto y la administración suma el saldo desde `/admin`.
- **Los S/ 5 de regalo vencen a los 90 días.** Quien no recargue antes deja de ver los anuncios ese día.
- **Para cambiar las reglas** basta con editar `tarifas.json` (saldo mínimo) o `cachuelo.json` (muestra sin cuenta y límites del catálogo).

## 11. Cómo se comprueba

- `tests/Feature/AnunciosTest.php`: la muestra sin cuenta, el bloqueo sin saldo, los bonos vencidos, la estimación de cuántos lo verán, el orden y que el saldo no salga en los resultados.
- `tests/Feature/ConfianzaTest.php`: las alertas de trabajos nuevos no llegan a las cuentas sin saldo.
- `tests/Feature/VitrinaTest.php`: crear, editar, ordenar fotos, límites, permisos, preguntar y guardar las fotos en la base.
- `resources/shared/tarifas.test.ts`: la misma regla de saldo en la página.
