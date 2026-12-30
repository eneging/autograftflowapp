import type { DatosGuardarDocumento, DocumentoDetalle, EstadoDocumento, EstadoFirmante, Evidencias, VistaFirmante } from "../../../shared/plataforma";
import type { EstadoSaldo, Movimiento, PagoFila, Tarifas } from "../../../shared/tarifas";
import type {
  Acuerdo, AcuerdoFila, Alcance, AlcanceEstimado, ArticuloCatalogo, DatosArticulo, DatosPerfil, DatosPropuesta, DatosReporte, DatosResena, DatosServicio,
  DatosSolicitud, DatosTrabajo, DetalleConversacion, DetalleServicio, FiltrosFeed, FiltrosProfesionales, FiltrosServicios, FotoPortafolio, IdModalidad,
  IdRubro, Mensaje, MisResenas, Notificacion, PaginaResenas, PerfilCachuelo, PerfilPublico, Resena, RespuestaFeed, RespuestaGuardados,
  RespuestaProfesionales, RespuestaServicios, ResumenConversacion, ServicioPropio, Trabajo,
} from "../../../shared/cachuelo";
import type { CampoPlantilla } from "../../../shared/plantillasDocs";
import { prepararPdf } from "./prepararPdf";

export class ErrorApi extends Error {
  constructor(message: string, public status: number, public campos: Record<string, string> = {}, public datos: RespuestaError = {}) { super(message); }
  /** 402: el saldo no alcanza (costo, disponible y lo que falta). */
  get saldo() { return this.status === 402 ? this.datos.saldo ?? null : null; }
}
export interface RespuestaError { error?: string; campos?: Record<string, string>; saldo?: { costo: number; disponible: number; falta: number } }

async function pedir<T>(url: string, opciones: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      credentials: "same-origin",
      ...opciones,
      // La cabecera X-AutograFlow protege contra peticiones hechas desde otros sitios (CSRF).
      headers: { "X-AutograFlow": "1", ...(typeof opciones.body === "string" ? { "Content-Type": "application/json" } : {}), ...opciones.headers },
    });
  } catch {
    throw new ErrorApi("No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.", 0);
  }
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(cuerpo.error || `Error ${r.status}`, r.status, cuerpo.campos, cuerpo);
  return cuerpo as T;
}
/** Como pedir, pero con XMLHttpRequest: fetch no informa cuánto se lleva subido. alAvance recibe de 0 a 1. */
function subirConAvance<T>(url: string, datos: FormData, alAvance: (fraccion: number) => void): Promise<T> {
  return new Promise((resolver, rechazar) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.setRequestHeader("X-AutograFlow", "1");
    x.upload.onprogress = (e) => { if (e.lengthComputable) alAvance(e.loaded / e.total); };
    x.onerror = () => rechazar(new ErrorApi("No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.", 0));
    x.onload = () => {
      let cuerpo: RespuestaError = {};
      try { cuerpo = JSON.parse(x.responseText); } catch { /* respuesta sin JSON */ }
      if (x.status >= 200 && x.status < 300) resolver(cuerpo as T);
      else rechazar(new ErrorApi(cuerpo.error || `Error ${x.status}`, x.status, cuerpo.campos, cuerpo));
    };
    x.send(datos);
  });
}
const json = (metodo: string, datos?: unknown): RequestInit => ({ method: metodo, body: datos === undefined ? undefined : JSON.stringify(datos) });

export interface EstadoGuia { estado: "pendiente" | "activa" | "omitida" | "completa"; paso: number; documentoId: number | null }
/**
 * saldo: total disponible (recargado + bonos). invitado: sesión del antiguo acceso «sin cuenta» (ya retirado); no puede usar saldo
 * hasta crear su cuenta, y su email llega vacío.
 */
export interface Usuario { id: number; cuentaId: number; nombre: string; email: string; cuenta: string; saldo: number; moneda: string; invitado: boolean; avatar?: string | null; guia?: EstadoGuia }
/** Datos para la boleta (DNI, CE o pasaporte) o la factura (RUC, razón social y dirección fiscal). */
export interface Facturacion { tipo: "boleta" | "factura"; documentoTipo: "DNI" | "CE" | "PASAPORTE" | "RUC"; documento: string; nombre: string; direccion: string; correo: string }
export interface Perfil {
  nombre: string; email: string; avatar: string | null; cuenta: string; facturacion: Facturacion | null;
  /** Pagos aprobados; «comprobante»: su número si ya se emitió. */
  pagos: (PagoFila & { comprobante: string | null })[];
}
/** Destinatario de «Enviar a varios» y su resultado (token: su enlace; error: por qué no se envió). */
export interface Destinatario { nombre: string; telefono: string; email: string }
export interface ResultadoEnvio extends Destinatario { documentoId: number | null; token: string | null; esperaTurno: boolean; error: string | null; sinSaldo: boolean }
/** Un documento creado desde una plantilla (historial de la plantilla). */
export interface EnvioPlantilla {
  id: number; nombre: string; estado: EstadoDocumento; creadoEn: string; enviadoEn: string | null; completadoEn: string | null; pdfListo: boolean;
  firmantes: { nombre: string; estado: EstadoFirmante; firmadoEn: string | null }[];
}
export interface Contacto { id: number | null; nombre: string; telefono: string; email: string; categoria: string; documentos: number; firmados: number; ultimo: string | null }
export interface FilaDocumento {
  id: number; nombre: string; estado: EstadoDocumento; creadoEn: string; enviadoEn: string | null; completadoEn: string | null; firmantes: number; firmados: number; esPlantilla: boolean;
}

export const plataforma = {
  guardarGuia: (guia: EstadoGuia) => pedir<EstadoGuia>("/api/cuenta/guia", json("PUT", guia)),
  yo: () => pedir<Usuario>("/api/auth/yo"),
  registrar: (d: { nombre: string; empresa: string; email: string; clave: string; acepto: boolean; codigoReferido?: string }) => pedir("/api/auth/registro", json("POST", d)),
  ingresar: (d: { email: string; clave: string }) => pedir("/api/auth/ingresar", json("POST", d)),
  salir: () => pedir("/api/auth/salir", json("POST", {})),
  olvide: (email: string) => pedir("/api/auth/olvide", json("POST", { email })),
  restablecer: (d: { email: string; token: string; clave: string }) => pedir("/api/auth/restablecer", json("POST", d)),
  recordar: (id: number, firmante: number) => pedir(`/api/documentos/${id}/recordar/${firmante}`, json("POST", {})),

  documentos: () => pedir<FilaDocumento[]>("/api/documentos"),
  /**
   * alAvance (de 0 a 1): hasta 0,4 se prepara el PDF en el navegador; el resto es la subida. Las plantillas de «Docs
   * Plantillas frecuentes» traen sus campos ya ubicados (con su firmante y, si lo tiene, su valor inicial): van en lugar
   * de los detectados.
   */
  subir: async (archivo: File, alAvance: (fraccion: number) => void = () => {}, camposPlantilla?: CampoPlantilla[]) => {
    const { preparado, campos, formulario, idioma } = await prepararPdf(archivo, (f) => alAvance(f * 0.4));
    const datos = new FormData();
    datos.append("original", archivo);
    datos.append("preparado", preparado, "preparado.pdf");
    datos.append("campos", JSON.stringify(camposPlantilla ?? campos));
    if (formulario) datos.append("formulario", JSON.stringify(formulario));
    datos.append("nombre", archivo.name);
    datos.append("idioma", idioma);
    // Lo que queda (0,95 → 1) es el servidor guardando el documento.
    const r = await subirConAvance<{ id: number; camposDetectados: number }>("/api/documentos", datos, (f) => alAvance(0.4 + f * 0.55));
    alAvance(1);
    return r;
  },
  documento: (id: number) => pedir<DocumentoDetalle>(`/api/documentos/${id}`),
  guardar: (id: number, d: DatosGuardarDocumento) => pedir(`/api/documentos/${id}`, json("PUT", d)),
  enviar: (id: number) => pedir<DocumentoDetalle>(`/api/documentos/${id}/enviar`, json("POST", {})),
  plantilla: (id: number, es: boolean) => pedir(`/api/documentos/${id}/plantilla`, json("POST", { es })),
  duplicar: (id: number) => pedir<{ id: number }>(`/api/documentos/${id}/duplicar`, json("POST", {})),
  eliminarPagina: (id: number, pagina: number) => pedir<DocumentoDetalle>(`/api/documentos/${id}/paginas/${pagina}`, { method: "DELETE" }),
  eliminarPaginas: (id: number, paginas: number[]) => pedir<DocumentoDetalle>(`/api/documentos/${id}/paginas/eliminar`, json("POST", { paginas })),
  /**
   * «Añadir otro PDF»: se prepara en el navegador como en la subida y sus páginas van después de las del borrador (queda
   * un solo PDF). alAvance, como en subir. Devuelve el documento ya unido.
   */
  anexar: async (id: number, archivo: File, alAvance: (fraccion: number) => void = () => {}) => {
    const { preparado, campos } = await prepararPdf(archivo, (f) => alAvance(f * 0.4));
    const datos = new FormData();
    datos.append("original", archivo);
    datos.append("preparado", preparado, "preparado.pdf");
    datos.append("campos", JSON.stringify(campos));
    datos.append("nombre", archivo.name);
    // Lo que queda (0,95 → 1) es el servidor uniendo los dos PDF.
    const d = await subirConAvance<DocumentoDetalle>(`/api/documentos/${id}/paginas/anexar`, datos, (f) => alAvance(0.4 + f * 0.55));
    alAvance(1);
    return d;
  },
  subirLogo: (archivo: File) => pedir("/api/cuenta/logo", { method: "PUT", body: archivo, headers: { "Content-Type": archivo.type } }),
  quitarLogo: () => pedir("/api/cuenta/logo", { method: "DELETE" }),
  verificar: (sha: string) => pedir<Verificacion>(`/api/verificar/${sha}`),
  eliminar: (id: number) => pedir<{ resultado: "eliminado" | "anulado" }>(`/api/documentos/${id}`, { method: "DELETE" }),

  tarifas: () => pedir<TarifasServidor>("/api/tarifas"),
  contactos: () => pedir<Contacto[]>("/api/contactos"),
  guardarContacto: (c: { id: number | null; nombre: string; telefono: string; email: string; categoria: string }) =>
    pedir<{ id: number }>(c.id ? `/api/contactos/${c.id}` : "/api/contactos", json(c.id ? "PUT" : "POST", { nombre: c.nombre, telefono: c.telefono, email: c.email, categoria: c.categoria })),
  enviarAVarios: (plantilla: number, firmante: number, destinatarios: Destinatario[]) =>
    pedir<ResultadoEnvio[]>(`/api/documentos/${plantilla}/enviar-a-varios`, json("POST", { firmante, destinatarios })),
  envios: (plantilla: number) => pedir<EnvioPlantilla[]>(`/api/documentos/${plantilla}/envios`),
  eliminarContacto: (id: number) => pedir<void>(`/api/contactos/${id}`, { method: "DELETE" }),
  /** «Mi saldo»: saldo y bonos, últimos movimientos y recargas. */
  cuenta: () => pedir<{ saldo: EstadoSaldo; movimientos: Movimiento[]; pagos: PagoFila[] }>("/api/cuenta"),
  /** Crea la recarga y devuelve la página segura de Mercado Pago donde se paga. */
  recargar: (monto: number) => pedir<{ pagoId: number; url: string }>("/api/recargas", json("POST", { monto })),
  verificarPago: (id: number) => pedir<PagoFila>(`/api/pagos/${id}/verificar`, json("POST", {})),

  // «Mi perfil»: avatar, nombre, datos de facturación y comprobantes de pago.
  perfil: () => pedir<Perfil>("/api/perfil"),
  guardarPerfil: (d: { nombre: string; avatar: string | null; facturacion: Facturacion | null }) => pedir<Perfil>("/api/perfil", json("PUT", d)),
  /** El PDF del comprobante (la primera vez se emite con los datos de facturación actuales). */
  comprobante: async (pagoId: number) => {
    let r: Response;
    try { r = await fetch(`/api/pagos/${pagoId}/comprobante`, { credentials: "same-origin", headers: { "X-AutograFlow": "1" } }); }
    catch { throw new ErrorApi("No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.", 0); }
    if (!r.ok) { const e = await r.json().catch(() => ({})); throw new ErrorApi(e.error || `Error ${r.status}`, r.status, e.campos); }
    return r.blob();
  },

  // EX-Trae (Flow Tools): textos que van de un dispositivo a los demás con la misma cuenta.
  textosRecibidos: (despues: number) => pedir<TextoExTrae[]>(`/api/flow/ex-trae/textos?despues=${despues}`),
  enviarTexto: (texto: string, datos: Record<string, string> | null, origen: string) =>
    pedir<{ id: number }>("/api/flow/ex-trae/textos", json("POST", { texto, datos, origen })),
  borrarTexto: (id: number) => pedir(`/api/flow/ex-trae/textos/${id}`, { method: "DELETE" }),
  limpiarTextos: () => pedir("/api/flow/ex-trae/textos", { method: "DELETE" }),

  vista: (token: string) =>pedir<VistaFirmante>(`/api/firmar/${encodeURIComponent(token)}`),
  firmar: (token: string, valores: Record<string, string | boolean>, evidencias: Evidencias = {}, calculos: Record<string, string> = {}, libres: TextoLibre[] = [], versionLegal = "") =>
    pedir<{ completo: boolean }>(`/api/firmar/${encodeURIComponent(token)}`, json("POST", { valores, evidencias, calculos, libres, acepto: true, versionLegal })),
  rechazar: (token: string, motivo: string) => pedir(`/api/firmar/${encodeURIComponent(token)}/rechazar`, json("POST", { motivo })),
};

/** «?radio=15&remotos=1»: sin los vacíos; los sí/no como 1 y 0. */
function consulta(p: object) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null || v === "") continue;
    q.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** API de Cachuelo (/api/cachuelo). El feed, el detalle de un trabajo, la búsqueda de servicios y un servicio funcionan sin sesión. */
export const cachuelo = {
  feed: (f: FiltrosFeed = {}) => pedir<RespuestaFeed>(`/api/cachuelo/trabajos${consulta(f)}`),
  trabajo: (id: number, lugar?: string) => pedir<Trabajo>(`/api/cachuelo/trabajos/${id}${consulta({ lugar })}`),
  perfil: () => pedir<PerfilCachuelo>("/api/cachuelo/perfil"),
  guardarPerfil: (d: DatosPerfil) => pedir<PerfilCachuelo>("/api/cachuelo/perfil", json("PUT", d)),
  publicar: (d: DatosTrabajo) => pedir<Trabajo>("/api/cachuelo/trabajos", json("POST", d)),
  editar: (id: number, d: Partial<DatosTrabajo>) => pedir<Trabajo>(`/api/cachuelo/trabajos/${id}`, json("PUT", d)),
  cerrar: (id: number) => pedir<Trabajo>(`/api/cachuelo/trabajos/${id}/cerrar`, json("POST", {})),
  eliminar: (id: number) => pedir<{ ok: true }>(`/api/cachuelo/trabajos/${id}`, { method: "DELETE" }),
  misTrabajos: () => pedir<{ trabajos: Trabajo[] }>("/api/cachuelo/mis-trabajos"),
  guardados: () => pedir<RespuestaGuardados>("/api/cachuelo/guardados"),
  guardar: (id: number, si: boolean) => pedir<{ guardado: boolean }>(`/api/cachuelo/trabajos/${id}/guardado`, { method: si ? "POST" : "DELETE" }),
  profesionales: (f: FiltrosProfesionales = {}) => pedir<RespuestaProfesionales>(`/api/cachuelo/profesionales${consulta(f)}`),
  alcance: (d: { placeId: string; alcance?: Alcance; rubro?: IdRubro; modalidad?: IdModalidad }) =>
    pedir<AlcanceEstimado>(`/api/cachuelo/alcance${consulta(d)}`),
  profesional: (id: number) => pedir<PerfilPublico>(`/api/cachuelo/profesionales/${id}`),
  portafolio: () => pedir<{ fotos: FotoPortafolio[] }>("/api/cachuelo/portafolio"),
  /** La foto va como cuerpo de la petición (ya reducida en el navegador). */
  subirFoto: (foto: Blob, titulo: string) =>
    pedir<FotoPortafolio>(`/api/cachuelo/portafolio${consulta({ titulo })}`, { method: "POST", body: foto, headers: { "Content-Type": foto.type || "image/jpeg" } }),
  titularFoto: (id: number, titulo: string) => pedir<FotoPortafolio>(`/api/cachuelo/portafolio/${id}`, json("PUT", { titulo })),
  quitarFoto: (id: number) => pedir<{ ok: true }>(`/api/cachuelo/portafolio/${id}`, { method: "DELETE" }),

  // El catálogo del perfil: productos y servicios con fotos (los demás lo ven en el perfil público)
  catalogo: () => pedir<{ articulos: ArticuloCatalogo[] }>("/api/cachuelo/catalogo"),
  crearArticulo: (d: DatosArticulo) => pedir<ArticuloCatalogo>("/api/cachuelo/catalogo", json("POST", d)),
  editarArticulo: (id: number, d: DatosArticulo) => pedir<ArticuloCatalogo>(`/api/cachuelo/catalogo/${id}`, json("PUT", d)),
  eliminarArticulo: (id: number) => pedir<{ ok: true }>(`/api/cachuelo/catalogo/${id}`, { method: "DELETE" }),
  /** La foto (ya reducida) va como cuerpo de la petición y queda al final. Devuelve el artículo con todas sus fotos. */
  subirFotoArticulo: (id: number, foto: Blob) =>
    pedir<ArticuloCatalogo>(`/api/cachuelo/catalogo/${id}/fotos`, { method: "POST", body: foto, headers: { "Content-Type": foto.type || "image/jpeg" } }),
  /** Abre una conversación privada con quien lo ofrece (o sigue en la que ya tenían por lo mismo). */
  preguntarArticulo: (id: number, texto: string) => pedir<{ id: number; nueva: boolean }>(`/api/cachuelo/catalogo/${id}/preguntar`, json("POST", { texto })),

  // Servicios especializados y verificación del perfil
  servicios: (f: FiltrosServicios = {}) => pedir<RespuestaServicios>(`/api/cachuelo/servicios${consulta(f)}`),
  servicio: (id: number, lugar?: string) => pedir<DetalleServicio>(`/api/cachuelo/servicios/${id}${consulta({ lugar })}`),
  misServicios: () => pedir<{ servicios: ServicioPropio[]; aviso: string | null }>("/api/cachuelo/mis-servicios"),
  crearServicio: (d: DatosServicio) => pedir<ServicioPropio>("/api/cachuelo/servicios", json("POST", d)),
  editarServicio: (id: number, d: DatosServicio) => pedir<ServicioPropio>(`/api/cachuelo/servicios/${id}`, json("PUT", d)),
  eliminarServicio: (id: number) => pedir<{ ok: true }>(`/api/cachuelo/servicios/${id}`, { method: "DELETE" }),
  /** Abre la conversación con quien lo ofrece (o devuelve la que ya estaba abierta). */
  solicitarServicio: (id: number, d: DatosSolicitud) =>
    pedir<{ id: number; nueva: boolean; propuesta: boolean }>(`/api/cachuelo/servicios/${id}/solicitar`, json("POST", d)),
  pedirVerificacion: (detalle: string) => pedir<PerfilCachuelo>("/api/cachuelo/verificacion", json("POST", { detalle })),

  // Conversaciones, propuestas y acuerdos
  postular: (trabajoId: number, texto = "") => pedir<{ id: number; nueva: boolean }>(`/api/cachuelo/trabajos/${trabajoId}/conversacion`, json("POST", { texto })),
  invitar: (profesionalId: number, trabajoId: number, texto = "") =>
    pedir<{ id: number; nueva: boolean }>(`/api/cachuelo/profesionales/${profesionalId}/invitar`, json("POST", { trabajoId, texto })),
  conversaciones: () => pedir<{ conversaciones: ResumenConversacion[]; noLeidos: number }>("/api/cachuelo/conversaciones"),
  /** Los dos globos: mensajes y notificaciones sin leer. */
  noLeidos: () => pedir<{ noLeidos: number; notificaciones: number }>("/api/cachuelo/conversaciones/no-leidos"),
  conversacion: (id: number, q: { desde?: number; antes?: number } = {}) => pedir<DetalleConversacion>(`/api/cachuelo/conversaciones/${id}${consulta(q)}`),
  escribir: (id: number, texto: string) => pedir<Mensaje>(`/api/cachuelo/conversaciones/${id}/mensajes`, json("POST", { texto })),
  /** Una foto (ya reducida) o un PDF, como cuerpo de la petición. */
  adjuntar: (id: number, archivo: Blob, nombre: string) =>
    pedir<Mensaje>(`/api/cachuelo/conversaciones/${id}/archivos${consulta({ nombre })}`, { method: "POST", body: archivo, headers: { "Content-Type": archivo.type || "application/octet-stream" } }),
  llamar: (id: number, video: boolean) => pedir<Mensaje>(`/api/cachuelo/conversaciones/${id}/llamada`, json("POST", { video })),
  proponer: (id: number, d: DatosPropuesta) => pedir<Mensaje>(`/api/cachuelo/conversaciones/${id}/propuestas`, json("POST", d)),
  aceptar: (id: number, mensaje: number) => pedir<Acuerdo>(`/api/cachuelo/conversaciones/${id}/propuestas/${mensaje}/aceptar`, json("POST", {})),
  rechazar: (id: number, mensaje: number) => pedir<{ estado: string }>(`/api/cachuelo/conversaciones/${id}/propuestas/${mensaje}/rechazar`, json("POST", {})),
  retirar: (id: number, mensaje: number) => pedir<{ estado: string }>(`/api/cachuelo/conversaciones/${id}/propuestas/${mensaje}/retirar`, json("POST", {})),
  acuerdos: () => pedir<{ acuerdos: AcuerdoFila[] }>("/api/cachuelo/acuerdos"),
  pagarAcuerdo: (id: number) => pedir<Acuerdo>(`/api/cachuelo/acuerdos/${id}/pagar`, json("POST", {})),
  cancelarAcuerdo: (id: number, motivo = "") => pedir<Acuerdo>(`/api/cachuelo/acuerdos/${id}/cancelar`, json("POST", { motivo })),
  /** «Iniciar» y «Terminado» (el profesional) o «Confirmar» (el cliente). */
  avanzarAcuerdo: (id: number, accion: "iniciar" | "entregar" | "confirmar") => pedir<Acuerdo>(`/api/cachuelo/acuerdos/${id}/${accion}`, json("POST", {})),

  // Reseñas, notificaciones y reportes
  resenar: (acuerdoId: number, d: DatosResena) => pedir<Resena>(`/api/cachuelo/acuerdos/${acuerdoId}/resena`, json("POST", d)),
  responderResena: (id: number, texto: string) => pedir<Resena>(`/api/cachuelo/resenas/${id}/respuesta`, json("POST", { texto })),
  misResenas: () => pedir<MisResenas>("/api/cachuelo/resenas"),
  resenasDe: (profesionalId: number, pagina: number) => pedir<PaginaResenas>(`/api/cachuelo/profesionales/${profesionalId}/resenas${consulta({ pagina })}`),
  notificaciones: (antes?: number) => pedir<{ notificaciones: Notificacion[]; hayMas: boolean; noLeidas: number }>(`/api/cachuelo/notificaciones${consulta({ antes })}`),
  /** Sin id: todas. */
  marcarNotificaciones: (id?: number) => pedir<{ noLeidas: number }>("/api/cachuelo/notificaciones/leidas", json("POST", id ? { id } : {})),
  reportar: (d: DatosReporte) => pedir<{ id: number; estado: string }>("/api/cachuelo/reportes", json("POST", d)),
};

/** origen: «Celular|id» o «Computadora|id» (tipo de dispositivo y quién lo envió, para no mostrarse sus propios envíos). */
export interface TextoExTrae { id: number; texto: string; datos: Record<string, string> | null; origen: string; creadoEn: string | null }

/** Texto libre que agrega el firmante (en puntos PDF, como los campos). */
export interface TextoLibre { pagina: number; x: number; y: number; w: number; h: number; texto: string }

/** Tarifas de tarifas.json con la moneda del servidor y si los pagos en línea están activos. */
export interface TarifasServidor extends Tarifas { moneda: string; pagosActivos: boolean }

export type Verificacion =
  | { encontrado: false }
  | {
      encontrado: true; tipo: "firmado" | "original";
      documento: { nombre: string; estado: EstadoDocumento; empresa: string; enviadoEn: string | null; completadoEn: string | null };
      firmantes: { nombre: string; estado: string; firmadoEn: string | null }[];
    };

export const urls = {
  logo: () => "/api/cuenta/logo",
  logoFirmante: (t: string) => `/api/firmar/${encodeURIComponent(t)}/logo`,
  original: (id: number) => `/api/documentos/${id}/archivo`,
  final: (id: number, descargar = false) => `/api/documentos/${id}/final${descargar ? "?descargar=1" : ""}`,
  zipFirmados: (plantilla: number) => `/api/documentos/${plantilla}/firmados.zip`,
  imagenDueno: (id: number, campo: number) => `/api/documentos/${id}/campos/${campo}/imagen`,
  originalFirmante: (t: string) => `/api/firmar/${encodeURIComponent(t)}/archivo`,
  finalFirmante: (t: string, descargar = false) => `/api/firmar/${encodeURIComponent(t)}/final${descargar ? "?descargar=1" : ""}`,
  copiaFirmante: (t: string, descargar = false) => `/api/firmar/${encodeURIComponent(t)}/copia${descargar ? "?descargar=1" : ""}`,
  imagenFirmante: (t: string, campo: number) => `/api/firmar/${encodeURIComponent(t)}/campos/${campo}/imagen`,
  enlaceFirmante: (t: string) => `${location.origin}/f/${t}`,
};
