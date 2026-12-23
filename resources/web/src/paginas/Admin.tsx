import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { formatoMonto } from "../../../shared/calculos";
import type { Estado } from "../../../shared/esquema";
import { api, ErrorApi, urlPdf, type FilaAdmin } from "../api";
import { EstadoInsignia, fechaHora } from "../componentes/Estado";

export const CLAVE = "reembolso-admin";
export const leerClave = () => {
  try { return sessionStorage.getItem(CLAVE) ?? ""; } catch { return ""; }
};

/** Panel para quien recopila las solicitudes: lista, filtra y abre los PDF. */
export function Admin() {
  const [clave, setClave] = useState(leerClave);
  const [entrada, setEntrada] = useState("");
  const [filas, setFilas] = useState<FilaAdmin[] | null>(null);
  const [estado, setEstado] = useState<Estado | "">("");
  const [buscar, setBuscar] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!clave) return;
    const t = setTimeout(async () => {
      try {
        setFilas(await api.listar(clave, { estado, buscar }));
        setError("");
        try { sessionStorage.setItem(CLAVE, clave); } catch { /* sin almacenamiento */ }
      } catch (e) {
        if (e instanceof ErrorApi && e.status === 401) {
          setClave("");
          try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
        }
        setError((e as Error).message);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [clave, estado, buscar]);

  if (!clave)
    return (
      <form className="tarjeta angosta" onSubmit={(e: FormEvent) => { e.preventDefault(); setClave(entrada); }}>
        <h1>Panel de solicitudes</h1>
        <label className="campo ancho-completo">
          <span className="campo-etiqueta">Contraseña</span>
          <input type="password" value={entrada} onChange={(e) => setEntrada(e.target.value)} autoFocus autoComplete="current-password" />
        </label>
        {error && <div className="alerta error-bloque">{error}</div>}
        <div className="acciones"><button className="boton-principal">Entrar</button></div>
      </form>
    );

  const total = (filas ?? []).filter((f) => f.estado !== "rechazada").reduce((a, f) => a + f.totalCentavos, 0);

  return (
    <>
      <div className="titulo-pagina">
        <h1>Solicitudes</h1>
        <Link to="/admin/reclamaciones">Atender Libro de Reclamaciones →</Link>
        <Link to="/admin/cachuelo">Moderar Cachuelo (reportes) →</Link>
        <p>{filas ? `${filas.length} solicitud${filas.length === 1 ? "" : "es"} · total no rechazado ${formatoMonto(total)}` : "Cargando…"}</p>
      </div>
      <div className="filtros">
        <input type="search" placeholder="Buscar por nombre, estaca, barrio o factura" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        <select value={estado} onChange={(e) => setEstado(e.target.value as Estado | "")}>
          <option value="">Todas</option>
          <option value="pendiente">Pendientes</option>
          <option value="aprobada">Aprobadas</option>
          <option value="rechazada">Rechazadas</option>
        </select>
        <button type="button" className="boton-texto" onClick={() => { setClave(""); try { sessionStorage.removeItem(CLAVE); } catch { /* */ } }}>Salir</button>
      </div>
      {error && <div className="alerta error-bloque">{error}</div>}
      <div className="tarjeta tabla-envoltura">
        <table>
          <thead>
            <tr><th>Factura</th><th>Beneficiario</th><th>Estaca / Barrio</th><th>Firmada</th><th>Estado</th><th className="num">Total</th><th /></tr>
          </thead>
          <tbody>
            {filas?.map((f) => (
              <tr key={f.token}>
                <td><Link to={`/s/${f.token}`}>{f.numeroFactura}</Link></td>
                <td>{f.nombre}</td>
                <td>{f.estaca} / {f.barrio}</td>
                <td>{fechaHora(f.firmadoEn)}</td>
                <td><EstadoInsignia estado={f.estado} />{f.aprobadorNombre && <div className="nota">{f.aprobadorNombre}</div>}</td>
                <td className="num">{formatoMonto(f.totalCentavos)}</td>
                <td><a href={urlPdf(f.token)} target="_blank" rel="noopener">PDF</a></td>
              </tr>
            ))}
            {filas?.length === 0 && <tr><td colSpan={7} className="nota">No hay solicitudes.</td></tr>}
          </tbody>
        </table>
      </div>
      <CuentasAdmin clave={clave} />
    </>
  );
}

interface FilaCuenta {
  id: number; nombre: string; email: string | null; saldo: number; bonos: number;
  documentos: number; usuarios: number; gastadoMes: number; pagado: number; creadoEn: string;
}

/** Envía una acción de administración (con la contraseña) y devuelve el JSON o lanza el mensaje de error del servidor. */
export async function accionAdmin<T>(clave: string, ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(ruta, cuerpo === undefined ? { headers: { "x-admin-password": clave } } : {
    method: "POST", headers: { "x-admin-password": clave, "Content-Type": "application/json", "X-AutograFlow": "1" }, body: JSON.stringify(cuerpo),
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error([datos.error, ...Object.values((datos.campos ?? {}) as Record<string, string>)].filter(Boolean).join(": ") || "No se pudo completar.");
  return datos as T;
}

/**
 * Clientes de la plataforma: saldo, bonos y uso; recargas manuales (Yape, Plin, transferencia), ajustes con motivo y
 * el cierre de las suscripciones del Básico que quedaron de cuando había planes.
 */
function CuentasAdmin({ clave }: { clave: string }) {
  const [datos, setDatos] = useState<{ suscripcionesAbiertas: number; cuentas: FilaCuenta[] } | null>(null);
  const [error, setError] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const cargar = async () => {
    try { setDatos(await accionAdmin(clave, "/api/admin/cuentas")); setError(""); }
    catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { cargar(); }, [clave]);

  async function recargar(c: FilaCuenta) {
    const texto = prompt(`Recarga manual para ${c.nombre} (monto recibido por Yape, Plin o transferencia). Hazlo solo si ya recibiste el pago:`, "10");
    if (texto === null) return;
    try { await accionAdmin(clave, `/api/admin/cuentas/${c.id}/recarga`, { monto: Number(texto.replace(",", ".")) }); cargar(); }
    catch (e) { alert((e as Error).message); }
  }
  async function ajustar(c: FilaCuenta) {
    const texto = prompt(`Ajuste de saldo para ${c.nombre}: monto a sumar (negativo para descontar):`, "");
    if (!texto) return;
    const motivo = prompt("Motivo del ajuste (queda en sus movimientos):", "");
    if (!motivo) return;
    try { await accionAdmin(clave, `/api/admin/cuentas/${c.id}/ajuste`, { monto: Number(texto.replace(",", ".")), motivo }); cargar(); }
    catch (e) { alert((e as Error).message); }
  }
  async function cerrarSuscripciones() {
    if (!confirm("¿Cancelar en Mercado Pago todas las suscripciones del plan Básico que siguen abiertas? Ya no hay planes: no se les volverá a cobrar.")) return;
    setCerrando(true);
    try {
      const r = await accionAdmin<{ cerradas: number; quedan: number }>(clave, "/api/admin/suscripciones/cerrar", {});
      alert(`Se cerraron ${r.cerradas}.${r.quedan ? ` Quedan ${r.quedan}: vuelve a intentarlo más tarde.` : ""}`);
      cargar();
    } catch (e) { alert((e as Error).message); }
    finally { setCerrando(false); }
  }

  const cuentas = datos?.cuentas;
  return (
    <>
      <div className="titulo-pagina"><h1>Cuentas de AutograFlow</h1><p>{cuentas ? `${cuentas.length} cliente(s) · saldo total ${cuentas.reduce((a, c) => a + c.saldo, 0).toFixed(2)}` : "Cargando…"}</p></div>
      {error && <div className="alerta error-bloque">{error}</div>}
      {!!datos?.suscripcionesAbiertas && (
        <div className="alerta">
          Quedan <strong>{datos.suscripcionesAbiertas}</strong> suscripción(es) del plan Básico abiertas en Mercado Pago.{" "}
          <button type="button" className="boton-texto" disabled={cerrando} onClick={cerrarSuscripciones}>{cerrando ? "Cerrando…" : "Cerrar suscripciones antiguas"}</button>
        </div>
      )}
      <div className="tarjeta tabla-envoltura">
        <table>
          <thead><tr><th>Cliente</th><th className="num">Saldo</th><th className="num">Bonos</th><th className="num">Gastado este mes</th><th className="num">Documentos</th><th className="num">Recargado</th><th>Acciones</th></tr></thead>
          <tbody>
            {cuentas?.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.nombre}</strong><div className="nota">{c.email} · {c.usuarios} usuario(s) · desde {fechaHora(c.creadoEn)}</div></td>
                <td className="num">{c.saldo.toFixed(2)}</td>
                <td className="num">{c.bonos.toFixed(2)}</td>
                <td className="num">{c.gastadoMes.toFixed(2)}</td>
                <td className="num">{c.documentos}</td>
                <td className="num">{c.pagado.toFixed(2)}</td>
                <td>
                  <button type="button" className="boton-texto" onClick={() => recargar(c)}>Recarga manual</button>{" "}
                  <button type="button" className="boton-texto" onClick={() => ajustar(c)}>Ajuste</button>
                </td>
              </tr>
            ))}
            {cuentas?.length === 0 && <tr><td colSpan={7} className="nota">Todavía no hay cuentas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
