import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MisResenas, ResenaPendiente } from "../../../../shared/cachuelo";
import { Avatar } from "../../componentes/Avatar";
import { cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { InsigniaCalificacion, Vacio } from "./comun";
import { usarCachuelo } from "./contexto";
import { FormResena, HojaCachuelo, TarjetaResena } from "./confianza";
import "../perfil.css";
import "./cachuelo.css";

type Pestana = "recibidas" | "escritas";

/**
 * «/app/resenas»: los trabajos completados que me faltan calificar, las reseñas que recibí (puedo responderlas una vez)
 * y las que escribí, con mi calificación como profesional y como cliente.
 */
export function Resenas() {
  const { usuario } = usarSesion();
  const { perfil } = usarCachuelo();
  const [d, setD] = useState<MisResenas | null>(null);
  const [error, setError] = useState("");
  const [pestana, setPestana] = useState<Pestana>("recibidas");
  const [calificando, setCalificando] = useState<ResenaPendiente | null>(null);
  const cargar = useCallback(() => cachuelo.misResenas().then(setD).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { cargar(); }, [cargar]);

  if (error) return <div className="cchPagina"><div className="afAlerta">{error}</div></div>;
  if (!d) return <div className="cchPagina"><p id="loading">Cargando…</p></div>;
  const { calificacion: c } = d;
  const lista = pestana === "recibidas" ? d.recibidas : d.escritas;
  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div><h1>Reseñas</h1><p>Califica a quienes trabajaron contigo y mira lo que dicen de ti. Las reseñas se publican cuando califican los dos.</p></div>
        {usuario && perfil?.modo === "profesional" && perfil.oficio && <Link className="boton" to={`/p/${usuario.id}`}>Ver mi perfil público</Link>}
      </div>

      <div className="cchResumenMio">
        <div className="cchCaja"><span className="cchTenue small">Como profesional</span><InsigniaCalificacion c={c.profesional} /></div>
        <div className="cchCaja"><span className="cchTenue small">Como cliente</span><InsigniaCalificacion c={c.cliente} /></div>
      </div>

      {d.pendientes.length > 0 && (
        <section className="cchCaja cchPendientes" aria-labelledby="cchPorCalificar">
          <h2 id="cchPorCalificar">⭐ Por calificar ({d.pendientes.length})</h2>
          <ul>
            {d.pendientes.map((p) => (
              <li key={p.acuerdoId}>
                <Avatar codigo={p.otro.avatar} inicial={(p.otro.nombre[0] || "?").toUpperCase()} tam={36} />
                <span className="cchPendienteTexto">
                  <strong>{p.otro.nombre}</strong>
                  <span className="cchTenue small">{p.trabajo.titulo} · S/ {p.precio.toFixed(2)} · hasta el {new Date(p.plazo).toLocaleDateString("es", { day: "numeric", month: "long" })}</span>
                  {p.otroEscribio && <span className="small">✉️ Ya te calificó: califícale para ver su reseña.</span>}
                </span>
                <button type="button" className="primary botonChico" onClick={() => setCalificando(p)}>Calificar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {d.porPublicar > 0 && (
        <p className="cchProximamente">🔒 Tienes {d.porPublicar} {d.porPublicar === 1 ? "reseña que se publicará" : "reseñas que se publicarán"} cuando califiques a esa persona o termine el plazo.</p>
      )}

      <div className="cchPestanas" role="tablist">
        {([["recibidas", "Recibidas", d.recibidas.length], ["escritas", "Escritas", d.escritas.length]] as const).map(([id, nombre, n]) => (
          <button key={id} type="button" role="tab" aria-selected={pestana === id} className={pestana === id ? "activo" : ""} onClick={() => setPestana(id)}>
            {nombre} <span className="cchCuenta">{n}</span>
          </button>
        ))}
      </div>
      {!lista.length
        ? pestana === "recibidas"
          ? <Vacio icono="⭐" titulo="Aún no tienes reseñas" texto="Cuando completes un trabajo en Cachuelo, la otra persona podrá calificarte." />
          : <Vacio icono="✍️" titulo="Aún no escribes reseñas" texto="Al completarse un trabajo, tienes 14 días para calificar a la otra persona." />
        : <div className="cchLista cchListaResenas">
          {lista.map((r) => (
            <TarjetaResena key={r.id} r={r} reportable={pestana === "recibidas"}
              alCambiar={pestana === "recibidas" ? (n) => setD((x) => x && { ...x, recibidas: x.recibidas.map((y) => (y.id === n.id ? n : y)) }) : undefined} />
          ))}
        </div>}

      {calificando && (
        <HojaCachuelo titulo={`Califica a ${calificando.otro.nombre}`} subtitulo={calificando.trabajo.titulo} alCerrar={() => setCalificando(null)}>
          <FormResena rolSujeto={calificando.rolSujeto} nombre={calificando.otro.nombre} plazo={calificando.plazo} otroEscribio={calificando.otroEscribio}
            alEnviar={async (x) => { await cachuelo.resenar(calificando.acuerdoId, x); setCalificando(null); await cargar(); }}
            alCancelar={() => setCalificando(null)} />
        </HojaCachuelo>
      )}
    </div>
  );
}
