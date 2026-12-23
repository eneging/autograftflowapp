import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CON_CANTIDAD, UNIDADES, type AcuerdoFila, type EstadoAcuerdo, type Trabajo } from "../../../../shared/cachuelo";
import { Avatar } from "../../componentes/Avatar";
import { cachuelo } from "../api";
import { TarjetaTrabajo, Vacio, hace } from "./comun";
import "../perfil.css";
import "./cachuelo.css";

type Pestana = "publicados" | "acuerdos" | "cerrados" | "guardados";
const PESTANAS: Pestana[] = ["publicados", "acuerdos", "cerrados", "guardados"];

const ESTADO_ACUERDO: Record<EstadoAcuerdo, [string, string]> = {
  activo: ["🤝 Activo", "verde"], esperando_saldo: ["⏳ Por confirmar", "rojo"], vencido: ["Venció", "gris"], cancelado: ["Cancelado", "gris"],
};

/** «/app/mis-trabajos»: lo que publiqué (abierto o cerrado), mis acuerdos (como cliente o profesional) y lo que guardé. */
export function MisTrabajos() {
  const [p, setP] = useSearchParams();
  const pestana: Pestana = PESTANAS.find((x) => x === p.get("ver")) ?? "publicados";
  const [mios, setMios] = useState<Trabajo[] | null>(null);
  const [guardados, setGuardados] = useState<Trabajo[] | null>(null);
  const [acuerdos, setAcuerdos] = useState<AcuerdoFila[] | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  useEffect(() => {
    cachuelo.misTrabajos().then((r) => setMios(r.trabajos)).catch((e) => setError((e as Error).message));
    cachuelo.guardados().then((r) => setGuardados(r.trabajos)).catch(() => setGuardados([]));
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

  const abiertos = mios?.filter((t) => t.estado === "publicado") ?? null;
  const cerrados = mios?.filter((t) => t.estado === "cerrado") ?? null;
  const lista = pestana === "publicados" ? abiertos : pestana === "cerrados" ? cerrados : pestana === "guardados" ? guardados : null;
  const vigentes = acuerdos?.filter((a) => a.estado === "activo" || a.estado === "esperando_saldo").length;
  const pestanas: [Pestana, string, number | undefined][] = [
    ["publicados", "Publicados", abiertos?.length], ["acuerdos", "🤝 Acuerdos", vigentes],
    ["cerrados", "Cerrados", cerrados?.length], ["guardados", "♥ Guardados", guardados?.length],
  ];

  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div><h1>Mis trabajos</h1><p>Lo que publicaste, tus acuerdos y los trabajos que guardaste para ver después.</p></div>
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
            : <div className="cchLista">{acuerdos.map((a) => <FilaAcuerdo key={a.id} a={a} />)}</div>
        : !lista ? <p id="loading">Cargando…</p>
          : !lista.length
            ? pestana === "guardados"
              ? <Vacio icono="♡" titulo="Aún no guardas trabajos" texto="Toca ♡ en un trabajo para tenerlo aquí."><Link className="boton" to="/app/explorar">Explorar trabajos</Link></Vacio>
              : pestana === "cerrados"
                ? <Vacio icono="📦" titulo="No tienes trabajos cerrados" texto="Cuando encuentres a alguien, cierra la publicación para que no te sigan escribiendo." />
                : <Vacio icono="📣" titulo="No tienes publicaciones abiertas" texto="Publica lo que necesitas: es gratis y lo verán los profesionales de tu zona.">
                  <Link className="boton primary" to="/app/publicar">Publicar un trabajo</Link>
                </Vacio>
            : <div className="cchLista">
              {lista.map((t) => (
                <TarjetaTrabajo key={t.id} t={t} compacta razones={false}
                  alGuardar={pestana === "guardados" ? (si) => { if (!si) setGuardados((x) => x?.filter((y) => y.id !== t.id) ?? null); } : undefined}
                  pie={t.esMio && (
                    <>
                      {t.interesados
                        ? <Link className="cchPastilla azul" to="/app/mensajes">💬 {t.interesados} {t.interesados === 1 ? "interesado" : "interesados"}</Link>
                        : <span className="cchTenue small" style={{ alignSelf: "center" }}>{t.alcanceTexto}</span>}
                      <span className="cchEspacio" />
                      {t.estado === "publicado" && <Link className="boton botonChico" to={`/app/publicar/${t.id}`}>✏️ Editar</Link>}
                      {t.estado === "publicado" && <button type="button" className="botonChico" disabled={ocupado === t.id} onClick={() => cerrar(t)}>✓ Cerrar</button>}
                      {!t.interesados && <button type="button" className="botonChico danger" disabled={ocupado === t.id} onClick={() => eliminar(t)}>Eliminar</button>}
                    </>
                  )} />
              ))}
            </div>}
    </div>
  );
}

function FilaAcuerdo({ a }: { a: AcuerdoFila }) {
  const [texto, tono] = ESTADO_ACUERDO[a.estado];
  const u = UNIDADES[a.formaPago];
  const vigente = a.estado === "activo" || a.estado === "esperando_saldo";
  return (
    <article className={`cchTrabajo ${vigente ? "" : "cerrado"}`}>
      <div className="cchTrabajoInsignias">
        <span className={`cchPastilla ${tono}`}>{texto}</span>
        <span className="cchPastilla">{a.rol === "cliente" ? "Tú contrataste" : "Tú trabajas"}</span>
        <span className="cchEspacio" />
        <span className="cchTenue small">{hace(a.cobradoEn ?? a.creadoEn)}</span>
      </div>
      <div className="cchTrabajoCabeza">
        <h3><Link to={`/t/${a.trabajo.id}`}>{a.trabajo.titulo}</Link></h3>
        <div className="cchPrecio">S/ {a.precio.toFixed(2)}</div>
      </div>
      <div className="cchProCabeza">
        <Avatar codigo={a.otro.avatar} inicial={(a.otro.nombre[0] || "?").toUpperCase()} tam={28} />
        <span className="cchCliente">{a.rol === "cliente" ? "Profesional" : "Cliente"}: <strong>{a.otro.nombre}</strong>
          {CON_CANTIDAD.includes(a.formaPago) && u ? ` · ${a.cantidad} ${a.cantidad === 1 ? u[0] : u[1]} estimadas` : ""}
          {a.comision != null && a.estado !== "esperando_saldo" ? ` · Comisión: S/ ${a.comision.toFixed(2)}${a.devuelto ? " (devuelta)" : ""}` : ""}
        </span>
      </div>
      {a.estado === "cancelado" && a.motivo && <p className="cchTenue small cchNota">Motivo: {a.motivo}</p>}
      <div className="cchTrabajoPie">
        <span className="cchEspacio" />
        <Link className={`boton botonChico ${a.estado === "esperando_saldo" && a.rol === "profesional" ? "primary" : ""}`} to={`/app/mensajes/${a.conversacionId}`}>
          {a.estado === "esperando_saldo" && a.rol === "profesional" ? "Confirmar el acuerdo" : "💬 Ver conversación"}
        </Link>
      </div>
    </article>
  );
}
