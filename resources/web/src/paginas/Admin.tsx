import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

export const CLAVE = "autograflow-admin";
export const leerClave = () => {
  try { return sessionStorage.getItem(CLAVE) ?? ""; } catch { return ""; }
};
const olvidarClave = () => {
  try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
};
/** El servidor responde 401 «Contraseña incorrecta» si la clave no coincide con ADMIN_PASSWORD. */
const esClaveIncorrecta = (e: unknown) => /contraseña|autoriz|401/i.test((e as Error).message);
const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Administración de AutograFlow (contraseña ADMIN_PASSWORD): cuentas y saldo, y los enlaces a Reclamaciones y a Cachuelo. */
export function Admin() {
  const [clave, setClave] = useState(leerClave);
  const [entrada, setEntrada] = useState("");
  const [error, setError] = useState("");

  const salir = (mensaje = "") => { setClave(""); setError(mensaje); olvidarClave(); };

  if (!clave)
    return (
      <form className="tarjeta angosta" onSubmit={(e: FormEvent) => { e.preventDefault(); setError(""); setClave(entrada); }}>
        <h1>Administración</h1>
        <label className="campo ancho-completo">
          <span className="campo-etiqueta">Contraseña</span>
          <input type="password" value={entrada} onChange={(e) => setEntrada(e.target.value)} autoFocus autoComplete="current-password" />
        </label>
        {error && <div className="alerta error-bloque">{error}</div>}
        <div className="acciones"><button className="boton-principal">Entrar</button></div>
      </form>
    );

  return (
    <>
      <div className="titulo-pagina">
        <h1>Administración</h1>
        <Link to="/admin/reclamaciones">Atender Libro de Reclamaciones →</Link>
        <Link to="/admin/cachuelo">Moderar Cachuelo (reportes) →</Link>
        <Link to="/admin/cachuelo#verificaciones">Verificar negocios de Cachuelo →</Link>
        <button type="button" className="boton-texto" onClick={() => salir()}>Salir</button>
      </div>
      <CuentasAdmin clave={clave} alRechazarClave={salir} />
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
function CuentasAdmin({ clave, alRechazarClave }: { clave: string; alRechazarClave: (mensaje: string) => void }) {
  const [datos, setDatos] = useState<{ suscripcionesAbiertas: number; cuentas: FilaCuenta[] } | null>(null);
  const [error, setError] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const cargar = async () => {
    try {
      setDatos(await accionAdmin(clave, "/api/admin/cuentas"));
      setError("");
      try { sessionStorage.setItem(CLAVE, clave); } catch { /* sin almacenamiento */ }
    } catch (e) {
      if (esClaveIncorrecta(e)) alRechazarClave((e as Error).message);
      else setError((e as Error).message);
    }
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
      <div className="titulo-pagina"><h2>Cuentas de AutograFlow</h2><p>{cuentas ? `${cuentas.length} cliente(s) · saldo total ${cuentas.reduce((a, c) => a + c.saldo, 0).toFixed(2)}` : "Cargando…"}</p></div>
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
