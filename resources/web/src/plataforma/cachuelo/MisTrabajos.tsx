import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ACUERDO_VIGENTE, CON_CANTIDAD, UNIDADES, type AcuerdoFila, type EstadoAcuerdo, type RespuestaGuardados, type Trabajo } from "../../../../shared/cachuelo";
import { Avatar } from "../../componentes/Avatar";
import { cachuelo } from "../api";
import { SinSaldo } from "./anuncios";
import { TarjetaTrabajo, Vacio, hace } from "./comun";
import { BotonReportar, Estrellas, FormResena, HojaCachuelo } from "./confianza";
import "../perfil.css";
import "./cachuelo.css";

type Pestana = "publicados" | "acuerdos" | "cerrados" | "guardados";
const PESTANAS: Pestana[] = ["publicados", "acuerdos", "cerrados", "guardados"];

const ESTADO_ACUERDO: Record<EstadoAcuerdo, [string, string]> = {
  esperando_saldo: ["⏳ Por confirmar", "rojo"], activo: ["🤝 Acordado", "verde"], iniciado: ["🔨 En curso", "azul"],
  entregado: ["📦 Terminado", "morado"], completado: ["✅ Completado", "verde"], vencido: ["Venció", "gris"], cancelado: ["Cancelado", "gris"],
};

/** «/app/mis-trabajos»: lo que publiqué (abierto o cerrado), mis acuerdos (como cliente o profesional) y lo que guardé. */
export function MisTrabajos() {
  const [p, setP] = useSearchParams();
  const pestana: Pestana = PESTANAS.find((x) => x === p.get("ver")) ?? "publicados";
  const [mios, setMios] = useState<Trabajo[] | null>(null);
  // Sin saldo en la cuenta no se ven los guardados (son anuncios), pero no se pierden: «total» dice cuántos hay.
  const [guardados, setGuardados] = useState<RespuestaGuardados | null>(null);
  const [acuerdos, setAcuerdos] = useState<AcuerdoFila[] | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  useEffect(() => {
    cachuelo.misTrabajos().then((r) => setMios(r.trabajos)).catch((e) => setError((e as Error).message));
    cachuelo.guardados().then(setGuardados).catch(() => setGuardados({ trabajos: [], total: 0, bloqueo: null }));
    cachuelo.acuerdos().then((r) => setAcuerdos(r.acuerdos)).catch(() => setAcuerdos([]));
  }, []);

  async function cerrar(t: Trabajo) {
    if (!confirm(`¿Cerrar «${t.titulo}»? Ya no aparecerá a los profesionales. Podrás verlo en «Cerrados».`)) return;
    setOcupado(t.id);
    try { const n = await cachuelo.cerrar(t.id); setMios((x) => x?.map((y) => (y.id === t.id ? { ...n, interesados: y.interesados } : y)) ?? null); }
    catch (e) { alert((e as Error).message); }
    finally { setOcupado(null); }
  }
  async function eliminar(t: Trabajo) {
    if (!confirm(`¿Eliminar «${t.titulo}»? Esto no se puede deshacer.`)) return;
    setOcupado(t.id);
    try { await cachuelo.eliminar(t.id); setMios((x) => x?.filter((y) => y.id !== t.id) ?? null); }
    catch (e) { alert((e as Error).message); }
    finally { setOcupado(null); }
  }

  // Publicados: abiertos y con un acuerdo en marcha. Cerrados: los que se cerraron y los que ya se hicieron.
  const abiertos = mios?.filter((t) => t.estado === "publicado" || t.estado === "acordado") ?? null;
  const cerrados = mios?.filter((t) => t.estado === "cerrado" || t.estado === "completado") ?? null;
  const lista = pestana === "publicados" ? abiertos : pestana === "cerrados" ? cerrados : pestana === "guardados" ? guardados?.trabajos : null;
  const vigentes = acuerdos?.filter((a) => ACUERDO_VIGENTE.includes(a.estado) || a.puedoResenar).length;
  const pestanas: [Pestana, string, number | undefined][] = [
    ["publicados", "Publicados", abiertos?.length], ["acuerdos", "🤝 Acuerdos", vigentes],
    ["cerrados", "Cerrados", cerrados?.length], ["guardados", "♥ Guardados", guardados?.total],
  ];

  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div><h1>Mis trabajos</h1><p>Lo que publicaste, los servicios que solicitaste, tus acuerdos y los trabajos que guardaste para ver después.</p></div>
        <Link className="boton primary" to="/app/publicar">＋ Publicar un trabajo</Link>
      </div>
      <div className="cchPestanas" role="tablist">
        {pestanas.map(([id, nombre, n]) => (
          <button key={id} type="button" role="tab" aria-selected={pestana === id} className={pestana === id ? "activo" : ""}
            onClick={() => setP(id === "publicados" ? {} : { ver: id }, { replace: true })}>
            {nombre} {n !== undefined && <span className="cchCuenta">{n}</span>}
          </button>
        ))}
      </div>
      {error && <div className="afAlerta">{error}</div>}
      {pestana === "acuerdos"
        ? !acuerdos ? <p id="loading">Cargando…</p>
          : !acuerdos.length
            ? <Vacio icono="🤝" titulo="Aún no tienes acuerdos" texto="Cuando una propuesta se acepta en «Mensajes», el acuerdo aparece aquí con los datos de contacto.">
              <Link className="boton" to="/app/mensajes">Ir a mensajes</Link>
            </Vacio>
            : <div className="cchLista">{acuerdos.map((a) => (
              <FilaAcuerdo key={a.id} a={a} alCalificar={(estrellas) => setAcuerdos((x) => x?.map((y) => (y.id === a.id ? { ...y, miResena: estrellas, puedoResenar: false } : y)) ?? null)} />
            ))}</div>
        : !lista ? <p id="loading">Cargando…</p>
          : !lista.length
            ? pestana === "guardados"
              ? guardados?.bloqueo === "saldo" && guardados.total > 0
                ? <SinSaldo titulo={guardados.total === 1 ? "Tienes 1 trabajo guardado" : `Tienes ${guardados.total} trabajos guardados`} />
              : <Vacio icono="♡" titulo="Aún no guardas trabajos" texto="Toca ♡ en un trabajo para tenerlo aquí."><Link className="boton" to="/app/explorar">Explorar trabajos</Link></Vacio>
              : pestana === "cerrados"
                ? <Vacio icono="📦" titulo="No tienes trabajos cerrados" texto="Aquí quedan los trabajos completados y las publicaciones que cerraste." />
                : <Vacio icono="📣" titulo="No tienes publicaciones abiertas" texto="Publica lo que necesitas: es gratis y lo verán los profesionales de tu zona.">
                  <Link className="boton primary" to="/app/publicar">Publicar un trabajo</Link>
                </Vacio>
            : <div className="cchLista">
              {lista.map((t) => (
                <TarjetaTrabajo key={t.id} t={t} compacta razones={false}
                  alGuardar={pestana === "guardados" ? (si) => { if (!si) setGuardados((x) => x && { ...x, trabajos: x.trabajos.filter((y) => y.id !== t.id), total: x.total - 1 }); } : undefined}
                  pie={t.esMio && (
                    <>
                      {t.solicitud
                        ? <Link className="cchPastilla azul" to="/app/mensajes">💬 Conversación con {t.solicitud.proveedor}</Link>
                        : t.interesados
                        ? <Link className="cchPastilla azul" to="/app/mensajes">💬 {t.interesados} {t.interesados === 1 ? "interesado" : "interesados"}</Link>
                        : <span className="cchTenue small" style={{ alignSelf: "center" }}>{t.alcanceTexto}</span>}
                      <span className="cchEspacio" />
                      {t.estado === "publicado" && !t.solicitud && <Link className="boton botonChico" to={`/app/publicar/${t.id}`}>✏️ Editar</Link>}
                      {t.estado === "publicado" && <button type="button" className="botonChico" disabled={ocupado === t.id} onClick={() => cerrar(t)}>✓ Cerrar</button>}
                      {!t.interesados && <button type="button" className="botonChico danger" disabled={ocupado === t.id} onClick={() => eliminar(t)}>Eliminar</button>}
                    </>
                  )} />
              ))}
            </div>}
    </div>
  );
}

function FilaAcuerdo({ a, alCalificar }: { a: AcuerdoFila; alCalificar: (estrellas: number) => void }) {
  const [texto, tono] = ESTADO_ACUERDO[a.estado];
  const [calificando, setCalificando] = useState(false);
  const u = UNIDADES[a.formaPago];
  const vigente = ACUERDO_VIGENTE.includes(a.estado) || a.estado === "completado";
  const soyPro = a.rol === "profesional";
  // Lo que me toca hacer ahora, si algo: confirmar el pago, iniciar, entregar o confirmar que se completó.
  const toca = a.estado === "esperando_saldo" && soyPro ? "Confirmar el acuerdo"
    : a.estado === "activo" && soyPro ? "▶ Iniciar"
      : a.estado === "iniciado" && soyPro ? "📦 Marcar como terminado"
        : a.estado === "entregado" && !soyPro ? "✓ Confirmar el trabajo" : null;
  return (
    <article className={`cchTrabajo ${vigente ? "" : "cerrado"}`}>
      <div className="cchTrabajoInsignias">
        <span className={`cchPastilla ${tono}`}>{texto}</span>
        <span className="cchPastilla">{soyPro ? "Tú trabajas" : "Tú contrataste"}</span>
        <span className="cchEspacio" />
        <span className="cchTenue small">{hace(a.completadoEn ?? a.cobradoEn ?? a.creadoEn)}</span>
      </div>
      <div className="cchTrabajoCabeza">
        <h3><Link to={`/t/${a.trabajo.id}`}>{a.trabajo.titulo}</Link></h3>
        <div className="cchPrecio">S/ {a.precio.toFixed(2)}</div>
      </div>
      <div className="cchProCabeza">
        <Avatar codigo={a.otro.avatar} inicial={(a.otro.nombre[0] || "?").toUpperCase()} tam={28} />
        <span className="cchCliente">{soyPro ? "Cliente" : "Profesional"}: <strong>{a.otro.nombre}</strong>
          {CON_CANTIDAD.includes(a.formaPago) && u ? ` · ${a.cantidad} ${a.cantidad === 1 ? u[0] : u[1]} estimadas` : ""}
          {a.comision != null && a.cobradoEn ? ` · Comisión: S/ ${a.comision.toFixed(2)}${a.devuelto ? " (devuelta)" : ""}` : ""}
        </span>
      </div>
      {a.estado === "cancelado" && a.motivo && <p className="cchTenue small cchNota">Motivo: {a.motivo}</p>}
      {a.estado === "entregado" && a.confirmarAntes && (
        <p className="cchTenue small cchNota">{soyPro ? "Esperando que el cliente lo confirme" : "Revísalo y confírmalo"}: se completa solo el {new Date(a.confirmarAntes).toLocaleDateString("es", { day: "numeric", month: "long" })}.</p>
      )}
      <div className="cchTrabajoPie">
        {a.miResena != null && <span className="cchMiResena" title="Tu calificación">Calificaste <Estrellas n={a.miResena} tam={13} /></span>}
        {a.estado === "cancelado" && soyPro && a.cobradoEn && !a.devuelto && (
          <BotonReportar objeto={{ acuerdoId: a.id }} que="este acuerdo" devolucion motivoInicial="devolucion">Pedir la devolución de la comisión</BotonReportar>
        )}
        <span className="cchEspacio" />
        {a.puedoResenar && <button type="button" className="botonChico primary" onClick={() => setCalificando(true)}>⭐ Calificar</button>}
        <Link className={`boton botonChico ${toca ? "primary" : ""}`} to={`/app/mensajes/${a.conversacionId}`}>{toca ?? "💬 Ver conversación"}</Link>
      </div>
      {calificando && (
        <HojaCachuelo titulo={`Califica a ${a.otro.nombre}`} subtitulo={a.trabajo.titulo} alCerrar={() => setCalificando(false)}>
          <FormResena rolSujeto={soyPro ? "cliente" : "profesional"} nombre={a.otro.nombre}
            alEnviar={async (d) => { await cachuelo.resenar(a.id, d); setCalificando(false); alCalificar(d.estrellas); }}
            alCancelar={() => setCalificando(false)} />
        </HojaCachuelo>
      )}
    </article>
  );
}
