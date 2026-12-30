import { useEffect, useSyncExternalStore } from "react";
import { fiestaDeLaSemana, loQueLlevo, porQueLoLlevo, type FiestaActiva } from "../../../shared/fiestas";
import { TICK_KUSI_MS, type GestoKusi, type ZonaKusi } from "../../../shared/kusi";
import { traducir } from "./idioma";

/*
 * Lo que Kusi sabe y dice, aparte de cómo se dibuja (Kusi.tsx): si está a la vista, qué fiesta toca esta semana,
 * qué está diciendo y desde dónde. Todo vive fuera de React para que cualquier parte de la app pueda hacerla
 * hablar con kusiDice().
 *
 * Kusi es una sola: si hay una de pie en la página y se ve (KusiCompania), habla ella; si no, llega caminando a la esquina.
 */

/** Un dato compartido con sus oyentes. */
function almacen<T>(inicial: T) {
  let valor = inicial;
  const oyentes = new Set<() => void>();
  return {
    leer: () => valor,
    poner(nuevo: T) {
      if (Object.is(nuevo, valor)) return;
      valor = nuevo;
      oyentes.forEach((f) => f());
    },
    suscribir(f: () => void) { oyentes.add(f); return () => { oyentes.delete(f); }; },
  };
}
type Almacen<T> = ReturnType<typeof almacen<T>>;
const usarAlmacen = <T,>(a: Almacen<T>) => useSyncExternalStore(a.suscribir, a.leer, a.leer);

const guardado = (clave: string) => { try { return localStorage.getItem(clave); } catch { return null; } };
const guardar = (clave: string, valor: string) => { try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento: dura esta visita */ } };
const enNavegador = typeof window !== "undefined";

// ---------------------------------------------------------------- mostrar u ocultar (se recuerda en este navegador)

const CLAVE = "autograflow_kusi";
const visible = almacen(guardado(CLAVE) !== "0");

export const kusiVisible = visible.leer;
/** Si Kusi se muestra, al día si se cambia en «Cómo funciona», en el menú o en otra pestaña. */
export const usarKusi = () => usarAlmacen(visible);
/** html[data-kusi]: el CSS pone o quita a Kusi de los avisos, de «Cargando…» y de los mensajes de éxito. */
const marcarHtml = () => document.documentElement.setAttribute("data-kusi", visible.leer() ? "visible" : "oculto");

export function cambiarKusi(mostrar: boolean) {
  guardar(CLAVE, mostrar ? "1" : "0");
  visible.poner(mostrar);
}

if (enNavegador) {
  visible.suscribir(() => { marcarHtml(); if (!visible.leer()) kusiCalla(); });
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === CLAVE) visible.poner(guardado(CLAVE) !== "0");
  });
  marcarHtml();
}

// ---------------------------------------------------------------- movimiento: un solo reloj

const consulta = enNavegador && typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
export const sinMovimiento = () => !!consulta?.matches;
/** «Reducir movimiento» del sistema: Kusi se queda quieta (no parpadea, no salta, no camina) y su texto sale completo. */
export const usarSinMovimiento = () => useSyncExternalStore(
  (avisar) => { consulta?.addEventListener?.("change", avisar); return () => consulta?.removeEventListener?.("change", avisar); },
  sinMovimiento, () => false);

/** Un solo reloj para todas las Kusis en pantalla; se detiene cuando ninguna lo usa y no corre si la pestaña no se ve. */
const enReloj = new Set<() => void>();
let ticks = 0;
let reloj: ReturnType<typeof setInterval> | undefined;
export const tickKusi = () => ticks;
export function suscribirReloj(f: () => void) {
  enReloj.add(f);
  reloj ??= setInterval(() => {
    if (document.hidden) return;
    ticks++;
    enReloj.forEach((g) => g());
  }, TICK_KUSI_MS);
  return () => {
    enReloj.delete(f);
    if (!enReloj.size && reloj !== undefined) { clearInterval(reloj); reloj = undefined; }
  };
}

// ---------------------------------------------------------------- la persona: dónde tiene el puntero y si sigue ahí

const MIRA_MS = 4_000;
/** Sin tocar nada por este rato, la Kusi de la página se queda dormida. */
const DUERME_MS = 60_000;
const puntero = { x: 0, y: 0, en: -Infinity };
let ultimaActividad = 0;
const dormida = almacen(false);
export const usarDormida = () => usarAlmacen(dormida);

/** Hacia dónde mira Kusi: al puntero, si se movió hace poco (-1, 0 o 1 en cada eje). Null si no hay nada que mirar. */
export function miradaHacia(caja: DOMRect): { miraX: number; miraY: number } | null {
  if (performance.now() - puntero.en > MIRA_MS) return null;
  const lado = (d: number, margen: number) => (d < -margen ? -1 : d > margen ? 1 : 0);
  return {
    miraX: lado(puntero.x - (caja.left + caja.width * 0.48), caja.width * 0.45),
    miraY: lado(puntero.y - (caja.top + caja.height * 0.38), caja.height * 0.45),
  };
}

if (enNavegador) {
  const activa = () => { ultimaActividad = performance.now(); dormida.poner(false); };
  const apunta = (e: PointerEvent) => { puntero.x = e.clientX; puntero.y = e.clientY; puntero.en = performance.now(); activa(); };
  const opciones = { passive: true, capture: true } as const;
  window.addEventListener("pointermove", apunta, opciones);
  window.addEventListener("pointerdown", apunta, opciones);
  for (const evento of ["keydown", "scroll", "wheel"]) window.addEventListener(evento, activa, opciones);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) activa(); });
}
/** Se queda dormida cuando pasa el rato (lo revisa el reloj de la Kusi que está de pie). */
export const revisarSueno = () => { if (!mensaje.leer() && performance.now() - ultimaActividad > DUERME_MS) dormida.poner(true); };

// ---------------------------------------------------------------- la fiesta de la semana

const fiesta = almacen<FiestaActiva | null>(fiestaDeLaSemana(new Date()));
/** La fiesta que toca esta semana (el distintivo que lleva Kusi), o null. */
export const fiestaDeKusi = fiesta.leer;
export const usarFiesta = () => usarAlmacen(fiesta);
export const alCambiarFiesta = fiesta.suscribir;
export function revisarFiesta() {
  const nueva = fiestaDeLaSemana(new Date()), antes = fiesta.leer();
  if (nueva?.clave !== antes?.clave || nueva?.cuando !== antes?.cuando) fiesta.poner(nueva);
}
if (enNavegador) {
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarFiesta(); });
  // Si la app queda abierta, a medianoche cambia de día (¡feliz año!). setTimeout no admite más de 24 días: aquí sobran.
  const hastaManana = () => {
    const ahora = new Date(), manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1, 0, 0, 1);
    setTimeout(() => { revisarFiesta(); hastaManana(); }, manana.getTime() - ahora.getTime());
  };
  hastaManana();
}

// ---------------------------------------------------------------- lo que dice

/** Algo que se puede hacer con lo que Kusi cuenta: ir a una página o abrir algo. */
export interface AccionKusi { texto: string; a?: string; hacer?: () => void }
/** Una Kusi de pie en la página; habla ella si se ve. */
export interface PresenciaKusi { seVe: () => boolean }
export interface MensajeKusi {
  id: number;
  titulo?: string;
  texto: string;
  gesto: GestoKusi;
  accion?: AccionKusi;
  idioma: "es" | "en";
  /** Quien lo dice: la Kusi de la página o, si es null, la de la esquina. */
  quien: PresenciaKusi | null;
}
export interface OpcionesDecir { titulo?: string; gesto?: GestoKusi; ms?: number; accion?: AccionKusi }

const mensaje = almacen<MensajeKusi | null>(null);
export const usarMensaje = () => usarAlmacen(mensaje);
const presentes = new Set<PresenciaKusi>();
export const presentarse = (p: PresenciaKusi) => { presentes.add(p); return () => { presentes.delete(p); }; };

let siguiente = 1;
let temporizador: ReturnType<typeof setTimeout> | undefined;
let retenida = false;
const callarEn = (ms: number) => { clearTimeout(temporizador); if (!retenida) temporizador = setTimeout(kusiCalla, ms); };
/** El firmante puede tener la página en inglés: Firmar.tsx pone el idioma en <html lang>. */
const idiomaPagina = () => (document.documentElement.lang === "en" ? "en" : "es");
/** Lo que tarda en llegar caminando a la esquina. */
export const LLEGA_MS = 900;

/**
 * Kusi dice algo en su globo por unos segundos (más si el texto es largo), sin sonido y sin tapar lo que se está haciendo.
 * Lo anuncia el lector de pantalla. Sale en cualquier página, así que no lleva nombres, teléfonos ni títulos de documentos:
 * puede haber alguien mirando al lado. Si Kusi está oculta no dice nada: lo que cuenta tiene que verse también en la página.
 */
export function kusiDice(texto: string, { titulo, gesto = "explica", ms, accion }: OpcionesDecir = {}) {
  if (!visible.leer()) return;
  const idioma = idiomaPagina(), t = (s: string) => traducir(idioma, s);
  const m: MensajeKusi = {
    id: siguiente++, titulo: titulo && t(titulo), texto: t(texto), gesto, idioma, accion: accion && { ...accion, texto: t(accion.texto) },
    quien: [...presentes].find((p) => p.seVe()) ?? null,
  };
  const largo = (m.titulo?.length ?? 0) + m.texto.length;
  retenida = false;
  const duracion = ms ?? Math.min(accion ? 12_000 : 9_000, 3_500 + largo * 55 + (accion ? 3_000 : 0));
  mensaje.poner(m);
  callarEn(duracion + (m.quien || sinMovimiento() ? 0 : LLEGA_MS));
}

export function kusiCalla() {
  clearTimeout(temporizador);
  retenida = false;
  mensaje.poner(null);
}

/** Con el puntero o el foco en lo que dice, espera: no se va mientras la persona lo lee. */
export function retenerKusi(si: boolean) {
  if (!mensaje.leer() || si === retenida) return;
  retenida = si;
  clearTimeout(temporizador);
  if (!si) callarEn(2_500);
}

/** Mientras `activo`, Kusi descansa chiquita en la esquina (el modo pasivo del editor) y despierta para hablar. */
const reposo = almacen(0);
export const usarReposo = () => usarAlmacen(reposo) > 0;
export function usarKusiEnEsquina(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    reposo.poner(reposo.leer() + 1);
    return () => reposo.poner(reposo.leer() - 1);
  }, [activo]);
}

// ---------------------------------------------------------------- cuándo habla por su cuenta

const CLAVE_FIESTA = "autograflow_kusi_fiesta";
const CLAVE_CONOCIDA = "autograflow_kusi_conocida";
let saludada = guardado(CLAVE_FIESTA);
let conocida = guardado(CLAVE_CONOCIDA) === "1";
const ocupada = () => !!mensaje.leer() || document.hidden || !!document.querySelector('[aria-modal="true"]');

/**
 * Al llegar a una portada o al inicio: el saludo de la fiesta (uno antes y otro el mismo día) o, la primera vez, quién es.
 * Una sola cosa por visita, y nunca encima de una ventana abierta. Devuelve si dijo algo.
 */
export function saludarAlLlegar(): boolean {
  if (!visible.leer() || ocupada()) return false;
  const f = fiesta.leer();
  if (f?.saludo && saludada !== f.clave) {
    saludada = f.clave;
    guardar(CLAVE_FIESTA, f.clave);
    kusiDice(f.saludo, { gesto: f.cuando === "hoy" && !f.fiesta.sobria ? "baila" : "hola" });
    return true;
  }
  if (conocida) return false;
  conocida = true;
  guardar(CLAVE_CONOCIDA, "1");
  kusiDice("Soy Kusi, una vicuña. Tócame cuando quieras y te cuento algo.", { titulo: "¡Hola!", gesto: "hola" });
  return true;
}

/** Lo que cuenta al tocarla, según dónde está. Son cosas que la app hace de verdad: al cambiar una función, cámbialas aquí. */
const DATOS: Readonly<Record<ZonaKusi, readonly string[]>> = {
  cachuelo: [
    "Antes de elegir a alguien, mira sus reseñas y las fotos de sus trabajos. ¡Sin apuro!",
    "Publicar lo que necesitas es gratis y te toma dos minutos.",
    "Los teléfonos se ven recién al cerrar el acuerdo. Mientras, conversen por aquí.",
    "¿Ofreces siempre lo mismo? Publícalo en «Mis servicios» con su precio y que te busquen.",
    "¿Vendes algo o haces trabajos lindos? Súbelos con fotos a tu catálogo: salen en tu perfil.",
    "Cuando terminen la chamba, califíquense. Así la gente buena se hace conocida.",
  ],
  autograflow: [
    "¿A tu PDF le sobran páginas? En «Organizar PDF» las quitas, las ordenas o las unes. Es gratis.",
    "¿Solo tienes el papel? Con el escáner de Flow Tools lo pasas a PDF, al toque.",
    "En «Docs Plantillas frecuentes» hay declaraciones juradas, cartas poder y más, listas para llenar.",
    "¿La firma va en todas las hojas? Colócala una vez, cópiala y dale «Pegar en todas las páginas».",
    "Con «Verificar un PDF» compruebas si un documento firmado sigue igual que cuando se firmó.",
  ],
};
const DE_MI = [
  "Soy vicuña, no llama. Nos confunden siempre, pero ya ni me molesto.",
  "La lana de vicuña es de las más finas del mundo. Por eso nunca me saco la bufanda.",
];
let respondioFiesta = "";
const turno = { cachuelo: 0, autograflow: 0, demi: 0 };

/** La tocaron: primero, por qué lleva su distintivo; después, un dato de la zona y, cada tres, algo de ella. */
export function kusiConversa(zona: ZonaKusi) {
  const f = fiesta.leer();
  if (f && respondioFiesta !== f.clave) {
    respondioFiesta = f.clave;
    // Si ya saludó con ese mismo texto, cuenta qué lleva puesto en vez de repetirse.
    const yaLoDijo = f.saludo && saludada === f.clave;
    kusiDice(yaLoDijo ? `Ando con ${loQueLlevo(f.fiesta)} por ${f.fiesta.nombre}.${f.fiesta.sobria ? "" : " ¿Qué tal me ves?"}` : porQueLoLlevo(f), { gesto: f.fiesta.sobria ? "hola" : "baila" });
    return;
  }
  const n = turno[zona]++;
  if (n % 3 === 2) { kusiDice(DE_MI[turno.demi++ % DE_MI.length], { gesto: "hola" }); return; }
  const datos = DATOS[zona];
  kusiDice(datos[(n - Math.floor(n / 3)) % datos.length], { gesto: "explica" });
}

/** Se fue o volvió el internet. Espera un poco: al cambiar de red, el aparato avisa de cortes que duran un instante. */
export function vigilarInternet() {
  let espera: ReturnType<typeof setTimeout> | undefined, avisado = false;
  const seFue = () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      avisado = true;
      kusiDice("Se fue el internet. No cierres la página: cuando vuelva, seguimos.", { titulo: "¡Pucha!", gesto: "pucha", ms: 12_000 });
    }, 2_500);
  };
  const volvio = () => {
    clearTimeout(espera);
    if (avisado) kusiDice("Ya podemos seguir donde nos quedamos.", { titulo: "¡Volvió el internet!", gesto: "celebra" });
    avisado = false;
  };
  window.addEventListener("offline", seFue);
  window.addEventListener("online", volvio);
  return () => { clearTimeout(espera); window.removeEventListener("offline", seFue); window.removeEventListener("online", volvio); };
}
