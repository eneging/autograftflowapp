import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { marcaDeRuta } from "../../../shared/marca";
import {
  ALTO_KUSI, ANCHO_KUSI, COLORES_KUSI, CUADRO_QUIETO, OPACIDAD_SOMBRA, ORDEN_COLORES, TICK_KUSI_MS, TICKS_ACTIVA, TICKS_PARPADEO,
  claveCuadro, cuadroKusi, pintarKusi, urlKusi, type CuadroKusi, type GestoKusi, type ZonaKusi,
} from "../../../shared/kusi";
import { ADORNOS } from "../../../shared/kusiAdornos";
import { traducir } from "./idioma";
import {
  LLEGA_MS, alCambiarFiesta, cambiarKusi, fiestaDeKusi, kusiCalla, kusiConversa, miradaHacia, presentarse, retenerKusi, revisarFiesta,
  revisarSueno, saludarAlLlegar, suscribirReloj, tickKusi, usarDormida, usarFiesta, usarKusi, usarMensaje, usarReposo, usarSinMovimiento,
  vigilarInternet, type MensajeKusi, type PresenciaKusi,
} from "./kusiEstado";
import "./kusi.css";

/*
 * Kusi, la vicuña que acompaña en Cachuelo y en AutograFlow (el dibujo está en resources/shared/kusi.ts; lo que sabe y
 * dice, en kusiEstado.ts). Está de pie en las portadas y en el inicio, y aparece donde hay ayuda: la guía «Te acompaño»,
 * «Cómo funciona», el editor, los avisos, las listas vacías y la página de firma. Reglas: se puede ocultar (y entonces
 * queda solo el texto), respeta «reducir movimiento», no tapa botones ni campos, lleva la bufanda de la zona (lima en
 * Cachuelo, azul en AutograFlow) y el distintivo de la fiesta de la semana, y lo que dice es texto real.
 */

export type { GestoKusi, ZonaKusi };
export { cambiarKusi, kusiCalla, kusiDice, usarFiesta, usarKusi, usarKusiEnEsquina } from "./kusiEstado";

// ---------------------------------------------------------------- movimiento

/** Cómo se mueve, además de su gesto. */
interface VidaKusi {
  /** En reposo respira, mira a los lados, sacude una oreja, mastica… */
  viva: boolean;
  /** Sigue el puntero con los ojos. */
  mirar: boolean;
  /** Mueve la boca (mientras va saliendo su texto). Sin definir: solo al empezar su gesto. */
  habla?: boolean;
}

/**
 * El cuadro de la animación. Kusi mueve su gesto al aparecer en pantalla, al cambiar de gesto y al pasarle el puntero
 * (`vuelta`); después se queda en su pose y, según su tamaño, solo parpadea o sigue viva. Fuera de la pantalla no gasta nada.
 */
function usarCuadro(gesto: GestoKusi, animar: boolean, el: HTMLElement | null, vuelta: number, { viva, mirar, habla }: VidaKusi): CuadroKusi {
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
  // Hablar y mirar cambian a cada rato: se leen al pintar, sin empezar de nuevo el gesto.
  const ahora = useRef({ mirar, habla });
  ahora.current = { mirar, habla };
  useEffect(() => {
    if (!mover) return;
    const inicio = tickKusi();
    const pintar = () => {
      const c = cuadroKusi(gesto, tickKusi() - inicio, true, desfase, viva);
      const { mirar, habla } = ahora.current;
      const mira = mirar && el ? miradaHacia(el.getBoundingClientRect()) : null;
      if (mira) Object.assign(c, mira);
      if (habla !== undefined) c.hablando = habla && tickKusi() % 2 === 1;
      setCuadro((antes) => (claveCuadro(antes) === claveCuadro(c) ? antes : c));
    };
    pintar();
    const quitar = suscribirReloj(pintar);
    // Al volver a moverse empieza desde su pose, no desde el último cuadro (que pudo ser un parpadeo).
    return () => { quitar(); setCuadro(CUADRO_QUIETO); };
  }, [mover, gesto, vuelta, desfase, viva, el]);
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

/** El dibujo, aunque Kusi esté oculta (lo usa el botón para volver a mostrarla). Las chiquitas de los formularios no se distraen. */
function DibujoKusi({ gesto = "hola", zona, tam = 60, animar = true, viva = tam >= 60, mirar = false, habla, titulo, className }: PropsKusi & Partial<VidaKusi>) {
  const zonaPagina = usarZonaKusi();
  const z = zona ?? zonaPagina;
  const fiesta = usarFiesta();
  const adorno = fiesta ? ADORNOS[fiesta.fiesta.id] : null;
  const [el, setEl] = useState<HTMLSpanElement | null>(null);
  const [vuelta, setVuelta] = useState(0);
  // El cuadro solo cambia de objeto cuando cambia algo del dibujo (usarCuadro compara su clave).
  const cuadro = usarCuadro(gesto, animar, el, vuelta, { viva, mirar, habla });
  const d = useMemo(() => pintarKusi(gesto, z, cuadro, adorno), [gesto, z, cuadro, adorno]);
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

// ---------------------------------------------------------------- Kusi hablando

/** Lo que tarda cada letra en salir. */
const LETRA_MS = 28;

/** El texto sale letra por letra mientras mueve la boca; completo de una vez con «reducir movimiento» o al tocarlo. */
function usarEscritura(m: MensajeKusi | null) {
  const quieta = usarSinMovimiento();
  const total = m ? (m.titulo ? m.titulo.length + 1 : 0) + m.texto.length : 0;
  const [van, setVan] = useState({ id: 0, letras: 0 });
  const id = m?.id ?? 0;
  useEffect(() => {
    if (!id || quieta) return;
    const inicio = performance.now();
    const reloj = setInterval(() => {
      const letras = Math.floor((performance.now() - inicio) / LETRA_MS);
      setVan((v) => (v.id === id && v.letras >= total ? v : { id, letras }));
      if (letras >= total) clearInterval(reloj);
    }, LETRA_MS);
    return () => clearInterval(reloj);
  }, [id, quieta, total]);
  const letras = quieta ? total : van.id === id ? Math.min(van.letras, total) : 0;
  return { letras, escribe: letras < total, completar: () => setVan({ id, letras: total }) };
}

/** Un texto a medio decir: lo que falta ya ocupa su lugar, así el globo no cambia de tamaño mientras habla. */
const Dicho = ({ texto, letras }: { texto: string; letras: number }) => (
  <>{texto.slice(0, Math.max(0, letras))}{letras < texto.length && <span className="kusiPorDecir">{texto.slice(Math.max(0, letras))}</span>}</>
);

type Lado = "der" | "izq" | "arriba" | "abajo";
interface Lugar { lado: Lado; x: number; y: number; cola: number }

/**
 * El globo de lo que Kusi está diciendo. El lector de pantalla lo recibe completo por la región de KusiEsquina, así que
 * aquí el texto que se va escribiendo no se anuncia; el enlace y la «×», sí. Al pasar el puntero o entrar con el teclado, espera.
 */
function GloboHabla({ m, letras, completar, lado, estilo, refGlobo }: {
  m: MensajeKusi; letras: number; completar: () => void; lado: Lado; estilo?: CSSProperties; refGlobo?: React.Ref<HTMLDivElement>;
}) {
  const previas = m.titulo ? m.titulo.length + 1 : 0;
  const { accion } = m;
  return (
    <div ref={refGlobo} className={`kusiGloboTexto kusiHabla ${lado}`} style={estilo} onClick={completar}
      onPointerEnter={() => retenerKusi(true)} onPointerLeave={() => retenerKusi(false)} onFocus={() => retenerKusi(true)} onBlur={() => retenerKusi(false)}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); kusiCalla(); } }}>
      <p aria-hidden="true">{m.titulo && <strong><Dicho texto={m.titulo} letras={letras} /> </strong>}<Dicho texto={m.texto} letras={letras - previas} /></p>
      {accion && (accion.a
        ? <Link className="kusiHablaAccion" to={accion.a} onClick={kusiCalla}>{accion.texto} →</Link>
        : <button type="button" className="kusiHablaAccion" onClick={(e) => { e.stopPropagation(); kusiCalla(); accion.hacer?.(); }}>{accion.texto} →</button>)}
      <button type="button" className="kusiHablaCerrar" aria-label={traducir(m.idioma, "Cerrar lo que dice Kusi")} onClick={(e) => { e.stopPropagation(); kusiCalla(); }}>×</button>
    </div>
  );
}

/**
 * Cuánto estorba un globo en un punto de la página: algo sobre un texto y muchísimo sobre un botón o un campo (más que un
 * globo entero de texto). Lo que lleva data-cede-a-kusi se desvanece mientras ella habla, así que ahí no estorba.
 */
function estorba(x: number, y: number) {
  const el = document.elementFromPoint(x, y);
  if (!el || el.closest(".kusiCompania, [data-cede-a-kusi]")) return 0;
  if (el.closest("a, button, input, select, textarea, label, summary, [role=button]")) return 60;
  return [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) ? 2 : 0;
}

/** Bajo la barra de arriba, que queda fija. */
const BARRA = 62;

/** Dónde poner el globo junto a Kusi: prueba a los dos lados, arriba y abajo, y se queda donde menos tapa. */
function mejorLugar(k: DOMRect, ancho: number, alto: number): Lugar {
  const W = document.documentElement.clientWidth, H = window.innerHeight, orilla = 8, hueco = 16;
  const entre = (n: number, a: number, b: number) => Math.max(a, Math.min(n, Math.max(a, b)));
  const cara = k.top + k.height * 0.38, medio = k.left + k.width * 0.48;
  const y = entre(cara - 26, BARRA, H - alto - orilla), x = entre(medio - ancho / 2, orilla, W - ancho - orilla);
  const lugares: [Lado, number, number][] = [
    ["der", k.right + hueco, y], ["izq", k.left - hueco - ancho, y], ["arriba", x, k.top - hueco - alto], ["abajo", x, k.bottom + hueco],
  ];
  const costo = ([, x, y]: [Lado, number, number]) => {
    if (x < orilla || y < BARRA - 4 || x + ancho > W - orilla || y + alto > H - orilla) return 1_000 + Math.max(0, orilla - x, x + ancho - W, BARRA - y, y + alto - H);
    let suma = 0;
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 3; j++) suma += estorba(x + 3 + ((ancho - 6) * i) / 5, y + 3 + ((alto - 6) * j) / 3);
    return suma;
  };
  const [lado, gx, gy] = lugares.map((l) => [costo(l), l] as const).sort((a, b) => a[0] - b[0])[0][1];
  const deLado = lado === "der" || lado === "izq";
  return { lado, x: gx - k.left, y: gy - k.top, cola: deLado ? entre(cara - gy - 6, 6, alto - 24) : entre(medio - gx - 6, 6, ancho - 24) };
}

// ---------------------------------------------------------------- Kusi de pie en la página

/** Se ve entera (bajo la barra de arriba) y sin una ventana encima. */
function seVe(el: HTMLElement | null) {
  if (!el || document.querySelector('[aria-modal="true"]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.top >= 44 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= document.documentElement.clientWidth + 1;
}

/**
 * Kusi de pie junto al contenido (las portadas, el inicio y «Mis documentos»). Saluda al llegar, respira, mira el
 * puntero, se duerme si no pasa nada y, al tocarla, brinca y cuenta algo. Mientras se ve, lo de kusiDice() lo dice ella.
 */
export function KusiCompania(props: { tam?: number; className?: string }) {
  return usarKusi() ? <KusiDePie {...props} /> : null;
}

function KusiDePie({ tam = 90, className }: { tam?: number; className?: string }) {
  const zona = usarZonaKusi(), quieta = usarSinMovimiento(), fiesta = usarFiesta(), dormida = usarDormida(), mensaje = usarMensaje();
  const caja = useRef<HTMLDivElement>(null), globo = useRef<HTMLDivElement>(null);
  const [yo] = useState<PresenciaKusi>(() => ({ seVe: () => seVe(caja.current) }));
  useEffect(() => presentarse(yo), [yo]);
  const mio = mensaje?.quien === yo ? mensaje : null;
  const { letras, escribe, completar } = usarEscritura(mio);

  // Levanta la pata para saludar al llegar, al despertar y cuando se le acercan; el resto del tiempo solo acompaña.
  const [saludo, setSaludo] = useState(1);
  useEffect(() => { if (!dormida) setSaludo((n) => n + 1); }, [dormida]);
  useEffect(() => {
    if (!saludo) return;
    const t = setTimeout(() => setSaludo(0), TICKS_ACTIVA * TICK_KUSI_MS);
    return () => clearTimeout(t);
  }, [saludo]);
  useEffect(() => (quieta ? undefined : suscribirReloj(revisarSueno)), [quieta]);
  useEffect(() => {
    const t = setTimeout(saludarAlLlegar, 1_600);
    return () => clearTimeout(t);
  }, [fiesta?.clave]);

  const [lugar, setLugar] = useState<Lugar | null>(null);
  const id = mio?.id;
  useLayoutEffect(() => {
    setLugar(null);
    if (!id) return;
    const acomodar = () => {
      const k = caja.current?.getBoundingClientRect(), g = globo.current;
      if (k && g) setLugar(mejorLugar(k, g.offsetWidth, g.offsetHeight));
    };
    acomodar();
    window.addEventListener("resize", acomodar);
    return () => window.removeEventListener("resize", acomodar);
  }, [id]);

  function tocar() {
    if (!quieta) caja.current?.querySelector(".kusi")?.animate?.([{ translate: "0 0" }, { translate: "0 -14px" }, { translate: "0 0" }], { duration: 360, easing: "steps(7)" });
    if (escribe && mio) completar(); else kusiConversa(zona);
  }
  const gesto: GestoKusi = mio ? mio.gesto : dormida && !quieta ? "duerme" : saludo ? "hola" : "acompana";
  return (
    <div ref={caja} className={`kusiCompania${className ? ` ${className}` : ""}`}>
      <span className="kusiRecorte">
        <button type="button" className="kusiToca" onClick={tocar} onPointerEnter={() => { if (!mio) setSaludo((n) => n + 1); }}
          aria-label={`Conversar con Kusi, la vicuña${fiesta ? `, con ${fiesta.fiesta.lleva}` : ""}`} title="Conversa con Kusi">
          <DibujoKusi gesto={gesto} tam={tam} mirar habla={mio ? escribe : undefined} />
        </button>
      </span>
      {mio && <GloboHabla m={mio} letras={letras} completar={completar} lado={lugar?.lado ?? "der"} refGlobo={globo}
        estilo={{ left: lugar?.x ?? 0, top: lugar?.y ?? 0, visibility: lugar ? undefined : "hidden", "--kusiCola": `${lugar?.cola ?? 12}px` } as CSSProperties} />}
    </div>
  );
}

// ---------------------------------------------------------------- Kusi en la esquina

type Fase = "fuera" | "llega" | "habla" | "seVa";

/** Llega caminando desde el borde, habla y se va. Si ya descansa en la esquina (o sin movimiento), habla de una vez. */
function usarLlegada(id: number | null, directo: boolean): Fase {
  const [fase, setFase] = useState<Fase>("fuera");
  const actual = useRef<Fase>("fuera");
  const pasar = (f: Fase) => { actual.current = f; setFase(f); };
  // Antes de pintar: así no se ve un cuadro con la fase anterior.
  useLayoutEffect(() => {
    if (id !== null && (directo || actual.current === "habla")) { pasar("habla"); return; }
    if (id === null && (directo || actual.current !== "habla")) { pasar("fuera"); return; }
    pasar(id !== null ? "llega" : "seVa");
    const t = setTimeout(() => pasar(id !== null ? "habla" : "fuera"), LLEGA_MS);
    return () => clearTimeout(t);
  }, [id, directo]);
  return fase;
}

/** Va una vez en el marco de la app: habla desde la esquina cuando no hay una Kusi de pie a la vista. */
export function KusiEsquina() {
  const visible = usarKusi(), mensaje = usarMensaje(), descansa = usarReposo(), quieta = usarSinMovimiento();
  const { pathname } = useLocation();
  useEffect(() => { revisarFiesta(); return kusiCalla; }, [pathname]); // al cambiar de página se calla
  useEffect(vigilarInternet, []);
  const mio = visible && mensaje && !mensaje.quien ? mensaje : null;
  const fase = usarLlegada(mio?.id ?? null, descansa || quieta);
  const dice = fase === "habla" ? mio : null;
  const { letras, escribe, completar } = usarEscritura(dice);
  const camina = fase === "llega" || fase === "seVa";
  return (
    <>
      {/* Siempre está, aunque vacía: así el lector de pantalla anuncia lo que Kusi dice, desde donde lo diga. */}
      <p className="kusiLector" role="status">{mensaje && [mensaje.titulo, mensaje.texto].filter(Boolean).join(" ")}</p>
      <div className={`kusiEsquina${dice ? " kusiEsquinaHabla" : ""}${camina ? ` ${fase}` : ""}`}>
        {dice && <GloboHabla m={dice} letras={letras} completar={completar} lado="izq" />}
        {visible && (fase !== "fuera" || descansa) && (
          <DibujoKusi key={fase === "fuera" ? "reposo" : "despierta"} gesto={camina ? "camina" : dice?.gesto ?? "duerme"}
            tam={fase === "fuera" ? 30 : 60} mirar={!!dice} habla={dice ? escribe : undefined} />
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Kusi como imagen en el CSS

/*
 * Los avisos de error (.afAlerta), los de éxito (.okNotice) y «Cargando…» (#loading) llevan a Kusi desde kusi.css, sin
 * tocar cada pantalla. Las imágenes se calculan aquí al empezar y cuando cambia la fiesta, y van como variables en <html>
 * (style.setProperty, que no depende de estilos en línea del documento).
 */
function prepararImagenes() {
  const html = document.documentElement, fiesta = fiestaDeKusi(), adorno = fiesta && ADORNOS[fiesta.fiesta.id];
  const poner = (nombre: string, gesto: GestoKusi, zona: ZonaKusi, cuadro: Partial<CuadroKusi> = {}) =>
    html.style.setProperty(nombre, `url("${urlKusi(gesto, zona, { ...CUADRO_QUIETO, ...cuadro }, adorno)}")`);
  for (const [z, sufijo] of [["cachuelo", "C"], ["autograflow", "A"]] as const) {
    poner(`--kusiPucha${sufijo}`, "pucha", z);
    poner(`--kusiCelebra${sufijo}`, "celebra", z);
    poner(`--kusiCelebraB${sufijo}`, "celebra", z, { confetiAlt: true, salto: true });
    for (const n of [1, 2, 3]) poner(`--kusiPiensa${n}${sufijo}`, "piensa", z, { pensamientos: n });
  }
}
if (typeof document !== "undefined") { prepararImagenes(); alCambiarFiesta(prepararImagenes); }
