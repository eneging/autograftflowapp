import { useState, type MouseEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  CACHUELO, MODALIDADES_SERVICIO, formaPago, modalidadServicio, rubro, textoPrecioServicio, textoPresupuesto, tipo, urgencia, type Calificacion,
  type Cercania, type CercaniaServicio, type IdModalidadServicio, type IdRubro, type ProfesionalCercano, type Servicio, type Trabajo,
} from "../../../../shared/cachuelo";
import { FRANJAS, formatoKm, formatoMinutos } from "../../../../shared/geo";
import { Avatar } from "../../componentes/Avatar";
import { Kusi, usarKusi, type GestoKusi } from "../../componentes/Kusi";
import { cachuelo } from "../api";
import { usarSesion } from "../sesion";

/** «hace 5 min» · «hace 3 h» · «hace 2 días». */
export function hace(iso: string | null): string {
  if (!iso) return "";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 31) return `hace ${d} ${d === 1 ? "día" : "días"}`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" });
}

/** «¡Buen día, Ana!» según la hora. */
export function saludo(nombre: string) {
  const h = new Date().getHours();
  const primero = nombre.trim().split(/\s+/)[0] || "";
  return `${h < 12 ? "¡Buen día" : h < 19 ? "¡Buenas tardes" : "¡Buenas noches"}${primero ? `, ${primero}` : ""}!`;
}

export const emojiRubro = (id: string | null | undefined) => rubro(id)?.emoji ?? "✦";

/** Distancia o franja de un trabajo: «📍 En tu distrito», «🛵 A 3.2 km», «💻 Remoto». */
export function InsigniaCercania({ c }: { c: Cercania | null }) {
  if (!c) return null;
  const f = FRANJAS[c.franja];
  const tono = c.franja === "distrito" || c.franja === "cerca" ? "verde" : c.franja === "ciudad" ? "azul" : c.franja === "remoto" ? "morado" : "gris";
  return (
    <span className={`cchPastilla ${tono}`} title={`${f.texto}${c.minutos ? ` · ${formatoMinutos(c.minutos)} en movilidad` : ""}`}>
      {f.icono} {c.franja === "distrito" || c.franja === "remoto" ? c.texto : c.km != null ? formatoKm(c.km) : f.texto}
    </span>
  );
}

/** Corazón para guardar un trabajo; sin sesión, lleva a iniciar sesión y vuelve. */
export function BotonGuardar({ t, alCambiar }: { t: Trabajo; alCambiar?: (guardado: boolean) => void }) {
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const { pathname, search } = useLocation();
  const [guardado, setGuardado] = useState(t.guardado);
  const [ocupado, setOcupado] = useState(false);
  if (t.esMio) return null;
  async function cambiar(e: MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!usuario) { navegar(`/ingresar?volver=${encodeURIComponent(pathname + search)}`); return; }
    setOcupado(true);
    try {
      const r = await cachuelo.guardar(t.id, !guardado);
      setGuardado(r.guardado);
      alCambiar?.(r.guardado);
    } catch (err) { alert((err as Error).message); }
    finally { setOcupado(false); }
  }
  return (
    <button type="button" className={`cchGuardar ${guardado ? "si" : ""}`} onClick={cambiar} disabled={ocupado}
      aria-pressed={guardado} aria-label={guardado ? "Quitar de guardados" : "Guardar"} title={guardado ? "Quitar de guardados" : "Guardar"}>
      {guardado ? "♥" : "♡"}
    </button>
  );
}

/** Enlace para compartir un trabajo o un perfil (WhatsApp o copiar). */
export function Compartir({ ruta, texto }: { ruta: string; texto: string }) {
  const [copiado, setCopiado] = useState(false);
  const url = `${location.origin}${ruta}`;
  async function copiar() {
    try {
      if (navigator.share) { await navigator.share({ title: texto, url }); return; }
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* la persona canceló */ }
  }
  return (
    <span className="cchCompartir">
      <a className="boton botonChico" href={`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`} target="_blank" rel="noreferrer">💬 WhatsApp</a>
      <button type="button" className="botonChico" onClick={copiar}>{copiado ? "✓ Enlace copiado" : "🔗 Compartir enlace"}</button>
    </span>
  );
}

/** Tarjeta de un trabajo en el feed, en «mis trabajos» o en la portada. */
export function TarjetaTrabajo({ t, compacta = false, razones = true, pie, alGuardar }: {
  t: Trabajo; compacta?: boolean; razones?: boolean; pie?: ReactNode; alGuardar?: (guardado: boolean) => void;
}) {
  const u = urgencia(t.urgencia);
  const lugar = t.modalidad === "remoto" ? "Remoto" : t.lugarTexto;
  return (
    <article className={`cchTrabajo ${t.estado === "cerrado" || t.estado === "completado" ? "cerrado" : ""}`}>
      <div className="cchTrabajoInsignias">
        {t.solicitud ? <span className="cchPastilla lima">🛎️ {t.esMio ? "Tu solicitud" : "Solicitud de servicio"}</span>
          : t.esMio ? <span className="cchPastilla azul">Tu publicación</span> : <InsigniaCercania c={t.cercania} />}
        {t.estado === "cerrado" && <span className="cchPastilla gris">Cerrado</span>}
        {t.estado === "completado" && <span className="cchPastilla verde">✅ Completado</span>}
        {t.estado === "acordado" && <span className="cchPastilla verde">🤝 Con acuerdo</span>}
        {t.urgencia === "hoy" && t.estado === "publicado" && <span className="cchPastilla rojo">{u?.icono} Urgente</span>}
        <span className="cchEspacio" />
        <BotonGuardar t={t} alCambiar={alGuardar} />
      </div>
      <Link to={`/t/${t.id}`} className="cchTrabajoEnlace">
        <div className="cchTrabajoCabeza">
          <h3><span aria-hidden>{emojiRubro(t.rubro)}</span> {t.titulo}</h3>
          <div className="cchPrecio">{textoPresupuesto(t.presupuesto, t.formaPago)}</div>
        </div>
        <div className="cchCliente">{t.solicitud ? `🛎️ Solicitud a ${t.solicitud.proveedor}` : t.cliente.nombre} · {hace(t.publicadoEn)}</div>
        <div className="cchMeta">
          <span className="cchPastilla">{t.modalidad === "remoto" ? "💻" : "⌖"} {lugar}</span>
          {t.modalidad !== "remoto" && t.alcance !== "distrito" && !t.solicitud && <span className="cchPastilla" title={t.alcanceTexto}>◎ {t.alcanceTexto}</span>}
          <span className="cchPastilla">{tipo(t.tipo)?.nombre}</span>
          {t.modalidad === "hibrido" && <span className="cchPastilla">⇄ Híbrido</span>}
        </div>
        {!compacta && t.descripcion && <p className="cchDescripcion">{t.descripcion}</p>}
        {razones && t.razones.length > 0 && <div className="cchRazones">✦ {t.razones.slice(0, 3).join(" · ")}</div>}
      </Link>
      {pie && <div className="cchTrabajoPie">{pie}</div>}
    </article>
  );
}

/** «★ 4.8 (12 reseñas) · 15 trabajos» o «Sin reseñas aún». */
export function InsigniaCalificacion({ c, compacta = false }: { c: Calificacion | null | undefined; compacta?: boolean }) {
  if (!c) return null;
  const trabajos = c.completados > 0 ? `${c.completados} ${c.completados === 1 ? "trabajo" : "trabajos"}` : "";
  if (c.promedio == null) {
    return <span className="cchCalificacion vacia">{compacta ? (trabajos || "Nuevo") : `Sin reseñas aún${trabajos ? ` · ${trabajos}` : ""}`}</span>;
  }
  return (
    <span className="cchCalificacion" title={`${c.promedio} de 5 · ${c.total} ${c.total === 1 ? "reseña" : "reseñas"}${trabajos ? ` · ${trabajos} completados` : ""}`}>
      <b aria-hidden>★</b> <strong>{c.promedio.toFixed(1)}</strong>
      <span className="cchTenue"> ({c.total}{compacta ? "" : c.total === 1 ? " reseña" : " reseñas"})</span>
      {!compacta && trabajos && <span className="cchTenue"> · {trabajos}</span>}
    </span>
  );
}

/** Tarjeta de un profesional («Profesionales cerca de ti»). */
export function TarjetaProfesional({ p }: { p: ProfesionalCercano }) {
  return (
    <Link to={`/p/${p.id}`} className="cchTrabajo cchPro">
      <div className="cchProCabeza">
        <Avatar codigo={p.avatar} inicial={(p.nombre[0] || "P").toUpperCase()} tam={48} />
        <div className="cchProTexto">
          <h3>{p.nombre} {p.verificado && <span className="cchVerificado" title="Identidad verificada">✓</span>}</h3>
          <div className="cchCliente">{emojiRubro(p.rubro)} {p.oficio} · {p.lugarTexto}</div>
          <InsigniaCalificacion c={p.calificacion} />
        </div>
        {p.km != null && <span className={`cchPastilla ${p.km <= 5 ? "verde" : p.km <= 15 ? "azul" : "gris"}`}>📍 {formatoKm(p.km)}</span>}
      </div>
      {p.habilidades.length > 0 && <div className="cchMeta">{p.habilidades.slice(0, 4).map((h) => <span key={h} className="cchPastilla">{h}</span>)}</div>}
      {p.sobreMi && <p className="cchDescripcion">{p.sobreMi}</p>}
      <div className="cchCliente">{p.tarifaDesde != null ? <>Desde <strong>{textoPresupuesto(p.tarifaDesde, "fijo").replace(" por trabajo", "")}</strong></> : "Tarifa a convenir"}</div>
    </Link>
  );
}

/** Nombre de quien ofrece, con el ✓ si está verificado (un negocio solo aparece verificado). */
export function NombreProveedor({ p }: { p: Pick<Servicio["proveedor"], "nombre" | "tipo" | "verificado"> }) {
  return (
    <>
      {p.nombre}{" "}
      {p.verificado && <span className="cchVerificado" title={p.tipo === "negocio" ? "Negocio verificado" : "Identidad verificada"}>✓</span>}
    </>
  );
}

/** Por qué le sirve el servicio a quien busca: el local a cierta distancia, que va a su zona o que es a distancia. */
export function InsigniaCercaniaServicio({ c }: { c: CercaniaServicio | null }) {
  if (!c) return null;
  if (c.como.includes("enLocal")) return <InsigniaCercania c={{ ...c, rumbo: null, enArea: false }} />;
  if (c.como.includes("aDomicilio")) return <span className="cchPastilla verde" title="Atiende a domicilio en tu zona">🛵 Va a tu zona</span>;
  return <span className="cchPastilla morado" title="Lo atiende por videollamada, chat o correo">💻 A distancia</span>;
}

/** Las modalidades que ofrece: «💻 A distancia», «🛵 A domicilio», «🏪 En su local». */
export function PastillasModalidad({ m }: { m: Record<IdModalidadServicio, boolean> }) {
  return (
    <>
      {MODALIDADES_SERVICIO.filter((id) => m[id]).map((id) => {
        const x = modalidadServicio(id);
        return <span key={id} className="cchPastilla" title={x?.detalle}>{x?.icono} {id === "enLocal" ? "En su local" : x?.nombre}</span>;
      })}
    </>
  );
}

/** Lo que conviene saber de un rubro antes de pedir (las notarías: qué se puede hacer a distancia y qué no). */
export function AvisoRubro({ rubro: id }: { rubro: string | null | undefined }) {
  const avisos: Record<string, string> = CACHUELO.avisosRubro;
  const texto = id ? avisos[id] : undefined;
  return texto ? <p className="cchAvisoRubro" role="note"><span aria-hidden>{emojiRubro(id)}</span> {texto}</p> : null;
}

/** Tarjeta de un servicio (búsqueda, perfil público, otros servicios del mismo proveedor). */
export function TarjetaServicio({ s, conProveedor = true, pie }: { s: Servicio; conProveedor?: boolean; pie?: ReactNode }) {
  const p = s.proveedor;
  return (
    <article className="cchTrabajo cchServicio">
      <div className="cchTrabajoInsignias">
        {s.esMio ? <span className="cchPastilla azul">Tu servicio</span> : <InsigniaCercaniaServicio c={s.cercania} />}
        {p.tipo === "negocio" && <span className="cchPastilla lima">🏪 Negocio</span>}
        {s.estado === "pausado" && <span className="cchPastilla gris">Pausado</span>}
      </div>
      <Link to={`/s/${s.id}`} className="cchTrabajoEnlace">
        <div className="cchTrabajoCabeza">
          <h3><span aria-hidden>{emojiRubro(s.rubro)}</span> {s.titulo}</h3>
          <div className="cchPrecio">{textoPrecioServicio(s.precio, s.unidad, s.precioDesde)}</div>
        </div>
        {conProveedor && (
          <div className="cchServicioProveedor">
            <Avatar codigo={p.avatar} inicial={(p.nombre[0] || "S").toUpperCase()} tam={28} />
            <span><strong><NombreProveedor p={p} /></strong><span className="cchTenue"> · {p.oficio}{p.lugarTexto ? ` · ${p.lugarTexto}` : ""}</span></span>
          </div>
        )}
        {conProveedor && p.calificacion && <InsigniaCalificacion c={p.calificacion} compacta />}
        <div className="cchMeta">
          <PastillasModalidad m={s.modalidades} />
          {s.tiempo && <span className="cchPastilla gris">⏱ {s.tiempo}</span>}
        </div>
        {s.descripcion && <p className="cchDescripcion">{s.descripcion}</p>}
      </Link>
      {pie && <div className="cchTrabajoPie">{pie}</div>}
    </article>
  );
}

/** Chips de rubros («Todos» + los del catálogo). */
export function ChipsRubro({ valor, alCambiar }: { valor: IdRubro | ""; alCambiar: (r: IdRubro | "") => void }) {
  return (
    <div className="cchChips" role="group" aria-label="Rubros">
      <button type="button" className={valor === "" ? "activo" : ""} aria-pressed={valor === ""} onClick={() => alCambiar("")}>Todos</button>
      {CACHUELO.rubros.map((r) => (
        <button type="button" key={r.id} className={valor === r.id ? "activo" : ""} aria-pressed={valor === r.id} onClick={() => alCambiar(r.id as IdRubro)}>
          {r.emoji} {r.nombre}
        </button>
      ))}
    </div>
  );
}

/**
 * Una lista vacía. Kusi descansa por defecto (no hay nada por ahora), piensa si conviene cambiar los filtros, saluda
 * para empezar o se preocupa si algo no se puede. Oculta, vuelve el emoji.
 */
export function Vacio({ icono, titulo, texto, children, gesto = "duerme", sinKusi = false }: {
  icono: string; titulo: string; texto?: string; children?: ReactNode; gesto?: GestoKusi;
  /** Donde Kusi ya está de pie en la misma página: aquí va el ícono, para que no haya dos. */
  sinKusi?: boolean;
}) {
  const conKusi = usarKusi() && !sinKusi;
  return (
    <div className={`cchVacio${conKusi ? " cchVacioKusi" : ""}`}>
      {conKusi ? <Kusi gesto={gesto} tam={90} /> : <div className="cchVacioIcono" aria-hidden>{icono}</div>}
      <strong>{titulo}</strong>
      {texto && <p>{texto}</p>}
      {children}
    </div>
  );
}

export const textoForma = (id: string) => formaPago(id)?.nombre ?? "";
