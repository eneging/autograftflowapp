import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Trabajo } from "../../../../shared/cachuelo";
import { cachuelo } from "../api";
import { TarjetaTrabajo, Vacio } from "./comun";
import "../perfil.css";
import "./cachuelo.css";

type Pestana = "publicados" | "cerrados" | "guardados";

/** «/app/mis-trabajos»: lo que publiqué (abierto o cerrado) y lo que guardé. */
export function MisTrabajos() {
  const [p, setP] = useSearchParams();
  const pestana: Pestana = p.get("ver") === "cerrados" ? "cerrados" : p.get("ver") === "guardados" ? "guardados" : "publicados";
  const [mios, setMios] = useState<Trabajo[] | null>(null);
  const [guardados, setGuardados] = useState<Trabajo[] | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  useEffect(() => {
    cachuelo.misTrabajos().then((r) => setMios(r.trabajos)).catch((e) => setError((e as Error).message));
    cachuelo.guardados().then((r) => setGuardados(r.trabajos)).catch(() => setGuardados([]));
  }, []);

  async function cerrar(t: Trabajo) {
    if (!confirm(`¿Cerrar «${t.titulo}»? Ya no aparecerá a los profesionales. Podrás verlo en «Cerrados».`)) return;
    setOcupado(t.id);
    try { const n = await cachuelo.cerrar(t.id); setMios((x) => x?.map((y) => (y.id === t.id ? n : y)) ?? null); }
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
  const lista = pestana === "publicados" ? abiertos : pestana === "cerrados" ? cerrados : guardados;
  const pestanas: [Pestana, string, Trabajo[] | null][] = [["publicados", "Publicados", abiertos], ["cerrados", "Cerrados", cerrados], ["guardados", "♥ Guardados", guardados]];

  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div><h1>Mis trabajos</h1><p>Lo que publicaste y los trabajos que guardaste para ver después.</p></div>
        <Link className="boton primary" to="/app/publicar">＋ Publicar un trabajo</Link>
      </div>
      <div className="cchPestanas" role="tablist">
        {pestanas.map(([id, nombre, l]) => (
          <button key={id} type="button" role="tab" aria-selected={pestana === id} className={pestana === id ? "activo" : ""}
            onClick={() => setP(id === "publicados" ? {} : { ver: id }, { replace: true })}>
            {nombre} {l && <span className="cchCuenta">{l.length}</span>}
          </button>
        ))}
      </div>
      {error && <div className="afAlerta">{error}</div>}
      {!lista ? <p id="loading">Cargando…</p>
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
                    <span className="cchTenue small" style={{ alignSelf: "center" }}>{t.alcanceTexto}</span>
                    <span className="cchEspacio" />
                    {t.estado === "publicado" && <Link className="boton botonChico" to={`/app/publicar/${t.id}`}>✏️ Editar</Link>}
                    {t.estado === "publicado" && <button type="button" className="botonChico" disabled={ocupado === t.id} onClick={() => cerrar(t)}>✓ Cerrar</button>}
                    <button type="button" className="botonChico danger" disabled={ocupado === t.id} onClick={() => eliminar(t)}>Eliminar</button>
                  </>
                )} />
            ))}
          </div>}
    </div>
  );
}
