# Referidos: funcionamiento y propuesta de beneficios

## Beneficios (desde el 22 de diciembre de 2026: saldo en lugar de documentos)

Ya no hay planes: cada cuenta recarga saldo y paga por uso (ver `resources/shared/tarifas.json` y [plan-cachuelo.md](plan-cachuelo.md)). El premio del programa es **saldo promocional** (un bono con vencimiento), no documentos. Valores en `config/referidos.php`:

| Concepto | Valor | Cuándo |
| --- | ---: | --- |
| Bono para el invitado (`bono_referido`) | S/ 2 | Al aprobarse su primera recarga de al menos `recarga_minima` (S/ 5) |
| Bono para quien invita (`bono_referidor`) | S/ 3 | `espera_dias` (14) después de esa recarga |
| Tope por cuenta que invita (`tope_mensual`) | S/ 30 al mes | Lo que pase el tope se difiere completo al mes siguiente |
| Vigencia de cada bono (`vigencia_dias`) | 90 días | Desde que se acredita |

Con una primera recarga mínima de S/ 5, el programa entrega S/ 5 en bonos (100% de esa recarga) a cambio de una cuenta que ya pagó; con recargas mayores, la proporción baja. Los bonos se gastan solo en tarifas de uso (céntimos por envío), así que su costo real es el costo del servidor de esos usos, no su valor nominal. Medir si los bonos sustituyen recargas que el cliente habría hecho.

## Comprobación de margen

Por cada primera compra:

`margen de contribución = ingreso neto de impuestos - comisión de cobro - costo variable del servicio vendido - documentos del bono × costo marginal por documento - soporte incremental`

Si se reserva como máximo el 10% del ingreso neto de comisiones e impuestos para el bono, el costo marginal máximo permitido es:

`costo máximo por documento = 0.10 × ingreso neto de comisiones e impuestos / documentos de recompensa`

Ejemplo matemático: con S/ 4.00 netos y 1 documento de premio, el presupuesto sería S/ 0.40 para ese documento. No es una estimación de tus costos. Usar datos reales de almacenamiento, PDFs, correo, infraestructura y soporte antes de ampliar beneficios.

## Reglas implementadas

- Código estable por cuenta, compartido por sus miembros. Enlace directo `/registro?ref=AF-…`, también se puede escribir el código durante el registro. No se crean cookies de atribución ni se registran visitas. El dato se conserva en el propio formulario hasta enviarlo.
- Panel `/app/referidos` en «Invita y gana». Página pública de condiciones `/referidos`, enlazada desde el footer y el registro. Copia de código/enlace y enlace de WhatsApp: abre el mensaje para que el usuario decida enviarlo.
- Una relación por cuenta nueva (o invitado antiguo que crea su cuenta). El usuario existente no puede agregar o cambiar el referente después. Se bloquean la misma cuenta y correos equivalentes entre usuarios de la cuenta que invita, incluidas variantes de puntos, etiquetas y dominio de Gmail. Esto no es verificación completa de identidad ni detecta todos los autorreferidos con otras identidades.
- Registro gratuito: no genera recompensa. La primera recarga aplicada en el backend (de `recarga_minima` o más) crea al momento el bono del invitado y deja pendiente el de quien invita. Las recargas siguientes no generan otro. Mercado Pago verifica monto y moneda en su integración existente. Las recargas manuales de /admin cuentan cuando el administrador confirma el pago; debe comprobarse el abono real antes de hacerlo.
- Espera: 14 días desde el pago aplicado. Tope: S/ 30 acreditados por cuenta y mes calendario en la zona configurada para el negocio (por defecto Perú). Si el bono completo supera el tope, se difiere al primer día del mes siguiente. No se recorta el bono.
- Vigencia: 90 días desde la acreditación. Cada bono es una fila de `bonos` con su restante; cada uso queda en `movimientos`. Orden de uso: primero los bonos (el que vence antes), después el saldo recargado, que no vence.
- Los dos bonos (el pendiente de quien invita y lo que el invitado no haya usado del suyo) se anulan ante un reembolso, cancelación o contracargo confirmado por Mercado Pago para la recarga correspondiente; la recarga también se descuenta del saldo, sin dejarlo negativo. Un bono ya gastado representa un costo que no se recupera automáticamente; los 14 días no eliminan el riesgo de contracargos posteriores.
- Se conserva una copia de las reglas en cada invitación: cambiar la configuración afecta a nuevas invitaciones. `REFERIDOS_ACTIVO=false` pausa la atribución de invitaciones nuevas; los compromisos existentes siguen su curso.
- El historial visible muestra hasta 100 invitaciones recientes, con identificadores y estados. No expone nombres ni correos de las personas invitadas.

## Operación

Ejecutar migraciones y compilar al desplegar. `2026_12_22_000001_saldo_en_lugar_de_planes.php` añade `bonos`, `movimientos` y los montos de cada referido, y convierte los bonos de documentos que quedaban en bonos de saldo (S/ 0.50 por documento, con el mismo vencimiento). No revertir la migración en producción con bonos en uso: se perdería su historial y saldo.

El scheduler ejecuta `php artisan autograflow:referidos-acreditar` cada hora, hasta 200 bonos pendientes por pasada. Requiere activar `php artisan schedule:run` cada minuto en el servidor. También se acreditan bonos vencida su espera al consultar el panel de referidos, consultar el saldo de la cuenta o cobrar un uso, para que el flujo no dependa exclusivamente del cron.

Las asignaciones, acreditaciones, consumos y anulaciones usan transacciones y bloqueos; el pago y el referido no pueden generar dos recompensas por reintentos. Las pruebas usan pagos simulados y no realizan cobros ni envían mensajes reales.

## Referencias del diseño

- [Dropbox: referral program](https://www.dropbox.com/refer), consultado el 22 de octubre de 2026: ejemplo de beneficio ligado a capacidad del producto.
- [Wise: free transfer invite program](https://wise.com/help/articles/2487043/how-does-the-free-transfer-invite-program-work/MTDoMHRzUk.otf), consultado el 22 de octubre de 2026: ejemplo de recompensa condicionada a una operación válida. Sus reglas varían por programa y no se copian como condiciones de AutograFlow.

Los montos, esperas, caducidad y topes propuestos aquí son decisiones para AutograFlow, no resultados de esos programas ni una previsión de conversión.
