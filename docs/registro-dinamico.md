# Registro por pasos

`/registro` presenta tres pantallas breves: nombre y correo, contraseña y confirmación, y revisión final con las opciones de cuenta y aceptación legal.

- Valida antes de avanzar. El formulario no llama al registro en los dos primeros pasos.
- Permite volver atrás y editar conservando los datos en memoria, sin almacenar contraseñas en el navegador.
- Muestra los requisitos de contraseña y permite mostrar u ocultar ambas entradas.
- Empresa y referido son opcionales desplegables. El referido recibido por enlace aparece precargado.
- Conserva la ruta de vuelta. Los enlaces entre ingreso y registro conservan la consulta. La cuenta existente puede iniciar sesión y recuperar su contraseña.
- El último paso muestra el resumen y el bono de bienvenida (de `resources/shared/tarifas.json`). Desde el 22 de diciembre de 2026 no hay planes ni unión a equipos por código: cada cuenta nueva recibe el bono y recarga saldo cuando quiera.
- Mantiene acceso a los textos legales y aceptación explícita inicialmente desmarcada. Ya no se ofrece entrar sin cuenta; una sesión de invitado antigua que crea su cuenta conserva sus documentos.
- Los errores del servidor devuelven al paso del campo afectado, abren los opcionales cuando corresponde y enfocan el campo. Se conservan los demás datos.
- Bloquea envíos repetidos mientras se crea la cuenta. La API y sus validaciones permanecen vigentes.

Se verificaron en navegador, con respuestas simuladas: campos requeridos, contraseñas, opción de mostrar, aceptación, referido, empresa, conflicto con organización, error de correo existente, regreso al paso correcto y conservación de datos, continuidad del pago y registro de equipo sin checkout individual. No se crearon cuentas ni se realizaron pagos reales durante estas comprobaciones.
