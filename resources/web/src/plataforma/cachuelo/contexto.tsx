import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { DatosPerfil, PerfilCachuelo } from "../../../../shared/cachuelo";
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
}
const Contexto = createContext<ContextoCachuelo>({ perfil: undefined, guardar: async () => { throw new Error("Sin perfil"); }, recargar: async () => {} });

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
  const guardar = useCallback(async (d: DatosPerfil) => {
    const p = await cachuelo.guardarPerfil(d);
    setPerfil(p);
    return p;
  }, []);
  return <Contexto.Provider value={{ perfil, guardar, recargar }}>{children}</Contexto.Provider>;
}

export const usarCachuelo = () => useContext(Contexto);

/** ¿Puede trabajar como profesional? (el servidor pide oficio, rubro y lugar). */
export const perfilProfesionalCompleto = (p: PerfilCachuelo | null | undefined) => !!p && !!p.oficio && !!p.rubro && !!p.ubicacion;
