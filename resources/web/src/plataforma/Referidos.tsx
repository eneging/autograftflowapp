import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { formatoPrecio } from "../../../shared/tarifas";
import { usarSesion } from "./sesion";
import { PortadaMarco } from "./Portada";
import { usarTarifas } from "./Saldo";
import { solicitar } from "../reclamaciones/api";
import "./referidos.css";

/** Reglas del programa (config/referidos.php): los premios son saldo promocional, no documentos. */
interface Reglas { activo: boolean; bono_referidor: number; bono_referido: number; recarga_minima: number; espera_dias: number; vigencia_dias: number; tope_mensual: number; version: string }
interface EstadoReferidos {
  codigo: string; enlace: string; ganado: number; registrados: number; conRecarga: number; moneda: string; reglas: Reglas;
  historial: { id: number; alias: string; estado: string; monto: number; restante: number; creadoEn: string; liberarEn: string | null; venceEn: string | null }[];
}
const ETIQUETAS: Record<string, string> = { registrado: "Esperando su primera recarga", en_espera: "En espera de acreditación", acreditado: "Bono acreditado", vencido: "Bono vencido", anulado: "Recompensa anulada" };
const fecha = (f: string | null) => f ? new Date(f).toLocaleDateString("es-PE", { timeZone: "America/Lima", year: "numeric", month: "short", day: "numeric" }) : "—";

export function ReferidosPagina({ publico = false }: { publico?: boolean }) {
  const { usuario } = usarSesion();
  const { moneda: monedaServidor } = usarTarifas();
  const [reglas, setReglas] = useState<Reglas | null>(null);
  const [estado, setEstado] = useState<EstadoReferidos | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [intento, setIntento] = useState(0);
  const enlace = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let activo = true; setError("");
    solicitar<Reglas>("/api/referidos/reglas").then(r => { if(activo) setReglas(r); }).catch(e => { if(activo) setError(e.message); });
    if (!publico && usuario && !usuario.invitado) solicitar<EstadoReferidos>("/api/cuenta/referidos").then(d => { if(activo) { setEstado(d); setReglas(d.reglas); } }).catch(e => { if(activo) setError(e.message); });
    return () => { activo = false; };
  }, [usuario?.cuentaId, usuario?.invitado, publico, intento]);
  async function copiar(texto: string) {
    try { await navigator.clipboard.writeText(texto); setAviso("Copiado. Ya puedes compartirlo."); }
    catch { enlace.current?.focus(); enlace.current?.select(); setAviso("Copia el enlace seleccionado con el menú de tu dispositivo."); }
  }
  const moneda = estado?.moneda ?? monedaServidor;
  const precio = (n: number) => formatoPrecio(n, moneda);
  const contenido = <div className="referidosPagina">
    <div className="referidosHero"><span className="entradaEyebrow">COMPARTE ALGO QUE TE SIRVE</span><h1>Invita. Ayuda. Gana saldo.</h1><p>Comparte Cachuelo con alguien que busque trabajos cerca o necesite a alguien de su zona. Cuando haga su primera recarga, los dos reciben saldo de regalo.</p></div>
    {error && <div role="alert" className="afAlerta">{error} <button type="button" onClick={() => setIntento(n => n + 1)}>Volver a intentar</button></div>}
    {!reglas ? !error && <p role="status">Cargando el programa…</p> : <>
      {!reglas.activo && <p className="notice">El programa está pausado para nuevas invitaciones. Las recompensas ya registradas conservan sus condiciones.</p>}
      {estado && !publico ? <>
        <section className="referidoCompartir" aria-labelledby="tituloCompartir"><div><h2 id="tituloCompartir">Tu próxima invitación empieza aquí</h2><p>El saldo de regalo se suma a tu cuenta{usuario?.cuenta ? ` «${usuario.cuenta}»` : ""}.</p></div><div className="referidoCodigo"><span>Tu código</span><strong>{estado.codigo}</strong><button type="button" onClick={() => copiar(estado.codigo)}>Copiar código</button></div>
          <label htmlFor="enlaceReferido">Tu enlace de invitación</label><div className="referidoEnlace"><input id="enlaceReferido" ref={enlace} readOnly value={estado.enlace} onFocus={e => e.target.select()} /><button type="button" className="primary" onClick={() => copiar(estado.enlace)}>Copiar enlace ↗</button></div>
          <a className="referidoWhatsapp" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Encuentra cachuelos cerca de ti o publica gratis lo que necesitas en Cachuelo (y firma tus PDF con AutograFlow). Crear tu cuenta es gratis: ${estado.enlace}\nCon tu primera recarga de ${precio(reglas.recarga_minima)} o más recibes ${precio(reglas.bono_referido)} de regalo (y yo también gano saldo por invitarte).`)}`}>Compartir por WhatsApp ↗</a><span className="small" role="status">{aviso}</span>
        </section>
        <div className="referidosMetricas"><div><strong>{precio(estado.ganado)}</strong><span>Ganado por invitar</span></div><div><strong>{estado.registrados}</strong><span>Cuentas registradas con tu código</span></div><div><strong>{estado.conRecarga}</strong><span>Primeras recargas válidas</span></div></div>
      </> : !publico && usuario?.invitado ? <div className="referidoCompartir"><h2>Crea tu cuenta para participar</h2><p>Conserva tus documentos y consigue tu propio código de invitación.</p><Link className="boton primary" to="/registro">Crear cuenta gratis</Link></div> : <div className="referidoCompartir"><h2>Recomienda AutograFlow a tu manera</h2><p>Comparte tu código o tu enlace personal. La otra persona se registra gratis; el premio llega cuando hace su primera recarga.</p><Link className="boton primary" to={usuario && !usuario.invitado ? "/app/referidos" : "/registro"}>{usuario && !usuario.invitado ? "Ver mi código de referido" : "Crear cuenta gratis"}</Link></div>}
      <section aria-labelledby="premiosReferidos"><h2 id="premiosReferidos">Lo que ganan</h2><p>Solo por la primera recarga de {precio(reglas.recarga_minima)} o más de cada cuenta nueva que invitaste.</p><div className="referidosPremios">
        <div><span>Para ti, quien invita</span><strong>+{precio(reglas.bono_referidor)}</strong><span>a los {reglas.espera_dias} días de su recarga</span></div>
        <div><span>Para tu invitado</span><strong>+{precio(reglas.bono_referido)}</strong><span>en cuanto se aprueba su recarga</span></div>
      </div></section>
      <section className="referidosCondiciones" aria-labelledby="condicionesReferidos"><h2 id="condicionesReferidos">Así funciona, sin sorpresas</h2><ol>
        <li>La persona debe registrarse con tu enlace o ingresar tu código al crear su cuenta. No se añade después. No puedes referirte a ti mismo.</li>
        <li>Se premia una sola recarga por cuenta referida: la primera, si es de {precio(reglas.recarga_minima)} o más. Las recargas siguientes no generan otro bono.</li>
        <li>Tu bono espera {reglas.espera_dias} días desde la recarga aprobada. Si se reembolsa o hay un contracargo, se anulan los dos bonos (el tuyo pendiente y lo que tu invitado no haya usado del suyo).</li>
        <li>Puedes ganar hasta {precio(reglas.tope_mensual)} al mes por invitar. Si un bono supera ese límite, se difiere completo al mes siguiente; la fecha se muestra en tu historial.</li>
        <li>Cada bono vence {reglas.vigencia_dias} días después de acreditarse y se usa antes que tu saldo recargado.</li>
        <li>Los bonos son saldo promocional: sirven para las herramientas de AutograFlow y no se canjean por dinero ni se transfieren a otra cuenta.</li>
        <li>Comparte el enlace solo con personas interesadas. Por privacidad, el historial no muestra sus nombres ni sus correos.</li>
      </ol><p className="small">Condiciones del programa: versión {reglas.version}. Las invitaciones ya registradas conservan las reglas vigentes al registrarse.</p></section>
      {estado && !publico && <section className="referidosHistorial"><div className="referidosCabecera"><h2>Tu historial</h2><button type="button" onClick={() => setIntento(n => n + 1)}>Actualizar</button></div>{estado.historial.length === 0 ? <div className="referidosVacio"><strong>Tu primera invitación puede empezar hoy.</strong><p>Comparte tu enlace. Aquí verás los registros, las recargas y los bonos.</p></div> : <><p className="small">Últimas {estado.historial.length} invitaciones. Las condiciones de cada bono se conservan desde el registro.</p><div className="tabla-envoltura"><table className="dataTable"><thead><tr><th>Invitación</th><th>Estado</th><th>Bono</th><th>Disponible desde</th><th>Vence</th></tr></thead><tbody>{estado.historial.map(h => <tr key={h.id}><td>{h.alias}<small>{fecha(h.creadoEn)}</small></td><td>{ETIQUETAS[h.estado] ?? h.estado}</td><td>{h.estado === "acreditado" ? `${precio(h.restante)} de ${precio(h.monto)}` : h.monto ? precio(h.monto) : "—"}</td><td>{fecha(h.liberarEn)}</td><td>{fecha(h.venceEn)}</td></tr>)}</tbody></table></div></>}</section>}
    </>}
  </div>;
  return publico ? <PortadaMarco>{contenido}</PortadaMarco> : contenido;
}
