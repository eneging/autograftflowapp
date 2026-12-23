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

const porId = <T extends { id: string }>(lista: readonly T[], id: string | null | undefined) => lista.find((x) => x.id === id) ?? null;
export const rubro = (id: string | null | undefined) => porId(catalogo.rubros, id);
export const formaPago = (id: string | null | undefined) => porId(catalogo.formasPago, id);
export const urgencia = (id: string | null | undefined) => porId(catalogo.urgencias, id);
export const modalidad = (id: string | null | undefined) => porId(catalogo.modalidades, id);
export const tipo = (id: string | null | undefined) => porId(catalogo.tipos, id);

/** «S/ 280 por trabajo» · «S/ 40 por hora» · «A convenir». */
export function textoPresupuesto(monto: number | null, forma: string, simbolo = "S/") {
  if (monto == null) return "A convenir";
  const p = formaPago(forma)?.periodo;
  const cifra = Number.isInteger(monto) ? String(monto) : monto.toFixed(2);
  return `${simbolo} ${cifra}${p ? ` ${p}` : ""}`;
}

/** Ubicación que se envía al servidor al guardar el perfil o publicar un trabajo. */
export type UbicacionEntrada = Ubicacion;

/** Perfil de Cachuelo de la persona (el propio, con todos sus datos). */
export interface PerfilCachuelo {
  modo: Modo; oficio: string | null; rubro: IdRubro | null; tarifaDesde: number | null; sobreMi: string | null; habilidades: string[];
  telefono: string | null; ubicacion: Ubicacion | null; lugarTexto: string | null; direccion: string | null; direccionVisible: VisibilidadDireccion;
  radioKm: number; aceptaRemoto: boolean; alertas: boolean; verificado: boolean;
}

/** Un profesional en la lista de «cerca de ti» (sin coordenadas ni teléfono). */
export interface ProfesionalCercano {
  id: number; nombre: string; avatar: string | null; oficio: string | null; rubro: IdRubro | null; tarifaDesde: number | null;
  sobreMi: string | null; habilidades: string[]; lugarTexto: string | null; verificado: boolean; km: number | null;
}

/** Foto del portafolio de un profesional. */
export interface FotoPortafolio { id: number; titulo: string | null; url: string; creadoEn: string | null }

/** Perfil público de un profesional («/p/:id»): sin teléfono, dirección ni coordenadas. */
export interface PerfilPublico {
  id: number; nombre: string; avatar: string | null; oficio: string; rubro: IdRubro | null; tarifaDesde: number | null;
  sobreMi: string | null; habilidades: string[]; lugarTexto: string | null; aceptaRemoto: boolean; verificado: boolean;
  miembroDesde: string | null; km: number | null; esMio: boolean; portafolio: FotoPortafolio[];
}

/** rumbo: grados desde el norte hacia el centro del lugar del trabajo (para el radar); null si es remoto o el mismo lugar. */
export interface Cercania { franja: Franja; km: number | null; minutos: number | null; rumbo: number | null; enArea: boolean; texto: string }

/** Un trabajo publicado, como lo devuelve el servidor (feed, detalle y «mis trabajos»). */
export interface Trabajo {
  id: number; titulo: string; descripcion: string; rubro: IdRubro; tipo: IdTipo; modalidad: IdModalidad;
  presupuesto: number | null; formaPago: IdFormaPago; urgencia: IdUrgencia; fecha: string | null;
  /** El lugar del trabajo, sin GPS: los trabajos se ubican por el centro de su lugar. */
  placeId: string; ubicacion: Ubicacion; lugarTexto: string; alcance: Alcance; alcanceTexto: string;
  /** acordado: tiene un acuerdo vigente (activo o esperando el saldo del profesional); sale del feed. */
  estado: EstadoTrabajo; publicadoEn: string; cerradoEn: string | null;
  /** Para los demás, el nombre corto («Ana P.»). */
  cliente: { nombre: string; avatar: string | null };
  esMio: boolean; guardado: boolean;
  /** Para quien lo publicó, si es pública o para el profesional con un acuerdo activo. */
  direccion?: string | null; direccionVisible?: VisibilidadDireccion;
  /** Detalle visto por un profesional: su conversación por este trabajo, si ya escribió. */
  conversacionId?: number | null;
  /** Detalle y «mis trabajos» de quien lo publicó: cuántos profesionales conversan por él. */
  interesados?: number;
  /** null en «mis trabajos» y si no se sabe desde dónde mira la persona. */
  cercania: Cercania | null; razones: string[];
}

/** Desde dónde se calculó la cercanía (sin coordenadas). placeId null: sin ubicación, se muestra todo. */
export interface OrigenFeed { placeId: string | null; lugarTexto: string | null; radioKm: number; remotos: boolean | null }

export interface RespuestaFeed {
  origen: OrigenFeed;
  trabajos: Trabajo[]; total: number; pagina: number; porPagina: number;
  /** Cuántos más aparecerían sin límite de radio. */
  ocultosPorRadio: number;
}

export interface FiltrosFeed {
  lugar?: string; radio?: number; remotos?: boolean; rubro?: IdRubro; q?: string; orden?: OrdenFeed; guardados?: boolean; pagina?: number;
}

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

export type EstadoTrabajo = "publicado" | "acordado" | "cerrado";

// ------------------------------------------------------------------ mensajes, propuestas y acuerdos (Fase 4)

export type Rol = "cliente" | "profesional";
export type TipoMensaje = "texto" | "propuesta" | "archivo" | "llamada" | "sistema";
export type EstadoPropuesta = "pendiente" | "aceptada" | "rechazada" | "retirada" | "reemplazada" | "contraofertada" | "cerrada" | "vencida" | "cancelada";
export type EstadoAcuerdo = "esperando_saldo" | "activo" | "vencido" | "cancelado";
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
  trabajo: { id: number; titulo: string; estado: EstadoTrabajo };
  otro: OtraPersona;
  ultimo: { tipo: TipoMensaje; texto: string; mio: boolean; en: string | null } | null;
  noLeidos: number;
  /** Estado del acuerdo vigente de esta conversación, si hay. */
  acuerdo: "esperando_saldo" | "activo" | null;
}

export interface Acuerdo {
  id: number; estado: EstadoAcuerdo; conversacionId: number; trabajoId: number;
  /** Total acordado (por hora, semana o mes: el total estimado). */
  precio: number; formaPago: FormaPropuesta; cantidad: number;
  /** Solo para el profesional (la paga él). */
  comision: number | null; porcentaje: number | null;
  venceEn: string | null; cobradoEn: string | null; canceladoEn: string | null;
  canceladoPor: "cliente" | "profesional" | "sistema" | null; motivo: string | null; devuelto: boolean; creadoEn: string;
}

/** Lo que se comparte con un acuerdo activo. */
export interface Contacto { nombre: string; telefono: string | null; direccion: string | null; lugarTexto: string | null; miTelefono: boolean }

export interface DetalleConversacion {
  conversacion: {
    id: number; rol: Rol;
    trabajo: { id: number; titulo: string; estado: EstadoTrabajo; presupuesto: number | null; formaPago: IdFormaPago; lugarTexto: string; modalidad: IdModalidad };
    otro: OtraPersona & { verificado: boolean; esProfesional: boolean };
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
}

export interface AcuerdoFila extends Acuerdo {
  rol: Rol;
  trabajo: { id: number; titulo: string; lugarTexto: string };
  otro: { id: number; nombre: string; avatar: string | null };
}

export interface DatosPropuesta { precio: number; formaPago: FormaPropuesta; cantidad?: number; nota?: string }

/** Lo que se envía al guardar el perfil (solo lo que cambia). */
export type DatosPerfil = Partial<Omit<PerfilCachuelo, "lugarTexto" | "verificado">>;
