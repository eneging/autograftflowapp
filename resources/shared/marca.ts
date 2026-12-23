import MARCA_JSON from "./marca.json";

/**
 * Cachuelo y AutograFlow: qué marca y qué símbolo lleva cada página según su ruta (las reglas están en marca.json, que
 * usa también Laravel para el título y el ícono de la pestaña antes de que cargue la página).
 */
export type Marca = "cachuelo" | "autograflow";
/** Símbolo de Cachuelo según la ocasión: buscar cerca, conversar y acordar, o lo general. */
export type SimboloCachuelo = "conexion" | "pin" | "trato";
export interface DatosMarca { nombre: string; titulo: string; descripcion: string; icono: string }

const DATOS = MARCA_JSON as unknown as { rutas: Record<"autograflow" | SimboloCachuelo, string>; marcas: Record<Marca, DatosMarca> };
const RE = {
  autograflow: new RegExp(DATOS.rutas.autograflow),
  pin: new RegExp(DATOS.rutas.pin),
  trato: new RegExp(DATOS.rutas.trato),
};

/** La ruta sin consulta, sin ancla y sin barras al final («/» se queda como está). */
export function rutaLimpia(ruta: string) {
  const sola = ruta.split(/[?#]/)[0] || "/";
  return sola.replace(/\/+$/, "") || "/";
}

export const marcaDeRuta = (ruta: string): Marca => (RE.autograflow.test(rutaLimpia(ruta)) ? "autograflow" : "cachuelo");

/** El símbolo de Cachuelo para esta ruta (en las páginas de AutograFlow no se usa: queda «conexion»). */
export function simboloDeRuta(ruta: string): SimboloCachuelo {
  const r = rutaLimpia(ruta);
  if (RE.autograflow.test(r)) return "conexion";
  if (RE.pin.test(r)) return "pin";
  if (RE.trato.test(r)) return "trato";
  return "conexion";
}

export const datosMarca = (marca: Marca): DatosMarca => DATOS.marcas[marca];

/** Ícono de la pestaña: Cachuelo siempre con el símbolo «conexión»; AutograFlow, con su A. */
export const iconoPestana = (marca: Marca) => `data:image/svg+xml,${encodeURIComponent(DATOS.marcas[marca].icono)}`;

/** Título de la pestaña: «Explorar · Cachuelo»; sin nombre de página, el de la marca. */
export const tituloPestana = (marca: Marca, pagina = "") =>
  pagina ? `${pagina} · ${DATOS.marcas[marca].nombre}` : DATOS.marcas[marca].titulo;
