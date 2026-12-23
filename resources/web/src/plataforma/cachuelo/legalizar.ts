/*
 * El nexo entre AutograFlow y Cachuelo: llevar un documento a una notaría. La página de un documento completado (o una
 * plantilla que suele hacerse ante notario) abre los servicios de notarías y trámites; el formulario para solicitar un
 * servicio (DetalleServicio) deja elegido ese documento para enviarlo en la conversación.
 * Va aparte para que las páginas de AutograFlow no carguen las de Cachuelo.
 */

const CLAVE = "cch-doc-legalizar";

/** Servicios de notarías y trámites cerca de la persona. */
export const RUTA_NOTARIAS = "/app/explorar?ver=servicios&rubro=tramites";

/** El documento que se quiere llevar a la notaría (null: ninguno). */
export function elegirParaLegalizar(documentoId: number | null) {
  try {
    if (documentoId) sessionStorage.setItem(CLAVE, String(documentoId));
    else sessionStorage.removeItem(CLAVE);
  } catch { /* sin almacenamiento: se elige a mano en el formulario */ }
}

/** El id del documento elegido, o "" si no hay. */
export function leerParaLegalizar(): string {
  try { return sessionStorage.getItem(CLAVE) ?? ""; } catch { return ""; }
}
