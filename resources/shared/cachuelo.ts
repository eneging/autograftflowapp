import catalogo from "./cachuelo.json";
import type { Franja, Nivel, Ubicacion } from "./geo";

/*
 * Catálogo y tipos de Cachuelo (trabajos ocasionales cerca). Los valores viven en cachuelo.json, el mismo archivo que
 * usa Laravel (App\Servicios\Cachuelo\Catalogo): cambiar un nombre ahí no exige tocar código.
 */

export const CACHUELO = catalogo;
export type IdRubro = (typeof catalogo.rubros)[number]["id"];
export type IdTipo = "ocasional" | "mediano" | "largo";
export type IdModalidad = "presencial" | "remoto" | "hibrido";
export type IdFormaPago = "fijo" | "hora" | "semana" | "mes" | "hitos" | "convenir";
export type IdUrgencia = "hoy" | "semana" | "flexible";
/** Hasta dónde busca el cliente: un nivel de la cadena del lugar (alcancesPara() en geo.ts). */
export type Alcance = Nivel;
export type VisibilidadDireccion = "privada" | "acuerdo" | "publica";
export type Modo = "profesional" | "cliente";
export type OrdenFeed = "prioridad" | "distancia" | "recientes" | "precio-desc" | "precio-asc";
/** recomendados: primero la zona (su distrito, muy cerca, cerca…) y, dentro de cada una, quien tiene más saldo. */
export type OrdenProfesionales = "recomendados" | "distancia" | "calificacion";

const porId = <T extends { id: string }>(lista: readonly T[], id: string | null | undefined) => lista.find((x) => x.id === id) ?? null;
export const rubro = (id: string | null | undefined) => porId(catalogo.rubros, id);
export const formaPago = (id: string | null | undefined) => porId(catalogo.formasPago, id);
export const urgencia = (id: string | null | undefined) => porId(catalogo.urgencias, id);
export const modalidad = (id: string | null | undefined) => porId(catalogo.modalidades, id);
export const tipo = (id: string | null | undefined) => porId(catalogo.tipos, id);
export const tipoPerfil = (id: string | null | undefined) => porId(catalogo.tiposPerfil, id);
export const modalidadServicio = (id: string | null | undefined) => porId(catalogo.modalidadesServicio, id);
export const unidadServicio = (id: string | null | undefined) => porId(catalogo.unidadesServicio, id);
export const tipoArticulo = (id: string | null | undefined) => porId(catalogo.tiposArticulo, id);

/** «S/ 280 por trabajo» · «S/ 40 por hora» · «A convenir». */
export function textoPresupuesto(monto: number | null, forma: string, simbolo = "S/") {
  if (monto == null) return "A convenir";
  const p = formaPago(forma)?.periodo;
  const cifra = Number.isInteger(monto) ? String(monto) : monto.toFixed(2);
  return `${simbolo} ${cifra}${p ? ` ${p}` : ""}`;
}

/**
 * Precio de un servicio: «S/ 30 por servicio», «Desde S/ 150 por servicio», «S/ 25 por hora», «Gratis» o «A cotizar»
 * (sin precio: se cotiza en la conversación).
 */
export function textoPrecioServicio(precio: number | null, unidad: string, desde = false, simbolo = "S/") {
  if (precio == null) return "A cotizar";
  if (precio === 0 && !desde) return "Gratis";
  const cifra = Number.isInteger(precio) ? String(precio) : precio.toFixed(2);
  const u = unidadServicio(unidad)?.nombre;
  return `${desde ? "Desde " : ""}${simbolo} ${cifra}${u ? ` ${u}` : ""}`;
}

/** Precio de un producto o servicio del catálogo del perfil: «S/ 25», «Desde S/ 60», «Gratis» o «Consultar precio» (sin precio). */
export function textoPrecioArticulo(precio: number | null, desde = false, simbolo = "S/") {
  if (precio == null) return "Consultar precio";
  if (precio === 0 && !desde) return "Gratis";
  return `${desde ? "Desde " : ""}${simbolo} ${Number.isInteger(precio) ? String(precio) : precio.toFixed(2)}`;
}

/** Ubicación que se envía al servidor al guardar el perfil o publicar un trabajo. */
export type UbicacionEntrada = Ubicacion;

/** Profesional por su cuenta o negocio (notaría, taller, empresa…): el negocio se muestra cuando se verifica. */
export type TipoPerfil = "persona" | "negocio";

/** El pedido de verificación del perfil: estado null si nunca la pidió. */
export interface VerificacionPerfil {
  estado: "pendiente" | "aprobada" | "rechazada" | null; detalle: string | null;
  /** Lo que respondió la administración (al rechazar, qué falta). */
  nota: string | null; pedidaEn: string | null; verificadoEn: string | null;
}

/** Perfil de Cachuelo de la persona (el propio, con todos sus datos). */
export interface PerfilCachuelo {
  modo: Modo; oficio: string | null; rubro: IdRubro | null; tarifaDesde: number | null; sobreMi: string | null; habilidades: string[];
  telefono: string | null; ubicacion: Ubicacion | null; lugarTexto: string | null; direccion: string | null; direccionVisible: VisibilidadDireccion;
  /** radioKm: hasta dónde ve trabajos y, si atiende a domicilio, hasta dónde va (0: sin límite). */
  radioKm: number; aceptaRemoto: boolean; alertas: boolean; verificado: boolean;
  tipo: TipoPerfil; nombreNegocio: string | null; ruc: string | null; horario: string | null; verificacion: VerificacionPerfil;
}

/**
 * Calificación de una persona en un papel (profesional o cliente): promedio de sus reseñas publicadas (null si aún no
 * tiene), cuántas son y cuántos trabajos completó.
 */
export interface Calificacion { promedio: number | null; total: number; completados: number }

/** Un profesional en la lista de «cerca de ti» (sin coordenadas ni teléfono). */
export interface ProfesionalCercano {
  id: number; nombre: string; avatar: string | null; oficio: string | null; rubro: IdRubro | null; tarifaDesde: number | null;
  sobreMi: string | null; habilidades: string[]; lugarTexto: string | null; verificado: boolean; km: number | null;
  calificacion?: Calificacion;
  /** Un negocio aparece con su nombre comercial. */
  tipo?: TipoPerfil;
}

/** Foto del portafolio de un profesional. */
export interface FotoPortafolio { id: number; titulo: string | null; url: string; creadoEn: string | null }

// Catálogo del perfil: los productos y servicios que muestra cada profesional. Solo se ve al entrar a su perfil.

export type TipoArticulo = "producto" | "servicio";
export interface FotoArticulo { id: number; url: string }
export interface ArticuloCatalogo {
  id: number; tipo: TipoArticulo; titulo: string; descripcion: string;
  /** null: a consultar. precioDesde: es el precio mínimo. */
  precio: number | null; precioDesde: boolean;
  /** La primera es la portada. */
  fotos: FotoArticulo[];
}
/** Lo que se envía al agregar o editar (al editar, solo lo que cambia). fotos: las que se quedan, en orden; las demás se quitan. */
export interface DatosArticulo {
  tipo?: TipoArticulo; titulo?: string; descripcion?: string; precio?: number | null; precioDesde?: boolean; fotos?: number[];
}

/** Perfil público de un profesional («/p/:id»): sin teléfono, dirección ni coordenadas. */
export interface PerfilPublico {
  id: number; nombre: string; avatar: string | null; oficio: string; rubro: IdRubro | null; tarifaDesde: number | null;
  sobreMi: string | null; habilidades: string[]; lugarTexto: string | null; aceptaRemoto: boolean; verificado: boolean;
  miembroDesde: string | null; km: number | null; esMio: boolean; portafolio: FotoPortafolio[];
  calificacion: Calificacion; resenas: PaginaResenas;
  tipo: TipoPerfil; horario: string | null;
  /** Solo si la hizo pública (un local u oficina al que van los clientes). */
  direccion: string | null;
  servicios: Servicio[];
  catalogo: ArticuloCatalogo[];
  /** Para quien mira su propio perfil: por qué sus servicios no se muestran (null si se muestran). */
  aviso: string | null;
}

/** rumbo: grados desde el norte hacia el centro del lugar del trabajo (para el radar); null si es remoto o el mismo lugar. */
export interface Cercania { franja: Franja; km: number | null; minutos: number | null; rumbo: number | null; enArea: boolean; texto: string }

/** Un trabajo publicado, como lo devuelve el servidor (feed, detalle y «mis trabajos»). */
export interface Trabajo {
  id: number; titulo: string; descripcion: string; rubro: IdRubro; tipo: IdTipo; modalidad: IdModalidad;
  presupuesto: number | null; formaPago: IdFormaPago; urgencia: IdUrgencia; fecha: string | null;
  /** El lugar del trabajo, sin GPS: los trabajos se ubican por el centro de su lugar. */
  placeId: string; ubicacion: Ubicacion; lugarTexto: string; alcance: Alcance; alcanceTexto: string;
  /** acordado: tiene un acuerdo vigente (esperando saldo, activo o en curso); completado: ya se hizo. Los dos salen del feed. */
  estado: EstadoTrabajo; publicadoEn: string; cerradoEn: string | null;
  /** Para los demás, el nombre corto («Ana P.») y, en el detalle, su calificación como cliente. */
  cliente: { nombre: string; avatar: string | null; calificacion?: Calificacion };
  esMio: boolean; guardado: boolean;
  /** Para quien lo publicó, si es pública o para el profesional con un acuerdo activo. */
  direccion?: string | null; direccionVisible?: VisibilidadDireccion;
  /** Detalle visto por un profesional: su conversación por este trabajo, si ya escribió. */
  conversacionId?: number | null;
  /** Detalle visto por otra persona: su cuenta no tiene saldo y no puede escribirle al cliente. */
  requiereSaldo?: boolean;
  /** Detalle y «mis trabajos» de quien lo publicó: cuántos profesionales conversan por él. */
  interesados?: number;
  /** null en «mis trabajos» y si no se sabe desde dónde mira la persona. */
  cercania: Cercania | null; razones: string[];
  /** La solicitud de un servicio (un trabajo privado, fuera del feed): a quién va. null si es un trabajo publicado. */
  solicitud: SolicitudTrabajo | null;
}

/** servicioId null si quien lo ofrecía eliminó el servicio (la conversación sigue). */
export interface SolicitudTrabajo { servicioId: number | null; proveedorId: number | null; proveedor: string }

/** Desde dónde se calculó la cercanía (sin coordenadas). placeId null: sin ubicación, se muestra todo. */
export interface OrigenFeed { placeId: string | null; lugarTexto: string | null; radioKm: number; remotos: boolean | null }

/**
 * Por qué no se ven todos los anuncios de trabajo. "cuenta": sin cuenta, solo una muestra de los más recientes; "saldo": en su
 * cuenta no hay saldo y no se ve ninguno. null: se ven todos. «total» siempre dice cuántos hay.
 */
export type BloqueoAnuncios = "cuenta" | "saldo" | null;

export interface RespuestaFeed {
  origen: OrigenFeed; bloqueo: BloqueoAnuncios;
  trabajos: Trabajo[]; total: number; pagina: number; porPagina: number;
  /** Cuántos más aparecerían sin límite de radio. */
  ocultosPorRadio: number;
}

export interface RespuestaGuardados { trabajos: Trabajo[]; total: number; bloqueo: BloqueoAnuncios }

export interface FiltrosFeed {
  lugar?: string; radio?: number; remotos?: boolean; rubro?: IdRubro; q?: string; orden?: OrdenFeed; guardados?: boolean; pagina?: number;
}

export interface FiltrosProfesionales { lugar?: string; radio?: number; rubro?: IdRubro; q?: string; orden?: OrdenProfesionales; pagina?: number }

export interface RespuestaProfesionales {
  origen: OrigenFeed; profesionales: ProfesionalCercano[]; total: number; pagina: number; porPagina: number;
}

/** Cuántos profesionales verían un trabajo antes de publicarlo. */
export interface AlcanceEstimado { total: number; mismoRubro: number }

/** Lo que se envía al publicar o editar un trabajo (al editar, solo lo que cambia). */
export interface DatosTrabajo {
  titulo: string; descripcion?: string; rubro: IdRubro; tipo?: IdTipo; modalidad?: IdModalidad;
  presupuesto?: number | null; formaPago?: IdFormaPago; urgencia?: IdUrgencia; fecha?: string | null;
  /** Si falta, la del perfil. */
  ubicacion?: Ubicacion; alcance?: Alcance; direccion?: string | null; direccionVisible?: VisibilidadDireccion;
}

export type EstadoTrabajo = "publicado" | "acordado" | "completado" | "cerrado";

// ------------------------------------------------------------------ mensajes, propuestas y acuerdos (Fase 4)

export type Rol = "cliente" | "profesional";
export type TipoMensaje = "texto" | "propuesta" | "archivo" | "llamada" | "sistema";
export type EstadoPropuesta = "pendiente" | "aceptada" | "rechazada" | "retirada" | "reemplazada" | "contraofertada" | "cerrada" | "vencida" | "cancelada";
/**
 * esperando_saldo → activo (comisión cobrada) → iniciado («Iniciar») → entregado («Terminado») → completado (el cliente
 * confirma, o pasan los días para confirmar). vencido y cancelado: terminó sin hacerse.
 */
export type EstadoAcuerdo = "esperando_saldo" | "activo" | "iniciado" | "entregado" | "completado" | "vencido" | "cancelado";
/** Mantienen el trabajo reservado. */
export const ACUERDO_VIGENTE: readonly EstadoAcuerdo[] = ["esperando_saldo", "activo", "iniciado", "entregado"];
/** Con la comisión cobrada: se ven los datos de contacto. */
export const ACUERDO_CON_CONTACTO: readonly EstadoAcuerdo[] = ["activo", "iniciado", "entregado", "completado"];
/** Formas de pago de una propuesta: todas menos «a convenir». Por hora, semana o mes llevan cantidad estimada. */
export type FormaPropuesta = Exclude<IdFormaPago, "convenir">;
export const CON_CANTIDAD: readonly IdFormaPago[] = ["hora", "semana", "mes"];
export const UNIDADES: Record<string, [string, string]> = { hora: ["hora", "horas"], semana: ["semana", "semanas"], mes: ["mes", "meses"] };

export interface Propuesta { precio: number; formaPago: FormaPropuesta; cantidad: number; total: number; estado: EstadoPropuesta }

export interface Mensaje {
  id: number; tipo: TipoMensaje; autor: "yo" | "otro" | "sistema"; texto: string | null; creadoEn: string;
  propuesta?: Propuesta;
  archivo?: { nombre: string; tipo: string; bytes: number; imagen: boolean; url: string };
  llamada?: { url: string; video: boolean };
}

/** La otra persona: con nombre corto hasta que hay un acuerdo activo. */
export interface OtraPersona { id: number; nombre: string; avatar: string | null; oficio: string | null }

export interface ResumenConversacion {
  id: number; rol: Rol;
  trabajo: { id: number; titulo: string; estado: EstadoTrabajo; solicitud: boolean };
  otro: OtraPersona;
  ultimo: { tipo: TipoMensaje; texto: string; mio: boolean; en: string | null } | null;
  noLeidos: number;
  /** Estado del acuerdo vigente (o completado) de esta conversación, si hay. */
  acuerdo: EstadoAcuerdo | null;
}

export interface Acuerdo {
  id: number; estado: EstadoAcuerdo; conversacionId: number; trabajoId: number;
  /** Total acordado (por hora, semana o mes: el total estimado). */
  precio: number; formaPago: FormaPropuesta; cantidad: number;
  /** Solo para el profesional (la paga él). */
  comision: number | null; porcentaje: number | null;
  venceEn: string | null; cobradoEn: string | null; canceladoEn: string | null;
  canceladoPor: "cliente" | "profesional" | "sistema" | null; motivo: string | null; devuelto: boolean; creadoEn: string;
  iniciadoEn: string | null; entregadoEn: string | null; completadoEn: string | null; completadoPor: "cliente" | "sistema" | null;
  /** Terminado: hasta cuándo puede el cliente revisarlo antes de que se complete solo. */
  confirmarAntes: string | null;
}

/** Lo que se comparte con un acuerdo activo. */
export interface Contacto { nombre: string; telefono: string | null; direccion: string | null; lugarTexto: string | null; miTelefono: boolean }

export interface DetalleConversacion {
  conversacion: {
    id: number; rol: Rol;
    trabajo: {
      id: number; titulo: string; estado: EstadoTrabajo; presupuesto: number | null; formaPago: IdFormaPago; lugarTexto: string; modalidad: IdModalidad;
      /** La solicitud de un servicio (servicioId null si se eliminó). */
      solicitud: boolean; servicioId: number | null;
    };
    otro: OtraPersona & { verificado: boolean; esProfesional: boolean; calificacion: Calificacion; tipo: TipoPerfil };
    puedeProponer: boolean;
    /** Por qué no se pueden enviar propuestas. */
    motivo: string | null;
    creadaEn: string | null;
  };
  mensajes: Mensaje[];
  hayAnteriores: boolean;
  /** Estado de todas las propuestas de la conversación (cambian sin mensajes nuevos). */
  propuestas: Record<string, EstadoPropuesta>;
  acuerdo: Acuerdo | null;
  contacto: Contacto | null;
  /** Hasta qué mensaje leyó la otra persona. */
  leidoPorOtro: number;
  /** Solo para el profesional: su saldo disponible (para la comisión). */
  saldo: number | null;
  /** Trabajo completado: mi reseña y la de la otra persona (cuando se publica). */
  resenas: ResenasAcuerdo | null;
}

export interface AcuerdoFila extends Acuerdo {
  rol: Rol;
  trabajo: { id: number; titulo: string; lugarTexto: string };
  otro: { id: number; nombre: string; avatar: string | null };
  /** Completado: las estrellas que puse, o si todavía puedo calificar. */
  miResena: number | null; puedoResenar: boolean;
}

export interface DatosPropuesta { precio: number; formaPago: FormaPropuesta; cantidad?: number; nota?: string }

// ------------------------------------------------------------------ reseñas, notificaciones y reportes (Fase 5)

export const etiquetasResena = (rolSujeto: Rol) => catalogo.etiquetasResena[rolSujeto];
export const etiquetaResena = (id: string) =>
  [...catalogo.etiquetasResena.profesional, ...catalogo.etiquetasResena.cliente].find((e) => e.id === id) ?? null;

export interface Resena {
  id: number; acuerdoId: number; estrellas: number; texto: string | null; etiquetas: string[]; rolSujeto: Rol;
  respuesta: string | null; respondidaEn: string | null; creadaEn: string;
  /** Se publica cuando califican los dos o al terminar el plazo. */
  publicada: boolean; publicaDesde: string; oculta: boolean;
  autor: { nombre: string; avatar: string | null };
  trabajo: { id: number; titulo: string } | null;
  mia: boolean; paraMi: boolean;
  /** En las que escribí: a quién califiqué. */
  sujeto?: { nombre: string; avatar: string | null };
}

export interface ResenasAcuerdo { mia: Resena | null; deOtro: Resena | null; otroEscribio: boolean; puedo: boolean; plazo: string }

export interface PaginaResenas {
  resenas: Resena[]; hayMas: boolean; pagina: number;
  /** Solo en la primera página: cuántas de cada estrella y las etiquetas más repetidas. */
  desglose?: Record<string, number>; etiquetas?: { id: string; n: number }[];
}

export interface ResenaPendiente {
  acuerdoId: number; conversacionId: number; rolSujeto: Rol; trabajo: { id: number; titulo: string }; precio: number;
  otro: { nombre: string; avatar: string | null }; otroEscribio: boolean; completadoEn: string; plazo: string;
}

export interface MisResenas {
  pendientes: ResenaPendiente[]; recibidas: Resena[]; escritas: Resena[];
  /** Reseñas que ya me escribieron y esperan publicarse. */
  porPublicar: number;
  calificacion: Record<Rol, Calificacion>;
}

export interface DatosResena { estrellas: number; etiquetas?: string[]; texto?: string }

export interface Notificacion { id: number; tipo: string; titulo: string; texto: string | null; url: string | null; leida: boolean; creadaEn: string }

export type IdMotivoReporte = (typeof catalogo.motivosReporte)[number]["id"];

/** Lo que se reporta: uno solo. */
export interface DatosReporte {
  motivo: IdMotivoReporte; detalle?: string;
  trabajoId?: number; conversacionId?: number; acuerdoId?: number; resenaId?: number; perfilId?: number;
}

/** Lo que se envía al guardar el perfil (solo lo que cambia). */
export type DatosPerfil = Partial<Omit<PerfilCachuelo, "lugarTexto" | "verificado" | "verificacion">>;

// ------------------------------------------------------------------ servicios especializados (docs/plan-servicios.md)

/** A distancia (videollamada, chat), a domicilio (dentro del radio de atención) o en su local. */
export type IdModalidadServicio = "aDistancia" | "aDomicilio" | "enLocal";
export const MODALIDADES_SERVICIO: readonly IdModalidadServicio[] = ["aDistancia", "aDomicilio", "enLocal"];
export type IdUnidadServicio = (typeof catalogo.unidadesServicio)[number]["id"];
export type OrdenServicios = OrdenProfesionales | "precio-asc" | "precio-desc" | "recientes";
export type EstadoServicio = "activo" | "pausado";

/** Un servicio como lo ve quien lo ofrece («Mis servicios»). */
export interface ServicioPropio {
  id: number; titulo: string; descripcion: string; rubro: IdRubro;
  /** null: a cotizar. precioDesde: es el precio mínimo. */
  precio: number | null; precioDesde: boolean; unidad: IdUnidadServicio;
  modalidades: Record<IdModalidadServicio, boolean>;
  /** Cuánto tarda («2 días hábiles») y qué debe llevar o tener el cliente. */
  tiempo: string | null; requisitos: string | null; estado: EstadoServicio; creadoEn: string | null;
}

/** La cercanía hasta el centro del lugar de quien lo ofrece y por qué modalidades le sirve a quien busca. */
export interface CercaniaServicio { franja: Franja; km: number | null; minutos: number | null; texto: string; como: IdModalidadServicio[] }

export interface ProveedorServicio {
  id: number;
  /** El nombre del negocio verificado o el nombre corto de la persona. */
  nombre: string; avatar: string | null; tipo: TipoPerfil; verificado: boolean; oficio: string | null; lugarTexto: string | null;
  calificacion: Calificacion | null;
}

/** Un servicio en la búsqueda, en un perfil público o en «otros servicios». */
export interface Servicio extends ServicioPropio { proveedor: ProveedorServicio; cercania: CercaniaServicio | null; esMio: boolean }

/** La página de un servicio («/s/:id»). */
export interface DetalleServicio extends Servicio {
  proveedor: ProveedorServicio & {
    horario: string | null;
    /** Hasta dónde atiende a domicilio (0: todo el país). */
    radioKm: number; miembroDesde: string | null;
    /** Solo si atiende en su local y la hizo pública. */
    direccion: string | null;
  };
  otros: Servicio[];
  /** Mi solicitud abierta de este servicio (para volver a la conversación). */
  conversacionId: number | null;
  /** Para quien lo ofrece: por qué no aparece en las búsquedas (null si aparece). */
  aviso: string | null;
}

export interface RespuestaServicios { origen: OrigenFeed; servicios: Servicio[]; total: number; pagina: number; porPagina: number }

export interface FiltrosServicios {
  lugar?: string; radio?: number; rubro?: IdRubro; modalidad?: IdModalidadServicio; q?: string; orden?: OrdenServicios; pagina?: number;
}

/** Lo que se envía al crear o editar un servicio (al editar, solo lo que cambia: con el estado basta para pausarlo). */
export interface DatosServicio {
  titulo?: string; descripcion?: string; rubro?: IdRubro; precio?: number | null; precioDesde?: boolean; unidad?: IdUnidadServicio;
  aDistancia?: boolean; aDomicilio?: boolean; enLocal?: boolean; tiempo?: string | null; requisitos?: string | null; estado?: EstadoServicio;
}

/** Solicitar un servicio: abre una conversación con quien lo ofrece. */
export interface DatosSolicitud {
  modalidad: IdModalidadServicio; texto: string; urgencia?: IdUrgencia; fecha?: string | null;
  /** A domicilio: dónde (si falta, el lugar del perfil). */
  ubicacion?: Ubicacion; direccion?: string;
  /** Un documento de la cuenta de AutograFlow: se adjunta su PDF (el firmado, si ya se completó). */
  documentoId?: number;
  /** Proponer de una vez el precio publicado (solo si es un precio fijo por servicio). */
  proponer?: boolean;
}

/** Un pedido de verificación en la administración. */
export interface VerificacionAdmin {
  id: number; nombre: string; email: string; tipo: TipoPerfil; nombreNegocio: string | null; ruc: string | null; oficio: string | null;
  rubro: IdRubro | null; lugarTexto: string | null; direccion: string | null; direccionVisible: VisibilidadDireccion; telefono: string | null;
  horario: string | null; detalle: string | null; estado: VerificacionPerfil["estado"]; nota: string | null; verificado: boolean;
  pedidaEn: string | null; verificadoEn: string | null; servicios: number; suspendido: boolean;
}
