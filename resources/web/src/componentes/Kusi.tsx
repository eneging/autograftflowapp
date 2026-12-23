import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { marcaDeRuta } from "../../../shared/marca";
import {
  ALTO_KUSI, ANCHO_KUSI, COLORES_KUSI, CUADRO_QUIETO, OPACIDAD_SOMBRA, ORDEN_COLORES, TICK_KUSI_MS, TICKS_PARPADEO,
  claveCuadro, cuadroKusi, pintarKusi, urlKusi, type CuadroKusi, type GestoKusi, type ZonaKusi,
} from "../../../shared/kusi";
import { usarT } from "./idioma";
import "./kusi.css";

/*
 * Kusi, la vicuña que explica los pasos en Cachuelo y en AutograFlow (el dibujo está en resources/shared/kusi.ts).
 * Aparece donde ya había ayuda: la guía «Te acompaño», «Cómo funciona», el editor, los avisos, las listas vacías y la
 * página de firma. Reglas: se puede ocultar (y entonces queda solo el texto), respeta «reducir movimiento», no tapa
 * botones ni campos, lleva la bufanda de la zona (lima en Cachuelo, azul en AutograFlow) y lo que dice es texto real.
 */

export type { GestoKusi, ZonaKusi };

// ---------------------------------------------------------------- mostrar u ocultar (se recuerda en este navegador)

const CLAVE = "autograflow_kusi";
const EVENTO = "autograflow:kusi";

export const kusiVisible = () => { try { return localStorage.getItem(CLAVE) !== "0"; } catch { return true; } };

/** html[data-kusi]: el CSS pone o quita a Kusi de los avisos, de «Cargando…» y de los mensajes de éxito. */
const marcarHtml = (visible: boolean) => document.documentElement.setAttribute("data-kusi", visible ? "visible" : "oculto");

export function cambiarKusi(visible: boolean) {
  try { localStorage.setItem(CLAVE, visible ? "1" : "0"); } catch { /* sin almacenamiento: dura esta visita */ }
  marcarHtml(visible);
  if (!visible) kusiCalla();
  window.dispatchEvent(new Event(EVENTO));
}

function suscribirVisible(avisar: () => void) {
  const deOtraPestana = () => { marcarHtml(kusiVisible()); avisar(); };
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", deOtraPestana);
  return () => { window.removeEventListener(EVENTO, avisar); window.removeEventListener("storage", deOtraPestana); };
}

/** Si Kusi se muestra, al día si se cambia en «Cómo funciona», en el menú o en otra pestaña. */
export const usarKusi = () => useSyncExternalStore(suscribirVisible, kusiVisible, () => true);

// ---------------------------------------------------------------- movimiento

const consulta = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
const suscribirMovimiento = (avisar: () => void) => {
  consulta?.addEventListener?.("change", avisar);
  return () => consulta?.removeEventListener?.("change", avisar);
};
/** «Reducir movimiento» del sistema: Kusi se queda quieta (no parpadea ni salta). */
const usarSinMovimiento = () => useSyncExternalStore(suscribirMovimiento, () => !!consulta?.matches, () => false);

/** Un solo reloj para todas las Kusis en pantalla; se detiene cuando ninguna lo usa o la pestaña no se ve. */
const enReloj = new Set<() => void>();
let tick = 0;
let reloj: ReturnType<typeof setInterval> | undefined;
function suscribirReloj(f: () => void) {
  enReloj.add(f);
  reloj ??= setInterval(() => {
    if (document.hidden) return;
    tick++;
    enReloj.forEach((g) => g());
  }, TICK_KUSI_MS);
  return () => {
    enReloj.delete(f);
    if (!enReloj.size && reloj !== undefined) { clearInterval(reloj); reloj = undefined; }
  };
}

/**
 * El cuadro de la animación. Kusi mueve su gesto al aparecer en pantalla, al cambiar de gesto y al pasarle el puntero
 * (`vuelta`); después se queda en su pose y solo parpadea. Fuera de la pantalla no gasta nada.
 */
function usarCuadro(gesto: GestoKusi, animar: boolean, el: HTMLElement | null, vuelta: number): CuadroKusi {
  const quieta = usarSinMovimiento();
  const quiere = animar && !quieta;
  const [enPantalla, setEnPantalla] = useState(false);
  useEffect(() => {
    if (!quiere || !el) return;
    if (typeof IntersectionObserver === "undefined") { setEnPantalla(true); return; }
    const io = new IntersectionObserver((vistos) => setEnPantalla(vistos.some((v) => v.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, [quiere, el]);
  const mover = quiere && enPantalla;
  const [desfase] = useState(() => Math.floor(Math.random() * TICKS_PARPADEO));
  const [cuadro, setCuadro] = useState<CuadroKusi>(CUADRO_QUIETO);
  useEffect(() => {
    if (!mover) return;
    const inicio = tick;
    const pintar = () => {
      const c = cuadroKusi(gesto, tick - inicio, true, desfase);
      setCuadro((antes) => (claveCuadro(antes) === claveCuadro(c) ? antes : c));
    };
    pintar();
    const quitar = suscribirReloj(pintar);
    // Al volver a moverse empieza desde su pose, no desde el último cuadro (que pudo ser un parpadeo).
    return () => { quitar(); setCuadro(CUADRO_QUIETO); };
  }, [mover, gesto, vuelta, desfase]);
  return mover ? cuadro : CUADRO_QUIETO;
}

/** La zona de la página: la bufanda va lima en Cachuelo y azul en las herramientas de AutograFlow. */
export const usarZonaKusi = (): ZonaKusi => marcaDeRuta(useLocation().pathname);

// ---------------------------------------------------------------- Kusi

export interface PropsKusi {
  gesto?: GestoKusi;
  /** Por defecto, la de la página. */
  zona?: ZonaKusi;
  /** Ancho en px. En múltiplos de 30 cada cuadro mide lo mismo y el dibujo se ve más nítido. */
  tam?: number;
  animar?: boolean;
  /** Con título, Kusi se anuncia como imagen; sin él es decorativa (lo que dice ya está en el texto de al lado). */
  titulo?: string;
  className?: string;
}

/** El dibujo, aunque Kusi esté oculta (lo usa el botón para volver a mostrarla). */
function DibujoKusi({ gesto = "hola", zona, tam = 60, animar = true, titulo, className }: PropsKusi) {
  const zonaPagina = usarZonaKusi();
  const z = zona ?? zonaPagina;
  const [el, setEl] = useState<HTMLSpanElement | null>(null);
  const [vuelta, setVuelta] = useState(0);
  // El cuadro solo cambia de objeto cuando cambia algo del dibujo (usarCuadro compara su clave).
  const cuadro = usarCuadro(gesto, animar, el, vuelta);
  const d = useMemo(() => pintarKusi(gesto, z, cuadro), [gesto, z, cuadro]);
  return (
    <span ref={setEl} className={`kusi${className ? ` ${className}` : ""}`} style={{ width: tam, height: Math.round((tam * ALTO_KUSI) / ANCHO_KUSI) }}
      onPointerEnter={animar ? () => setVuelta((v) => v + 1) : undefined}>
      <svg viewBox={`0 0 ${ANCHO_KUSI} ${ALTO_KUSI}`} width="100%" height="100%" shapeRendering="crispEdges" focusable="false"
        {...(titulo ? { role: "img", "aria-label": titulo } : { "aria-hidden": true })}>
        {ORDEN_COLORES.map((c) => d[c] && (
          <path key={c} d={d[c]} fill={COLORES_KUSI[c]} fillOpacity={c === "H" ? OPACIDAD_SOMBRA : undefined} />
        ))}
      </svg>
    </span>
  );
}

/** Kusi sola. Si la persona la ocultó, no se dibuja nada. */
export function Kusi(props: PropsKusi) {
  return usarKusi() ? <DibujoKusi {...props} /> : null;
}

/** Kusi con su globo de diálogo. Oculta, queda solo el texto en un recuadro sencillo: la ayuda no se pierde. */
export function KusiGlobo({ children, className, tam = 60, gesto = "explica", ...kusi }: PropsKusi & { children: ReactNode }) {
  const visible = usarKusi();
  const clases = ["kusiGlobo", !visible && "kusiGloboSolo", className].filter(Boolean).join(" ");
  // La cola del globo apunta a la cara de Kusi, que está a unos 4/10 de su alto.
  return (
    <div className={clases} style={{ "--kusiCara": `${Math.round(tam * 0.4)}px` } as CSSProperties}>
      {visible && <DibujoKusi gesto={gesto} tam={tam} {...kusi} />}
      <div className="kusiGloboTexto">{children}</div>
    </div>
  );
}

/** Una línea de ayuda con Kusi chiquita al lado (en formularios). Oculta, queda la línea sola. */
export function KusiNota({ children, gesto = "explica", className, id }: { children: ReactNode; gesto?: GestoKusi; className?: string; id?: string }) {
  const visible = usarKusi();
  return (
    <span id={id} className={`kusiNota${visible ? "" : " kusiNotaSola"}${className ? ` ${className}` : ""}`}>
      {visible && <DibujoKusi gesto={gesto} tam={30} />}
      <span className="kusiNotaTexto">{children}</span>
    </span>
  );
}

/** Para el menú: muestra u oculta a Kusi en toda la app. */
export function BotonKusi() {
  const visible = usarKusi();
  const texto = visible ? "Ocultar a Kusi" : "Mostrar a Kusi";
  return (
    <button type="button" className="navItem botonKusi" onClick={() => cambiarKusi(!visible)}>
      <DibujoKusi gesto={visible ? "hola" : "duerme"} tam={30} animar={false} className="botonKusiDibujo" />
      <span>{texto}</span>
    </button>
  );
}

// ---------------------------------------------------------------- Kusi en la esquina

interface Mensaje { id: number; titulo?: string; texto: string; gesto: GestoKusi }
interface EstadoEsquina { mensaje: Mensaje | null; reposo: number }
let esquina: EstadoEsquina = { mensaje: null, reposo: 0 };
let siguiente = 1;
let temporizador: ReturnType<typeof setTimeout> | undefined;
const enEsquina = new Set<() => void>();
const cambiarEsquina = (cambio: Partial<EstadoEsquina>) => {
  esquina = { ...esquina, ...cambio };
  enEsquina.forEach((f) => f());
};

/**
 * Kusi dice algo desde la esquina por unos segundos (más si el texto es largo), sin tapar lo que se está haciendo. Lo
 * anuncia el lector de pantalla. Si Kusi está oculta no dice nada: el parpadeo de lo que toca ya lo muestra.
 */
export function kusiDice(texto: string, { titulo, gesto = "explica", ms }: { titulo?: string; gesto?: GestoKusi; ms?: number } = {}) {
  if (!kusiVisible()) return;
  clearTimeout(temporizador);
  const largo = (titulo?.length ?? 0) + texto.length;
  temporizador = setTimeout(kusiCalla, ms ?? Math.min(9000, 3500 + largo * 55));
  cambiarEsquina({ mensaje: { id: siguiente++, titulo, texto, gesto } });
}

export function kusiCalla() {
  clearTimeout(temporizador);
  if (esquina.mensaje) cambiarEsquina({ mensaje: null });
}

/** Mientras `activo`, Kusi descansa chiquita en la esquina (el modo pasivo del editor) y despierta para hablar. */
export function usarKusiEnEsquina(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    cambiarEsquina({ reposo: esquina.reposo + 1 });
    return () => cambiarEsquina({ reposo: esquina.reposo - 1 });
  }, [activo]);
}

const usarEsquina = () => useSyncExternalStore((f) => { enEsquina.add(f); return () => enEsquina.delete(f); }, () => esquina, () => esquina);

/** Va una vez en el marco de la app. */
export function KusiEsquina() {
  const visible = usarKusi();
  const { mensaje, reposo } = usarEsquina();
  const { pathname } = useLocation();
  const t = usarT();
  useEffect(() => kusiCalla, [pathname]); // al cambiar de página se calla
  const habla = visible && mensaje;
  return (
    <div className={`kusiEsquina${habla ? " kusiEsquinaHabla" : ""}`}>
      <div className="kusiEsquinaBurbuja">
        {/* Siempre está, aunque vacía: así el lector de pantalla anuncia lo que Kusi dice (sin leer el botón). */}
        <div className="kusiGloboTexto kusiEsquinaGlobo" role="status">
          {habla ? <>{mensaje.titulo && <strong>{mensaje.titulo} </strong>}{mensaje.texto}</> : null}
        </div>
        {habla && <button type="button" className="kusiEsquinaCerrar" onClick={kusiCalla} aria-label={t("Cerrar lo que dice Kusi")}>×</button>}
      </div>
      {visible && (habla || reposo > 0) && (
        <DibujoKusi key={habla ? `m${mensaje.id}` : "reposo"} gesto={habla ? mensaje.gesto : "duerme"} tam={habla ? 60 : 30} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Kusi como imagen en el CSS

/*
 * Los avisos de error (.afAlerta), los de éxito (.okNotice) y «Cargando…» (#loading) llevan a Kusi desde kusi.css, sin
 * tocar cada pantalla. Las imágenes se calculan aquí una vez y van como variables en <html> (style.setProperty, que
 * no depende de estilos en línea del documento).
 */
function prepararImagenes() {
  const html = document.documentElement;
  const poner = (nombre: string, gesto: GestoKusi, zona: ZonaKusi, cuadro: Partial<CuadroKusi> = {}) =>
    html.style.setProperty(nombre, `url("${urlKusi(gesto, zona, { ...CUADRO_QUIETO, ...cuadro })}")`);
  for (const [z, sufijo] of [["cachuelo", "C"], ["autograflow", "A"]] as const) {
    poner(`--kusiPucha${sufijo}`, "pucha", z);
    poner(`--kusiCelebra${sufijo}`, "celebra", z);
    poner(`--kusiCelebraB${sufijo}`, "celebra", z, { confetiAlt: true, salto: true });
    for (const n of [1, 2, 3]) poner(`--kusiPiensa${n}${sufijo}`, "piensa", z, { pensamientos: n });
  }
  marcarHtml(kusiVisible());
}
if (typeof document !== "undefined") prepararImagenes();
