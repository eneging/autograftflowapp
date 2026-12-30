import TARIFAS_JSON from "./tarifas.json";

/**
 * Tarifas del saldo: no hay planes; cada cuenta recarga cuando quiere y se descuenta lo que usa el servidor.
 * ⚠️ Los montos están en tarifas.json (los usa también Laravel); la moneda, en MONEDA del .env.
 */

export type IdCobro = "envio" | "firmanteExtra" | "envioVarios" | "exTrae";
export interface Cobro { nombre: string; monto: number; detalle: string }
export interface Tarifas {
  bienvenida: { monto: number; dias: number; nombre: string };
  recargas: { montos: number[]; minimo: number; maximo: number };
  cobros: Record<IdCobro, Cobro>;
  firmantesIncluidos: number;
  comision: { porcentaje: number; minimo: number; maximo: number; detalle: string };
  /** Cuánto saldo (recargado o en bonos) hay que tener para ver los anuncios de trabajo y escribirles a los clientes. No se descuenta. */
  anuncios: { saldoMinimo: number; detalle: string };
  /** Lo que da tener saldo en la cuenta, sin gastarlo. */
  conSaldo: string[];
  gratis: string[];
}

export const TARIFAS = TARIFAS_JSON as unknown as Tarifas;

/** Centavos enteros: así las sumas no arrastran errores de coma flotante. */
const centavos = (monto: number) => Math.round(monto * 100);

/** Lo que cuesta enviar un documento a firmar (o cada envío de una plantilla a varios). Igual que Saldo::costoEnvio. */
export function costoEnvio(firmantes: number, varios = false, t: Tarifas = TARIFAS): number {
  const base = centavos(varios ? t.cobros.envioVarios.monto : t.cobros.envio.monto);
  const extra = Math.max(0, firmantes - t.firmantesIncluidos) * centavos(t.cobros.firmanteExtra.monto);
  return (base + extra) / 100;
}

/**
 * Comisión de Cachuelo que paga el profesional al cerrar un acuerdo: el porcentaje del total, entre el mínimo y el
 * máximo, y nunca más que el total. Igual que Saldo::comision.
 */
export function comision(total: number, t: Tarifas = TARIFAS): number {
  const c = centavos(total);
  if (c <= 0) return 0;
  const monto = Math.round((c * t.comision.porcentaje) / 100);
  return Math.min(Math.max(monto, centavos(t.comision.minimo)), centavos(t.comision.maximo), c) / 100;
}

/** ¿Con este saldo se ven los anuncios de trabajo de Cachuelo? Igual que Saldo::veAnuncios. */
export const veAnuncios = (saldo: number, t: Tarifas = TARIFAS) => centavos(saldo) >= Math.max(1, centavos(t.anuncios.saldoMinimo));

/** Cuántas veces alcanza el saldo para un cobro (0 si el cobro es gratis o no alcanza). */
export function alcanzaPara(saldo: number, costo: number): number {
  return costo > 0 ? Math.floor(centavos(saldo) / centavos(costo)) : 0;
}

/** Estado del saldo que ve el cliente («Mi saldo», cabecera y avisos). */
export interface EstadoSaldo {
  /** Saldo recargado: no vence. */
  saldo: number;
  /** Bonos promocionales vigentes (se gastan antes que el saldo recargado). */
  bonos: number;
  total: number;
  bonosDetalle: { id: number; origen: "bienvenida" | "referido" | "ajuste" | "conversion"; restante: number; venceEn: string | null }[];
  moneda: string;
  pagosActivos: boolean;
  invitado: boolean;
}

export type TipoMovimiento = "recarga" | "bono" | "cobro" | "devolucion" | "ajuste" | "conversion" | "anulacion" | "retiro";
export interface Movimiento {
  id: number; tipo: TipoMovimiento; concepto: string; monto: number; saldoDespues: number; bonosDespues: number; creadoEn: string;
}

export interface PagoFila {
  id: number; producto: string; titulo: string; monto: number; moneda: string;
  estado: "pendiente" | "aprobado" | "rechazado" | "cancelado"; creadoEn: string; aplicadoEn: string | null;
}

/** Formato de precio para mostrar: «S/ 19.90», «$ 19.90»… */
export function formatoPrecio(monto: number, moneda: string) {
  const simbolo: Record<string, string> = { PEN: "S/", ARS: "$", MXN: "$", CLP: "$", COP: "$", UYU: "$U", BRL: "R$", USD: "US$" };
  return `${simbolo[moneda] ?? moneda} ${monto.toFixed(moneda === "CLP" || moneda === "COP" ? 0 : 2)}`;
}
