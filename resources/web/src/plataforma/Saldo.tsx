import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { TARIFAS, alcanzaPara, costoEnvio, formatoPrecio, type EstadoSaldo, type Movimiento, type PagoFila, type TipoMovimiento } from "../../../shared/tarifas";
import { ErrorApi, plataforma, urls, type TarifasServidor } from "./api";
import { fechaHora } from "./Panel";
import { usarSesion } from "./sesion";
import { TITULAR, VentanaLegal } from "../componentes/Legal";

/*
 * Saldo de la cuenta (reemplaza a los planes): se recarga cuando se quiere y se descuenta solo lo que usa el servidor.
 * Los montos vienen de resources/shared/tarifas.json, el mismo archivo que usa Laravel.
 */

const ORIGEN_BONO: Record<EstadoSaldo["bonosDetalle"][number]["origen"], string> = {
  bienvenida: "Bono de bienvenida", referido: "Bono por invitación", ajuste: "Compensación", conversion: "Conversión de tu plan anterior",
};
const TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  recarga: "Recarga", bono: "Bono", cobro: "Uso", devolucion: "Devolución", ajuste: "Ajuste", conversion: "Conversión", anulacion: "Bono anulado", retiro: "Recarga revertida",
};
const ESTADO_PAGO: Record<PagoFila["estado"], string> = { pendiente: "Pendiente", aprobado: "Aprobado", rechazado: "Rechazado", cancelado: "Cancelado" };
const soloFecha = (iso: string) => fechaHora(iso).slice(0, 10);

let consultaTarifas: Promise<TarifasServidor> | null = null;
/**
 * Moneda del servidor y si los pagos en línea están activos (una sola consulta por carga de la página). Los montos
 * salen de TARIFAS; mientras llega la respuesta se usa la moneda de la sesión y de los pagos aún no se sabe (undefined).
 */
export function usarTarifas() {
  const { usuario } = usarSesion();
  const [t, setT] = useState<TarifasServidor | null>(null);
  useEffect(() => {
    let vivo = true;
    consultaTarifas ??= plataforma.tarifas().catch((e) => { consultaTarifas = null; throw e; });
    consultaTarifas.then((r) => { if (vivo) setT(r); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return { moneda: t?.moneda ?? usuario?.moneda ?? "PEN", pagosActivos: t?.pagosActivos };
}

/** Monto sugerido para cubrir lo que falta: el primer monto fijo que alcance, o lo que falta redondeado (dentro del rango). */
function sugerir(falta: number | null) {
  const { montos, minimo, maximo } = TARIFAS.recargas;
  if (!falta || falta <= 0) return montos[1] ?? minimo;
  return montos.find((m) => m >= falta) ?? Math.min(maximo, Math.max(minimo, Math.ceil(falta)));
}

/**
 * Recargar: montos sugeridos o uno libre; lleva a pagar a la página segura de Mercado Pago. Mientras los pagos en línea no
 * estén activos en el servidor, la recarga se pide por correo y se suma a mano.
 */
export function Recargar({ moneda, pagosActivos, falta = null }: { moneda: string; pagosActivos: boolean; falta?: number | null }) {
  const { montos, minimo, maximo } = TARIFAS.recargas;
  const [elegido, setElegido] = useState<number | "otro">(() => sugerir(falta));
  const [otro, setOtro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [legal, setLegal] = useState(false);
  const { usuario } = usarSesion();
  const monto = elegido === "otro" ? Number(otro.replace(",", ".")) : elegido;
  const valido = Number.isFinite(monto) && monto >= minimo && monto <= maximo && /^\d+([.,]\d{1,2})?$/.test(elegido === "otro" ? otro.trim() : String(monto));
  async function pagar() {
    if (!valido) return setError(`Elige un monto desde ${formatoPrecio(minimo, moneda)} hasta ${formatoPrecio(maximo, moneda)}.`);
    setEnviando(true);
    setError("");
    try {
      location.href = (await plataforma.recargar(monto)).url;
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : "No se pudo iniciar el pago.");
      setEnviando(false);
    }
  }
  return (
    <div className="recargar">
      {falta && falta > 0 && <div className="notice">Te faltan <strong>{formatoPrecio(falta, moneda)}</strong> para lo que querías hacer. Recarga y vuelve a intentarlo.</div>}
      <div className="recargaMontos" role="radiogroup" aria-label="Monto de la recarga">
        {montos.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={elegido === m} className={elegido === m ? "on" : ""} onClick={() => setElegido(m)}>
            <strong>{formatoPrecio(m, moneda).replace(/\.00$/, "")}</strong>
            <small>{alcanzaPara(m, costoEnvio(1))} envíos a firmar</small>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={elegido === "otro"} className={elegido === "otro" ? "on" : ""} onClick={() => setElegido("otro")}>
          <strong>Otro monto</strong><small>de {minimo} a {maximo}</small>
        </button>
      </div>
      {elegido === "otro" && (
        <label className="recargaOtro">Monto a recargar
          <input type="text" inputMode="decimal" autoFocus placeholder={`Por ejemplo ${montos[2] ?? 20}`} value={otro} onChange={(e) => setOtro(e.target.value)} />
        </label>
      )}
      {!valido || pagosActivos
        ? <button type="button" className="primary" disabled={enviando || !valido} onClick={pagar}>
          {enviando ? "Abriendo Mercado Pago…" : valido ? `Recargar ${formatoPrecio(monto, moneda)} con Mercado Pago →` : "Elige un monto"}
        </button>
        : <a className="boton primary" href={correoRecarga(formatoPrecio(monto, moneda), usuario?.email)}>✉️ Escríbenos para recargar {formatoPrecio(monto, moneda)}</a>}
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <p className="demoNote">
        {pagosActivos
          ? <>🔒 Pagas en la página segura de <strong>Mercado Pago</strong> (tarjeta, Yape y otros medios). El saldo se suma al confirmarse el pago y <strong>no vence</strong>;
            no se cobra nada cada mes.</>
          : <>Por ahora las recargas se hacen a mano: escríbenos a <strong>{TITULAR.correo}</strong> con el monto, te decimos cómo pagar (Yape, Plin o transferencia) y sumamos
            tu saldo. <strong>No vence</strong> y no se cobra nada cada mes.</>}
        {" "}<a href="#" onClick={(e) => { e.preventDefault(); setLegal(true); }}>Ver Términos</a>.
      </p>
      {legal && <VentanaLegal tipo="terminos" alCerrar={() => setLegal(false)} />}
    </div>
  );
}

/** El correo para pedir una recarga a mano, ya escrito. */
function correoRecarga(monto: string, cuenta?: string) {
  const cuerpo = `Hola, quiero recargar ${monto} de saldo.${cuenta ? `\nMi cuenta: ${cuenta}` : ""}`;
  return `mailto:${TITULAR.correo}?subject=${encodeURIComponent("Recarga de saldo")}&body=${encodeURIComponent(cuerpo)}`;
}

/** Lo que da tener saldo, lo que cuesta cada herramienta y lo que es gratis («Tarifas» y «Mi saldo»). */
export function TablaTarifas({ moneda }: { moneda: string }) {
  const c = TARIFAS.cobros, com = TARIFAS.comision;
  return (
    <div className="tarifas">
      <section className="tarifasConSaldo">
        <h3>Con saldo en tu cuenta, si buscas cachuelos</h3>
        <ul className="tarifasGratis">{TARIFAS.conSaldo.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="small">Por esto no se descuenta nada: basta con tener saldo, recargado o de regalo.</p>
      </section>
      <section>
        <h3>Se descuenta de tu saldo</h3>
        <ul className="tarifasLista">
          <li><span><strong>Comisión al cerrar un trabajo en Cachuelo</strong><small>Solo para profesionales. Del precio acordado, con un mínimo de {formatoPrecio(com.minimo, moneda)} y un máximo de {formatoPrecio(com.maximo, moneda)}</small></span><b>{com.porcentaje} %</b></li>
          {[c.envio, c.firmanteExtra, c.envioVarios, c.exTrae].map((t) => (
            <li key={t.nombre}><span><strong>{t.nombre}</strong><small>{t.detalle}</small></span><b>{formatoPrecio(t.monto, moneda)}</b></li>
          ))}
        </ul>
      </section>
      <section>
        <h3>Gratis, siempre</h3>
        <ul className="tarifasGratis">{TARIFAS.gratis.map((g) => <li key={g}>{g}</li>)}</ul>
        <p className="small">Al crear tu cuenta recibes un <strong>{TARIFAS.bienvenida.nombre.toLowerCase()} de {formatoPrecio(TARIFAS.bienvenida.monto, moneda)}</strong> (vence a los {TARIFAS.bienvenida.dias} días).</p>
      </section>
    </div>
  );
}

/** «Mi saldo»: saldo y bonos, recargar, tarifas, logo, movimientos y recargas. */
export function MiSaldo() {
  const [d, setD] = useState<{ saldo: EstadoSaldo; movimientos: Movimiento[]; pagos: PagoFila[] } | null>(null);
  const [error, setError] = useState("");
  const [params] = useSearchParams();
  const falta = Number(params.get("falta")) || null;
  useEffect(() => { plataforma.cuenta().then(setD).catch((e) => setError((e as Error).message)); }, []);
  useEffect(() => {
    if (d && (falta || location.hash === "#recargar")) document.getElementById("recargar")?.scrollIntoView({ block: "start" });
  }, [d, falta]);
  if (error) return <div className="card"><div className="afAlerta">{error}</div></div>;
  if (!d) return <div className="card"><p id="loading">Cargando…</p></div>;
  const s = d.saldo, m = s.moneda;
  return (
    <>
      <div className="card">
        <div className="sidePanelHead"><div><h1>💰 Mi saldo</h1><p className="small">Sin planes ni pagos mensuales: recarga cuando lo necesites y paga solo lo que usas.</p></div></div>
        {s.invitado && <div className="guestAltRow">Entraste <strong>sin cuenta</strong>. <Link to="/registro">Crea tu cuenta</Link> para usar saldo: recibirás un bono de bienvenida y conservarás tus documentos.</div>}
        <div className="saldoGrande">
          <span>Disponible</span>
          <strong>{formatoPrecio(s.total, m)}</strong>
          <small>Alcanza para {alcanzaPara(s.total, costoEnvio(1))} envíos a firmar</small>
        </div>
        <div className="kpiGrid">
          <div className="kpiCard"><div className="kpiVal">{formatoPrecio(s.saldo, m)}</div><div className="kpiLbl">Saldo recargado · no vence</div></div>
          <div className="kpiCard"><div className="kpiVal">{formatoPrecio(s.bonos, m)}</div><div className="kpiLbl">Bonos · se usan primero · <Link to="/app/referidos">Gana más invitando</Link></div></div>
        </div>
        {s.bonosDetalle.length > 0 && (
          <ul className="bonosLista">
            {s.bonosDetalle.map((b) => <li key={b.id}>{ORIGEN_BONO[b.origen]}: <strong>{formatoPrecio(b.restante, m)}</strong>{b.venceEn ? ` · vence el ${soloFecha(b.venceEn)}` : ""}</li>)}
          </ul>
        )}
      </div>
      {!s.invitado && (
        <div className="card" id="recargar">
          <h2>Recargar saldo</h2>
          <Recargar moneda={m} pagosActivos={s.pagosActivos} falta={falta} />
        </div>
      )}
      <div className="card">
        <h2>Cuánto cuesta</h2>
        <TablaTarifas moneda={m} />
      </div>
      {!s.invitado && <LogoCuenta />}
      <div className="card">
        <h2>Movimientos</h2>
        {d.movimientos.length === 0 ? <p>Todavía no hay movimientos.</p> : (
          <div className="tabla-envoltura">
            <table className="dataTable">
              <thead><tr><th>Fecha</th><th>Tipo</th><th>Concepto</th><th className="num">Monto</th><th className="num">Disponible después</th></tr></thead>
              <tbody>
                {d.movimientos.map((x) => (
                  <tr key={x.id}>
                    <td>{fechaHora(x.creadoEn)}</td><td>{TIPO_MOVIMIENTO[x.tipo]}</td><td>{x.concepto}</td>
                    <td className={`num ${x.monto < 0 ? "montoMenos" : "montoMas"}`}>{x.monto > 0 ? "+" : ""}{formatoPrecio(x.monto, m)}</td>
                    <td className="num">{formatoPrecio(x.saldoDespues + x.bonosDespues, m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="card">
        <h2>Recargas</h2>
        {d.pagos.length === 0 ? <p>Todavía no recargaste saldo.</p> : (
          <div className="tabla-envoltura">
            <table className="dataTable">
              <thead><tr><th>Fecha</th><th>Concepto</th><th className="num">Monto</th><th>Estado</th><th>Comprobante</th></tr></thead>
              <tbody>
                {d.pagos.map((p) => (
                  <tr key={p.id}><td>{fechaHora(p.creadoEn)}</td><td>{p.titulo}</td><td className="num">{formatoPrecio(p.monto, p.moneda)}</td><td><span className={`insignia pago-${p.estado}`}>{ESTADO_PAGO[p.estado]}</span></td><td>{p.estado === "aprobado" && !s.invitado ? <Link to="/app/perfil#pfComprobantes">📄 Boleta / factura</Link> : "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/** Vuelta desde Mercado Pago: confirma la recarga con el servidor y muestra el resultado. */
export function ResultadoPago() {
  const [params] = useSearchParams();
  const { recargar } = usarSesion();
  const id = Number(params.get("pago"));
  const [pago, setPago] = useState<PagoFila | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) return setError("Pago no encontrado.");
    let intentos = 0, vivo = true;
    // El aviso de Mercado Pago puede tardar unos segundos: se consulta varias veces.
    const consultar = async () => {
      try {
        const p = await plataforma.verificarPago(id);
        if (!vivo) return;
        setPago(p);
        if (p.estado === "aprobado") recargar();
        if (p.estado === "pendiente" && ++intentos < 8) setTimeout(consultar, 2500);
      } catch (e) {
        if (vivo) setError((e as Error).message);
      }
    };
    consultar();
    return () => { vivo = false; };
  }, [id, recargar]);
  return (
    <div className="card angosta">
      {error ? <div className="afAlerta">{error}</div> : !pago ? <p id="loading">Confirmando tu pago…</p> : (
        <>
          <h1>{pago.estado === "aprobado" ? "✓ ¡Recarga aprobada!" : pago.estado === "pendiente" ? "Pago en proceso" : "El pago no se completó"}</h1>
          <div className={pago.estado === "aprobado" ? "okNotice" : "notice"}>
            <strong>{pago.titulo}</strong> · {formatoPrecio(pago.monto, pago.moneda)}<br />
            {pago.estado === "aprobado" ? "Ya está en tu saldo." :
              pago.estado === "pendiente" ? "Mercado Pago todavía está procesando el pago (por ejemplo, un pago en efectivo o transferencia). Se sumará a tu saldo cuando se confirme." :
              "No se te cobró nada. Puedes intentarlo de nuevo con otro medio de pago."}
          </div>
          <div className="readyBar">
            <Link className="boton primary" to="/app">Ir a mi cuenta</Link>
            <Link className="boton" to="/app/saldo">Ver mi saldo</Link>
          </div>
        </>
      )}
    </div>
  );
}

/** Aviso compacto del saldo en «Mis documentos». */
export function SaldoPanel({ estado }: { estado: EstadoSaldo | null }) {
  if (!estado || estado.invitado) return null;
  const envios = alcanzaPara(estado.total, costoEnvio(1));
  const poco = envios <= 2;
  return (
    <div className={`cupo ${poco ? "pocos" : ""}`}>
      <span>
        💰 Saldo <strong>{formatoPrecio(estado.total, estado.moneda)}</strong> · alcanza para {envios} {envios === 1 ? "envío" : "envíos"} a firmar
        {estado.bonos > 0 ? ` · incluye ${formatoPrecio(estado.bonos, estado.moneda)} de bonos` : ""}
      </span>
      <Link to="/app/saldo">{poco ? "Recargar" : "Mi saldo"}</Link>
    </div>
  );
}

/** Si el error es por saldo insuficiente (402), el enlace para recargar lo que falta. */
export function EnlaceRecargar({ error, chico = true }: { error: unknown; chico?: boolean }) {
  const s = error instanceof ErrorApi ? error.saldo : null;
  if (!s) return null;
  return <Link className={`boton primary ${chico ? "botonChico" : ""}`} to={s.falta > 0 ? `/app/saldo?falta=${s.falta}` : "/app/saldo#recargar"}>Recargar saldo</Link>;
}

/** Logo propio: aparece a los firmantes y en el certificado de firmas (incluido para todas las cuentas). */
function LogoCuenta() {
  const [version, setVersion] = useState(0);
  const [hay, setHay] = useState(true);
  const [error, setError] = useState("");
  async function subir(archivo?: File) {
    if (!archivo) return;
    setError("");
    try { await plataforma.subirLogo(archivo); setHay(true); setVersion((v) => v + 1); }
    catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="card">
      <h2>Logo de tu empresa</h2>
      <p className="small">Aparece a los firmantes y en el certificado de firmas. Incluido sin costo.</p>
      <div className="logoCuenta">
        <div className="logoVista">{hay ? <img src={`${urls.logo()}?v=${version}`} alt="Logo" onError={() => setHay(false)} /> : <span className="afExtraHint">Sin logo</span>}</div>
        <div className="row">
          <label className="boton primary">Subir logo (PNG o JPG)<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {hay && <button type="button" className="danger" onClick={async () => { await plataforma.quitarLogo(); setHay(false); }}>Quitar</button>}
        </div>
      </div>
      {error && <div className="afAlerta">{error}</div>}
    </div>
  );
}
