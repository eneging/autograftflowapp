import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  CACHUELO, type Alcance, type AlcanceEstimado, type DatosTrabajo, type IdFormaPago, type IdModalidad, type IdRubro, type IdTipo, type IdUrgencia,
  type Trabajo, type VisibilidadDireccion,
} from "../../../../shared/cachuelo";
import type { Ubicacion } from "../../../../shared/geo";
import { ErrorApi, cachuelo } from "../api";
import { KusiGlobo, cambiarKusi, usarKusi } from "../../componentes/Kusi";
import { usarCachuelo } from "./contexto";
import { SelectorLugar, usarGeo } from "./lugar";
import { VisibilidadDireccionCampo } from "./PerfilCachuelo";
import { TarjetaTrabajo, Vacio } from "./comun";
import "../perfil.css";
import "./cachuelo.css";

const L = CACHUELO.limites;
type Paso = 0 | 1 | 2;
const PASOS = ["Qué necesitas", "Dónde", "Cuánto y cuándo"];
/** Lo que aconseja Kusi en cada paso, con un ejemplo. */
const CONSEJO_KUSI = [
  "Cuéntalo como se lo dirías a un causa: qué pasa y qué necesitas. Así te escriben al toque.",
  "¿Se hace en un lugar o a distancia? Elige hasta dónde buscar: mientras más amplio, más profesionales lo ven.",
  "¿No sabes cuánto ofrecer? Déjalo «A convenir» y lo conversan por mensajes. ¿Es urgente? Elige «Hoy mismo».",
];
/** En qué paso se corrige cada campo que devuelve el servidor. */
const PASO_DE: Record<string, Paso> = {
  titulo: 0, descripcion: 0, rubro: 0, tipo: 0,
  modalidad: 1, ubicacion: 1, alcance: 1, direccion: 1, direccionVisible: 1,
  presupuesto: 2, formaPago: 2, urgencia: 2, fecha: 2,
};

interface Borrador {
  titulo: string; descripcion: string; rubro: IdRubro | ""; tipo: IdTipo; modalidad: IdModalidad; ubicacion: Ubicacion | null; alcance: Alcance;
  direccion: string; direccionVisible: VisibilidadDireccion; formaPago: IdFormaPago; presupuesto: string; urgencia: IdUrgencia; fecha: string;
}

const deTrabajo = (t: Trabajo): Borrador => ({
  titulo: t.titulo, descripcion: t.descripcion, rubro: t.rubro, tipo: t.tipo, modalidad: t.modalidad, ubicacion: t.ubicacion, alcance: t.alcance,
  direccion: t.direccion ?? "", direccionVisible: t.direccionVisible ?? "acuerdo", formaPago: t.formaPago,
  presupuesto: t.presupuesto == null ? "" : String(t.presupuesto), urgencia: t.urgencia, fecha: t.fecha ?? "",
});

/** Hoy en la zona horaria de la persona (AAAA-MM-DD), para el mínimo de la fecha. */
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

/** «/app/publicar» y «/app/publicar/:id» (editar): asistente de 3 pasos con vista previa y alcance estimado. */
export function Publicar() {
  const { id } = useParams();
  const { perfil } = usarCachuelo();
  const [original, setOriginal] = useState<Trabajo | null | undefined>(id ? undefined : null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) { setOriginal(null); return; }
    cachuelo.trabajo(Number(id)).then((t) => {
      if (!t.esMio) throw new Error("Solo puedes editar tus propias publicaciones.");
      if (t.solicitud) throw new Error("Esta es una solicitud de servicio: los cambios se conversan en el chat.");
      setOriginal(t);
    }).catch((e) => setError((e as Error).message));
  }, [id]);
  if (error) return <div className="cchAsistente"><div className="afAlerta">{error}</div><Link to="/app/mis-trabajos">← Mis trabajos</Link></div>;
  if (perfil === undefined || original === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  if (original && original.estado === "cerrado") {
    return <div className="cchAsistente"><Vacio icono="🔒" gesto="pucha" titulo="Este trabajo ya está cerrado" texto="Los trabajos cerrados no se pueden editar. Puedes publicar uno nuevo."><Link className="boton primary" to="/app/publicar">Publicar uno nuevo</Link></Vacio></div>;
  }
  const inicial: Borrador = original ? deTrabajo(original) : {
    titulo: "", descripcion: "", rubro: "", tipo: "ocasional", modalidad: "presencial",
    // Sin el GPS del perfil: los trabajos se ubican por el centro de su lugar.
    ubicacion: perfil?.ubicacion ? (({ lat: _a, lng: _b, ...u }) => u)(perfil.ubicacion) : null,
    alcance: "distrito", direccion: "", direccionVisible: "acuerdo", formaPago: "convenir", presupuesto: "", urgencia: "semana", fecha: "",
  };
  return <Asistente key={original?.id ?? "nuevo"} inicial={inicial} original={original} />;
}

function Asistente({ inicial, original }: { inicial: Borrador; original: Trabajo | null }) {
  const navegar = useNavigate();
  const [d, setD] = useState<Borrador>(inicial);
  const [paso, setPaso] = useState<Paso>(0);
  // Los consejos de Kusi en cada paso; «Entendido» los quita mientras publicas este trabajo.
  const [conConsejos, setConConsejos] = useState(true);
  const conKusi = usarKusi();
  const [hecho, setHecho] = useState<Paso | -1>(original ? 2 : -1);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const { geo } = usarGeo(paso >= 1 || !!original);
  const cambiar = (x: Partial<Borrador>) => { setD((v) => ({ ...v, ...x })); setErrores((e) => { const n = { ...e }; for (const k of Object.keys(x)) delete n[k]; return n; }); };
  const remoto = d.modalidad === "remoto";

  // Alcances posibles para el lugar elegido (distrito, ciudad, provincia, región, país).
  const alcances = useMemo(() => (geo && d.ubicacion ? geo.alcancesPara(d.ubicacion) : []), [geo, d.ubicacion]);
  useEffect(() => {
    if (alcances.length && !alcances.some((a) => a.id === d.alcance)) setD((v) => ({ ...v, alcance: alcances[0].id }));
  }, [alcances, d.alcance]);

  function revisar(p: Paso): Record<string, string> {
    const e: Record<string, string> = {};
    if (p === 0) {
      if (d.titulo.trim().length < 4) e.titulo = "Escribe un título de al menos 4 letras";
      if (!d.rubro) e.rubro = "Elige un rubro";
    } else if (p === 1) {
      if (!d.ubicacion) e.ubicacion = remoto ? "Elige tu zona" : "Elige dónde es el trabajo";
    } else {
      const n = Number(d.presupuesto);
      if (d.formaPago !== "convenir" && d.presupuesto !== "" && (Number.isNaN(n) || n < 0 || n > L.presupuestoMaximo)) e.presupuesto = `Escribe un monto de 0 a ${L.presupuestoMaximo}`;
      if (d.fecha && d.fecha < hoy()) e.fecha = "Elige una fecha desde hoy";
    }
    return e;
  }
  function ir(p: Paso) {
    // Se puede volver siempre; para avanzar, el paso actual tiene que estar bien.
    if (p > paso) {
      const e = revisar(paso);
      if (Object.keys(e).length) { setErrores(e); return; }
      setHecho((h) => (paso > h ? paso : h));
    }
    setPaso(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function enviar() {
    for (const p of [0, 1, 2] as Paso[]) {
      const e = revisar(p);
      if (Object.keys(e).length) { setErrores(e); setPaso(p); return; }
    }
    const datos: DatosTrabajo = {
      titulo: d.titulo.trim(), descripcion: d.descripcion.trim(), rubro: d.rubro as IdRubro, tipo: d.tipo, modalidad: d.modalidad,
      formaPago: d.formaPago, presupuesto: d.formaPago === "convenir" || d.presupuesto === "" ? null : Number(d.presupuesto),
      urgencia: d.urgencia, fecha: d.fecha || null, alcance: remoto ? "pais" : d.alcance,
      direccion: remoto ? null : d.direccion.trim() || null, direccionVisible: d.direccionVisible,
      ...(d.ubicacion ? { ubicacion: d.ubicacion } : {}),
    };
    // Al editar, la fecha solo se envía si cambió (el servidor no revisa una fecha antigua que no se tocó).
    if (original && (original.fecha ?? "") === (d.fecha ?? "")) delete datos.fecha;
    setEnviando(true); setError(""); setErrores({});
    try {
      const t = original ? await cachuelo.editar(original.id, datos) : await cachuelo.publicar(datos);
      navegar(`/t/${t.id}${original ? "?editado=1" : "?publicado=1"}`);
    } catch (e) {
      const campos = e instanceof ErrorApi ? e.campos : {};
      setErrores(campos);
      setError((e as Error).message);
      const pasos = Object.keys(campos).map((k) => PASO_DE[k]).filter((p) => p !== undefined);
      if (pasos.length) setPaso(Math.min(...pasos) as Paso);
      setEnviando(false);
    }
  }

  const vista: Trabajo = {
    id: 0, titulo: d.titulo.trim() || "Título de tu trabajo", descripcion: d.descripcion, rubro: (d.rubro || "otro") as IdRubro, tipo: d.tipo,
    modalidad: d.modalidad, presupuesto: d.formaPago === "convenir" || d.presupuesto === "" ? null : Number(d.presupuesto) || 0, formaPago: d.formaPago,
    urgencia: d.urgencia, fecha: d.fecha || null, placeId: d.ubicacion?.placeId ?? "", ubicacion: d.ubicacion ?? { placeId: "" },
    lugarTexto: (geo && d.ubicacion ? geo.corto(d.ubicacion) : "") || "Tu zona", alcance: remoto ? "pais" : d.alcance,
    alcanceTexto: geo && d.ubicacion ? geo.textoAlcance({ modalidad: d.modalidad, ubicacion: { ...d.ubicacion, alcance: d.alcance } }) : "",
    estado: "publicado", publicadoEn: new Date().toISOString(), cerradoEn: null, cliente: { nombre: "Tú", avatar: null },
    esMio: true, guardado: false, cercania: null, razones: [], solicitud: null,
  };

  return (
    <div className="cchAsistente">
      <div className="cchCabeza">
        <div>
          <h1>{original ? "Editar publicación" : "Publicar un trabajo"}</h1>
          <p>{original ? "Los cambios se ven al instante." : "Gratis. Lo verán los profesionales de la zona que elijas."}</p>
        </div>
        <Link className="boton botonChico" to={original ? `/t/${original.id}` : "/app"}>Cancelar</Link>
      </div>
      <ol className="cchPasos" aria-label="Pasos">
        {PASOS.map((nombre, i) => (
          <li key={nombre} className={i === paso ? "actual" : i <= hecho ? "hecho" : ""} aria-current={i === paso ? "step" : undefined}>
            <button type="button" onClick={() => ir(i as Paso)} disabled={i > hecho + 1 && i > paso}>{i + 1}. {nombre}</button>
          </li>
        ))}
      </ol>

      <section className="card pfSeccion cchFormulario" aria-label={PASOS[paso]}>
        {conConsejos && (
          <KusiGlobo key={paso} gesto="explica" className="cchKusiConsejo">
            <p>{CONSEJO_KUSI[paso]}</p>
            <div className="cchKusiAcciones">
              {conKusi && <button type="button" className="enlace" onClick={() => cambiarKusi(false)}>Ocultar a Kusi</button>}
              <button type="button" className="botonChico" onClick={() => setConConsejos(false)}>Entendido</button>
            </div>
          </KusiGlobo>
        )}
        {paso === 0 && <>
          <label className={`pfCampo ${errores.titulo ? "conError" : ""}`}>¿Qué necesitas?
            <input autoFocus value={d.titulo} maxLength={L.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} placeholder="Ej. Arreglar una fuga en el baño" />
            {errores.titulo ? <small className="pfError">{errores.titulo}</small> : <small>Un título corto y claro. {d.titulo.length} / {L.titulo}</small>}
          </label>
          <label className={`pfCampo ${errores.descripcion ? "conError" : ""}`}>Detalles (opcional)
            <textarea rows={5} value={d.descripcion} maxLength={L.descripcion} onChange={(e) => cambiar({ descripcion: e.target.value })}
              placeholder="Qué hay que hacer, materiales, horarios, si hay que llevar herramientas…" />
            {errores.descripcion ? <small className="pfError">{errores.descripcion}</small> : <small>{d.descripcion.length} / {L.descripcion}</small>}
          </label>
          <div className="pfCampo">Rubro
            <div className="cchOpciones" role="radiogroup" aria-label="Rubro">
              {CACHUELO.rubros.map((r) => (
                <label key={r.id} className={`cchOpcion ${d.rubro === r.id ? "activo" : ""}`}>
                  <input type="radio" name="rubro" checked={d.rubro === r.id} onChange={() => cambiar({ rubro: r.id as IdRubro })} />
                  <b><span aria-hidden>{r.emoji}</span> {r.nombre}</b>
                </label>
              ))}
            </div>
            {errores.rubro && <small className="pfError">{errores.rubro}</small>}
          </div>
          <div className="pfCampo">Duración
            <div className="cchChips" role="radiogroup" aria-label="Duración">
              {CACHUELO.tipos.map((t) => (
                <button type="button" key={t.id} role="radio" aria-checked={d.tipo === t.id} className={d.tipo === t.id ? "activo" : ""} onClick={() => cambiar({ tipo: t.id as IdTipo })}>{t.nombre}</button>
              ))}
            </div>
          </div>
        </>}

        {paso === 1 && <>
          <div className="pfCampo">¿Cómo se hace?
            <div className="cchOpciones" role="radiogroup" aria-label="Modalidad">
              {CACHUELO.modalidades.map((m) => (
                <label key={m.id} className={`cchOpcion ${d.modalidad === m.id ? "activo" : ""}`}>
                  <input type="radio" name="modalidad" checked={d.modalidad === m.id} onChange={() => cambiar({ modalidad: m.id as IdModalidad })} />
                  <b>{m.id === "presencial" ? "📍" : m.id === "remoto" ? "💻" : "⇄"} {m.nombre}</b>
                  <small>{m.id === "presencial" ? "En un lugar" : m.id === "remoto" ? "Desde cualquier lugar" : "Parte en un lugar, parte a distancia"}</small>
                </label>
              ))}
            </div>
          </div>
          <SelectorLugar valor={d.ubicacion} alCambiar={(ubicacion) => cambiar({ ubicacion })} etiqueta={remoto ? "Tu zona" : "¿Dónde es el trabajo?"} conGps={false}
            error={errores.ubicacion} ayuda={remoto ? "Solo para indicar desde qué país publicas." : "Se muestra el distrito; la distancia se calcula desde su centro. La dirección exacta solo la ve quien tú decidas."} />
          {remoto
            ? <p className="cchProximamente">💻 Lo verán los profesionales de todo el país y los que aceptan trabajos remotos.</p>
            : <>
              <div className="pfCampo">¿Hasta dónde buscas?
                {!geo ? <p id="loading">Cargando…</p> : !alcances.length ? <small>Elige primero el lugar.</small>
                  : <div className="cchAlcances" role="radiogroup" aria-label="Alcance">
                    {alcances.map((a) => {
                      const icono = CACHUELO.alcances.find((x) => x.id === a.id)?.icono ?? "◎";
                      return (
                        <label key={a.id} className={`cchOpcion cchAlcance ${d.alcance === a.id ? "activo" : ""}`}>
                          <input type="radio" name="alcance" checked={d.alcance === a.id} onChange={() => cambiar({ alcance: a.id })} />
                          <span className="cchAlcanceIcono" aria-hidden>{icono}</span>
                          <span>{a.texto}</span>
                        </label>
                      );
                    })}
                  </div>}
                {errores.alcance && <small className="pfError">{errores.alcance}</small>}
              </div>
              <details className="cchDetalles" open={!!d.direccion}>
                <summary>🏠 Dirección exacta <span>(opcional)</span></summary>
                <label className={`pfCampo ${errores.direccion ? "conError" : ""}`}>Dirección o referencia
                  <input maxLength={L.direccion} value={d.direccion} onChange={(e) => cambiar({ direccion: e.target.value })} placeholder="Ej. Jr. Los Pinos 245 · cerca del mercado" />
                  {errores.direccion && <small className="pfError">{errores.direccion}</small>}
                </label>
                <VisibilidadDireccionCampo valor={d.direccionVisible} alCambiar={(direccionVisible) => cambiar({ direccionVisible })} />
              </details>
            </>}
          <Estimado ubicacion={d.ubicacion} alcance={d.alcance} rubro={d.rubro} modalidad={d.modalidad} />
        </>}

        {paso === 2 && <>
          <div className="pfCampo">¿Cuánto pagas?
            <div className="cchPresupuesto">
              <input type="number" min={0} max={L.presupuestoMaximo} step="0.5" inputMode="decimal" aria-label="Monto en soles"
                disabled={d.formaPago === "convenir"} value={d.formaPago === "convenir" ? "" : d.presupuesto}
                onChange={(e) => cambiar({ presupuesto: e.target.value })} placeholder={d.formaPago === "convenir" ? "A convenir" : "S/ 0.00"} />
              <select value={d.formaPago} onChange={(e) => cambiar({ formaPago: e.target.value as IdFormaPago })} aria-label="Forma de pago">
                {CACHUELO.formasPago.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
              </select>
            </div>
            {errores.presupuesto ? <small className="pfError">{errores.presupuesto}</small> : <small>Un precio claro recibe respuestas más rápido. El pago lo acuerdan entre ustedes.</small>}
          </div>
          <div className="pfCampo">¿Para cuándo?
            <div className="cchOpciones" role="radiogroup" aria-label="Para cuándo">
              {CACHUELO.urgencias.map((u) => (
                <label key={u.id} className={`cchOpcion ${d.urgencia === u.id ? "activo" : ""}`}>
                  <input type="radio" name="urgencia" checked={d.urgencia === u.id} onChange={() => cambiar({ urgencia: u.id as IdUrgencia })} />
                  <b><span aria-hidden>{u.icono}</span> {u.nombre}</b>
                </label>
              ))}
            </div>
          </div>
          <label className={`pfCampo ${errores.fecha ? "conError" : ""}`}>Fecha (opcional)
            <input type="date" min={hoy()} value={d.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} style={{ maxWidth: 220 }} />
            {errores.fecha && <small className="pfError">{errores.fecha}</small>}
          </label>
          <div className="cchVistaPrevia">
            <span>Así se verá</span>
            <div inert><TarjetaTrabajo t={vista} razones={false} /></div>
          </div>
        </>}

        {error && <div className="afAlerta" role="alert">{error}</div>}
        <div className="cchBotonesPaso">
          {paso > 0 ? <button type="button" onClick={() => ir((paso - 1) as Paso)}>← Atrás</button> : <span className="cchEspacio" />}
          {paso < 2
            ? <button type="button" className="primary" onClick={() => ir((paso + 1) as Paso)}>Siguiente →</button>
            : <button type="button" className="primary" disabled={enviando} onClick={enviar}>{enviando ? "Guardando…" : original ? "Guardar cambios" : "Publicar gratis"}</button>}
        </div>
      </section>
    </div>
  );
}

/** Cuántos profesionales verían el trabajo con el lugar y el alcance elegidos (se actualiza al cambiarlos). */
function Estimado({ ubicacion, alcance, rubro, modalidad }: { ubicacion: Ubicacion | null; alcance: Alcance; rubro: IdRubro | ""; modalidad: IdModalidad }) {
  const [r, setR] = useState<AlcanceEstimado | null>(null);
  const [cargando, setCargando] = useState(false);
  const placeId = ubicacion?.placeId;
  useEffect(() => {
    if (!placeId) { setR(null); return; }
    let vivo = true;
    setCargando(true);
    const id = setTimeout(() => {
      cachuelo.alcance({ placeId, alcance, rubro: rubro || undefined, modalidad }).then((x) => vivo && setR(x)).catch(() => vivo && setR(null))
        .finally(() => vivo && setCargando(false));
    }, 300);
    return () => { vivo = false; clearTimeout(id); };
  }, [placeId, alcance, rubro, modalidad]);
  if (!placeId || (!r && !cargando)) return null;
  return (
    <div className={`cchEstimado ${cargando ? "cargando" : ""}`} aria-live="polite">
      <strong>{r?.total ?? "…"}</strong>
      <span>
        {r && r.total === 0 ? "Aún no hay profesionales registrados en esta zona. Prueba con un alcance mayor; igual quedará publicado."
          : <>{r?.total === 1 ? "profesional vería" : "profesionales verían"} tu trabajo{rubro && r ? <> · <b>{r.mismoRubro}</b> de {CACHUELO.rubros.find((x) => x.id === rubro)?.nombre.toLowerCase()}</> : null}.</>}
      </span>
    </div>
  );
}
