import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  CACHUELO, MODALIDADES_SERVICIO, modalidadServicio, rubro, textoPrecioServicio, unidadServicio, type DetalleServicio as Detalle,
  type IdModalidadServicio, type IdUrgencia,
} from "../../../../shared/cachuelo";
import { formatoMinutos, type Ubicacion } from "../../../../shared/geo";
import { TARIFAS, formatoPrecio } from "../../../../shared/tarifas";
import { Avatar } from "../../componentes/Avatar";
import { ErrorApi, cachuelo, plataforma, type FilaDocumento } from "../api";
import { PortadaMarco } from "../Portada";
import { usarSesion } from "../sesion";
import { AvisoRubro, Compartir, InsigniaCalificacion, InsigniaCercaniaServicio, NombreProveedor, TarjetaServicio, emojiRubro } from "./comun";
import { BotonReportar } from "./confianza";
import { usarCachuelo } from "./contexto";
import { elegirParaLegalizar, leerParaLegalizar } from "./legalizar";
import { SelectorLugar } from "./lugar";
import "../perfil.css";
import "./cachuelo.css";

/** «/s/:id»: un servicio. Lo puede abrir cualquiera (se comparte por WhatsApp); para solicitarlo hace falta la cuenta. */
export function DetalleServicio() {
  const { usuario } = usarSesion();
  if (usuario === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  return usuario ? <Pagina /> : <PortadaMarco libre><Pagina /></PortadaMarco>;
}

/** Cómo atiende, contado a quien busca. */
function textoModalidad(m: IdModalidadServicio, s: Detalle) {
  const p = s.proveedor;
  if (m === "aDistancia") return "Por videollamada, chat o correo: no necesitas ir.";
  if (m === "aDomicilio") return p.radioKm > 0 ? `Va hasta ${p.radioKm} km de ${p.lugarTexto ?? "su zona"}.` : "Va a domicilio sin límite de distancia.";
  return p.direccion ? `En ${p.direccion}, ${p.lugarTexto ?? ""}.` : `En ${p.lugarTexto ?? "su local"}: la dirección exacta te la da en la conversación.`;
}

function Pagina() {
  const { id } = useParams();
  const { usuario } = usarSesion();
  const [s, setS] = useState<Detalle | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setS(null); setError("");
    cachuelo.servicio(Number(id)).then(setS).catch((e) => setError((e as Error).message));
  }, [id]);
  const volver = usuario ? "/app/explorar?ver=servicios" : "/cachuelos?ver=servicios";
  if (error) {
    return (
      <div className="cchPerfil">
        <div className="afAlerta">{error}</div>
        <Link to={volver}>← Ver otros servicios</Link>
      </div>
    );
  }
  if (!s) return <div className="card"><p id="loading">Cargando…</p></div>;

  const p = s.proveedor, r = rubro(s.rubro), c = s.cercania;
  const conSesion = !!usuario && !usuario.invitado;
  const precio = textoPrecioServicio(s.precio, s.unidad, s.precioDesde);
  const fueraDeZona = !!c && s.modalidades.aDomicilio && !c.como.includes("aDomicilio");
  const irAlFormulario = () => document.getElementById("solicitar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="cchDetalle">
      <article className="cchDetalleCuerpo">
        <nav className="cchMigas" aria-label="Ruta">
          <Link to={volver}>Servicios</Link><span>/</span>
          <Link to={`${volver}&rubro=${s.rubro}`}>{r?.emoji} {r?.nombre}</Link>
        </nav>
        {s.aviso && (
          <div className="cchOcultos" role="status">
            <span>{s.aviso}</span>
            <Link className="boton botonChico" to={s.aviso.includes("negocio") ? "/app/perfil#verificacion" : "/app/mis-servicios"}>
              {s.aviso.includes("negocio") ? "Ver la verificación" : "Ir a Mis servicios"}
            </Link>
          </div>
        )}
        <div className="cchTrabajoInsignias">
          {s.esMio ? <span className="cchPastilla azul">Tu servicio</span> : <InsigniaCercaniaServicio c={c} />}
          {p.tipo === "negocio" && p.verificado && <span className="cchPastilla lima">🏪 Negocio verificado</span>}
          {s.estado === "pausado" && <span className="cchPastilla gris">Pausado</span>}
        </div>
        <h1><span aria-hidden>{emojiRubro(s.rubro)}</span> {s.titulo}</h1>
        <div className="cchDetallePrecio">{precio}</div>
        {s.descripcion && <p className="cchDetalleTexto">{s.descripcion}</p>}

        <div className="cchModalidades" role="list" aria-label="Cómo atiende">
          {MODALIDADES_SERVICIO.filter((m) => s.modalidades[m]).map((m) => {
            const x = modalidadServicio(m);
            const sirve = !!c?.como.includes(m);
            return (
              <div key={m} role="listitem" className={`cchModalidad${sirve ? " sirve" : ""}`}>
                <span className="cchModalidadIcono" aria-hidden>{x?.icono}</span>
                <span><strong>{m === "enLocal" ? "En su local" : x?.nombre}</strong><small>{textoModalidad(m, s)}</small></span>
              </div>
            );
          })}
        </div>
        {fueraDeZona && <p className="small cchTenue">Tu lugar queda fuera de su zona de atención a domicilio.</p>}

        <dl className="cchDatos">
          {s.tiempo && <div><dt>Tiempo</dt><dd>⏱ {s.tiempo}</dd></div>}
          {p.horario && <div><dt>Horario</dt><dd>🕘 {p.horario}</dd></div>}
          <div><dt>Lugar</dt><dd>{p.lugarTexto}</dd></div>
          {c?.km != null && c.como.includes("enLocal") && (
            <div><dt>Distancia aproximada</dt><dd>{c.texto}{c.minutos ? ` · ${formatoMinutos(c.minutos)} en movilidad` : ""}</dd></div>
          )}
          {s.precio != null && <div><dt>Cobra</dt><dd>{s.precioDesde ? "Desde " : ""}{unidadServicio(s.unidad)?.nombre}</dd></div>}
          {s.requisitos && <div className="cchAncho"><dt>Qué necesitas tener o llevar</dt><dd className="cchDetalleTexto">{s.requisitos}</dd></div>}
        </dl>
        <AvisoRubro rubro={s.rubro} />
        {c && !s.esMio && <p className="small cchTenue">La distancia es aproximada: se mide entre los centros de los distritos, nunca con la ubicación exacta de nadie.</p>}

        {!s.esMio && conSesion && !s.conversacionId && (
          <section id="solicitar" className="cchCaja cchSolicitar" aria-labelledby="cchSolicitarTitulo">
            <h2 id="cchSolicitarTitulo">🛎️ Solicitar este servicio</h2>
            <Solicitar s={s} />
          </section>
        )}

        {s.otros.length > 0 && (
          <section className="cchOtros" aria-labelledby="cchOtros">
            <h2 id="cchOtros">Otros servicios de {p.nombre}</h2>
            <div className="cchLista dos">{s.otros.map((o) => <TarjetaServicio key={o.id} s={o} conProveedor={false} />)}</div>
          </section>
        )}
      </article>

      <aside className="cchLado">
        <div className="cchCaja">
          <Link to={`/p/${p.id}`} className="cchProCabeza cchEnlaceLimpio">
            <Avatar codigo={p.avatar} inicial={(p.nombre[0] || "S").toUpperCase()} tam={44} />
            <div className="cchProTexto">
              <strong><NombreProveedor p={p} /></strong>
              <div className="cchCliente">{emojiRubro(s.rubro)} {p.oficio}</div>
              <InsigniaCalificacion c={p.calificacion} compacta />
            </div>
          </Link>
          {p.miembroDesde && <p className="small cchTenue">En Cachuelo desde {new Date(p.miembroDesde).toLocaleDateString("es", { month: "long", year: "numeric" })}</p>}
          {s.esMio
            ? <>
              <p className="small">Así ven tu servicio los clientes.</p>
              <Link className="boton primary" to="/app/mis-servicios">✏️ Editar en Mis servicios</Link>
            </>
            : s.conversacionId
              ? <Link className="boton primary" to={`/app/mensajes/${s.conversacionId}`}>💬 Ir a tu solicitud</Link>
              : conSesion
                ? <button type="button" className="primary" onClick={irAlFormulario}>🛎️ Solicitar este servicio</button>
                : <>
                  <p className="small">Crea tu cuenta gratis para solicitar este servicio y conversar con {p.nombre}.</p>
                  <Link className="boton primary" to={`/registro?volver=${encodeURIComponent(`/s/${s.id}`)}`}>Crear mi cuenta gratis</Link>
                  <Link className="boton botonChico" to={`/ingresar?volver=${encodeURIComponent(`/s/${s.id}`)}`}>Ya tengo cuenta</Link>
                </>}
          <Link className="boton botonChico" to={`/p/${p.id}`}>{p.tipo === "negocio" ? "Ver el perfil del negocio" : "Ver su perfil"} →</Link>
        </div>
        <div className="cchCaja">
          <h2>Compartir</h2>
          <Compartir ruta={`/s/${s.id}`} texto={`${s.titulo} · ${precio} · ${p.nombre}`} />
        </div>
        {!s.esMio && conSesion && (
          <div className="cchReportarPie"><BotonReportar objeto={{ perfilId: p.id }} que="este servicio">⚑ Reportar este servicio</BotonReportar></div>
        )}
      </aside>
    </div>
  );
}

const MENSAJES: Record<string, string> = {
  tramites: "Hola, necesito legalizar mi firma en una carta poder. ¿Qué día puedo ir y qué debo llevar?",
  talleres: "Hola, mi auto necesita este servicio. ¿Tienes espacio esta semana? Es un…",
  limpieza: "Hola, necesito este servicio para un departamento de 2 habitaciones. ¿Qué días tienes libres?",
};

/** El cliente cuenta lo que necesita y se abre la conversación con quien ofrece el servicio (gratis). */
function Solicitar({ s }: { s: Detalle }) {
  const { perfil } = usarCachuelo();
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const ofrecidas = MODALIDADES_SERVICIO.filter((m) => s.modalidades[m]);
  const [modalidad, setModalidad] = useState<IdModalidadServicio>(ofrecidas.find((m) => s.cercania?.como.includes(m)) ?? ofrecidas[0]);
  const [texto, setTexto] = useState("");
  const [urgencia, setUrgencia] = useState<IdUrgencia>("semana");
  const [fecha, setFecha] = useState("");
  const [ubicacion, setUbicacion] = useState<Ubicacion | null>(null);
  const [direccion, setDireccion] = useState("");
  const [docs, setDocs] = useState<FilaDocumento[] | null>(null);
  // Un documento elegido en AutograFlow para llevarlo a la notaría (cachuelo/legalizar.ts).
  const [documentoId, setDocumentoId] = useState(leerParaLegalizar);
  const [verDocs, setVerDocs] = useState(() => !!leerParaLegalizar());
  const unidad = unidadServicio(s.unidad);
  const puedeProponer = s.precio != null && s.precio >= 1 && !s.precioDesde && unidad?.forma === "fijo";
  const [proponer, setProponer] = useState(true);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // El lugar del perfil, para a domicilio (se puede cambiar).
  useEffect(() => { if (perfil?.ubicacion && !ubicacion) setUbicacion(perfil.ubicacion); }, [perfil, ubicacion]);
  useEffect(() => {
    if (!verDocs || docs) return;
    plataforma.documentos().then((d) => {
      const propios = d.filter((x) => !x.esPlantilla);
      setDocs(propios);
      setDocumentoId((elegido) => (propios.some((x) => String(x.id) === elegido) ? elegido : ""));
    }).catch(() => setDocs([]));
  }, [verDocs, docs]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true); setError(""); setErrores({});
    const domicilio = modalidad === "aDomicilio";
    try {
      const r = await cachuelo.solicitarServicio(s.id, {
        modalidad, texto: texto.trim(), urgencia, fecha: fecha || null,
        ubicacion: domicilio && ubicacion ? ubicacion : undefined, direccion: domicilio ? direccion.trim() : undefined,
        documentoId: documentoId ? Number(documentoId) : undefined, proponer: puedeProponer && proponer,
      });
      elegirParaLegalizar(null);
      navegar(`/app/mensajes/${r.id}`);
    } catch (err) {
      setErrores(err instanceof ErrorApi ? err.campos : {});
      setError((err as Error).message);
      setOcupado(false);
    }
  }
  const c = TARIFAS.comision;
  return (
    <form className="cchFormulario" onSubmit={enviar} noValidate>
      {ofrecidas.length > 1 ? (
        <div className={`pfCampo ${errores.modalidad ? "conError" : ""}`}>¿Cómo lo quieres?
          <div className="cchModos" role="radiogroup" aria-label="Cómo quieres el servicio">
            {ofrecidas.map((m) => {
              const x = modalidadServicio(m);
              return (
                <label key={m} className={`cchModo ${modalidad === m ? "activo" : ""}`}>
                  <input type="radio" name="modalidadSolicitud" value={m} checked={modalidad === m} onChange={() => setModalidad(m)} />
                  <span className="cchModoIcono" aria-hidden>{x?.icono}</span>
                  <span><strong>{m === "enLocal" ? "En su local" : x?.nombre}</strong><small>{textoModalidad(m, s)}</small></span>
                </label>
              );
            })}
          </div>
          {errores.modalidad && <small className="pfError">{errores.modalidad}</small>}
        </div>
      ) : (
        <p className="small">{modalidadServicio(modalidad)?.icono} Este servicio es {modalidad === "enLocal" ? "en su local" : modalidadServicio(modalidad)?.nombre.toLowerCase()}: {textoModalidad(modalidad, s)}</p>
      )}

      <label className={`pfCampo ${errores.texto ? "conError" : ""}`}>Cuéntale qué necesitas
        <textarea rows={4} maxLength={CACHUELO.limites.mensaje} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder={MENSAJES[s.rubro] ?? "Hola, me interesa este servicio. Te cuento lo que necesito…"} />
        {errores.texto && <small className="pfError">{errores.texto}</small>}
      </label>

      <div className="pfCampo">¿Para cuándo?
        <div className="cchChips" role="radiogroup" aria-label="Para cuándo">
          {CACHUELO.urgencias.map((u) => (
            <button type="button" key={u.id} role="radio" aria-checked={urgencia === u.id} className={urgencia === u.id ? "activo" : ""}
              onClick={() => setUrgencia(u.id as IdUrgencia)}>{u.icono} {u.nombre}</button>
          ))}
        </div>
        <label className={`cchCasilla ${errores.fecha ? "conError" : ""}`}>Fecha (opcional)
          <input type="date" value={fecha} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setFecha(e.target.value)} />
        </label>
        {errores.fecha && <small className="pfError">{errores.fecha}</small>}
      </div>

      {modalidad === "aDomicilio" && (
        <>
          <SelectorLugar valor={ubicacion} alCambiar={setUbicacion} etiqueta="¿Dónde lo necesitas?" error={errores.ubicacion} conGps={false}
            ayuda={`Sirve para ver si ${s.proveedor.nombre} llega a tu zona.`} />
          <label className={`pfCampo ${errores.direccion ? "conError" : ""}`}>Dirección o referencia (opcional)
            <input maxLength={CACHUELO.limites.direccion} autoComplete="street-address" value={direccion} onChange={(e) => setDireccion(e.target.value)}
              placeholder="Ej. Av. Primavera 123, dpto. 402" />
            {errores.direccion ? <small className="pfError">{errores.direccion}</small> : <small>Solo la ve {s.proveedor.nombre} cuando cierren el acuerdo.</small>}
          </label>
        </>
      )}

      <details className="cchDetalles" open={verDocs} onToggle={(e) => setVerDocs((e.target as HTMLDetailsElement).open)}>
        <summary>📎 Adjuntar un documento de AutograFlow <span>(opcional)</span></summary>
        {!docs ? <p id="loading">Cargando tus documentos…</p>
          : !docs.length ? <p className="small cchTenue">Aún no tienes documentos. <Link to="/app/documentos">Sube uno en AutograFlow</Link> o usa una <Link to="/app/plantillas">plantilla frecuente</Link>.</p>
          : <label className={`pfCampo ${errores.documentoId ? "conError" : ""}`}>Documento
            <select value={documentoId} onChange={(e) => setDocumentoId(e.target.value)}>
              <option value="">Ninguno</option>
              {docs.map((d) => <option key={d.id} value={d.id}>{d.estado === "completado" ? "✓ " : ""}{d.nombre}{d.estado === "completado" ? " (firmado)" : ""}</option>)}
            </select>
            {errores.documentoId ? <small className="pfError">{errores.documentoId}</small>
              : <small>Se envía el PDF en la conversación: el firmado, si ya se completó; si no, el original.</small>}
          </label>}
      </details>

      {puedeProponer && (
        <label className="cchCasilla">
          <input type="checkbox" checked={proponer} onChange={(e) => setProponer(e.target.checked)} />
          Proponer de una vez el precio publicado ({textoPrecioServicio(s.precio, s.unidad)}). Lo acepta o te propone otro.
        </label>
      )}

      {error && <div className="afAlerta" role="alert">{error}</div>}
      <button type="submit" className="primary" disabled={ocupado}>{ocupado ? "Enviando…" : "🛎️ Enviar solicitud"}</button>
      <p className="small cchTenue">
        Solicitar es gratis para ti. Sus datos de contacto se comparten cuando cierren un acuerdo; quien ofrece el servicio paga una comisión
        del {c.porcentaje} % (mínimo {formatoPrecio(c.minimo, usuario?.moneda ?? "PEN")}).
      </p>
    </form>
  );
}
