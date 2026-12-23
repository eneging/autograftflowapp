import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/*
 * Herramientas de la página en la barra superior (Marco.tsx). Una página, como el editor, pone ahí sus controles con
 * <EnBarraSuperior>; Marco les reserva el lugar con <RanuraBarraSuperior>, a la izquierda de «Activar guía». Ese lugar
 * solo se ve en la computadora (tema.css): en el celular la barra no tiene espacio y la página los muestra en su sitio.
 */
const Contexto = createContext<{ lugar: HTMLElement | null; poner: (el: HTMLElement | null) => void }>({ lugar: null, poner: () => {} });

/** Envuelve la barra superior y el contenido de la página. */
export function ConBarraSuperior({ children }: { children: ReactNode }) {
  const [lugar, poner] = useState<HTMLElement | null>(null);
  const valor = useMemo(() => ({ lugar, poner }), [lugar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** El lugar de las herramientas dentro de la barra superior. */
export function RanuraBarraSuperior() {
  const { poner } = useContext(Contexto);
  return <div className="afTopbarHerramientas" ref={poner} />;
}

/** Si la página tiene una barra superior donde poner sus herramientas. */
export const usarBarraSuperior = () => useContext(Contexto).lugar !== null;

/** Muestra su contenido en la barra superior (nada, si la página no tiene barra). */
export function EnBarraSuperior({ children }: { children: ReactNode }) {
  const { lugar } = useContext(Contexto);
  return lugar ? createPortal(children, lugar) : null;
}
