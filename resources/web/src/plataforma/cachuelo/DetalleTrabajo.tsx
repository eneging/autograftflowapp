import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CACHUELO, formaPago, modalidad, rubro, textoPresupuesto, tipo, urgencia, type Trabajo } from "../../../../shared/cachuelo";
import { formatoMinutos } from "../../../../shared/geo";
import { Avatar } from "../../componentes/Avatar";
import { Kusi, usarKusi } from "../../componentes/Kusi";
import { TARIFAS, formatoPrecio } from "../../../../shared/tarifas";
import { cachuelo } from "../api";
import { PortadaMarco } from "../Portada";
import { EnlaceRecargar } from "../Saldo";
import { usarSesion } from "../sesion";
import { BotonGuardar, Compartir, InsigniaCalificacion, InsigniaCercania, emojiRubro, hace } from "./comun";
import { BotonReportar } from "./confianza";
import { perfilProfesionalCompleto, usarCachuelo } from "./contexto";
import "../perfil.css";
import "./cachuelo.css";

/** «/t/:id»: un trabajo. Lo puede abrir cualquiera (se comparte por WhatsApp); con sesión, en el marco de la cuenta. */
export function DetalleTrabajo() {
  const { usuario } = usarSesion();
  if (usuario === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  return usuario ? <Detalle /> : <PortadaMarco libre><Detalle /></PortadaMarco>;
}

function Detalle() {
  const { id } = useParams();
  const [p, setP] = useSearchParams();
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const [t, setT] = useState<Trabajo | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const conKusi = usarKusi();
  const aviso = p.get("publicado") ? "publicado" : p.get("editado") ? "editado" : null;
  useEffect(() => {
    setT(null); setError("");
    cachuelo.trabajo(Number(id)).then(setT).catch((e) => setError((e as Error).message));
  }, [id]);
  if (error) {
    return (
      <div className="cchPerfil">
        <div className="afAlerta">{error}</div>
        <Link to={usuario ? "/app/explorar" : "/cachuelos"}>← Ver otros trabajos</Link>
      </div>
    );
  }
  if (!t) return <div className="card"><p id="loading">Cargando…</p></div>;

  async function cerrar() {
    if (!t || !confirm("¿Cerrar esta publicación? Ya no aparecerá a los profesionales.")) return;
    setOcupado(true);
    try { setT(await cachuelo.cerrar(t.id)); } catch (e) { alert((e as Error).message); } finally { setOcupado(false); }
  }
  async function eliminar() {
    if (!t || !confirm("¿Eliminar esta publicación? Esto no se puede deshacer.")) return;
    setOcupado(true);
    try { await cachuelo.eliminar(t.id); navegar("/app/mis-trabajos"); } catch (e) { alert((e as Error).message); setOcupado(false); }
  }

  const u = urgencia(t.urgencia), r = rubro(t.rubro), c = t.cercania, sol = t.solicitud;
  const explorar = `${usuario ? "/app/explorar" : "/cachuelos"}${sol ? "?ver=servicios" : ""}`;
  const fecha = t.fecha ? new Date(`${t.fecha}T12:00:00`).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }) : null;
  const visibilidad = CACHUELO.visibilidadDireccion.find((v) => v.id === t.direccionVisible);
  return (
    <div className="cchDetalle">
      <article className="cchDetalleCuerpo">
        <nav className="cchMigas" aria-label="Ruta">
          <Link to={explorar}>{sol ? "Servicios" : "Cachuelos"}</Link><span>/</span>
          <Link to={`${explorar}${sol ? "&" : "?"}rubro=${t.rubro}`}>{r?.emoji} {r?.nombre}</Link>
        </nav>
        {aviso && t.esMio && (
          <div className={`cchBanner${conKusi ? " cchBannerKusi" : ""}`} role="status">
            {/* Kusi celebra con confeti un par de segundos. */}
            <Kusi gesto="celebra" tam={60} />
            <strong>{aviso === "publicado" ? conKusi ? "¡Bacán! Tu cachuelo ya está publicado." : "✓ ¡Publicado!" : "✓ Cambios guardados."}</strong>
            <span>{aviso === "publicado" ? "Ya lo ven los profesionales de la zona. Compártelo para que llegue más rápido." : "Se ven al instante."}</span>
            <span className="cchEspacio" />
            <button type="button" className="botonChico" onClick={() => setP({}, { replace: true })}>Cerrar</button>
          </div>
        )}
        <div className="cchTrabajoInsignias">
          {sol ? <span className="cchPastilla lima">🛎️ {t.esMio ? "Tu solicitud" : "Solicitud"}</span>
            : t.esMio ? <span className="cchPastilla azul">Tu publicación</span> : <InsigniaCercania c={c} />}
          {t.estado === "cerrado" && <span className="cchPastilla gris">Cerrado</span>}
          {t.estado === "acordado" && <span className="cchPastilla verde">🤝 Con acuerdo</span>}
          {t.estado === "completado" && <span className="cchPastilla verde">✅ Completado</span>}
          {t.urgencia === "hoy" && t.estado === "publicado" && <span className="cchPastilla rojo">{u?.icono} Urgente</span>}
          <span className="cchPastilla">{tipo(t.tipo)?.nombre}</span>
          <span className="cchEspacio" />
          {!sol && <BotonGuardar t={t} />}
        </div>
        <h1><span aria-hidden>{emojiRubro(t.rubro)}</span> {t.titulo}</h1>
        <div className="cchDetallePrecio">{textoPresupuesto(t.presupuesto, t.formaPago)}</div>
        {t.descripcion ? <p className="cchDetalleTexto">{t.descripcion}</p> : <p className="cchTenue">Sin más detalles.</p>}
        <dl className="cchDatos">
          <div><dt>Modalidad</dt><dd>{modalidad(t.modalidad)?.nombre}</dd></div>
          <div><dt>Lugar</dt><dd>{t.modalidad === "remoto" ? "Remoto" : t.lugarTexto}</dd></div>
          {sol
            ? <div><dt>Solicitud a</dt><dd>{sol.servicioId ? <Link to={`/s/${sol.servicioId}`}>{sol.proveedor}</Link> : sol.proveedor}</dd></div>
            : t.modalidad !== "remoto" && <div><dt>Busca en</dt><dd>{t.alcanceTexto}</dd></div>}
          {c?.km != null && <div><dt>Distancia aproximada</dt><dd>{c.texto}{c.minutos ? ` · ${formatoMinutos(c.minutos)} en movilidad` : ""}</dd></div>}
          <div><dt>Para cuándo</dt><dd>{u?.icono} {u?.nombre}{fecha ? ` · ${fecha}` : ""}</dd></div>
          <div><dt>Pago</dt><dd>{formaPago(t.formaPago)?.nombre}</dd></div>
          {t.direccion && <div className="cchAncho"><dt>Dirección {t.esMio && visibilidad ? `(${visibilidad.icono} ${visibilidad.nombre.toLowerCase()})` : ""}</dt><dd>{t.direccion}</dd></div>}
        </dl>
        {c && !t.esMio && <p className="small cchTenue">La distancia es aproximada: se mide entre los centros de los distritos, nunca con la ubicación exacta de nadie.</p>}
      </article>

      <aside className="cchLado">
        <div className="cchCaja">
          <div className="cchProCabeza">
            <Avatar codigo={t.cliente.avatar} inicial={(t.cliente.nombre[0] || "C").toUpperCase()} tam={40} />
            <div className="cchProTexto"><strong>{t.esMio ? "Tú" : t.cliente.nombre}</strong><div className="cchCliente">Publicado {hace(t.publicadoEn)}</div>
              {!t.esMio && t.cliente.calificacion && <div className="small" title="Su calificación como cliente">Como cliente: <InsigniaCalificacion c={t.cliente.calificacion} /></div>}</div>
          </div>
          {t.esMio
            ? <>
              {sol ? <Link className="boton primary" to="/app/mensajes">💬 Tu conversación con {sol.proveedor}</Link>
                : t.interesados ? <Link className="boton primary" to="/app/mensajes">💬 {t.interesados} {t.interesados === 1 ? "profesional te escribió" : "profesionales te escribieron"}</Link>
                : t.estado === "publicado" && <p className="small cchTenue">Cuando un profesional te escriba, lo verás en «Mensajes». También puedes invitar a uno desde su perfil.</p>}
              {sol && <p className="small cchTenue">Es una solicitud privada: solo la ve {sol.proveedor}. Los cambios se conversan en el chat.</p>}
              <div className="pfBotones">
                {t.estado === "publicado" && !sol && <Link className="boton botonChico" to={`/app/publicar/${t.id}`}>✏️ Editar</Link>}
                {t.estado === "publicado" && <button type="button" className="botonChico" disabled={ocupado} onClick={cerrar}>✓ Cerrar</button>}
                {!t.interesados && <button type="button" className="botonChico danger" disabled={ocupado} onClick={eliminar}>Eliminar</button>}
              </div>
            </>
            : t.conversacionId
              ? <Link className="boton primary" to={`/app/mensajes/${t.conversacionId}`}>💬 Ir a la conversación</Link>
              : t.estado !== "publicado"
                ? <p className="cchProximamente">{t.estado === "completado" ? "Este trabajo ya se hizo." : "Este trabajo ya no recibe postulaciones."}</p>
                : usuario && !usuario.invitado
                  ? <Postular t={t} />
                  : <>
                  <p className="small">Crea tu cuenta gratis para guardar este trabajo y contactar a quien lo publicó.</p>
                  <Link className="boton primary" to={`/registro?volver=${encodeURIComponent(`/t/${t.id}`)}`}>Crear mi cuenta gratis</Link>
                  <Link className="boton botonChico" to={`/ingresar?volver=${encodeURIComponent(`/t/${t.id}`)}`}>Ya tengo cuenta</Link>
                </>}
        </div>
        {!sol && <div className="cchCaja">
          <h2>Compartir</h2>
          <Compartir ruta={`/t/${t.id}`} texto={`${t.titulo} · ${textoPresupuesto(t.presupuesto, t.formaPago)} · ${t.modalidad === "remoto" ? "Remoto" : t.lugarTexto}`} />
        </div>}
        {!t.esMio && usuario && !usuario.invitado && (
          <div className="cchReportarPie"><BotonReportar objeto={{ trabajoId: t.id }} que="esta publicación">⚑ Reportar esta publicación</BotonReportar></div>
        )}
      </aside>
    </div>
  );
}

/** El profesional se presenta y abre la conversación con el cliente. Hace falta tener saldo en la cuenta, pero no se gasta. */
function Postular({ t }: { t: Trabajo }) {
  const { perfil } = usarCachuelo();
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const c = TARIFAS.comision;
  const condiciones = <p className="small cchTenue">Escribir no gasta tu saldo. Si cierras un acuerdo, pagas una comisión del {c.porcentaje} % del precio (mínimo {formatoPrecio(c.minimo, usuario?.moneda ?? "PEN")}).</p>;
  if (perfil === undefined) return null;
  if (!perfilProfesionalCompleto(perfil) || perfil?.modo !== "profesional") {
    return (
      <>
        <p className="small">Para escribirle al cliente, activa tu perfil de profesional: tu oficio, rubro y dónde trabajas.</p>
        <Link className="boton primary" to="/app/perfil#cachuelo">Completar mi perfil</Link>
        {condiciones}
      </>
    );
  }
  if (t.requiereSaldo) {
    return (
      <>
        <p className="small">Para escribirle al cliente necesitas saldo en tu cuenta.</p>
        <Link className="boton primary" to="/app/saldo#recargar">Recargar saldo</Link>
        {condiciones}
      </>
    );
  }
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true); setError(null);
    try { navegar(`/app/mensajes/${(await cachuelo.postular(t.id, texto.trim())).id}`); }
    catch (err) { setError(err); setOcupado(false); }
  }
  return (
    <form className="cchPostular" onSubmit={enviar}>
      <label className="pfCampo"><span>Preséntate al cliente</span>
        <textarea rows={3} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder="Hola, soy gasfitero con 5 años de experiencia. Puedo ir hoy por la tarde…" /></label>
      {error !== null && <div className="afAlerta" role="alert">{(error as Error).message} <EnlaceRecargar error={error} /></div>}
      <button type="submit" className="primary" disabled={ocupado}>💬 Escribir al cliente</button>
      {condiciones}
    </form>
  );
}
