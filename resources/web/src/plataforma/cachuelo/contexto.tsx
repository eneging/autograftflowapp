import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { DatosPerfil, PerfilCachuelo } from "../../../../shared/cachuelo";
import { kusiDice } from "../../componentes/Kusi";
import { cachuelo } from "../api";
import { usarSesion } from "../sesion";

/**
 * Perfil de Cachuelo de la persona con sesión (modo, oficio, ubicación, radio…), compartido por la cabecera y las
 * pantallas de Cachuelo. undefined: cargando; null: sin sesión (o cuenta de invitado antigua).
 */
interface ContextoCachuelo {
  perfil: PerfilCachuelo | null | undefined;
  guardar: (d: DatosPerfil) => Promise<PerfilCachuelo>;
  recargar: () => Promise<void>;
  /** Mensajes sin leer (el globo de «Mensajes» del menú). */
  noLeidos: number;
  /** Notificaciones sin leer (el globo de la campana). */
  notificaciones: number;
  /** Vuelve a consultar los dos globos. */
  refrescarNoLeidos: () => void;
  /** La campana ya sabe cuántas quedan (al abrirla o marcarlas como leídas). */
  ponerNotificaciones: (n: number) => void;
}
const Contexto = createContext<ContextoCachuelo>({
  perfil: undefined, guardar: async () => { throw new Error("Sin perfil"); }, recargar: async () => {}, noLeidos: 0, notificaciones: 0,
  refrescarNoLeidos: () => {}, ponerNotificaciones: () => {},
});

/** Cada cuánto se consultan los mensajes y las notificaciones sin leer (solo con la pestaña visible): el hosting no tiene WebSockets. */
const CADA_GLOBO = 30_000;

/** Pide a la campana que se abra (Campana.tsx). */
export const ABRIR_CAMPANA = "cachuelo:campana";

interface Globos { mensajes: number; notificaciones: number }

/**
 * Si llegó algo mientras se usaba la app, Kusi lo cuenta (sin decir de quién: puede haber alguien al lado). Un mensaje
 * nuevo suele traer su notificación: se cuenta una sola vez. En «Mensajes» no hace falta: ya se ve llegar.
 */
function avisarNovedades(antes: Globos, ahora: Globos) {
  if (location.pathname.startsWith("/app/mensajes")) return;
  if (ahora.mensajes > antes.mensajes) {
    kusiDice("Te llegó un mensaje nuevo.", { titulo: "¡Oe!", gesto: "hola", accion: { texto: "Ver mensajes", a: "/app/mensajes" } });
  } else if (ahora.notificaciones > antes.notificaciones) {
    kusiDice("Hay una novedad en tu campana.", { titulo: "¡Oe!", gesto: "hola", accion: { texto: "Ver", hacer: () => window.dispatchEvent(new Event(ABRIR_CAMPANA)) } });
  }
}

export function CachueloProveedor({ children }: { children: ReactNode }) {
  const { usuario } = usarSesion();
  // Solo cambia al entrar, salir o cambiar de persona (no cada vez que se actualiza el saldo).
  const clave = usuario === undefined ? undefined : usuario && !usuario.invitado ? usuario.id : null;
  const [perfil, setPerfil] = useState<PerfilCachuelo | null | undefined>(undefined);
  const recargar = useCallback(async () => {
    if (clave === undefined) return;
    if (clave === null) { setPerfil(null); return; }
    try { setPerfil(await cachuelo.perfil()); } catch { setPerfil(null); }
  }, [clave]);
  useEffect(() => { setPerfil(undefined); recargar(); }, [recargar]);
  const [noLeidos, setNoLeidos] = useState(0);
  const [notificaciones, setNotificaciones] = useState(0);
  // Lo último que se supo, para reconocer lo nuevo. Null hasta la primera consulta de esta persona.
  const globos = useRef<Globos | null>(null);
  useEffect(() => { globos.current = null; }, [clave]);
  const refrescarNoLeidos = useCallback(() => {
    if (!clave) { setNoLeidos(0); setNotificaciones(0); return; }
    cachuelo.noLeidos().then((r) => {
      const ahora = { mensajes: r.noLeidos, notificaciones: r.notificaciones ?? 0 };
      if (globos.current) avisarNovedades(globos.current, ahora);
      globos.current = ahora;
      setNoLeidos(ahora.mensajes); setNotificaciones(ahora.notificaciones);
    }).catch(() => { /* sin conexión: se reintenta en la próxima vuelta */ });
  }, [clave]);
  const ponerNotificaciones = useCallback((n: number) => {
    if (globos.current) globos.current.notificaciones = n;
    setNotificaciones(n);
  }, []);
  useEffect(() => {
    refrescarNoLeidos();
    if (!clave) return;
    const vuelta = setInterval(() => { if (document.visibilityState === "visible") refrescarNoLeidos(); }, CADA_GLOBO);
    const alVolver = () => { if (document.visibilityState === "visible") refrescarNoLeidos(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => { clearInterval(vuelta); document.removeEventListener("visibilitychange", alVolver); };
  }, [clave, refrescarNoLeidos]);
  const guardar = useCallback(async (d: DatosPerfil) => {
    const p = await cachuelo.guardarPerfil(d);
    setPerfil(p);
    return p;
  }, []);
  return <Contexto.Provider value={{ perfil, guardar, recargar, noLeidos, notificaciones, refrescarNoLeidos, ponerNotificaciones }}>{children}</Contexto.Provider>;
}

export const usarCachuelo = () => useContext(Contexto);

/** ¿Puede trabajar como profesional? (el servidor pide oficio, rubro y lugar). */
export const perfilProfesionalCompleto = (p: PerfilCachuelo | null | undefined) => !!p && !!p.oficio && !!p.rubro && !!p.ubicacion;
