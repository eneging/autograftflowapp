import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CACHUELO, rubro, type Acuerdo, type Calificacion, type Resena, type VerificacionAdmin } from "../../../shared/cachuelo";
import { InsigniaCalificacion } from "../plataforma/cachuelo/comun";
import { TarjetaResena } from "../plataforma/cachuelo/confianza";
import { CLAVE, accionAdmin, leerClave } from "./Admin";
import "../plataforma/perfil.css";
import "../plataforma/cachuelo/cachuelo.css";

/*
 * «/admin/cachuelo»: moderación de Cachuelo con la contraseña de administración. Los reportes llegan con su contexto
 * (la publicación, la conversación, el acuerdo, la reseña y las personas) y se resuelven con una respuesta para quien
 * reportó y, si corresponde, acciones: retirar la publicación, devolver la comisión, ocultar la reseña o suspender.
 * En «Verificaciones» se aprueban los negocios (y las personas que piden el ✓) antes de mostrarse en las búsquedas.
 */

type EstadoReporte = "recibido" | "resuelto" | "descartado";
interface FilaReporte {
  id: number; motivo: string; detalle: string | null; estado: EstadoReporte; quien: string; reportado: string | null; trabajo: string | null;
  objeto: "resena" | "acuerdo" | "conversacion" | "trabajo" | "perfil"; creadoEn: string; resueltoEn: string | null;
}
interface Lista { reportes: FilaReporte[]; hayMas: boolean; pagina: number; pendientes: number }
interface Persona {
  id: number; nombre: string; email: string | null; miembroDesde: string | null; suspendidoEn: string | null; suspension: string | null;
  reportesRecibidos: number; acuerdos: number; cancelados: number; calificacion: { profesional: Calificacion; cliente: Calificacion };
}
interface Detalle {
  reporte: { id: number; motivo: string; detalle: string | null; estado: EstadoReporte; respuesta: string | null; nota: string | null; acciones: string[]; creadoEn: string; resueltoEn: string | null };
  quien: Persona | null; reportado: Persona | null;
  trabajo: { id: number; titulo: string; descripcion: string | null; estado: string; lugarTexto: string; presupuesto: number | null; formaPago: string; publicadoEn: string } | null;
  acuerdo: (Acuerdo & { movimientoId: number | null }) | null;
  resena: Resena | null;
  mensajes: { id: number; tipo: string; texto: string | null; creadoEn: string; autor: string; propuesta: { total: number; formaPago: string; estado: string } | null; archivo: string | null }[];
}

const MOTIVOS: Record<string, string> = Object.fromEntries(CACHUELO.motivosReporte.map((m) => [m.id, m.nombre]));
const OBJETOS: Record<FilaReporte["objeto"], string> = { resena: "⭐ Reseña", acuerdo: "🤝 Acuerdo", conversacion: "💬 Conversación", trabajo: "📣 Publicación", perfil: "👤 Perfil" };
const ACCIONES: Record<string, string> = { retirar: "Publicación retirada", devolver: "Comisión devuelta", ocultar: "Reseña oculta", suspender: "Persona suspendida" };
const RESPUESTAS = [
  "Gracias por avisarnos: tomamos medidas sobre lo que reportaste.",
  "Revisamos el caso y devolvimos la comisión a tu saldo.",
  "Revisamos el caso y no encontramos una falta a las normas de Cachuelo.",
];
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const API = "/api/admin/cachuelo";

export function AdminCachuelo() {
  const [vista, setVista] = useState<"reportes" | "verificaciones">(() => (location.hash === "#verificaciones" ? "verificaciones" : "reportes"));
  const [clave, setClave] = useState(leerClave);
  const [entrada, setEntrada] = useState("");
  const [estado, setEstado] = useState<EstadoReporte | "todos">("recibido");
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<Lista | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    if (!clave) return;
    try {
      setLista(await accionAdmin<Lista>(clave, `${API}/reportes?estado=${estado}&pagina=${pagina}`));
      setError("");
      try { sessionStorage.setItem(CLAVE, clave); } catch { /* sin almacenamiento */ }
    } catch (e) {
      setError((e as Error).message);
      if (/contraseña|autoriz|401/i.test((e as Error).message)) { setClave(""); try { sessionStorage.removeItem(CLAVE); } catch { /* */ } }
    }
  }, [clave, estado, pagina]);
  useEffect(() => { cargar(); }, [cargar]);

  if (!clave) {
    return (
      <form className="tarjeta angosta" onSubmit={(e: FormEvent) => { e.preventDefault(); setClave(entrada); }}>
        <h1>Moderación de Cachuelo</h1>
        <label className="campo ancho-completo">
          <span className="campo-etiqueta">Contraseña de administración</span>
          <input type="password" value={entrada} onChange={(e) => setEntrada(e.target.value)} autoFocus autoComplete="current-password" />
        </label>
        {error && <div className="alerta error-bloque">{error}</div>}
        <div className="acciones"><button className="boton-principal">Entrar</button></div>
      </form>
    );
  }

  return (
    <div className="cchPagina cchModeracion">
      <div className="cchCabeza">
        <div>
          <h1>Moderación de Cachuelo</h1>
          <p>{lista ? `${lista.pendientes} ${lista.pendientes === 1 ? "reporte espera" : "reportes esperan"} revisión.` : "Cargando…"} <Link to="/admin">← Administración</Link></p>
        </div>
        <div className="pfBotones">
          {vista === "reportes" && <select value={estado} onChange={(e) => { setEstado(e.target.value as EstadoReporte | "todos"); setPagina(1); setAbierto(null); }} aria-label="Estado">
            <option value="recibido">Por revisar</option>
            <option value="resuelto">Resueltos</option>
            <option value="descartado">Descartados</option>
            <option value="todos">Todos</option>
          </select>}
          <button type="button" className="botonChico" onClick={() => { setClave(""); try { sessionStorage.removeItem(CLAVE); } catch { /* */ } }}>Salir</button>
        </div>
      </div>
      <div className="cchPestanas" role="tablist">
        <button type="button" role="tab" aria-selected={vista === "reportes"} className={vista === "reportes" ? "activo" : ""}
          onClick={() => { setVista("reportes"); history.replaceState(null, "", "#reportes"); }}>🛡️ Reportes</button>
        <button type="button" role="tab" aria-selected={vista === "verificaciones"} className={vista === "verificaciones" ? "activo" : ""}
          onClick={() => { setVista("verificaciones"); history.replaceState(null, "", "#verificaciones"); }}>✓ Verificaciones</button>
      </div>
      {error && <div className="afAlerta">{error}</div>}
      {vista === "verificaciones" ? <Verificaciones clave={clave} /> : <div className="cchModeracionRejilla">
        <section className="cchCaja cchModeracionLista" aria-label="Reportes">
          {!lista ? <p id="loading">Cargando…</p>
            : !lista.reportes.length ? <p className="cchTenue">No hay reportes {estado === "recibido" ? "por revisar" : "aquí"}. 🎉</p>
              : <ul>
                {lista.reportes.map((r) => (
                  <li key={r.id}>
                    <button type="button" className={`cchReporteFila ${abierto === r.id ? "activa" : ""}`} onClick={() => setAbierto(r.id)} aria-current={abierto === r.id}>
                      <span className="cchConversacionFila"><strong>#{r.id} · {MOTIVOS[r.motivo] ?? r.motivo}</strong><span className="cchTenue small">{fecha(r.creadoEn)}</span></span>
                      <span className="small">{OBJETOS[r.objeto]}{r.trabajo ? `: ${r.trabajo}` : ""}</span>
                      <span className="small cchTenue">{r.quien} → {r.reportado ?? "—"}</span>
                      {r.estado !== "recibido" && <span className={`cchPastilla ${r.estado === "resuelto" ? "verde" : "gris"}`}>{r.estado === "resuelto" ? "Resuelto" : "Descartado"}</span>}
                    </button>
                  </li>
                ))}
              </ul>}
          {lista && (lista.pagina > 1 || lista.hayMas) && (
            <div className="pfBotones">
              <button type="button" className="botonChico" disabled={lista.pagina <= 1} onClick={() => setPagina((p) => p - 1)}>← Anteriores</button>
              <button type="button" className="botonChico" disabled={!lista.hayMas} onClick={() => setPagina((p) => p + 1)}>Siguientes →</button>
            </div>
          )}
        </section>
        <section className="cchModeracionDetalle" aria-label="Detalle del reporte">
          {abierto
            ? <DetalleReporte key={abierto} clave={clave} id={abierto} alCambiar={cargar} />
            : <div className="cchChatVacio"><span aria-hidden>🛡️</span><p>Elige un reporte para revisarlo.</p></div>}
        </section>
      </div>}
    </div>
  );
}

type EstadoVerificacion = "pendiente" | "aprobada" | "rechazada" | "todas";
interface ListaVerificaciones { perfiles: VerificacionAdmin[]; hayMas: boolean; pagina: number; pendientes: number }
const ESTADOS_VERIFICACION: Record<string, [string, string]> = { pendiente: ["⏳ Por revisar", "azul"], aprobada: ["✓ Aprobada", "verde"], rechazada: ["Rechazada", "rojo"] };

/** Pedidos de verificación: un negocio no aparece en las búsquedas hasta que se aprueba. */
function Verificaciones({ clave }: { clave: string }) {
  const [estado, setEstado] = useState<EstadoVerificacion>("pendiente");
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<ListaVerificaciones | null>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try { setLista(await accionAdmin<ListaVerificaciones>(clave, `${API}/verificaciones?estado=${estado}&pagina=${pagina}`)); setError(""); }
    catch (e) { setError((e as Error).message); }
  }, [clave, estado, pagina]);
  useEffect(() => { cargar(); }, [cargar]);
  return (
    <div className="cchLista">
      <div className="pfBotones">
        <select value={estado} onChange={(e) => { setEstado(e.target.value as EstadoVerificacion); setPagina(1); }} aria-label="Estado de la verificación">
          <option value="pendiente">Por revisar</option>
          <option value="aprobada">Aprobadas</option>
          <option value="rechazada">Rechazadas</option>
          <option value="todas">Todas</option>
        </select>
        {lista && <span className="small cchTenue">{lista.pendientes} {lista.pendientes === 1 ? "pedido espera" : "pedidos esperan"} revisión.</span>}
      </div>
      {error && <div className="afAlerta">{error}</div>}
      {!lista ? <p id="loading">Cargando…</p>
        : !lista.perfiles.length ? <p className="cchTenue">No hay pedidos {estado === "pendiente" ? "por revisar" : "aquí"}. 🎉</p>
        : lista.perfiles.map((p) => <FilaVerificacion key={`${p.id}-${p.estado}`} clave={clave} p={p} alResolver={cargar} />)}
      {lista && (lista.pagina > 1 || lista.hayMas) && (
        <div className="pfBotones">
          <button type="button" className="botonChico" disabled={lista.pagina <= 1} onClick={() => setPagina((x) => x - 1)}>← Anteriores</button>
          <button type="button" className="botonChico" disabled={!lista.hayMas} onClick={() => setPagina((x) => x + 1)}>Siguientes →</button>
        </div>
      )}
    </div>
  );
}

function FilaVerificacion({ clave, p, alResolver }: { clave: string; p: VerificacionAdmin; alResolver: () => void }) {
  const [nota, setNota] = useState(p.nota ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [texto, tono] = ESTADOS_VERIFICACION[p.estado ?? ""] ?? ["Sin pedir", "gris"];
  const r = rubro(p.rubro);
  async function resolver(aprobar: boolean) {
    setOcupado(true); setError("");
    try { await accionAdmin(clave, `${API}/verificaciones/${p.id}`, { aprobar, nota: nota.trim() }); alResolver(); }
    catch (e) { setError((e as Error).message); setOcupado(false); }
  }
  return (
    <article className="cchCaja">
      <div className="cchCajaCabeza">
        <h2>{p.tipo === "negocio" ? "🏪" : "🙋"} {p.nombreNegocio ?? p.nombre}{p.verificado ? " ✓" : ""}</h2>
        <span className={`cchPastilla ${tono}`}>{texto}</span>
      </div>
      <dl className="cchDatos">
        <div><dt>Persona</dt><dd>{p.nombre}{p.email ? ` · ${p.email}` : ""}</dd></div>
        {p.tipo === "negocio" && (
          <div><dt>RUC</dt><dd>{p.ruc ?? "—"}{p.ruc && <> · <a href="https://e-consultaruc.sunat.gob.pe/cl-ti-itmrconsruc/FrameCriterioBusquedaWeb.jsp" target="_blank" rel="noreferrer">Consultar en SUNAT</a></>}</dd></div>
        )}
        <div><dt>Oficio</dt><dd>{r?.emoji} {p.oficio ?? "—"}</dd></div>
        <div><dt>Lugar</dt><dd>{p.lugarTexto ?? "—"}</dd></div>
        {p.direccion && <div><dt>Dirección</dt><dd>{p.direccion} ({p.direccionVisible})</dd></div>}
        {p.telefono && <div><dt>Teléfono</dt><dd><a href={`tel:${p.telefono}`}>{p.telefono}</a></dd></div>}
        {p.horario && <div><dt>Horario</dt><dd>{p.horario}</dd></div>}
        <div><dt>Servicios</dt><dd>{p.servicios}</dd></div>
        <div><dt>Pedida</dt><dd>{fecha(p.pedidaEn)}</dd></div>
        {p.verificadoEn && <div><dt>Verificada</dt><dd>{fecha(p.verificadoEn)}</dd></div>}
        {p.suspendido && <div><dt>Cuenta</dt><dd>⚠ Suspendida de Cachuelo</dd></div>}
        <div className="cchAncho"><dt>Cómo comprobarlo</dt><dd className="cchDetalleTexto">{p.detalle ?? "—"}</dd></div>
      </dl>
      <label className="pfCampo">Nota para la persona (obligatoria al rechazar)
        <input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} placeholder="Ej. El RUC no figura activo en SUNAT: envíanos tu ficha RUC." />
      </label>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="pfBotones">
        <button type="button" className="primary" disabled={ocupado} onClick={() => resolver(true)}>✓ Aprobar</button>
        <button type="button" className="danger" disabled={ocupado || !nota.trim()} onClick={() => resolver(false)}>Rechazar</button>
        {(p.verificado || p.tipo !== "negocio") && <Link className="boton botonChico" to={`/p/${p.id}`} target="_blank">Ver perfil público</Link>}
      </div>
    </article>
  );
}

function DetalleReporte({ clave, id, alCambiar }: { clave: string; id: number; alCambiar: () => void }) {
  const [d, setD] = useState<Detalle | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    accionAdmin<Detalle>(clave, `${API}/reportes/${id}`).then(setD).catch((e) => setError((e as Error).message));
  }, [clave, id]);
  async function suspension(p: Persona, suspender: boolean) {
    const motivo = suspender ? prompt(`Motivo de la suspensión de ${p.nombre} (se le muestra):`, "Incumplir las normas de Cachuelo") : "";
    if (suspender && motivo === null) return;
    if (!suspender && !confirm(`¿Levantar la suspensión de ${p.nombre}?`)) return;
    try {
      await accionAdmin(clave, `${API}/usuarios/${p.id}/suspension`, { suspender, motivo });
      setD(await accionAdmin<Detalle>(clave, `${API}/reportes/${id}`));
      alCambiar();
    } catch (e) { alert((e as Error).message); }
  }
  if (error) return <div className="afAlerta">{error}</div>;
  if (!d) return <p id="loading">Cargando…</p>;
  const { reporte: r, trabajo: t, acuerdo: a } = d;
  return (
    <div className="cchModeracionCuerpo">
      <div className="cchCaja">
        <div className="cchCajaCabeza">
          <h2>#{r.id} · {MOTIVOS[r.motivo] ?? r.motivo}</h2>
          <span className={`cchPastilla ${r.estado === "recibido" ? "rojo" : r.estado === "resuelto" ? "verde" : "gris"}`}>{r.estado === "recibido" ? "Por revisar" : r.estado === "resuelto" ? "Resuelto" : "Descartado"}</span>
        </div>
        <p className="cchTenue small">Recibido el {fecha(r.creadoEn)}{r.resueltoEn ? ` · revisado el ${fecha(r.resueltoEn)}` : ""}</p>
        {r.detalle ? <p className="cchDetalleTexto">{r.detalle}</p> : <p className="cchTenue">Sin detalle.</p>}
        {r.estado !== "recibido" && (
          <>
            {r.respuesta && <p><strong>Respuesta enviada:</strong> {r.respuesta}</p>}
            {r.nota && <p className="small"><strong>Nota interna:</strong> {r.nota}</p>}
            {r.acciones.length > 0 && <div className="cchMeta">{r.acciones.map((x) => <span key={x} className="cchPastilla azul">{ACCIONES[x] ?? x}</span>)}</div>}
          </>
        )}
      </div>

      <div className="cchModeracionPersonas">
        {d.quien && <TarjetaPersona titulo="Quién reportó" p={d.quien} />}
        {d.reportado && <TarjetaPersona titulo="Persona reportada" p={d.reportado} alSuspender={(s) => suspension(d.reportado!, s)} />}
      </div>

      {t && (
        <div className="cchCaja">
          <div className="cchCajaCabeza"><h2>📣 {t.titulo}</h2><a href={`/t/${t.id}`} target="_blank" rel="noreferrer">Abrir</a></div>
          <p className="small cchTenue">Estado: {t.estado} · {t.lugarTexto} · {t.presupuesto != null ? `S/ ${t.presupuesto.toFixed(2)}` : "A convenir"} · publicado el {fecha(t.publicadoEn)}</p>
          {t.descripcion && <p className="cchDetalleTexto">{t.descripcion}</p>}
        </div>
      )}
      {a && (
        <div className="cchCaja">
          <h2>🤝 Acuerdo #{a.id}: {a.estado}</h2>
          <dl className="cchDatos">
            <div><dt>Precio</dt><dd>S/ {a.precio.toFixed(2)}</dd></div>
            <div><dt>Comisión</dt><dd>{a.comision != null ? `S/ ${a.comision.toFixed(2)}` : "—"}{a.cobradoEn ? ` · cobrada el ${fecha(a.cobradoEn)}` : " · no cobrada"}{a.devuelto ? " · devuelta" : ""}</dd></div>
            <div><dt>Iniciado</dt><dd>{fecha(a.iniciadoEn)}</dd></div>
            <div><dt>Terminado</dt><dd>{fecha(a.entregadoEn)}</dd></div>
            <div><dt>Completado</dt><dd>{a.completadoEn ? `${fecha(a.completadoEn)} (${a.completadoPor})` : "—"}</dd></div>
            <div><dt>Cancelado</dt><dd>{a.canceladoEn ? `${fecha(a.canceladoEn)} por ${a.canceladoPor}${a.motivo ? `: «${a.motivo}»` : ""}` : "—"}</dd></div>
          </dl>
        </div>
      )}
      {d.resena && <div className="cchCaja"><h2>⭐ Reseña reportada</h2><TarjetaResena r={d.resena} /></div>}
      {d.mensajes.length > 0 && (
        <details className="cchCaja cchModeracionMensajes" open={r.estado === "recibido"}>
          <summary><strong>💬 Conversación ({d.mensajes.length} {d.mensajes.length === 1 ? "mensaje" : "mensajes"}, los últimos 150)</strong></summary>
          <ol>
            {d.mensajes.map((m) => (
              <li key={m.id} className={m.tipo === "sistema" ? "sistema" : ""}>
                <span className="cchTenue small">{fecha(m.creadoEn)} · {m.autor}</span>
                <span>{m.propuesta ? `💲 Propuesta S/ ${m.propuesta.total.toFixed(2)} (${m.propuesta.estado})${m.texto ? ` — ${m.texto}` : ""}` : m.archivo ? `📎 ${m.archivo}` : m.texto}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {r.estado === "recibido" && <Resolver clave={clave} d={d} alResolver={(n) => { setD(n); alCambiar(); }} />}
    </div>
  );
}

function TarjetaPersona({ titulo, p, alSuspender }: { titulo: string; p: Persona; alSuspender?: (suspender: boolean) => void }) {
  return (
    <div className="cchCaja">
      <span className="cchTenue small">{titulo}</span>
      <strong>{p.nombre} <span className="cchTenue small">#{p.id}</span></strong>
      {p.email && <span className="small">{p.email}</span>}
      <span className="small cchTenue">Desde {fecha(p.miembroDesde)} · {p.acuerdos} acuerdos · {p.cancelados} cancelados · {p.reportesRecibidos} reportes recibidos</span>
      <span className="small">Profesional: <InsigniaCalificacion c={p.calificacion.profesional} /></span>
      <span className="small">Cliente: <InsigniaCalificacion c={p.calificacion.cliente} /></span>
      {p.suspendidoEn && <span className="cchSuspendida small">⛔ Suspendida desde el {fecha(p.suspendidoEn)}: {p.suspension}</span>}
      {alSuspender && (
        <div className="pfBotones">
          {p.suspendidoEn
            ? <button type="button" className="botonChico" onClick={() => alSuspender(false)}>Levantar la suspensión</button>
            : <button type="button" className="botonChico danger" onClick={() => alSuspender(true)}>Suspender de Cachuelo</button>}
        </div>
      )}
    </div>
  );
}

function Resolver({ clave, d, alResolver }: { clave: string; d: Detalle; alResolver: (n: Detalle) => void }) {
  const [estado, setEstado] = useState<"resuelto" | "descartado">("resuelto");
  const [respuesta, setRespuesta] = useState("");
  const [nota, setNota] = useState("");
  const [acciones, setAcciones] = useState<Record<string, boolean>>({});
  const [motivoSuspension, setMotivoSuspension] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const posibles: [string, string, boolean][] = [
    ["retirar", "Retirar la publicación", !!d.trabajo && d.trabajo.estado === "publicado"],
    ["devolver", `Devolver la comisión${d.acuerdo?.comision != null ? ` (S/ ${d.acuerdo.comision.toFixed(2)})` : ""} al profesional`, !!d.acuerdo?.cobradoEn && !d.acuerdo.devuelto],
    ["ocultar", "Ocultar la reseña", !!d.resena && !d.resena.oculta],
    ["suspender", `Suspender a ${d.reportado?.nombre ?? "la persona reportada"} de Cachuelo`, !!d.reportado && !d.reportado.suspendidoEn],
  ];
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!respuesta.trim()) { setError("Escribe la respuesta para quien reportó"); return; }
    const elegidas = estado === "resuelto" ? Object.keys(acciones).filter((k) => acciones[k]) : [];
    if (elegidas.length && !confirm(`Se hará: ${elegidas.map((k) => posibles.find((p) => p[0] === k)?.[1]).join(", ")}. ¿Seguir?`)) return;
    setOcupado(true); setError("");
    try {
      alResolver(await accionAdmin<Detalle>(clave, `${API}/reportes/${d.reporte.id}/resolver`, {
        estado, respuesta: respuesta.trim(), nota: nota.trim() || null,
        ...Object.fromEntries(elegidas.map((k) => [k, true])), ...(acciones.suspender && motivoSuspension.trim() ? { motivoSuspension: motivoSuspension.trim() } : {}),
      }));
    } catch (err) { setError((err as Error).message); }
    finally { setOcupado(false); }
  }
  return (
    <form className="cchCaja cchResolver" onSubmit={enviar}>
      <h2>Resolver</h2>
      <div className="cchChips" role="radiogroup" aria-label="Resultado">
        <button type="button" role="radio" aria-checked={estado === "resuelto"} className={estado === "resuelto" ? "activo" : ""} onClick={() => setEstado("resuelto")}>✓ Resolver</button>
        <button type="button" role="radio" aria-checked={estado === "descartado"} className={estado === "descartado" ? "activo" : ""} onClick={() => setEstado("descartado")}>Descartar</button>
      </div>
      {estado === "resuelto" && (
        <fieldset className="cchAccionesModeracion">
          <legend className="small">Acciones (opcionales)</legend>
          {posibles.filter(([, , ok]) => ok).map(([k, texto]) => (
            <label key={k} className="cchCasilla"><input type="checkbox" checked={!!acciones[k]} onChange={(e) => setAcciones({ ...acciones, [k]: e.target.checked })} /> {texto}</label>
          ))}
          {!posibles.some(([, , ok]) => ok) && <span className="small cchTenue">No hay acciones posibles para este reporte.</span>}
          {acciones.suspender && (
            <label className="pfCampo"><span>Motivo de la suspensión (lo verá la persona)</span>
              <input value={motivoSuspension} maxLength={200} onChange={(e) => setMotivoSuspension(e.target.value)} placeholder="Incumplir las normas de Cachuelo" /></label>
          )}
        </fieldset>
      )}
      <label className="pfCampo"><span>Respuesta para quien reportó (le llega a su campana)</span>
        <textarea rows={3} maxLength={500} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} required /></label>
      <div className="cchMeta">{RESPUESTAS.map((x) => <button key={x} type="button" className="botonChico" onClick={() => setRespuesta(x)}>{x.slice(0, 38)}…</button>)}</div>
      <label className="pfCampo"><span>Nota interna (no la ve nadie más)</span>
        <textarea rows={2} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="pfBotones"><button type="submit" className="primary" disabled={ocupado}>{estado === "resuelto" ? "Resolver el reporte" : "Descartar el reporte"}</button></div>
    </form>
  );
}
