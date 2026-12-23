import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CACHUELO, CON_CANTIDAD, UNIDADES, formaPago, textoPresupuesto,
  type Acuerdo, type DetalleConversacion, type EstadoPropuesta, type FormaPropuesta, type Mensaje, type ResumenConversacion,
} from "../../../../shared/cachuelo";
import { TARIFAS, comision } from "../../../../shared/tarifas";
import { Avatar } from "../../componentes/Avatar";
import { ErrorApi, cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { usarCachuelo } from "./contexto";
import { reducirFoto } from "./PerfilCachuelo";
import { Vacio, hace } from "./comun";
import "../perfil.css";
import "./cachuelo.css";

/*
 * «/app/mensajes» y «/app/mensajes/:id»: las conversaciones de Cachuelo. El hosting compartido no tiene WebSockets, así
 * que la página consulta: la conversación abierta cada pocos segundos (solo lo nuevo) y la lista cada medio minuto,
 * siempre que la pestaña esté visible.
 */
const CADA_CHAT = 4_000;
const CADA_LISTA = 30_000;
const PDF_MAX = 5 * 1024 * 1024;

const soles = (n: number) => `S/ ${n.toFixed(2)}`;
const PCT = TARIFAS.comision.porcentaje;

/** Repite una tarea mientras la pestaña está visible (y al volver a ella). La tarea no se superpone consigo misma. */
function usarSondeo(tarea: () => Promise<unknown>, cada: number, activo = true) {
  const ref = useRef(tarea);
  ref.current = tarea;
  useEffect(() => {
    if (!activo) return;
    let vivo = true, temporizador = 0, enCurso = false;
    const vuelta = async () => {
      if (!vivo) return;
      if (document.visibilityState === "visible" && !enCurso) {
        enCurso = true;
        try { await ref.current(); } catch { /* sin conexión: se reintenta en la próxima vuelta */ } finally { enCurso = false; }
      }
      if (vivo) temporizador = window.setTimeout(vuelta, cada);
    };
    temporizador = window.setTimeout(vuelta, cada);
    const alVolver = () => { if (document.visibilityState === "visible") { clearTimeout(temporizador); vuelta(); } };
    document.addEventListener("visibilitychange", alVolver);
    return () => { vivo = false; clearTimeout(temporizador); document.removeEventListener("visibilitychange", alVolver); };
  }, [cada, activo]);
}

export function Mensajes() {
  const { id } = useParams();
  const abierta = id ? Number(id) : null;
  const { refrescarNoLeidos } = usarCachuelo();
  const [lista, setLista] = useState<ResumenConversacion[] | null>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try {
      const r = await cachuelo.conversaciones();
      setLista(r.conversaciones); setError("");
      refrescarNoLeidos();
    } catch (e) { setError((e as Error).message); }
  }, [refrescarNoLeidos]);
  useEffect(() => { cargar(); }, [cargar]);
  usarSondeo(cargar, CADA_LISTA);

  return (
    <div className={`cchMensajes ${abierta ? "conChat" : ""}`}>
      <section className="cchBandeja" aria-label="Conversaciones">
        <div className="cchBandejaCabeza"><h1>Mensajes</h1></div>
        {error && <div className="afAlerta">{error}</div>}
        {!lista ? <p id="loading">Cargando…</p>
          : !lista.length
            ? <Vacio icono="💬" titulo="Aún no tienes conversaciones" texto="Postula a un trabajo o invita a un profesional desde su perfil: conversar es gratis.">
              <Link className="boton" to="/app/explorar">Explorar</Link>
            </Vacio>
            : <ul className="cchConversaciones">
              {lista.map((c) => <FilaConversacion key={c.id} c={c} activa={c.id === abierta} />)}
            </ul>}
      </section>
      <section className="cchChatZona" aria-label="Conversación">
        {abierta
          ? <Chat key={abierta} id={abierta} alCambiar={cargar} />
          : <div className="cchChatVacio"><span aria-hidden>💬</span><p>Elige una conversación para verla aquí.</p></div>}
      </section>
    </div>
  );
}

function FilaConversacion({ c, activa }: { c: ResumenConversacion; activa: boolean }) {
  return (
    <li>
      <Link to={`/app/mensajes/${c.id}`} className={`cchConversacion ${activa ? "activa" : ""} ${c.noLeidos ? "sinLeer" : ""}`} aria-current={activa ? "page" : undefined}>
        <Avatar codigo={c.otro.avatar} inicial={(c.otro.nombre[0] || "?").toUpperCase()} tam={40} />
        <span className="cchConversacionTexto">
          <span className="cchConversacionFila">
            <strong>{c.otro.nombre}</strong>
            <span className="cchTenue small">{c.ultimo?.en ? hace(c.ultimo.en) : ""}</span>
          </span>
          <span className="cchConversacionTrabajo">{c.rol === "cliente" ? "Tu trabajo" : "Trabajo"}: {c.trabajo.titulo}</span>
          <span className="cchConversacionFila">
            <span className="cchConversacionUltimo">{c.ultimo ? `${c.ultimo.mio ? "Tú: " : ""}${c.ultimo.texto}` : ""}</span>
            {c.acuerdo === "activo" && <span className="cchPastilla verde" title="Acuerdo cerrado">🤝</span>}
            {c.acuerdo === "esperando_saldo" && <span className="cchPastilla rojo" title="Acuerdo por confirmar">⏳</span>}
            {c.noLeidos > 0 && <span className="cchGlobo" aria-label={`${c.noLeidos} sin leer`}>{c.noLeidos > 99 ? "99+" : c.noLeidos}</span>}
          </span>
        </span>
      </Link>
    </li>
  );
}

// ------------------------------------------------------------------ chat

type Estado = Omit<DetalleConversacion, "mensajes" | "hayAnteriores">;

function Chat({ id, alCambiar }: { id: number; alCambiar: () => void }) {
  const { recargar: recargarSesion } = usarSesion();
  const { refrescarNoLeidos } = usarCachuelo();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [hayAnteriores, setHayAnteriores] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState<ReactNode>(null);
  const [proponiendo, setProponiendo] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const alFondo = useRef(true);
  const ultimoId = mensajes.length ? mensajes[mensajes.length - 1].id : 0;

  const aplicar = useCallback((d: DetalleConversacion, modo: "todo" | "nuevos" | "anteriores") => {
    const { mensajes: m, hayAnteriores: h, ...resto } = d;
    setEstado(resto);
    if (modo === "todo") { setMensajes(m); setHayAnteriores(h); }
    else if (modo === "anteriores") { setMensajes((x) => [...m.filter((n) => !x.some((y) => y.id === n.id)), ...x]); setHayAnteriores(h); }
    else if (m.length) setMensajes((x) => [...x, ...m.filter((n) => !x.some((y) => y.id === n.id))]);
    return m.length;
  }, []);

  useEffect(() => {
    cachuelo.conversacion(id).then((d) => { aplicar(d, "todo"); refrescarNoLeidos(); alCambiar(); }).catch((e) => setError((e as Error).message));
    // Solo al abrir la conversación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const traerNuevos = useCallback(async () => {
    if (!estado) return;
    const d = await cachuelo.conversacion(id, { desde: ultimoId });
    if (aplicar(d, "nuevos")) { refrescarNoLeidos(); alCambiar(); }
  }, [id, ultimoId, estado, aplicar, refrescarNoLeidos, alCambiar]);
  usarSondeo(traerNuevos, CADA_CHAT, !!estado);

  async function anteriores() {
    if (!mensajes.length) return;
    const caja = lista.current, alto = caja?.scrollHeight ?? 0;
    aplicar(await cachuelo.conversacion(id, { antes: mensajes[0].id }), "anteriores");
    // Mantiene la vista donde estaba al agregar mensajes arriba.
    requestAnimationFrame(() => { if (caja) caja.scrollTop += caja.scrollHeight - alto; });
  }

  // Al llegar mensajes, baja solo si la persona ya estaba abajo (si está leyendo arriba, no la mueve).
  useLayoutEffect(() => {
    const caja = lista.current;
    if (caja && alFondo.current) caja.scrollTop = caja.scrollHeight;
  }, [ultimoId]);
  const alDesplazar = () => {
    const caja = lista.current;
    if (caja) alFondo.current = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80;
  };

  /** Ejecuta una acción y vuelve a traer lo nuevo; un 402 muestra cuánto falta y el enlace para recargar. */
  async function hacer(accion: () => Promise<unknown>, despues?: () => void) {
    setAviso(null);
    try {
      await accion();
      alFondo.current = true;
      await traerNuevos();
      despues?.();
      return true;
    } catch (e) {
      const s = e instanceof ErrorApi ? e.saldo : null;
      setAviso(s
        ? <div className="cchAvisoSaldo" role="alert">
          <span>{(e as Error).message}</span>
          <Link className="boton primary botonChico" to="/app/saldo">Recargar {soles(s.falta)} o más</Link>
        </div>
        : <div className="afAlerta" role="alert">{(e as Error).message}</div>);
      return false;
    }
  }

  if (error) return <div className="cchChat"><div className="afAlerta">{error}</div><Link to="/app/mensajes">← Volver a mensajes</Link></div>;
  if (!estado) return <div className="cchChat"><p id="loading">Cargando…</p></div>;
  const { conversacion: cv, acuerdo, contacto, propuestas, leidoPorOtro, saldo } = estado;
  const soyPro = cv.rol === "profesional";
  const miUltimo = [...mensajes].reverse().find((m) => m.autor === "yo");

  return (
    <div className="cchChat">
      <div className="cchChatCabeza">
        <Link to="/app/mensajes" className="botonIcono soloMovil cchVolver" aria-label="Volver a la lista">←</Link>
        <Avatar codigo={cv.otro.avatar} inicial={(cv.otro.nombre[0] || "?").toUpperCase()} tam={40} />
        <div className="cchChatQuien">
          <strong>
            {cv.otro.esProfesional ? <Link to={`/p/${cv.otro.id}`}>{cv.otro.nombre}</Link> : cv.otro.nombre}
            {cv.otro.verificado && <span className="cchVerificado" title="Identidad verificada"> ✓</span>}
          </strong>
          <span className="cchTenue small">
            {cv.otro.oficio ? `${cv.otro.oficio} · ` : ""}<Link to={`/t/${cv.trabajo.id}`}>{cv.trabajo.titulo}</Link>
            {" · "}{textoPresupuesto(cv.trabajo.presupuesto, cv.trabajo.formaPago)}
          </span>
        </div>
        <div className="cchChatLlamadas">
          <button type="button" className="botonChico" title="Llamada de voz por Jitsi (gratis)" onClick={() => hacer(() => cachuelo.llamar(id, false))}>📞<span className="soloEscritorio"> Llamar</span></button>
          <button type="button" className="botonChico" title="Videollamada por Jitsi (gratis)" onClick={() => hacer(() => cachuelo.llamar(id, true))}>📹<span className="soloEscritorio"> Video</span></button>
        </div>
      </div>

      {acuerdo && (acuerdo.estado === "activo" || acuerdo.estado === "esperando_saldo") && (
        <CajaAcuerdo a={acuerdo} soyPro={soyPro} saldo={saldo} contacto={contacto} otro={cv.otro.nombre}
          alPagar={() => hacer(() => cachuelo.pagarAcuerdo(acuerdo.id), recargarSesion)}
          alCancelar={(motivo) => hacer(() => cachuelo.cancelarAcuerdo(acuerdo.id, motivo), () => { recargarSesion(); alCambiar(); })} />
      )}

      <div className="cchChatMensajes" ref={lista} onScroll={alDesplazar} aria-live="polite">
        {hayAnteriores && <div className="cchMas"><button type="button" className="botonChico" onClick={anteriores}>Ver mensajes anteriores</button></div>}
        {mensajes.map((m, i) => (
          <div key={m.id}>
            {(i === 0 || dia(m.creadoEn) !== dia(mensajes[i - 1].creadoEn)) && <div className="cchDia"><span>{textoDia(m.creadoEn)}</span></div>}
            <Burbuja m={m} estadoPropuesta={m.propuesta ? (propuestas[m.id] ?? m.propuesta.estado) : undefined} soyPro={soyPro}
              visto={m === miUltimo && m.id <= leidoPorOtro}
              puedeAceptar={cv.puedeProponer}
              alAceptar={() => hacer(() => cachuelo.aceptar(id, m.id), () => { recargarSesion(); alCambiar(); })}
              alRechazar={() => hacer(() => cachuelo.rechazar(id, m.id))}
              alRetirar={() => hacer(() => cachuelo.retirar(id, m.id))}
              alContraofertar={() => setProponiendo(true)} />
          </div>
        ))}
      </div>

      {aviso}
      {!cv.puedeProponer && cv.motivo && <p className="cchChatMotivo">{cv.motivo}</p>}
      {proponiendo && cv.puedeProponer && (
        <FormPropuesta soyPro={soyPro} saldo={saldo} trabajo={cv.trabajo} alCerrar={() => setProponiendo(false)}
          alEnviar={(d) => hacer(() => cachuelo.proponer(id, d), () => setProponiendo(false))} />
      )}
      <Redactor id={id} puedeProponer={cv.puedeProponer && !proponiendo} alProponer={() => setProponiendo(true)} hacer={hacer} />
    </div>
  );
}

const dia = (iso: string) => new Date(iso).toDateString();
function textoDia(iso: string) {
  const d = new Date(iso), hoy = new Date(), ayer = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === hoy.toDateString()) return "Hoy";
  if (d.toDateString() === ayer.toDateString()) return "Ayer";
  return d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
}
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
const tamano = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** «S/ 25.00 por hora × 5 horas» o «Precio fijo por trabajo». */
function detallePropuesta(p: { precio: number; formaPago: string; cantidad: number }) {
  const u = UNIDADES[p.formaPago];
  return u ? `${soles(p.precio)} por ${u[0]} × ${p.cantidad} ${p.cantidad === 1 ? u[0] : u[1]} (estimado)` : formaPago(p.formaPago)?.nombre ?? "";
}

const ESTADOS: Record<EstadoPropuesta, [string, string]> = {
  pendiente: ["Esperando respuesta", "azul"], aceptada: ["✓ Aceptada", "verde"], rechazada: ["Rechazada", "gris"], retirada: ["Retirada", "gris"],
  reemplazada: ["Reemplazada por otra", "gris"], contraofertada: ["Contraofertada", "gris"], cerrada: ["Cerrada", "gris"],
  vencida: ["Venció sin confirmarse", "gris"], cancelada: ["Acuerdo cancelado", "rojo"],
};

function Burbuja({ m, estadoPropuesta, soyPro, visto, puedeAceptar, alAceptar, alRechazar, alRetirar, alContraofertar }: {
  m: Mensaje; estadoPropuesta?: EstadoPropuesta; soyPro: boolean; visto: boolean; puedeAceptar: boolean;
  alAceptar: () => Promise<boolean>; alRechazar: () => Promise<boolean>; alRetirar: () => Promise<boolean>; alContraofertar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const con = (f: () => Promise<boolean>) => async () => { setOcupado(true); try { await f(); } finally { setOcupado(false); } };
  if (m.tipo === "sistema") return <div className="cchSistema">{m.texto}</div>;
  const pie = <span className="cchHora">{hora(m.creadoEn)}{m.autor === "yo" && visto ? " · Visto" : ""}</span>;

  if (m.tipo === "propuesta" && m.propuesta && estadoPropuesta) {
    const p = m.propuesta, [texto, tono] = ESTADOS[estadoPropuesta];
    const pendiente = estadoPropuesta === "pendiente";
    return (
      <div className={`cchBurbuja propuesta ${m.autor}`}>
        <div className="cchPropuestaCabeza">
          <span>{m.autor === "yo" ? "Tu propuesta" : "Propuesta"}</span>
          <span className={`cchPastilla ${tono}`}>{texto}</span>
        </div>
        <div className="cchPropuestaTotal">{soles(p.total)}{CON_CANTIDAD.includes(p.formaPago) ? <small> en total</small> : null}</div>
        <div className="cchTenue small">{detallePropuesta(p)}</div>
        {m.texto && <p className="cchBurbujaTexto">{m.texto}</p>}
        {pendiente && m.autor === "otro" && puedeAceptar && (
          <>
            <p className="cchNotaComision">{soyPro
              ? <>Al aceptar se descontarán <strong>{soles(comision(p.total))}</strong> ({PCT} %) de tu saldo y verán sus datos de contacto.</>
              : <>Aceptar es gratis para ti. Al confirmarse, verán sus datos de contacto.</>}</p>
            <div className="cchPropuestaBotones">
              <button type="button" className="primary botonChico" disabled={ocupado} onClick={con(alAceptar)}>✓ Aceptar</button>
              <button type="button" className="botonChico" disabled={ocupado} onClick={alContraofertar}>↔ Contraofertar</button>
              <button type="button" className="botonChico" disabled={ocupado} onClick={con(alRechazar)}>Rechazar</button>
            </div>
          </>
        )}
        {pendiente && m.autor === "yo" && (
          <div className="cchPropuestaBotones">
            {soyPro && <span className="cchTenue small">Si la acepta, se descontarán {soles(comision(p.total))} ({PCT} %).</span>}
            <button type="button" className="botonChico" disabled={ocupado} onClick={con(alRetirar)}>Retirar</button>
          </div>
        )}
        {pie}
      </div>
    );
  }
  if (m.tipo === "archivo" && m.archivo) {
    const a = m.archivo;
    return (
      <div className={`cchBurbuja ${m.autor} ${a.imagen ? "foto" : ""}`}>
        {a.imagen
          ? <a href={a.url} target="_blank" rel="noreferrer" title="Abrir la foto"><img src={a.url} alt={a.nombre} loading="lazy" /></a>
          : <a className="cchArchivo" href={a.url} download={a.nombre}><span aria-hidden>📄</span><span><strong>{a.nombre}</strong><small>PDF · {tamano(a.bytes)} · Descargar</small></span></a>}
        {pie}
      </div>
    );
  }
  if (m.tipo === "llamada" && m.llamada) {
    return (
      <div className={`cchBurbuja llamada ${m.autor}`}>
        <span className="cchLlamadaIcono" aria-hidden>{m.llamada.video ? "📹" : "📞"}</span>
        <span><strong>{m.texto}</strong><small>{m.autor === "yo" ? "Iniciaste una sala" : "Te invita a unirte"} · Jitsi Meet</small></span>
        <a className="boton botonChico primary" href={m.llamada.url} target="_blank" rel="noreferrer noopener">Unirme</a>
        {pie}
      </div>
    );
  }
  return <div className={`cchBurbuja ${m.autor}`}><p className="cchBurbujaTexto">{m.texto}</p>{pie}</div>;
}

/** El acuerdo vigente: el aviso de «esperando saldo» o los datos de contacto que se comparten. */
function CajaAcuerdo({ a, soyPro, saldo, contacto, otro, alPagar, alCancelar }: {
  a: Acuerdo; soyPro: boolean; saldo: number | null; contacto: DetalleConversacion["contacto"]; otro: string;
  alPagar: () => Promise<boolean>; alCancelar: (motivo: string) => Promise<boolean>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const total = `${soles(a.precio)}${CON_CANTIDAD.includes(a.formaPago) ? ` (${detallePropuesta({ precio: a.precio / a.cantidad, formaPago: a.formaPago, cantidad: a.cantidad })})` : ""}`;
  const vence = a.venceEn ? new Date(a.venceEn).toLocaleString("es", { weekday: "long", hour: "2-digit", minute: "2-digit" }) : "";
  async function con(f: () => Promise<boolean>) { setOcupado(true); try { return await f(); } finally { setOcupado(false); } }
  const cancelar = (
    cancelando
      ? <form className="cchCancelar" onSubmit={async (e) => { e.preventDefault(); if (await con(() => alCancelar(motivo))) setCancelando(false); }}>
        <label className="pfCampo"><span>¿Por qué cancelas? (opcional, lo verá {otro})</span>
          <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} autoFocus /></label>
        <p className="small cchTenue">{a.estado === "esperando_saldo" ? "No se cobró nada todavía." : soyPro ? "Si cancelas tú, la comisión no se devuelve." : "Si cancelas, la comisión vuelve al saldo del profesional."} El trabajo vuelve a publicarse.</p>
        <div className="pfBotones">
          <button type="submit" className="danger botonChico" disabled={ocupado}>Cancelar el acuerdo</button>
          <button type="button" className="botonChico" onClick={() => setCancelando(false)}>Volver</button>
        </div>
      </form>
      : <button type="button" className="enlace small" onClick={() => setCancelando(true)}>Cancelar el acuerdo</button>
  );

  if (a.estado === "esperando_saldo") {
    const falta = soyPro && saldo != null && a.comision != null ? Math.max(0, a.comision - saldo) : 0;
    return (
      <div className="cchAcuerdo espera" role="status">
        <strong>⏳ Acuerdo por {total}: falta confirmarlo</strong>
        {soyPro
          ? <>
            <span>El cliente aceptó. Para confirmarlo se descontarán <strong>{soles(a.comision ?? 0)}</strong> ({a.porcentaje} %) de tu saldo. Tienes hasta el {vence}.</span>
            {falta > 0 && <span>Tu saldo es {soles(saldo ?? 0)}: te faltan <strong>{soles(falta)}</strong>.</span>}
            <div className="pfBotones">
              {falta > 0
                ? <Link className="boton primary botonChico" to="/app/saldo">Recargar saldo</Link>
                : <button type="button" className="primary botonChico" disabled={ocupado} onClick={() => con(alPagar)}>Confirmar y pagar {soles(a.comision ?? 0)}</button>}
              {falta > 0 && <button type="button" className="botonChico" disabled={ocupado} onClick={() => con(alPagar)}>Ya recargué</button>}
            </div>
          </>
          : <span>Aceptaste. {otro} tiene hasta el {vence} para confirmarlo; mientras, el trabajo queda reservado. Si no lo confirma, se vuelve a publicar.</span>}
        {cancelar}
      </div>
    );
  }
  return (
    <div className="cchAcuerdo activo">
      <strong>🤝 Acuerdo cerrado por {total}</strong>
      {soyPro && a.comision != null && <span className="small">Comisión pagada: {soles(a.comision)} ({a.porcentaje} %).</span>}
      {contacto && (
        <dl className="cchContacto">
          <div><dt>Nombre</dt><dd>{contacto.nombre}</dd></div>
          <div><dt>Teléfono</dt><dd>{contacto.telefono
            ? <><a href={`tel:${contacto.telefono.replace(/[^\d+]/g, "")}`}>{contacto.telefono}</a>{" · "}
              <a href={`https://wa.me/${contacto.telefono.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a></>
            : <span className="cchTenue">No dejó un teléfono: coordinen por aquí.</span>}</dd></div>
          {contacto.direccion && <div><dt>Dirección</dt><dd>{contacto.direccion}</dd></div>}
          {contacto.lugarTexto && <div><dt>Lugar</dt><dd>{contacto.lugarTexto}</dd></div>}
        </dl>
      )}
      {contacto && !contacto.miTelefono && <span className="small">Tú no tienes un teléfono en tu perfil. <Link to="/app/perfil#cachuelo">Agrégalo</Link> para que te puedan llamar.</span>}
      {cancelar}
    </div>
  );
}

const FORMAS = CACHUELO.formasPago.filter((f) => f.id !== "convenir") as { id: FormaPropuesta; nombre: string }[];

function FormPropuesta({ soyPro, saldo, trabajo, alCerrar, alEnviar }: {
  soyPro: boolean; saldo: number | null; trabajo: DetalleConversacion["conversacion"]["trabajo"];
  alCerrar: () => void; alEnviar: (d: { precio: number; formaPago: FormaPropuesta; cantidad?: number; nota?: string }) => Promise<boolean>;
}) {
  const inicial: FormaPropuesta = trabajo.formaPago === "convenir" ? "fijo" : trabajo.formaPago;
  const [precio, setPrecio] = useState(trabajo.presupuesto != null ? String(trabajo.presupuesto) : "");
  const [forma, setForma] = useState<FormaPropuesta>(inicial);
  const [cantidad, setCantidad] = useState("1");
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const conCantidad = CON_CANTIDAD.includes(forma);
  const n = Number(precio.replace(",", ".")), c = conCantidad ? Math.max(0, Math.floor(Number(cantidad))) : 1;
  const total = Number.isFinite(n) && n > 0 && c > 0 ? Math.round(n * c * 100) / 100 : 0;
  const cobro = comision(total);
  const falta = soyPro && saldo != null ? Math.max(0, Math.round((cobro - saldo) * 100) / 100) : 0;
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try { await alEnviar({ precio: n, formaPago: forma, ...(conCantidad ? { cantidad: c } : {}), ...(nota.trim() ? { nota: nota.trim() } : {}) }); }
    finally { setOcupado(false); }
  }
  return (
    <form className="cchFormPropuesta" onSubmit={enviar}>
      <div className="cchCajaCabeza"><strong>💲 Enviar una propuesta</strong><button type="button" className="botonIcono" aria-label="Cerrar" onClick={alCerrar}>×</button></div>
      <div className="pfRejilla">
        <label className="pfCampo"><span>Precio (S/){conCantidad ? ` por ${UNIDADES[forma][0]}` : ""}</span>
          <input inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} required autoFocus placeholder="0.00" /></label>
        <label className="pfCampo"><span>Cómo se paga</span>
          <select value={forma} onChange={(e) => setForma(e.target.value as FormaPropuesta)}>
            {FORMAS.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
          </select></label>
        {conCantidad && (
          <label className="pfCampo"><span>¿Cuántas {UNIDADES[forma][1]}? (estimado)</span>
            <input type="number" min={1} max={CACHUELO.limites.cantidadMaxima} value={cantidad} onChange={(e) => setCantidad(e.target.value)} required /></label>
        )}
        <label className="pfCampo cchAncho"><span>Detalle (opcional)</span>
          <textarea rows={2} maxLength={CACHUELO.limites.notaPropuesta} value={nota} onChange={(e) => setNota(e.target.value)}
            placeholder="Qué incluye, materiales, cuándo puedes…" /></label>
      </div>
      <div className="cchPropuestaResumen">
        <span>Total{conCantidad ? " estimado" : ""}: <strong>{soles(total)}</strong></span>
        {soyPro && total > 0 && <span className="small">Si el cliente acepta, se descontarán <strong>{soles(cobro)}</strong> ({PCT} %) de tu saldo{saldo != null ? ` (tienes ${soles(saldo)})` : ""}.</span>}
        {!soyPro && <span className="small cchTenue">Proponer y aceptar es gratis para ti.</span>}
      </div>
      {falta > 0 && <div className="cchAvisoSaldo"><span>Te faltan {soles(falta)} de saldo para esta propuesta.</span><Link className="boton botonChico primary" to="/app/saldo">Recargar</Link></div>}
      <div className="pfBotones">
        <button type="submit" className="primary" disabled={ocupado || total <= 0 || falta > 0}>Enviar propuesta</button>
        <button type="button" onClick={alCerrar}>Cancelar</button>
      </div>
    </form>
  );
}

/** Escribir, adjuntar una foto o un PDF y abrir el formulario de propuesta. Enter envía; Mayús+Enter, salto de línea. */
function Redactor({ id, puedeProponer, alProponer, hacer }: {
  id: number; puedeProponer: boolean; alProponer: () => void; hacer: (f: () => Promise<unknown>) => Promise<boolean>;
}) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    if (await hacer(() => cachuelo.escribir(id, t))) setTexto("");
    setEnviando(false);
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); }
  };
  async function adjuntar(f: File | undefined) {
    if (!f) return;
    setEnviando(true);
    await hacer(async () => {
      if (f.type === "application/pdf") {
        if (f.size > PDF_MAX) throw new Error("El PDF puede pesar hasta 5 MB");
        return cachuelo.adjuntar(id, f, f.name);
      }
      if (!/^image\//.test(f.type)) throw new Error("Puedes enviar fotos (JPG o PNG) o documentos PDF");
      const foto = await reducirFoto(f);
      return cachuelo.adjuntar(id, foto, f.name.replace(/\.[^.]+$/, "") + ".jpg");
    });
    setEnviando(false);
    if (archivo.current) archivo.current.value = "";
  }
  return (
    <form className="cchRedactor" onSubmit={enviar}>
      <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" hidden onChange={(e) => adjuntar(e.target.files?.[0])} />
      <button type="button" className="botonIcono" title="Adjuntar una foto o un PDF" aria-label="Adjuntar una foto o un PDF" disabled={enviando} onClick={() => archivo.current?.click()}>📎</button>
      {puedeProponer && <button type="button" className="botonChico cchBotonProponer" onClick={alProponer} title="Enviar una propuesta de precio">💲<span className="soloEscritorio"> Propuesta</span></button>}
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={tecla} rows={1} maxLength={CACHUELO.limites.mensaje}
        placeholder="Escribe un mensaje…" aria-label="Mensaje" />
      <button type="submit" className="primary" disabled={enviando || !texto.trim()}>Enviar</button>
    </form>
  );
}
