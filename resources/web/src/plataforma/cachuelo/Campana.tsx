import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Notificacion } from "../../../../shared/cachuelo";
import { cachuelo } from "../api";
import { SimboloCachuelo } from "../../componentes/marca";
import { ABRIR_CAMPANA, usarCachuelo } from "./contexto";
import { hace } from "./comun";

/*
 * La campana de la barra superior: propuestas, acuerdos, entregas, reseñas, trabajos nuevos cerca y respuestas a los
 * reportes. El globo se consulta con los mensajes (contexto.tsx); la lista se trae al abrirla.
 */
export function Campana() {
  const { notificaciones: sinLeer, ponerNotificaciones } = usarCachuelo();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [abierta, setAbierta] = useState(false);
  const [lista, setLista] = useState<Notificacion[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [error, setError] = useState("");
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => setAbierta(false), [pathname]);
  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierta(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierta(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierta]);

  async function cargar(antes?: number) {
    try {
      const r = await cachuelo.notificaciones(antes);
      setLista((x) => (antes && x ? [...x, ...r.notificaciones] : r.notificaciones));
      setHayMas(r.hayMas); setError("");
      ponerNotificaciones(r.noLeidas);
    } catch (e) { setError((e as Error).message); }
  }
  function alternar() {
    if (!abierta) cargar();
    setAbierta(!abierta);
  }
  // Kusi avisa que hay algo nuevo y su botón la abre.
  useEffect(() => {
    const abrirla = () => { cargar(); setAbierta(true); };
    window.addEventListener(ABRIR_CAMPANA, abrirla);
    return () => window.removeEventListener(ABRIR_CAMPANA, abrirla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function marcar(id?: number) {
    setLista((x) => x?.map((n) => (id == null || n.id === id ? { ...n, leida: true } : n)) ?? x);
    try { ponerNotificaciones((await cachuelo.marcarNotificaciones(id)).noLeidas); } catch { /* se corrige en la próxima consulta */ }
  }
  function abrir(n: Notificacion) {
    if (!n.leida) marcar(n.id);
    setAbierta(false);
    if (n.url) navegar(n.url);
  }

  const etiqueta = sinLeer ? `Notificaciones (${sinLeer} sin leer)` : "Notificaciones";
  return (
    <div className="cchCampana" ref={caja}>
      <button type="button" className={`botonIcono cchCampanaBoton ${sinLeer ? "conGlobo" : ""}`} aria-label={etiqueta} title={etiqueta}
        aria-haspopup="dialog" aria-expanded={abierta} onClick={alternar}>
        <svg className="icono" viewBox="0 0 20 20" width={18} height={18} aria-hidden>
          <path d="M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 1.5H4z" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
          <path d="M8.3 16.5a1.8 1.8 0 0 0 3.4 0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
        </svg>
        {sinLeer > 0 && <b className="cchCampanaGlobo" aria-hidden>{sinLeer > 99 ? "99+" : sinLeer}</b>}
      </button>
      {abierta && (
        <div className="cchCampanaPanel" role="dialog" aria-label="Notificaciones">
          <div className="cchCampanaCabeza">
            <strong className="tituloMarca"><SimboloCachuelo simbolo="trato" tam={18} />Notificaciones</strong>
            {lista?.some((n) => !n.leida) && <button type="button" className="enlace small" onClick={() => marcar()}>Marcar todas como leídas</button>}
          </div>
          {error && <div className="afAlerta">{error}</div>}
          {!lista ? <p className="cchTenue small cchCampanaVacia">Cargando…</p>
            : !lista.length
              ? <p className="cchTenue small cchCampanaVacia">🔔 Aquí te avisamos de propuestas, acuerdos, reseñas y trabajos nuevos cerca de ti.</p>
              : <ul className="cchCampanaLista">
                {lista.map((n) => (
                  <li key={n.id}>
                    <button type="button" className={`cchNotificacion ${n.leida ? "" : "nueva"}`} onClick={() => abrir(n)}>
                      <span className="cchNotificacionTitulo">{n.titulo}</span>
                      {n.texto && <span className="cchNotificacionTexto">{n.texto}</span>}
                      <span className="cchTenue small">{hace(n.creadaEn)}</span>
                    </button>
                  </li>
                ))}
              </ul>}
          {hayMas && lista && <div className="cchMas"><button type="button" className="botonChico" onClick={() => cargar(lista[lista.length - 1].id)}>Ver anteriores</button></div>}
        </div>
      )}
    </div>
  );
}
