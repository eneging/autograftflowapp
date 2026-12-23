import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  CACHUELO, etiquetaResena, etiquetasResena,
  type Calificacion, type DatosReporte, type DatosResena, type IdMotivoReporte, type PaginaResenas, type Resena, type Rol,
} from "../../../../shared/cachuelo";
import { Avatar } from "../../componentes/Avatar";
import { ErrorApi, cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { hace } from "./comun";

export { InsigniaCalificacion } from "./comun";

/*
 * Confianza en Cachuelo: estrellas, calificaciones, reseñas (ciegas hasta que califican los dos o pasa el plazo) y el
 * botón para reportar una publicación, un perfil, una conversación, un acuerdo o una reseña.
 */

/** El mensaje de un error de la API: el del campo si lo hay («Cuéntanos qué pasó…»), si no el general. */
export const textoError = (e: unknown) =>
  (e instanceof ErrorApi && Object.values(e.campos ?? {})[0]) || (e as Error).message;

const NOMBRES_ESTRELLAS = ["", "Malo", "Regular", "Bien", "Muy bien", "Excelente"];

/** ★★★★☆ (solo lectura). */
export function Estrellas({ n, tam = 15 }: { n: number; tam?: number }) {
  const llenas = Math.round(n);
  return (
    <span className="cchEstrellas" style={{ fontSize: tam }} role="img" aria-label={`${n.toLocaleString("es", { maximumFractionDigits: 1 })} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= llenas ? "llena" : ""} aria-hidden>★</span>)}
    </span>
  );
}

/** Elegir de 1 a 5 estrellas (con el teclado: flechas). */
function ElegirEstrellas({ valor, alCambiar }: { valor: number; alCambiar: (n: number) => void }) {
  const [sobre, setSobre] = useState(0);
  const ver = sobre || valor;
  return (
    <div className="cchElegirEstrellas">
      <div role="radiogroup" aria-label="Calificación" onMouseLeave={() => setSobre(0)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); alCambiar(Math.min(5, valor + 1)); }
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); alCambiar(Math.max(1, valor - 1)); }
        }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={valor === i} aria-label={`${i} ${i === 1 ? "estrella" : "estrellas"}: ${NOMBRES_ESTRELLAS[i]}`}
            tabIndex={valor ? (valor === i ? 0 : -1) : i === 1 ? 0 : -1}
            className={i <= ver ? "llena" : ""} onMouseEnter={() => setSobre(i)} onFocus={() => setSobre(0)} onClick={() => alCambiar(i)}>★</button>
        ))}
      </div>
      <span className="cchTenue small" aria-live="polite">{ver ? NOMBRES_ESTRELLAS[ver] : "Toca las estrellas"}</span>
    </div>
  );
}

/** Calificar a la otra persona de un trabajo completado: estrellas, hasta 4 etiquetas y un comentario. */
export function FormResena({ rolSujeto, nombre, plazo, otroEscribio, alEnviar, alCancelar }: {
  rolSujeto: Rol; nombre: string; plazo?: string | null; otroEscribio?: boolean;
  alEnviar: (d: DatosResena) => Promise<unknown>; alCancelar?: () => void;
}) {
  const [estrellas, setEstrellas] = useState(0);
  const [etiquetas, setEtiquetas] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const max = CACHUELO.limites.etiquetasPorResena;
  const alternar = (id: string) => setEtiquetas((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= max ? x : [...x, id]));
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!estrellas) { setError("Elige de 1 a 5 estrellas"); return; }
    setOcupado(true); setError("");
    try { await alEnviar({ estrellas, etiquetas, ...(texto.trim() ? { texto: texto.trim() } : {}) }); }
    catch (err) { setError(textoError(err)); }
    finally { setOcupado(false); }
  }
  const hasta = plazo ? new Date(plazo).toLocaleDateString("es", { day: "numeric", month: "long" }) : "";
  return (
    <form className="cchFormResena" onSubmit={enviar}>
      <strong>⭐ ¿Cómo te fue con {nombre}?</strong>
      <ElegirEstrellas valor={estrellas} alCambiar={(n) => { setEstrellas(n); setError(""); }} />
      <div className="cchChips cchChipsResena" role="group" aria-label={`Lo mejor (hasta ${max})`}>
        {etiquetasResena(rolSujeto).map((t) => (
          <button key={t.id} type="button" className={etiquetas.includes(t.id) ? "activo" : ""} aria-pressed={etiquetas.includes(t.id)}
            disabled={!etiquetas.includes(t.id) && etiquetas.length >= max} onClick={() => alternar(t.id)}>{t.emoji} {t.nombre}</button>
        ))}
      </div>
      <label className="pfCampo"><span>Comentario (opcional, será público)</span>
        <textarea rows={3} maxLength={CACHUELO.limites.resena} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder={rolSujeto === "profesional" ? "¿Qué hizo bien? ¿Lo recomendarías?" : "¿Fue claro? ¿Pagó a tiempo?"} /></label>
      <p className="small cchTenue">
        {otroEscribio
          ? `${nombre} ya te calificó: al enviar la tuya se publican las dos.`
          : `Ninguno ve la reseña del otro hasta que califiquen los dos${hasta ? ` o hasta el ${hasta}` : ""}. Después no se puede cambiar.`}
      </p>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="pfBotones">
        <button type="submit" className="primary" disabled={ocupado}>Publicar mi reseña</button>
        {alCancelar && <button type="button" onClick={alCancelar}>Ahora no</button>}
      </div>
    </form>
  );
}

/** Una reseña: quién la escribió, estrellas, etiquetas, texto y la respuesta (quien la recibió puede responder una vez). */
export function TarjetaResena({ r, alCambiar, conTrabajo = true, reportable = false }: {
  r: Resena; alCambiar?: (r: Resena) => void; conTrabajo?: boolean; reportable?: boolean;
}) {
  const [respondiendo, setRespondiendo] = useState(false);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const persona = r.mia && r.sujeto ? r.sujeto : r.autor;
  const puedeResponder = r.paraMi && r.publicada && !r.respuesta && !!alCambiar;
  const puedeReportar = reportable && !r.mia && r.publicada;
  async function responder(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setOcupado(true); setError("");
    try { const n = await cachuelo.responderResena(r.id, texto.trim()); alCambiar?.(n); setRespondiendo(false); }
    catch (err) { setError(textoError(err)); }
    finally { setOcupado(false); }
  }
  return (
    <article className={`cchResena ${r.publicada ? "" : "porPublicar"}`}>
      <div className="cchResenaCabeza">
        <Avatar codigo={persona.avatar} inicial={(persona.nombre[0] || "?").toUpperCase()} tam={34} />
        <div className="cchResenaQuien">
          <strong>{r.mia ? (r.sujeto ? `Calificaste a ${r.sujeto.nombre}` : "Tu reseña") : r.autor.nombre}</strong>
          <span className="cchTenue small">
            {conTrabajo && r.trabajo ? `${r.trabajo.titulo} · ` : ""}{hace(r.publicada ? r.publicaDesde : r.creadaEn)}
          </span>
        </div>
        <Estrellas n={r.estrellas} />
      </div>
      {!r.publicada && (
        <p className="small cchTenue">{r.oculta ? "🛡️ Oculta por moderación." : `🔒 Se publica cuando la otra persona califique o el ${new Date(r.publicaDesde).toLocaleDateString("es", { day: "numeric", month: "long" })}.`}</p>
      )}
      {r.etiquetas.length > 0 && (
        <div className="cchMeta">{r.etiquetas.map((id) => { const t = etiquetaResena(id); return t ? <span key={id} className="cchPastilla">{t.emoji} {t.nombre}</span> : null; })}</div>
      )}
      {r.texto && <p className="cchResenaTexto">{r.texto}</p>}
      {r.respuesta && (
        <div className="cchResenaRespuesta">
          <strong className="small">{r.paraMi ? "Tu respuesta" : "Respuesta"}</strong>
          <p>{r.respuesta}</p>
        </div>
      )}
      {respondiendo
        ? <form className="cchResenaResponder" onSubmit={responder}>
          <label className="pfCampo"><span>Tu respuesta (pública, solo una vez)</span>
            <textarea rows={2} maxLength={CACHUELO.limites.respuestaResena} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus /></label>
          {error && <div className="afAlerta" role="alert">{error}</div>}
          <div className="pfBotones">
            <button type="submit" className="primary botonChico" disabled={ocupado || !texto.trim()}>Responder</button>
            <button type="button" className="botonChico" onClick={() => setRespondiendo(false)}>Cancelar</button>
          </div>
        </form>
        : (puedeResponder || puedeReportar) && (
          <div className="cchResenaAcciones">
            {puedeResponder && <button type="button" className="enlace small" onClick={() => setRespondiendo(true)}>💬 Responder</button>}
            {puedeReportar && <BotonReportar objeto={{ resenaId: r.id }} que="esta reseña" />}
          </div>
        )}
    </article>
  );
}

/** Resumen de las reseñas de un profesional (promedio, estrellas, lo más destacado) y la lista, de 20 en 20. */
export function ListaResenas({ proId, c, inicial, nombre }: { proId: number; c: Calificacion; inicial: PaginaResenas; nombre: string }) {
  const { usuario } = usarSesion();
  const [paginas, setPaginas] = useState<PaginaResenas[]>([inicial]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setPaginas([inicial]), [inicial]);
  const resenas = paginas.flatMap((p) => p.resenas);
  const ultima = paginas[paginas.length - 1];
  const desglose = inicial.desglose ?? {};
  const mayor = Math.max(1, ...Object.values(desglose));
  async function mas() {
    setCargando(true); setError("");
    try { const p = await cachuelo.resenasDe(proId, ultima.pagina + 1); setPaginas((x) => [...x, p]); }
    catch (e) { setError(textoError(e)); }
    finally { setCargando(false); }
  }
  if (!resenas.length) {
    return (
      <p className="cchTenue">
        {c.completados > 0
          ? `${nombre} completó ${c.completados} ${c.completados === 1 ? "trabajo" : "trabajos"} en Cachuelo; sus reseñas aparecerán aquí.`
          : `${nombre} todavía no tiene reseñas. Las reseñas solo las escriben clientes con un trabajo completado.`}
      </p>
    );
  }
  return (
    <div className="cchResenas">
      {c.promedio != null && (
        <div className="cchResumenResenas">
          <div className="cchPromedio">
            <strong>{c.promedio.toFixed(1)}</strong>
            <Estrellas n={c.promedio} tam={17} />
            <span className="cchTenue small">{c.total} {c.total === 1 ? "reseña" : "reseñas"}</span>
          </div>
          <div className="cchDesglose">
            {[5, 4, 3, 2, 1].map((n) => (
              <div key={n} className="cchDesgloseFila">
                <span>{n} ★</span>
                <span className="cchBarra" aria-hidden><i style={{ width: `${((desglose[n] ?? 0) / mayor) * 100}%` }} /></span>
                <span className="cchTenue small">{desglose[n] ?? 0}</span>
              </div>
            ))}
          </div>
          {!!inicial.etiquetas?.length && (
            <div className="cchMeta cchDestacado" aria-label="Lo que más destacan">
              {inicial.etiquetas.map((e) => { const t = etiquetaResena(e.id); return t ? <span key={e.id} className="cchPastilla lima">{t.emoji} {t.nombre} · {e.n}</span> : null; })}
            </div>
          )}
        </div>
      )}
      {resenas.map((r) => <TarjetaResena key={r.id} r={r} reportable={!!usuario && !usuario.invitado} />)}
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {ultima.hayMas && <div className="cchMas"><button type="button" className="botonChico" disabled={cargando} onClick={mas}>{cargando ? "Cargando…" : "Ver más reseñas"}</button></div>}
    </div>
  );
}

/**
 * Panel que sube desde abajo (en pantallas grandes, centrado). Escape o tocar fuera lo cierran. Va en un portal sobre
 * <body>: así no hereda colores ni alineación de donde está el botón (la caja del acuerdo, un párrafo…).
 */
export function HojaCachuelo({ titulo, subtitulo, alCerrar, children }: { titulo: string; subtitulo?: string; alCerrar: () => void; children: ReactNode }) {
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") alCerrar(); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [alCerrar]);
  return createPortal(
    <div className="afSheet cchHoja" onClick={(e) => e.target === e.currentTarget && alCerrar()}>
      <div className="afSheetCard cchHojaCarta" role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="afSheetHead">
          <div className="afSheetTitles"><strong>{titulo}</strong>{subtitulo && <small>{subtitulo}</small>}</div>
          <button type="button" className="botonIcono" aria-label="Cerrar" onClick={alCerrar}>×</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ------------------------------------------------------------------ reportes

type Objeto = Omit<DatosReporte, "motivo" | "detalle">;
const CON_DETALLE: readonly IdMotivoReporte[] = ["devolucion", "otro", "incumplio"];

/**
 * «⚑ Reportar»: abre un formulario con el motivo y el detalle. Sin sesión, lleva a iniciar sesión y vuelve.
 * devolucion: solo el profesional, desde el acuerdo (pedir la comisión después de «Iniciar»).
 */
export function BotonReportar({ objeto, que, clase = "enlace small", devolucion = false, motivoInicial, children }: {
  objeto: Objeto; que: string; clase?: string; devolucion?: boolean; motivoInicial?: IdMotivoReporte; children?: ReactNode;
}) {
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const { pathname, search } = useLocation();
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className={clase} onClick={() => {
        if (!usuario || usuario.invitado) { navegar(`/ingresar?volver=${encodeURIComponent(pathname + search)}`); return; }
        setAbierto(true);
      }}>{children ?? "⚑ Reportar"}</button>
      {abierto && <FormReporte objeto={objeto} que={que} devolucion={devolucion} motivoInicial={motivoInicial} alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function FormReporte({ objeto, que, devolucion, motivoInicial, alCerrar }: {
  objeto: Objeto; que: string; devolucion: boolean; motivoInicial?: IdMotivoReporte; alCerrar: () => void;
}) {
  const motivos = CACHUELO.motivosReporte.filter((m) => devolucion || !("soloProfesional" in m && m.soloProfesional));
  const [motivo, setMotivo] = useState<IdMotivoReporte | "">(motivoInicial ?? "");
  const [detalle, setDetalle] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const pideDetalle = !!motivo && CON_DETALLE.includes(motivo);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!motivo) { setError("Elige el motivo"); return; }
    if (pideDetalle && !detalle.trim()) { setError("Cuéntanos qué pasó para poder revisarlo"); return; }
    setOcupado(true); setError("");
    try { await cachuelo.reportar({ ...objeto, motivo, ...(detalle.trim() ? { detalle: detalle.trim() } : {}) }); setListo(true); }
    catch (err) { setError(textoError(err)); }
    finally { setOcupado(false); }
  }
  return (
    <HojaCachuelo titulo={motivo === "devolucion" ? "Pedir la devolución de la comisión" : `⚑ Reportar ${que}`} alCerrar={alCerrar}
      subtitulo="Lo revisa el equipo de AutograFlow. No le decimos a la otra persona quién lo envió.">
        {listo
          ? <>
            <div className="cchListo" role="status">✓ Recibimos tu reporte. Te avisaremos en la campana 🔔 cuando lo revisemos.</div>
            <div className="afSheetActions"><button type="button" className="primary" onClick={alCerrar}>Listo</button></div>
          </>
          : <form onSubmit={enviar} className="cchFormReporte">
            <fieldset className="cchMotivos">
              <legend className="small">Motivo</legend>
              {motivos.map((m) => (
                <label key={m.id} className={motivo === m.id ? "activo" : ""}>
                  <input type="radio" name="motivo" value={m.id} checked={motivo === m.id} onChange={() => { setMotivo(m.id); setError(""); }} />
                  <span>{m.nombre}</span>
                </label>
              ))}
            </fieldset>
            <label className="pfCampo"><span>{pideDetalle ? "¿Qué pasó? (obligatorio)" : "Detalle (opcional)"}</span>
              <textarea rows={3} maxLength={CACHUELO.limites.detalleReporte} value={detalle} onChange={(e) => setDetalle(e.target.value)}
                placeholder={motivo === "devolucion" ? "Cuenta por qué no se hizo el trabajo: lo revisamos con la conversación." : "Cuéntanos lo que viste."} /></label>
            {motivo === "devolucion" && <p className="small cchTenue">Revisamos la conversación y el acuerdo. Si corresponde, la comisión vuelve a tu saldo.</p>}
            {error && <div className="afAlerta" role="alert">{error}</div>}
            <div className="afSheetActions">
              <button type="button" onClick={alCerrar}>Cancelar</button>
              <button type="submit" className="primary" disabled={ocupado}>Enviar reporte</button>
            </div>
          </form>}
    </HojaCachuelo>
  );
}
