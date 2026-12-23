import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { CACHUELO, type FiltrosFeed, type IdRubro, type OrdenFeed, type RespuestaFeed, type RespuestaProfesionales, type Trabajo } from "../../../../shared/cachuelo";
import { FRANJAS, ordenFranja, type Franja } from "../../../../shared/geo";
import { cachuelo } from "../api";
import { PortadaMarco } from "../Portada";
import { usarSesion } from "../sesion";
import { ChipsRubro, TarjetaProfesional, TarjetaTrabajo, Vacio } from "./comun";
import { SelectorLugar } from "./lugar";
import { RADIOS } from "./PerfilCachuelo";
import "../perfil.css";
import "./cachuelo.css";

const ORDENES = CACHUELO.orden.map((o) => o.id) as OrdenFeed[];

/** Filtros guardados en la dirección (?lugar=…&radio=…): se pueden compartir y sobreviven al volver atrás. */
function usarFiltros() {
  const [p, setP] = useSearchParams();
  const num = (k: string) => (p.get(k) !== null && p.get(k) !== "" && !Number.isNaN(Number(p.get(k))) ? Number(p.get(k)) : undefined);
  const bool = (k: string) => (p.get(k) === "1" ? true : p.get(k) === "0" ? false : undefined);
  const rubro = CACHUELO.rubros.some((r) => r.id === p.get("rubro")) ? (p.get("rubro") as IdRubro) : undefined;
  const orden = ORDENES.includes(p.get("orden") as OrdenFeed) ? (p.get("orden") as OrdenFeed) : undefined;
  const filtros: FiltrosFeed = {
    lugar: p.get("lugar") || undefined, radio: num("radio"), remotos: bool("remotos"), rubro, q: p.get("q") || undefined, orden,
    guardados: bool("guardados") || undefined,
  };
  const cambiar = (x: Record<string, string | number | boolean | undefined | null>) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(x)) {
      if (v === undefined || v === null || v === "" || v === false) n.delete(k);
      else n.set(k, typeof v === "boolean" ? "1" : String(v));
    }
    setP(n, { replace: true });
  };
  return { filtros, ver: p.get("ver") === "profesionales" ? "profesionales" as const : "trabajos" as const, cambiar, clave: p.toString() };
}

/** «/app/explorar» (con sesión) y «/cachuelos» (para todos): trabajos cerca y profesionales. */
export function Explorar({ publico = false }: { publico?: boolean }) {
  const { usuario } = usarSesion();
  const { search } = useLocation();
  if (publico && usuario) return <Navigate to={`/app/explorar${search}`} replace />;
  if (publico && usuario === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  const pagina = <ExplorarPagina conSesion={!!usuario && !usuario.invitado} />;
  return publico ? <PortadaMarco libre>{pagina}</PortadaMarco> : pagina;
}

function ExplorarPagina({ conSesion }: { conSesion: boolean }) {
  const { filtros, ver, cambiar } = usarFiltros();
  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div>
          <h1>{ver === "profesionales" ? "Profesionales cerca" : "Cachuelos cerca de ti"}</h1>
          <p>{ver === "profesionales" ? "Personas que ofrecen sus servicios en tu zona." : "Trabajos publicados por personas de tu zona, del más cercano al más lejano."}</p>
        </div>
        {conSesion ? <Link className="boton primary" to="/app/publicar">＋ Publicar un trabajo</Link>
          : <Link className="boton primary" to="/registro?volver=/app">Crear mi cuenta gratis</Link>}
      </div>
      {conSesion && (
        <div className="cchPestanas" role="tablist">
          <button type="button" role="tab" aria-selected={ver === "trabajos"} className={ver === "trabajos" ? "activo" : ""} onClick={() => cambiar({ ver: undefined, guardados: undefined })}>💼 Trabajos</button>
          <button type="button" role="tab" aria-selected={ver === "profesionales"} className={ver === "profesionales" ? "activo" : ""} onClick={() => cambiar({ ver: "profesionales", guardados: undefined, orden: undefined, remotos: undefined })}>👷 Profesionales</button>
        </div>
      )}
      {ver === "profesionales" && conSesion ? <ListaProfesionales filtros={filtros} cambiar={cambiar} /> : <ListaTrabajos filtros={filtros} cambiar={cambiar} conSesion={conSesion} />}
    </div>
  );
}

type Cambiar = ReturnType<typeof usarFiltros>["cambiar"];

/** Búsqueda por texto que espera a que la persona deje de escribir. */
function Buscar({ valor, alCambiar, placeholder }: { valor: string; alCambiar: (q: string) => void; placeholder: string }) {
  const [q, setQ] = useState(valor);
  const ultimo = useRef(valor);
  useEffect(() => { if (valor !== ultimo.current) { setQ(valor); ultimo.current = valor; } }, [valor]);
  useEffect(() => {
    if (q === ultimo.current) return;
    const id = setTimeout(() => { ultimo.current = q; alCambiar(q.trim()); }, 400);
    return () => clearTimeout(id);
  }, [q, alCambiar]);
  return (
    <label className="cchBuscar">
      <span aria-hidden>🔎</span>
      <input type="search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Buscar" />
    </label>
  );
}

function Filtros({ filtros, cambiar, origen, trabajos, conSesion }: {
  filtros: FiltrosFeed; cambiar: Cambiar; origen: RespuestaFeed["origen"] | null; trabajos: boolean; conSesion: boolean;
}) {
  const placeId = filtros.lugar ?? origen?.placeId ?? null;
  const radio = filtros.radio ?? origen?.radioKm ?? CACHUELO.radio.defecto;
  const remotos = filtros.remotos ?? origen?.remotos ?? true;
  return (
    <div className="cchFiltros">
      <div className="cchFiltrosFila">
        <SelectorLugar valor={placeId ? { placeId } : null} texto={placeId === origen?.placeId ? origen?.lugarTexto : undefined}
          alCambiar={(u) => cambiar({ lugar: u?.placeId, pagina: undefined })} etiqueta="Cerca de" permitirManual={false}
          placeholder="Distrito, ciudad o provincia…" />
      </div>
      <div className="cchFiltrosFila">
        <Buscar valor={filtros.q ?? ""} alCambiar={(q) => cambiar({ q })} placeholder={trabajos ? "Buscar: gasfitero, clases, pintura…" : "Buscar por oficio o habilidad…"} />
        {trabajos && (
          <select value={filtros.orden ?? "prioridad"} onChange={(e) => cambiar({ orden: e.target.value === "prioridad" ? undefined : e.target.value })} aria-label="Ordenar">
            {CACHUELO.orden.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        )}
      </div>
      {placeId && (
        <div className="cchFiltrosFila">
          <span className="cchFiltrosEtiqueta">Distancia</span>
          <div className="cchChips" role="radiogroup" aria-label="Distancia máxima">
            {RADIOS.map(([km, texto]) => (
              <button type="button" key={km} role="radio" aria-checked={radio === km} className={radio === km ? "activo" : ""} onClick={() => cambiar({ radio: km })}>{texto}</button>
            ))}
          </div>
        </div>
      )}
      <ChipsRubro valor={filtros.rubro ?? ""} alCambiar={(r) => cambiar({ rubro: r || undefined })} />
      {trabajos && (
        <div className="cchFiltrosFila">
          <label className="cchCasilla"><input type="checkbox" checked={remotos} onChange={(e) => cambiar({ remotos: e.target.checked ? "1" : "0" })} /> Incluir remotos</label>
          {conSesion && <label className="cchCasilla"><input type="checkbox" checked={!!filtros.guardados} onChange={(e) => cambiar({ guardados: e.target.checked })} /> Solo mis guardados ♥</label>}
        </div>
      )}
    </div>
  );
}

/** Agrupa por franja (en tu distrito, muy cerca, cerca…) manteniendo el orden dentro de cada una. */
function porFranja(lista: Trabajo[]): [Franja, Trabajo[]][] {
  const grupos = new Map<Franja, Trabajo[]>();
  for (const t of lista) {
    const f = t.cercania!.franja;
    if (!grupos.has(f)) grupos.set(f, []);
    grupos.get(f)!.push(t);
  }
  return [...grupos.entries()].sort((a, b) => ordenFranja(a[0]) - ordenFranja(b[0]));
}

function ListaTrabajos({ filtros, cambiar, conSesion }: { filtros: FiltrosFeed; cambiar: Cambiar; conSesion: boolean }) {
  const [res, setRes] = useState<RespuestaFeed | null>(null);
  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const clave = JSON.stringify(filtros);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setError("");
    cachuelo.feed(filtros).then((r) => { if (vivo) { setRes(r); setTrabajos(r.trabajos); } })
      .catch((e) => vivo && setError((e as Error).message)).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [clave]);
  async function masPagina() {
    if (!res) return;
    setCargando(true);
    try {
      const r = await cachuelo.feed({ ...filtros, pagina: res.pagina + 1 });
      setRes(r);
      setTrabajos((x) => [...x, ...r.trabajos.filter((t) => !x.some((y) => y.id === t.id))]);
    } catch (e) { setError((e as Error).message); }
    finally { setCargando(false); }
  }
  const orden = filtros.orden ?? "prioridad";
  const agrupar = (orden === "prioridad" || orden === "distancia") && !!res?.origen.placeId && trabajos.every((t) => t.cercania);
  const grupos = useMemo(() => (agrupar ? porFranja(trabajos) : []), [agrupar, trabajos]);
  const radio = res?.origen.radioKm ?? 0;

  return (
    <>
      <Filtros filtros={filtros} cambiar={cambiar} origen={res?.origen ?? null} trabajos conSesion={conSesion} />
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {res && (
        <div className="cchResumen" aria-live="polite">
          <span>{res.total === 0 ? "Sin resultados" : `${res.total} ${res.total === 1 ? "trabajo" : "trabajos"}`}{res.origen.lugarTexto ? ` cerca de ${res.origen.lugarTexto}` : ""}{radio > 0 && res.origen.placeId ? ` · hasta ${radio} km` : ""}</span>
          {!res.origen.placeId && <span>· Elige un lugar para ver primero lo más cercano.</span>}
        </div>
      )}
      {res && res.ocultosPorRadio > 0 && (
        <div className="cchOcultos">
          <span>Hay <strong>{res.ocultosPorRadio}</strong> {res.ocultosPorRadio === 1 ? "trabajo más" : "trabajos más"} fuera de tu radio de {radio} km.</span>
          <button type="button" className="botonChico" onClick={() => cambiar({ radio: 0 })}>Ver sin límite</button>
        </div>
      )}
      {!res && cargando ? <p id="loading">Buscando cachuelos…</p>
        : res && !trabajos.length
          ? <Vacio icono={filtros.guardados ? "♡" : "🧭"} gesto={filtros.guardados ? "duerme" : "piensa"} titulo={filtros.guardados ? "No tienes trabajos guardados aquí" : "No hay trabajos con estos filtros"}
            texto={filtros.guardados ? "Toca ♡ en un trabajo para guardarlo y verlo después." : "Prueba con otra distancia, otro rubro o quita la búsqueda."}>
            {conSesion && !filtros.guardados && <Link className="boton" to="/app/publicar">¿Necesitas a alguien? Publica gratis</Link>}
          </Vacio>
          : agrupar
            ? grupos.map(([f, lista]) => (
              <section key={f} className="cchGrupo" aria-label={FRANJAS[f].texto}>
                <h2><span aria-hidden>{FRANJAS[f].icono}</span> {FRANJAS[f].texto} <span className="cchCuenta">{lista.length}</span></h2>
                <div className="cchLista">{lista.map((t) => <TarjetaTrabajo key={t.id} t={t} />)}</div>
              </section>
            ))
            : <div className="cchLista">{trabajos.map((t) => <TarjetaTrabajo key={t.id} t={t} />)}</div>}
      {res && trabajos.length < res.total && (
        <div className="cchMas"><button type="button" disabled={cargando} onClick={masPagina}>{cargando ? "Cargando…" : `Cargar más (${res.total - trabajos.length})`}</button></div>
      )}
      {!conSesion && res && (
        <div className="cchOcultos">
          <span>Crea tu cuenta gratis para guardar trabajos, publicar lo que necesitas y ver primero lo que está cerca de ti.</span>
          <Link className="boton botonChico primary" to="/registro?volver=/app">Crear mi cuenta</Link>
        </div>
      )}
    </>
  );
}

function ListaProfesionales({ filtros, cambiar }: { filtros: FiltrosFeed; cambiar: Cambiar }) {
  const [res, setRes] = useState<RespuestaProfesionales | null>(null);
  const [lista, setLista] = useState<RespuestaProfesionales["profesionales"]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const consulta = { lugar: filtros.lugar, radio: filtros.radio, rubro: filtros.rubro, q: filtros.q };
  const clave = JSON.stringify(consulta);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setError("");
    cachuelo.profesionales(consulta).then((r) => { if (vivo) { setRes(r); setLista(r.profesionales); } })
      .catch((e) => vivo && setError((e as Error).message)).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [clave]);
  async function masPagina() {
    if (!res) return;
    setCargando(true);
    try {
      const r = await cachuelo.profesionales({ ...consulta, pagina: res.pagina + 1 });
      setRes(r);
      setLista((x) => [...x, ...r.profesionales.filter((p) => !x.some((y) => y.id === p.id))]);
    } catch (e) { setError((e as Error).message); }
    finally { setCargando(false); }
  }
  return (
    <>
      <Filtros filtros={filtros} cambiar={cambiar} origen={res?.origen ?? null} trabajos={false} conSesion />
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {res && <div className="cchResumen" aria-live="polite">{res.total === 0 ? "Sin resultados" : `${res.total} ${res.total === 1 ? "profesional" : "profesionales"}`}{res.origen.lugarTexto ? ` cerca de ${res.origen.lugarTexto}` : ""}</div>}
      {!res && cargando ? <p id="loading">Buscando profesionales…</p>
        : res && !lista.length
          ? <Vacio icono="👷" gesto="piensa" titulo="No hay profesionales con estos filtros" texto="Prueba con otra distancia u otro rubro. También puedes publicar tu trabajo: lo verán los profesionales de tu zona.">
            <Link className="boton" to="/app/publicar">Publicar lo que necesito</Link>
          </Vacio>
          : <div className="cchLista dos">{lista.map((p) => <TarjetaProfesional key={p.id} p={p} />)}</div>}
      {res && lista.length < res.total && (
        <div className="cchMas"><button type="button" disabled={cargando} onClick={masPagina}>{cargando ? "Cargando…" : "Cargar más"}</button></div>
      )}
    </>
  );
}
