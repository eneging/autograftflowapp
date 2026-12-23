/*
 * En el editor: ir al documento. En pantallas donde la vista previa queda debajo del menú, además, volver al punto exacto
 * de donde se vino. Lo usan el botón «Ver documento» de la barra superior y los botones que colocan un campo en el
 * documento (estos, en cualquier pantalla).
 */

const VISTA_PREVIA = ".previewCard .preview";
/** Hasta aquí la vista previa queda debajo del menú (.editorGrid a una columna). */
const UNA_COLUMNA = "(max-width: 900px)";

let origen: number | null = null;
const movimiento = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** ¿La vista previa está a la vista? (es lo que decide qué dice el botón, también si se desplaza a mano). */
export function enElDocumento() {
  const r = document.querySelector(VISTA_PREVIA)?.getBoundingClientRect();
  return !!r && r.top < innerHeight * 0.45 && r.bottom > 0;
}

/** Baja hasta el documento recordando de dónde se viene. Con una instrucción encima («Toca el documento…»), desde ella. */
export function irAlDocumento() {
  if (enElDocumento()) return;
  origen = window.scrollY;
  (document.querySelector(".previewCard .avisoColocar") ?? document.querySelector(VISTA_PREVIA))?.scrollIntoView({ block: "start", behavior: movimiento() });
}

/**
 * Al pulsar un botón que marca un campo tocando el documento («Marcar dónde irá la firma», el sello, la huella o un
 * cuadro de texto): la vista va hasta el documento y su contorno parpadea dos veces, para saber que ya se puede marcar.
 * En el celular se recuerda de dónde se vino (para «Volver al menú»); en una pantalla ancha el menú sigue a la izquierda.
 * Si el documento ya está a la vista, solo parpadea.
 */
export function mostrarDocumentoParaMarcar() {
  const vista = document.querySelector<HTMLElement>(VISTA_PREVIA);
  if (!vista) return;
  const lejos = !enElDocumento();
  if (lejos && matchMedia(UNA_COLUMNA).matches) irAlDocumento();
  else if (lejos) (document.querySelector(".previewCard .avisoColocar") ?? vista).scrollIntoView({ block: "start", behavior: movimiento() });
  parpadear(vista, lejos && movimiento() === "smooth");
}

/** Dos parpadeos del contorno de la vista previa (.previewListo en tema.css); si la vista se está moviendo, al llegar. */
function parpadear(el: HTMLElement, alLlegar: boolean) {
  const empezar = () => {
    el.classList.remove("previewListo");
    void el.offsetWidth; // reinicia la animación si ya estaba parpadeando
    el.classList.add("previewListo");
    const fin = (e: AnimationEvent) => {
      if (e.target !== el || e.animationName !== "previewListo") return;
      el.classList.remove("previewListo");
      el.removeEventListener("animationend", fin);
    };
    el.addEventListener("animationend", fin);
  };
  if (!alLlegar) return empezar();
  let hecho = false;
  const llegar = () => {
    if (hecho) return;
    hecho = true;
    document.removeEventListener("scrollend", llegar);
    empezar();
  };
  document.addEventListener("scrollend", llegar);
  setTimeout(llegar, 800); // navegadores sin «scrollend»
}

/** Vuelve a donde se estaba; si se llegó al documento deslizando a mano, al comienzo de la página. */
export function volverDelDocumento() {
  window.scrollTo({ top: origen ?? 0, behavior: movimiento() });
  origen = null;
}

export const olvidarOrigen = () => { origen = null; };
