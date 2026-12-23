/*
 * Lugares de América (País › Región › Provincia › Ciudad › Distrito) para Cachuelo: búsqueda tolerante a tildes,
 * distancias, alcance de un trabajo y cercanía. Viene de CACHUELO-JOBS/js/geo.js.
 *
 * El catálogo (geo/lugares.json, unos 48 000 lugares) pesa: se carga con cargarGeo() solo cuando hace falta. Las
 * funciones que no lo necesitan (haversine, formatos, franjas…) se usan sin cargarlo. Los ids son rutas
 * («PE/lima/lima-metropolitana/miraflores»): un lugar está dentro de otro si su id empieza con el del otro. Laravel
 * (App\Servicios\Geo) lee el mismo archivo y llega a los mismos ids.
 *
 * Coordenadas aproximadas (capital o centroide): sirven para ordenar por cercanía sin exponer direcciones.
 * Fuentes: INEI (Perú) y countries-states-cities-database, licencia ODbL (resto de América).
 */

export type Nivel = "pais" | "region" | "provincia" | "ciudad" | "distrito";
export const NIVELES: Nivel[] = ["pais", "region", "provincia", "ciudad", "distrito"];
export type CampoLugar = "region" | "provincia" | "ciudad" | "distrito";
export const CAMPOS: CampoLugar[] = ["region", "provincia", "ciudad", "distrito"];
export type Etiquetas = Record<CampoLugar, string>;

export interface Lugar {
  id: string; nivel: Nivel; nombre: string; lat: number; lng: number;
  pais: string; nombrePais: string; etiquetas: Etiquetas; padre: string | null; hijos: string[];
  /** Distrito o provincia del Perú: la ciudad a la que pertenece o su capital. */
  ciudad?: string;
  bandera?: string; tel?: string;
  /** Nombres desde el propio lugar hasta el país. */
  cadena: string[];
  /** «Perú, Lima, Lima Metropolitana, Miraflores». */
  etiqueta: string;
  /** «Miraflores, Lima» · «Cusco, Perú». */
  corto: string;
  busqueda: string; nombreNorm: string; alias?: string[];
}

export interface DatosGeo {
  alias: Record<string, string[]>;
  paises: { id: string; nombre: string; bandera: string; lat: number; lng: number; tel: string; etiquetas: Etiquetas; lugares: string }[];
}

/** Ubicación guardada: el lugar del catálogo, el GPS redondeado (opcional) y lo escrito a mano si no estaba en el catálogo. */
export interface Ubicacion {
  placeId: string; lat?: number | null; lng?: number | null;
  manual?: boolean; pais?: string; region?: string; provincia?: string; ciudad?: string; distrito?: string;
}
export type Campos = { pais: string } & Record<CampoLugar, string>;

/** Lo que la cercanía necesita de un trabajo. */
export interface TrabajoGeo { modalidad: string; ubicacion: Ubicacion & { alcance: Nivel } }

// ---------------------------------------------------------------- sin catálogo

/** Minúsculas y sin tildes («Surco» ≈ «surco»). */
export function norm(s: unknown): string {
  return String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** ¿El lugar «id» está dentro del área «area»? */
export function dentroDe(id: string | null | undefined, area: string | null | undefined): boolean {
  return !!id && !!area && (id === area || id.startsWith(`${area}/`));
}

/** El id y los de todas las áreas que lo contienen: «PE», «PE/lima», «PE/lima/lima-metropolitana», … */
export function areasDe(id: string): string[] {
  const partes = id.split("/");
  return partes.map((_, i) => partes.slice(0, i + 1).join("/"));
}

const R_TIERRA = 6371;
const rad = (g: number) => (g * Math.PI) / 180;
type Punto = { lat: number; lng: number };

/** Distancia en km entre dos puntos (fórmula de Haversine). */
export function haversine(a: Punto | null | undefined, b: Punto | null | undefined): number | null {
  if (!a || !b) return null;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_TIERRA * Math.asin(Math.sqrt(h));
}

/** Rumbo en grados (0 = norte) de a → b, para el radar. */
export function rumbo(a: Punto, b: Punto): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Redondea una coordenada GPS a ~110 m para no guardar la ubicación exacta. */
export const redondearCoord = (n: number) => Math.round(n * 1000) / 1000;

export function formatoKm(km: number | null | undefined): string {
  if (km == null) return "";
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Tiempo urbano estimado: 22 km/h promedio más 8 minutos para salir. */
export const minutosHasta = (km: number) => Math.round((km / 22) * 60 + 8);

export function formatoMinutos(min: number | null | undefined): string {
  if (min == null) return "";
  if (min < 60) return `~${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `~${h} h${m ? ` ${m} min` : ""}`;
}

/** Franjas de cercanía, de la más cercana a la más lejana. Las calcula también el servidor (App\Servicios\Cachuelo\Cercania). */
export type Franja = "distrito" | "cerca" | "ciudad" | "provincia" | "region" | "pais" | "remoto" | "lejos";
export const FRANJAS: Record<Franja, { texto: string; icono: string }> = {
  distrito: { texto: "En tu distrito", icono: "🏠" },
  cerca: { texto: "Muy cerca de ti (≤ 5 km)", icono: "📍" },
  ciudad: { texto: "Cerca (≤ 15 km)", icono: "🛵" },
  provincia: { texto: "En tu provincia / ciudad", icono: "🏙️" },
  region: { texto: "En tu departamento", icono: "🗺️" },
  pais: { texto: "En tu país", icono: "🧭" },
  remoto: { texto: "Remotos", icono: "💻" },
  lejos: { texto: "Más lejos", icono: "✈️" },
};
const ORDEN_FRANJAS = Object.keys(FRANJAS) as Franja[];
export const ordenFranja = (f: Franja) => ORDEN_FRANJAS.indexOf(f);

// ---------------------------------------------------------------- con catálogo

/** Orden en que la gente piensa su ubicación (el país va primero). En el Perú: Región › Ciudad › Provincia › Distrito. */
const ORDEN_CAMPOS: Record<string, CampoLugar[]> = { PE: ["region", "ciudad", "provincia", "distrito"] };
const ETIQUETAS_BASE: Etiquetas = { region: "Región", provincia: "Provincia", ciudad: "Ciudad", distrito: "Distrito" };
const TIPO: Record<string, Exclude<Nivel, "pais">> = { R: "region", P: "provincia", C: "ciudad", D: "distrito" };
const MAX_SUGERENCIAS = 3000;

export type Geo = ReturnType<typeof crearGeo>;

/** Arma el catálogo en memoria (unos 48 000 lugares). En la página se usa a través de cargarGeo(). */
export function crearGeo(datos: DatosGeo) {
  const LUGARES = new Map<string, Lugar>();
  const PAISES: Lugar[] = [];

  for (const pd of datos.paises) {
    const pais: Lugar = {
      id: pd.id, nivel: "pais", nombre: pd.nombre, lat: pd.lat, lng: pd.lng, pais: pd.id, nombrePais: pd.nombre, etiquetas: pd.etiquetas,
      padre: null, hijos: [], bandera: pd.bandera, tel: pd.tel, cadena: [], etiqueta: "", corto: "", busqueda: "", nombreNorm: "",
    };
    LUGARES.set(pais.id, pais);
    PAISES.push(pais);
    let reg: Lugar | null = null, prov: Lugar | null = null;
    for (const linea of pd.lugares.split("\n")) {
      if (!linea) continue;
      const [t, tramo, nombre, la, lo, ciudad] = linea.split("|");
      const padre = t === "R" ? pais : t === "P" ? reg : t === "C" ? (prov ?? reg) : prov;
      if (!padre) continue;
      const l: Lugar = {
        id: `${padre.id}/${tramo}`, nivel: TIPO[t], nombre, lat: la === "" ? padre.lat : Number(la), lng: lo === "" ? padre.lng : Number(lo),
        pais: pd.id, nombrePais: pd.nombre, etiquetas: pd.etiquetas, padre: padre.id, hijos: [],
        cadena: [], etiqueta: "", corto: "", busqueda: "", nombreNorm: "", ...(ciudad ? { ciudad } : {}),
      };
      LUGARES.set(l.id, l);
      padre.hijos.push(l.id);
      if (t === "R") { reg = l; prov = null; }
      if (t === "P") prov = l;
    }
  }

  /** [lugar, padre, …, país]. */
  function ancestros(id: string): Lugar[] {
    const out: Lugar[] = [];
    for (let cur = LUGARES.get(id); cur; cur = cur.padre ? LUGARES.get(cur.padre) : undefined) out.push(cur);
    return out;
  }

  LUGARES.forEach((l) => {
    const cadena = ancestros(l.id);
    l.cadena = cadena.map((x) => x.nombre);
    l.etiqueta = [...cadena].reverse().map((x) => x.nombre).join(", ");
    const region = cadena.find((x) => x.nivel === "region"), pais = cadena[cadena.length - 1];
    l.corto = l.nivel === "pais" ? l.nombre : l.nivel === "region" || region?.nombre === l.nombre ? `${l.nombre}, ${pais.nombre}` : `${l.nombre}, ${region?.nombre}`;
    l.busqueda = norm(l.etiqueta);
    l.nombreNorm = norm(l.nombre);
  });
  for (const [id, nombres] of Object.entries(datos.alias)) {
    const l = LUGARES.get(id);
    if (!l) continue;
    l.alias = nombres.map(norm);
    l.busqueda += ` ${l.alias.join(" ")}`;
  }
  PAISES.sort((a, b) => (a.id === "PE" ? -1 : b.id === "PE" ? 1 : a.nombre.localeCompare(b.nombre, "es")));

  const lugar = (id: string | null | undefined) => (id ? LUGARES.get(id) ?? null : null);

  /**
   * El área de un nivel que contiene al lugar. Si ese nivel no existe en su cadena (México no tiene provincias),
   * el lugar mismo cuando ya es más general, o el siguiente nivel más general.
   */
  function ancestro(id: string | null | undefined, nivel: Nivel): Lugar | null {
    const cadena = id ? ancestros(id) : [];
    if (!cadena.length) return null;
    const exacto = cadena.find((l) => l.nivel === nivel);
    if (exacto) return exacto;
    const buscado = NIVELES.indexOf(nivel);
    if (NIVELES.indexOf(cadena[0].nivel) <= buscado) return cadena[0];
    return cadena.find((l) => NIVELES.indexOf(l.nivel) < buscado) ?? cadena[cadena.length - 1];
  }

  /** Descendientes de un nivel. */
  function descendientes(nodo: Lugar, nivel: Nivel): Lugar[] {
    const out: Lugar[] = [];
    const pila = [nodo];
    while (pila.length) {
      for (const id of pila.pop()!.hijos) {
        const h = LUGARES.get(id)!;
        if (h.nivel === nivel) out.push(h);
        if (NIVELES.indexOf(h.nivel) < NIVELES.indexOf(nivel)) pila.push(h);
      }
    }
    return out;
  }

  const etiquetaNivel = (l: Lugar | null, nivel: Nivel | undefined = l?.nivel) =>
    !l || !nivel ? "" : nivel === "pais" ? "País" : l.etiquetas[nivel] ?? nivel;
  const ordenCampos = (pais: string) => ORDEN_CAMPOS[pais] ?? ["region", "provincia", "ciudad", "distrito"];

  /** «País › Departamento / Región › Ciudad › Provincia › Distrito». */
  function rutaCampos(pais: string) {
    const et = LUGARES.get(pais)?.etiquetas ?? ETIQUETAS_BASE;
    return ["País", ...ordenCampos(pais).map((c) => et[c])].join(" › ");
  }

  /** Campos de texto de un lugar del catálogo. */
  function camposDeLugar(l: Lugar | null): Campos {
    if (!l) return { pais: "", region: "", provincia: "", ciudad: "", distrito: "" };
    const cadena = ancestros(l.id);
    const en = (n: Nivel) => cadena.find((x) => x.nivel === n);
    const prov = en("provincia"), dist = en("distrito");
    return {
      pais: l.pais, region: en("region")?.nombre ?? "", provincia: prov?.nombre ?? "",
      // Ciudad: nodo propio; en el Perú, la ciudad del distrito o la capital de la provincia.
      ciudad: en("ciudad")?.nombre || (dist ? dist.ciudad || dist.nombre : prov?.ciudad ?? ""),
      distrito: dist?.nombre ?? "",
    };
  }

  /** Campos de una ubicación guardada (lo escrito a mano, si lo hay, o lo del catálogo). */
  function camposDe(u: Ubicacion | null | undefined): Campos {
    if (!u) return camposDeLugar(null);
    const base = camposDeLugar(lugar(u.placeId));
    if (!u.manual) return base;
    return { pais: u.pais || base.pais, region: u.region || "", provincia: u.provincia || "", ciudad: u.ciudad || "", distrito: u.distrito || "" };
  }

  const mismoNombre = (a: string, b: string) => {
    const x = norm(a), y = norm(b);
    return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))));
  };
  function porNombre(lista: Lugar[], texto: string, nombreDe: (l: Lugar) => string = (l) => l.nombre) {
    if (!texto) return null;
    const n = norm(texto);
    return lista.find((l) => norm(nombreDe(l)) === n) ?? lista.find((l) => mismoNombre(nombreDe(l), texto)) ?? null;
  }

  /** Lo del catálogo que coincide con los campos escritos. */
  function coincidencias(f: Partial<Campos>) {
    const pais = lugar(f.pais);
    if (!pais) return null;
    const region = porNombre(descendientes(pais, "region"), f.region ?? "");
    const zona = region ?? pais;
    let prov = porNombre(descendientes(zona, "provincia"), f.provincia ?? "");
    let ciudad = f.ciudad ? porNombre(descendientes(prov ?? zona, "ciudad"), f.ciudad) : null;
    // Perú: la ciudad suele ser la capital de una provincia (Lima, Huacho, Arequipa…).
    if (f.ciudad && !ciudad && !prov) prov = porNombre(descendientes(zona, "provincia"), f.ciudad, (p) => p.ciudad || p.nombre);
    const dist = f.distrito ? porNombre(descendientes(prov ?? zona, "distrito"), f.distrito) : null;
    if (!prov && dist) prov = lugar(dist.padre);
    if (!ciudad && !prov && !dist && f.ciudad) ciudad = porNombre(descendientes(pais, "ciudad"), f.ciudad);
    const reg = region ?? [dist, ciudad, prov].filter((x): x is Lugar => !!x).map((x) => ancestros(x.id).find((a) => a.nivel === "region"))[0] ?? null;
    return { pais, region: reg, prov, ciudad, dist };
  }

  /** El lugar más preciso que se reconoce en los campos escritos. */
  function resolverCampos(f: Partial<Campos>): { placeId: string; precision: Nivel } | null {
    const m = coincidencias(f);
    if (!m) return null;
    const mejor = m.dist ?? m.ciudad ?? m.prov ?? m.region ?? m.pais;
    return { placeId: mejor.id, precision: mejor.nivel };
  }

  /** Sugerencias para un campo según lo ya escrito (para <datalist>). */
  function sugerencias(f: Partial<Campos>, campo: CampoLugar): string[] {
    const m = coincidencias(f);
    if (!m) return [];
    const unicos = (a: (string | undefined)[]) => [...new Set(a.filter((x): x is string => !!x))].sort((x, y) => x.localeCompare(y, "es")).slice(0, MAX_SUGERENCIAS);
    const zona = m.region ?? m.pais, area = m.prov ?? zona;
    if (campo === "region") return unicos(descendientes(m.pais, "region").map((l) => l.nombre));
    if (campo === "provincia") return unicos(descendientes(zona, "provincia").map((l) => l.nombre));
    if (campo === "ciudad") {
      return unicos([
        ...descendientes(area, "ciudad").map((l) => l.nombre),
        ...descendientes(area, "distrito").map((d) => d.ciudad || d.nombre),
        ...(m.prov ? [m.prov.ciudad] : descendientes(zona, "provincia").map((p) => p.ciudad)),
      ]);
    }
    let lista = descendientes(area, "distrito");
    if (f.ciudad) {
      const enCiudad = lista.filter((d) => mismoNombre(d.ciudad || d.nombre, f.ciudad!));
      if (enCiudad.length) lista = enCiudad;
    }
    return unicos(lista.map((d) => d.nombre));
  }

  /** «distrito», «comuna», «país»… */
  const textoPrecision = (precision: Nivel, pais: string) =>
    precision === "pais" ? "país" : (LUGARES.get(pais)?.etiquetas[precision] ?? precision).toLowerCase();

  /** Busca por texto libre en todos los niveles: «surco», «miraflores arequipa», «cusco»… */
  function buscar(q: string, { limite = 8, cerca = null }: { limite?: number; cerca?: Punto | null } = {}): Lugar[] {
    const n = norm(q);
    if (!n) return [];
    const palabras = n.split(/[\s,]+/).filter(Boolean);
    const pesoNivel: Record<Nivel, number> = { distrito: 0, ciudad: 0.5, provincia: 1, region: 2, pais: 3 };
    const res: { l: Lugar; puntos: number }[] = [];
    LUGARES.forEach((l) => {
      if (!palabras.every((p) => l.busqueda.includes(p))) return;
      let puntos = 0;
      if (l.nombreNorm === n || l.alias?.includes(n)) puntos -= 100;
      else if (l.nombreNorm.startsWith(palabras[0])) puntos -= 50;
      else if (l.nombreNorm.includes(palabras[0])) puntos -= 20;
      if (l.pais === "PE") puntos -= 5; // primero el mercado local
      puntos += pesoNivel[l.nivel];
      // Lo cercano primero («san» en Lima → San Isidro antes que San Jerónimo).
      if (cerca) puntos += Math.min((haversine(cerca, l) ?? 0) / 50, 20);
      res.push({ l, puntos });
    });
    res.sort((a, b) => a.puntos - b.puntos || a.l.etiqueta.localeCompare(b.l.etiqueta));
    return res.slice(0, limite).map((r) => r.l);
  }

  /** El lugar más cercano a unas coordenadas («Usar mi ubicación»): solo distritos, ciudades o zonas sin lugares dentro. */
  function masCercano(lat: number, lng: number): { lugar: Lugar | null; km: number } {
    let mejor: Lugar | null = null, mejorKm = Infinity;
    LUGARES.forEach((l) => {
      if (l.nivel === "pais" || l.hijos.length) return;
      const km = haversine({ lat, lng }, l)!;
      if (km < mejorKm) { mejorKm = km; mejor = l; }
    });
    return { lugar: mejor, km: mejorKm };
  }

  /** Punto de una ubicación guardada: su GPS (redondeado) o el centro de su lugar. */
  function puntoDe(u: Ubicacion | null | undefined): Punto | null {
    if (!u) return null;
    if (typeof u.lat === "number" && typeof u.lng === "number") return { lat: u.lat, lng: u.lng };
    const l = lugar(u.placeId);
    return l ? { lat: l.lat, lng: l.lng } : null;
  }

  /** «Pocitos, Montevideo». */
  function corto(u: Ubicacion | null | undefined) {
    const f = camposDe(u), p = LUGARES.get(f.pais);
    if (!p) return "Ubicación sin definir";
    const primero = f.distrito || f.ciudad || f.provincia || f.region || p.nombre;
    const segundo = [f.ciudad, f.region, p.nombre].find((x) => x && norm(x) !== norm(primero));
    return segundo ? `${primero}, ${segundo}` : primero;
  }

  /** De lo general a lo específico, sin repeticiones: «Perú, Lima, Lima, Lima Metropolitana, Miraflores» → sin duplicados seguidos. */
  function completo(u: Ubicacion | null | undefined) {
    const f = camposDe(u), p = LUGARES.get(f.pais);
    if (!p) return "Ubicación sin definir";
    const partes = [p.nombre, ...ordenCampos(f.pais).map((c) => f[c])].filter(Boolean);
    return partes.filter((x, i) => i === 0 || norm(x) !== norm(partes[i - 1])).join(", ");
  }

  /** El nombre más específico (para la cabecera). */
  function nombre(u: Ubicacion | null | undefined) {
    const f = camposDe(u);
    return f.distrito || f.ciudad || f.provincia || f.region || LUGARES.get(f.pais)?.nombre || "Elegir ubicación";
  }

  /** Alcances posibles para un lugar: uno por cada nivel de su cadena (no se puede pedir «distrito» si se eligió una provincia). */
  function alcancesPara(u: Ubicacion | string | null | undefined): { id: Nivel; area: Lugar; texto: string }[] {
    const ub = typeof u === "string" ? { placeId: u } : u;
    const l = lugar(ub?.placeId);
    if (!l || !ub) return [];
    const lista = ancestros(l.id).map((area) => ({
      id: area.nivel, area, texto: area.nivel === "pais" ? `Todo ${area.nombre}` : `${etiquetaNivel(area)} de ${area.nombre}`,
    }));
    // Distrito escrito a mano que no está en el catálogo: se ofrece igual como alcance mínimo.
    if (ub.manual && ub.distrito && l.nivel !== "distrito") lista.unshift({ id: "distrito", area: l, texto: `${l.etiquetas.distrito} de ${ub.distrito}` });
    return lista;
  }

  /** El área de un trabajo en palabras: «Todo Lima Metropolitana (provincia)». */
  function textoAlcance(t: TrabajoGeo) {
    if (t.modalidad === "remoto") return "Remoto · desde cualquier lugar";
    const u = t.ubicacion, area = ancestro(u.placeId, u.alcance || "distrito");
    if (!area) return "Ubicación aproximada";
    if (u.alcance === "distrito" && u.manual && u.distrito && area.nivel !== "distrito") return `Solo ${u.distrito} (${area.etiquetas.distrito.toLowerCase()})`;
    if (area.nivel === "distrito") return `Solo ${area.nombre} (${etiquetaNivel(area).toLowerCase()})`;
    if (area.nivel === "pais") return `Todo ${area.nombre}`;
    return `Todo ${area.nombre} (${etiquetaNivel(area).toLowerCase()})`;
  }

  /** Cercanía entre la ubicación de una persona y un trabajo. */
  function cercania(usuario: Ubicacion | null | undefined, t: TrabajoGeo): { franja: Franja; km: number | null; minutos: number | null; enArea: boolean; texto: string } {
    if (t.modalidad === "remoto") return { franja: "remoto", km: null, minutos: null, enArea: true, texto: "Remoto" };
    const lt = lugar(t.ubicacion.placeId), lu = lugar(usuario?.placeId);
    if (!lt || !lu) return { franja: "lejos", km: null, minutos: null, enArea: false, texto: "Ubicación no disponible" };
    const km = haversine(puntoDe(usuario), puntoDe(t.ubicacion) ?? lt)!;
    const enArea = dentroDe(lu.id, ancestro(lt.id, t.ubicacion.alcance || "distrito")!.id);
    // Mismo distrito: por catálogo, o por texto si ambos lo escribieron a mano (país, región, ciudad y distrito, como
    // Geo::claveDistrito() en Laravel: dos «San Juan» de regiones distintas no son el mismo).
    const fu = camposDe(usuario), ft = camposDe(t.ubicacion);
    const mismoDistrito = (lt.nivel === "distrito" && lu.id === lt.id)
      || (!!fu.distrito && fu.pais === ft.pais && (["region", "ciudad", "distrito"] as const).every((c) => norm(fu[c]) === norm(ft[c])));
    const franja: Franja = mismoDistrito ? "distrito" : km <= 5 ? "cerca" : km <= 15 ? "ciudad"
      : dentroDe(lu.id, ancestro(lt.id, "provincia")!.id) ? "provincia"
      : dentroDe(lu.id, ancestro(lt.id, "region")!.id) ? "region"
      : lu.pais === lt.pais ? "pais" : "lejos";
    return { franja, km, minutos: minutosHasta(km), enArea, texto: mismoDistrito ? "En tu distrito" : `A ${formatoKm(km)}` };
  }

  return {
    paises: PAISES, total: LUGARES.size, lugar, ancestro, hijos: (id?: string) => (id ? (lugar(id)?.hijos ?? []).map((h) => LUGARES.get(h)!) : PAISES),
    etiquetaNivel, ordenCampos, rutaCampos, camposDeLugar, camposDe, resolverCampos, sugerencias, textoPrecision,
    buscar, masCercano, puntoDe, corto, completo, nombre, alcancesPara, textoAlcance, cercania,
  };
}

let cargando: Promise<Geo> | null = null;
/** Carga el catálogo una sola vez (Vite lo deja en un archivo aparte que se descarga al pedirlo). */
export function cargarGeo(): Promise<Geo> {
  cargando ??= import("./geo/lugares.json").then((m) => crearGeo((m.default ?? m) as DatosGeo)).catch((e) => { cargando = null; throw e; });
  return cargando;
}
