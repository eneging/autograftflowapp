import { useEffect, useRef, useState, type ReactNode } from "react";
import "./desplazamiento.css";

/*
 * Portadas que se recorren con el scroll (la de Cachuelo y la de las herramientas): una sola página por marca en la que el
 * menú lleva a cada sección y marca la que se está leyendo, una barra fina muestra el avance, los bloques aparecen al
 * entrar en pantalla (desplazamiento.css) y «Cómo funciona» avanza paso a paso al bajar, sin botones de «siguiente».
 * Con «reducir movimiento» en el sistema, los saltos son inmediatos y no hay animaciones.
 */

/** Alto de la barra superior fija de las portadas (tema.css, .landingNav). */
const ALTO_BARRA = 58;

const sinMovimiento = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Lleva la vista a una sección de la página (el margen para la barra fija está en desplazamiento.css) y deja su ancla en
 * la dirección para compartirla, sin sumar pasos al botón «Atrás». El foco pasa a la sección, así el teclado y los
 * lectores de pantalla siguen desde ahí. Si la sección no está, deja que el enlace haga lo suyo.
 */
export function irASeccion(id: string, evento?: { preventDefault(): void }) {
  const el = document.getElementById(id);
  if (!el) return;
  evento?.preventDefault();
  if (el.hasAttribute("tabindex")) el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: sinMovimiento() ? "auto" : "smooth", block: "start" });
  try { history.replaceState(history.state, "", `#${id}`); } catch { /* sin acceso al historial */ }
}

/** Mide al cargar, al bajar y al cambiar el tamaño de la ventana, una vez por cuadro como máximo. Devuelve cómo dejar de escuchar. */
function escucharDesplazamiento(medir: () => void): () => void {
  let pendiente = 0;
  const correr = () => { pendiente = 0; medir(); };
  const pedir = () => { if (!pendiente) pendiente = requestAnimationFrame(correr); };
  correr();
  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("resize", pedir);
  return () => {
    window.removeEventListener("scroll", pedir);
    window.removeEventListener("resize", pedir);
    cancelAnimationFrame(pendiente);
  };
}

/**
 * La sección que se está leyendo: de las marcadas con «data-seccion» (en el orden de la página), la última cuyo comienzo
 * ya subió hasta un tercio de la pantalla. Más arriba de la primera, en la portada, ninguna.
 */
export function usarSeccionActiva(activo = true): string | null {
  const [actual, setActual] = useState<string | null>(null);
  useEffect(() => {
    if (!activo) return;
    return escucharDesplazamiento(() => {
      const limite = ALTO_BARRA + window.innerHeight * 0.3;
      let id: string | null = null;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>("[data-seccion]"))) {
        if (el.getBoundingClientRect().top > limite) break;
        id = el.id;
      }
      setActual(id);
    });
  }, [activo]);
  return actual;
}

/**
 * Con un ancla en la dirección («/#herramientas»), lleva la vista a esa sección al abrir la página y otra vez cuando termina
 * de cargar lo que va arriba («cargado»), que la empuja hacia abajo. Si la persona ya se movió, no la mueve.
 */
export function usarSaltoInicial(cargado: boolean) {
  const seMovio = useRef(false);
  useEffect(() => {
    const marcar = () => { seMovio.current = true; };
    const eventos = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const e of eventos) window.addEventListener(e, marcar, { passive: true });
    return () => { for (const e of eventos) window.removeEventListener(e, marcar); };
  }, []);
  useEffect(() => {
    let id = "";
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
    if (!id || seMovio.current) return;
    // En el cuadro siguiente: al cambiar de página, Marco lleva la vista arriba después de este efecto.
    const cuadro = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(cuadro);
  }, [cargado]);
}

/** «Volver arriba»: aparece cuando ya bajaste más de una pantalla y media. */
export function VolverArriba() {
  const [ver, setVer] = useState(false);
  useEffect(() => escucharDesplazamiento(() => setVer(window.scrollY > window.innerHeight * 1.5)), []);
  function subir() {
    document.getElementById("contenidoPortada")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: sinMovimiento() ? "auto" : "smooth" });
    try { history.replaceState(history.state, "", window.location.pathname + window.location.search); } catch { /* sin acceso al historial */ }
  }
  return (
    <button type="button" className={`volverArriba${ver ? " visible" : ""}`} onClick={subir} aria-label="Volver arriba" title="Volver arriba">
      <span aria-hidden="true">↑</span>
    </button>
  );
}

export type PasoHistoria = { titulo: string; texto: ReactNode; escena: ReactNode };

/**
 * «Cómo funciona» contado con el scroll: a la izquierda los pasos; a la derecha, fija mientras bajas, la escena del paso que
 * pasa por el centro de la pantalla. En el celular, cada paso lleva su escena debajo. Las escenas repiten lo que dicen los
 * pasos con un ejemplo (y no llevan enlaces ni botones): para los lectores de pantalla bastan los pasos.
 */
export function HistoriaScroll({ pasos, etiqueta, leyenda, className = "" }: {
  pasos: readonly PasoHistoria[]; etiqueta?: (paso: number) => ReactNode; leyenda?: ReactNode; className?: string;
}) {
  const [activo, setActivo] = useState(0);
  const lista = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = lista.current;
    if (!ol || typeof IntersectionObserver === "undefined") return;
    // Una franja en el centro de la pantalla: el paso que la cruza es el activo.
    const io = new IntersectionObserver((vistos) => {
      for (const v of vistos) if (v.isIntersecting) setActivo(Number((v.target as HTMLElement).dataset.paso));
    }, { rootMargin: "-45% 0px -45% 0px" });
    for (const li of Array.from(ol.children)) io.observe(li);
    return () => io.disconnect();
  }, [pasos.length]);
  const actual = Math.min(activo, pasos.length - 1);
  return (
    <div className={`historia ${className}`}>
      <ol className="historiaPasos" ref={lista}>
        {pasos.map((p, i) => (
          <li key={p.titulo} data-paso={i} className={i === actual ? "activo" : undefined}>
            <span className="historiaNumero" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <h3>{p.titulo}</h3>
            <p>{p.texto}</p>
            <div className="historiaEscenaMovil" aria-hidden="true"><div className="historiaEscena">{p.escena}</div></div>
          </li>
        ))}
      </ol>
      <div className="historiaEscenario" aria-hidden="true">
        <div className="historiaEscena" key={actual}>
          {etiqueta && <span className="historiaEtiqueta">{etiqueta(actual)}</span>}
          {pasos[actual].escena}
        </div>
        <div className="historiaPuntos">{pasos.map((p, i) => <span key={p.titulo} className={i === actual ? "activo" : undefined} />)}</div>
        {leyenda && <p className="historiaLeyenda">{leyenda}</p>}
      </div>
    </div>
  );
}
