import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import {
  CACHUELO, MODALIDADES_SERVICIO, type FiltrosFeed, type FiltrosProfesionales, type FiltrosServicios, type IdModalidadServicio, type IdRubro,
  type OrdenFeed, type OrdenProfesionales, type OrdenServicios, type RespuestaFeed, type RespuestaProfesionales, type RespuestaServicios, type Servicio,
  type Trabajo,
} from "../../../../shared/cachuelo";
import { FRANJAS, ordenFranja, type Franja } from "../../../../shared/geo";
import { TARIFAS, formatoPrecio, veAnuncios } from "../../../../shared/tarifas";
import { cachuelo } from "../api";
import { PortadaMarco } from "../Portada";
import { usarTarifas } from "../Saldo";
import { usarSesion } from "../sesion";
import { NotaOrden, SinSaldo, cuantosCachuelos } from "./anuncios";
import { AvisoRubro, ChipsRubro, TarjetaProfesional, TarjetaServicio, TarjetaTrabajo, Vacio } from "./comun";
import { SelectorLugar } from "./lugar";
import { RADIOS } from "./PerfilCachuelo";
import "../perfil.css";
import "./cachuelo.css";

const ORDENES = CACHUELO.orden.map((o) => o.id) as OrdenFeed[];
const ORDENES_SERVICIOS = CACHUELO.ordenServicios.map((o) => o.id) as OrdenServicios[];
const ORDENES_PROFESIONALES = CACHUELO.ordenProfesionales.map((o) => o.id) as OrdenProfesionales[];
type Ver = "trabajos" | "profesionales" | "servicios";

/** Filtros guardados en la dirección (?lugar=…&radio=…): se pueden compartir y sobreviven al volver atrás. */
function usarFiltros() {
  const [p, setP] = useSearchParams();
  const num = (k: string) => (p.get(k) !== null && p.get(k) !== "" && !Number.isNaN(Number(p.get(k))) ? Number(p.get(k)) : undefined);
  const bool = (k: string) => (p.get(k) === "1" ? true : p.get(k) === "0" ? false : undefined);
  const rubro = CACHUELO.rubros.some((r) => r.id === p.get("rubro")) ? (p.get("rubro") as IdRubro) : undefined;
  // Cada pestaña tiene sus órdenes: el que no es suyo se ignora.
  const orden = <O extends string>(validos: readonly O[]) => validos.find((o) => o === p.get("orden"));
  const filtros: FiltrosFeed = {
    lugar: p.get("lugar") || undefined, radio: num("radio"), remotos: bool("remotos"), rubro, q: p.get("q") || undefined, orden: orden(ORDENES),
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
  const modalidad = MODALIDADES_SERVICIO.includes(p.get("modalidad") as IdModalidadServicio) ? (p.get("modalidad") as IdModalidadServicio) : undefined;
  const enComun = { lugar: filtros.lugar, radio: filtros.radio, rubro, q: filtros.q };
  const servicios: FiltrosServicios = { ...enComun, modalidad, orden: orden(ORDENES_SERVICIOS) };
  const profesionales: FiltrosProfesionales = { ...enComun, orden: orden(ORDENES_PROFESIONALES) };
  const ver: Ver = p.get("ver") === "profesionales" ? "profesionales" : p.get("ver") === "servicios" ? "servicios" : "trabajos";
  return { filtros, servicios, profesionales, ver, cambiar };
}

/** «/app/explorar» (con sesión) y «/cachuelos» (para todos): trabajos cerca, servicios y profesionales (con sesión). */
export function Explorar({ publico = false }: { publico?: boolean }) {
  const { usuario } = usarSesion();
  const { search } = useLocation();
  if (publico && usuario) return <Navigate to={`/app/explorar${search}`} replace />;
  if (publico && usuario === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  const pagina = <ExplorarPagina conSesion={!!usuario && !usuario.invitado} />;
  return publico ? <PortadaMarco libre>{pagina}</PortadaMarco> : pagina;
}

const CABEZAS: Record<Ver, [string, string]> = {
  trabajos: ["Cachuelos cerca de ti", "Trabajos publicados por personas de tu zona."],
  servicios: ["Servicios cerca de ti", "Notarías, talleres, limpieza, belleza y más: personas y negocios verificados que atienden en su local, a domicilio o a distancia."],
  profesionales: ["Profesionales cerca", "Personas que ofrecen sus servicios en tu zona."],
};

function ExplorarPagina({ conSesion }: { conSesion: boolean }) {
  const { filtros, servicios, profesionales, ver: pedido, cambiar } = usarFiltros();
  // «Profesionales cerca» necesita sesión; sin ella, esa pestaña no está.
  const ver: Ver = pedido === "profesionales" && !conSesion ? "trabajos" : pedido;
  const pestana = (v: Ver, texto: string) => (
    <button type="button" role="tab" aria-selected={ver === v} className={ver === v ? "activo" : ""}
      onClick={() => cambiar({ ver: v === "trabajos" ? undefined : v, guardados: undefined, orden: undefined, remotos: undefined, modalidad: undefined, pagina: undefined })}>
      {texto}
    </button>
  );
  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div>
          <h1>{CABEZAS[ver][0]}</h1>
          <p>{CABEZAS[ver][1]}</p>
        </div>
        {!conSesion ? <Link className="boton primary" to="/registro?volver=/app">Crear mi cuenta gratis</Link>
          : ver === "servicios" ? <Link className="boton primary" to="/app/mis-servicios">＋ Ofrecer mis servicios</Link>
          : <Link className="boton primary" to="/app/publicar">＋ Publicar un trabajo</Link>}
      </div>
      <div className="cchPestanas" role="tablist">
        {pestana("trabajos", "💼 Trabajos")}
        {pestana("servicios", "🏪 Servicios")}
        {conSesion && pestana("profesionales", "👷 Profesionales")}
      </div>
      {ver === "profesionales" ? <ListaProfesionales filtros={profesionales} cambiar={cambiar} />
        : ver === "servicios" ? <ListaServicios filtros={servicios} cambiar={cambiar} conSesion={conSesion} />
        : <ListaTrabajos filtros={filtros} cambiar={cambiar} conSesion={conSesion} />}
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

/** Los filtros de los trabajos y de los profesionales. Sin sesión, los trabajos son una muestra: no se ordenan ni hay guardados. */
function Filtros({ filtros, cambiar, origen, trabajos, conSesion }: {
  filtros: Omit<FiltrosFeed, "orden"> & { orden?: string }; cambiar: Cambiar; origen: RespuestaFeed["origen"] | null; trabajos: boolean; conSesion: boolean;
}) {
  const ordenes = trabajos ? CACHUELO.orden : CACHUELO.ordenProfesionales;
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
        {conSesion && (
          <select value={filtros.orden ?? ordenes[0].id} onChange={(e) => cambiar({ orden: e.target.value === ordenes[0].id ? undefined : e.target.value })} aria-label="Ordenar">
            {ordenes.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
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

/**
 * Los anuncios de trabajo. Se ven todos solo con saldo en la cuenta: sin saldo, en su lugar está cuántos hay y cómo verlos;
 * sin cuenta, una muestra de los más recientes y la invitación a crearla.
 */
function ListaTrabajos({ filtros, cambiar, conSesion }: { filtros: FiltrosFeed; cambiar: Cambiar; conSesion: boolean }) {
  const { usuario } = usarSesion();
  const { moneda } = usarTarifas();
  // Lo que ya se sabe del saldo, mientras responde el servidor: evita mostrar los filtros un instante a quien no los verá.
  const sinSaldo = conSesion && !veAnuncios(usuario?.saldo ?? 0);
  const [res, setRes] = useState<RespuestaFeed | null>(null);
  const [trabajos, setTrabajos] = useState<Trabajo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  // Sin saldo no hay filtros a la vista: se cuentan todos los de su zona.
  const pedido: FiltrosFeed = sinSaldo ? { lugar: filtros.lugar, radio: filtros.radio } : filtros;
  const clave = JSON.stringify(pedido);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setError("");
    cachuelo.feed(pedido).then((r) => { if (vivo) { setRes(r); setTrabajos(r.trabajos); } })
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
  const muestra = res?.bloqueo === "cuenta";
  const agrupar = !muestra && (orden === "prioridad" || orden === "distancia") && !!res?.origen.placeId && trabajos.every((t) => t.cercania);
  const grupos = useMemo(() => (agrupar ? porFranja(trabajos) : []), [agrupar, trabajos]);
  const radio = res?.origen.radioKm ?? 0;

  if (res ? res.bloqueo === "saldo" : sinSaldo) {
    if (error) return <div className="afAlerta" role="alert">{error}</div>;
    if (!res) return <p id="loading">Buscando cachuelos…</p>;
    const lugar = res.origen.lugarTexto ? ` cerca de ${res.origen.lugarTexto}` : "";
    const lejos = res.ocultosPorRadio > 0 ? ` (y ${res.ocultosPorRadio} más lejos)` : "";
    return <SinSaldo titulo={res.total + res.ocultosPorRadio > 0 ? `Hay ${cuantosCachuelos(res.total)}${lugar}${lejos}` : "Aquí aparecen los cachuelos de tu zona"} />;
  }

  return (
    <>
      <Filtros filtros={filtros} cambiar={cambiar} origen={res?.origen ?? null} trabajos conSesion={conSesion} />
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {res && (
        <div className="cchResumen" aria-live="polite">
          <span>{res.total === 0 ? "Sin resultados" : `${res.total} ${res.total === 1 ? "trabajo" : "trabajos"}`}{res.origen.lugarTexto ? ` cerca de ${res.origen.lugarTexto}` : ""}{radio > 0 && res.origen.placeId ? ` · hasta ${radio} km` : ""}</span>
          {muestra ? trabajos.length < res.total && <span>· Estos son los {trabajos.length} más recientes.</span>
            : !res.origen.placeId && <span>· Elige un lugar para ver primero lo más cercano.</span>}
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
      {res && !muestra && trabajos.length < res.total && (
        <div className="cchMas"><button type="button" disabled={cargando} onClick={masPagina}>{cargando ? "Cargando…" : `Cargar más (${res.total - trabajos.length})`}</button></div>
      )}
      {res && muestra && (
        <div className="cchVacio cchMuestra">
          <strong>{trabajos.length < res.total ? `Estás viendo ${trabajos.length} de ${cuantosCachuelos(res.total)}` : trabajos.length ? "¿Te interesa alguno?" : "¿Buscas cachuelos?"}</strong>
          <p>
            Crea tu cuenta gratis para ver todos los cachuelos y escribirles a los clientes. Empiezas con {formatoPrecio(TARIFAS.bienvenida.monto, moneda)} de
            saldo de regalo, y mirar no lo gasta.
          </p>
          <Link className="boton primary" to="/registro?volver=/app/explorar">Crear mi cuenta gratis</Link>
          <Link className="enlace small" to="/ingresar?volver=/app/explorar">Ya tengo cuenta</Link>
        </div>
      )}
    </>
  );
}

function ListaProfesionales({ filtros, cambiar }: { filtros: FiltrosProfesionales; cambiar: Cambiar }) {
  const [res, setRes] = useState<RespuestaProfesionales | null>(null);
  const [lista, setLista] = useState<RespuestaProfesionales["profesionales"]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const clave = JSON.stringify(filtros);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setError("");
    cachuelo.profesionales(filtros).then((r) => { if (vivo) { setRes(r); setLista(r.profesionales); } })
      .catch((e) => vivo && setError((e as Error).message)).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [clave]);
  async function masPagina() {
    if (!res) return;
    setCargando(true);
    try {
      const r = await cachuelo.profesionales({ ...filtros, pagina: res.pagina + 1 });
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
      {lista.length > 1 && res && !filtros.orden && <NotaOrden conLugar={!!res.origen.placeId} />}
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

/** Servicios: a distancia (todo el país), a domicilio (si llegan a tu zona) y en su local (dentro de la distancia elegida). */
function ListaServicios({ filtros, cambiar, conSesion }: { filtros: FiltrosServicios; cambiar: Cambiar; conSesion: boolean }) {
  const [res, setRes] = useState<RespuestaServicios | null>(null);
  const [lista, setLista] = useState<Servicio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const clave = JSON.stringify(filtros);
  useEffect(() => {
    let vivo = true;
    setCargando(true); setError("");
    cachuelo.servicios(filtros).then((r) => { if (vivo) { setRes(r); setLista(r.servicios); } })
      .catch((e) => vivo && setError((e as Error).message)).finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [clave]);
  async function masPagina() {
    if (!res) return;
    setCargando(true);
    try {
      const r = await cachuelo.servicios({ ...filtros, pagina: res.pagina + 1 });
      setRes(r);
      setLista((x) => [...x, ...r.servicios.filter((s) => !x.some((y) => y.id === s.id))]);
    } catch (e) { setError((e as Error).message); }
    finally { setCargando(false); }
  }
  const origen = res?.origen ?? null;
  const placeId = filtros.lugar ?? origen?.placeId ?? null;
  const radio = filtros.radio ?? origen?.radioKm ?? CACHUELO.radio.defecto;
  return (
    <>
      <div className="cchFiltros">
        <div className="cchFiltrosFila">
          <SelectorLugar valor={placeId ? { placeId } : null} texto={placeId === origen?.placeId ? origen?.lugarTexto : undefined}
            alCambiar={(u) => cambiar({ lugar: u?.placeId, pagina: undefined })} etiqueta="Cerca de" permitirManual={false}
            placeholder="Distrito, ciudad o provincia…" />
        </div>
        <div className="cchFiltrosFila">
          <Buscar valor={filtros.q ?? ""} alCambiar={(q) => cambiar({ q })} placeholder="Buscar: legalización, cambio de aceite, limpieza…" />
          <select value={filtros.orden ?? "recomendados"} onChange={(e) => cambiar({ orden: e.target.value === "recomendados" ? undefined : e.target.value })} aria-label="Ordenar">
            {CACHUELO.ordenServicios.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </div>
        <div className="cchFiltrosFila">
          <span className="cchFiltrosEtiqueta">Cómo</span>
          <div className="cchChips" role="radiogroup" aria-label="Modalidad">
            <button type="button" role="radio" aria-checked={!filtros.modalidad} className={!filtros.modalidad ? "activo" : ""} onClick={() => cambiar({ modalidad: undefined })}>Todas</button>
            {CACHUELO.modalidadesServicio.map((m) => (
              <button type="button" key={m.id} role="radio" aria-checked={filtros.modalidad === m.id} className={filtros.modalidad === m.id ? "activo" : ""}
                title={m.detalle} onClick={() => cambiar({ modalidad: m.id })}>{m.icono} {m.id === "enLocal" ? "En su local" : m.nombre}</button>
            ))}
          </div>
        </div>
        {placeId && filtros.modalidad !== "aDistancia" && (
          <div className="cchFiltrosFila">
            <span className="cchFiltrosEtiqueta">Locales hasta</span>
            <div className="cchChips" role="radiogroup" aria-label="Distancia máxima de los locales">
              {RADIOS.map(([km, texto]) => (
                <button type="button" key={km} role="radio" aria-checked={radio === km} className={radio === km ? "activo" : ""} onClick={() => cambiar({ radio: km })}>{texto}</button>
              ))}
            </div>
          </div>
        )}
        <ChipsRubro valor={filtros.rubro ?? ""} alCambiar={(r) => cambiar({ rubro: r || undefined })} />
      </div>
      <AvisoRubro rubro={filtros.rubro} />
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {res && (
        <div className="cchResumen" aria-live="polite">
          <span>{res.total === 0 ? "Sin resultados" : `${res.total} ${res.total === 1 ? "servicio" : "servicios"}`}{res.origen.lugarTexto ? ` para ${res.origen.lugarTexto}` : ""}</span>
          {!res.origen.placeId && <span>· Elige un lugar para ver lo que atiende en tu zona.</span>}
        </div>
      )}
      {lista.length > 1 && res && !filtros.orden && <NotaOrden conLugar={!!res.origen.placeId} />}
      {!res && cargando ? <p id="loading">Buscando servicios…</p>
        : res && !lista.length
          ? <Vacio icono="🏪" gesto="piensa" titulo="No hay servicios con estos filtros"
            texto="Prueba con otra distancia, otra modalidad o quita la búsqueda. También puedes publicar lo que necesitas: lo verán los profesionales de tu zona.">
            {conSesion && <Link className="boton" to="/app/publicar">Publicar lo que necesito</Link>}
          </Vacio>
          : <div className="cchLista dos">{lista.map((x) => <TarjetaServicio key={x.id} s={x} />)}</div>}
      {res && lista.length < res.total && (
        <div className="cchMas"><button type="button" disabled={cargando} onClick={masPagina}>{cargando ? "Cargando…" : `Cargar más (${res.total - lista.length})`}</button></div>
      )}
      {res && (
        <div className="cchOcultos">
          <span>¿Tienes un negocio o un oficio? Ofrece tus servicios gratis: pagas una comisión solo cuando cierras un acuerdo.</span>
          <Link className="boton botonChico primary" to={conSesion ? "/app/mis-servicios" : "/registro?volver=/app/mis-servicios"}>Ofrecer mis servicios</Link>
        </div>
      )}
    </>
  );
}
