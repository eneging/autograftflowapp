import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  CACHUELO, MODALIDADES_SERVICIO, modalidadServicio, textoPrecioServicio, type DatosServicio, type IdModalidadServicio, type IdRubro,
  type IdUnidadServicio, type PerfilCachuelo, type ServicioPropio,
} from "../../../../shared/cachuelo";
import { ErrorApi, cachuelo } from "../api";
import { AvisoRubro, PastillasModalidad, Vacio, emojiRubro } from "./comun";
import { perfilProfesionalCompleto, usarCachuelo } from "./contexto";
import "../perfil.css";
import "./cachuelo.css";

const L = CACHUELO.limites;
const sugeridos = (rubro: string | null | undefined): string[] => (CACHUELO.serviciosSugeridos as Record<string, string[]>)[rubro ?? ""] ?? [];

/** «/app/mis-servicios»: lo que ofrece la persona o su negocio. Publicar es gratis; la comisión se paga al cerrar un acuerdo. */
export function MisServicios() {
  const { perfil } = usarCachuelo();
  const [datos, setDatos] = useState<{ servicios: ServicioPropio[]; aviso: string | null } | null>(null);
  const [editando, setEditando] = useState<ServicioPropio | { titulo: string } | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  const recargar = () => cachuelo.misServicios().then(setDatos).catch((e) => setError((e as Error).message));
  useEffect(() => { recargar(); }, [perfil?.tipo, perfil?.verificado, perfil?.modo]);

  if (perfil === undefined || (!datos && !error)) return <div className="card"><p id="loading">Cargando tus servicios…</p></div>;
  const completo = !!perfil && perfil.modo === "profesional" && perfilProfesionalCompleto(perfil);

  async function cambiarEstado(s: ServicioPropio) {
    setOcupado(s.id); setError("");
    try {
      const n = await cachuelo.editarServicio(s.id, { estado: s.estado === "activo" ? "pausado" : "activo" });
      setDatos((d) => d && { ...d, servicios: d.servicios.map((x) => (x.id === n.id ? n : x)) });
    } catch (e) { setError((e as Error).message); }
    finally { setOcupado(null); }
  }
  async function eliminar(s: ServicioPropio) {
    if (!confirm(`¿Eliminar «${s.titulo}»? Las solicitudes que ya te llegaron siguen en «Mensajes».`)) return;
    setOcupado(s.id); setError("");
    try {
      await cachuelo.eliminarServicio(s.id);
      setDatos((d) => d && { ...d, servicios: d.servicios.filter((x) => x.id !== s.id) });
    } catch (e) { setError((e as Error).message); }
    finally { setOcupado(null); }
  }
  function guardado(s: ServicioPropio) {
    setDatos((d) => d && { ...d, servicios: d.servicios.some((x) => x.id === s.id) ? d.servicios.map((x) => (x.id === s.id ? s : x)) : [...d.servicios, s] });
    setEditando(null);
    recargar();
  }

  const servicios = datos?.servicios ?? [];
  const negocio = perfil?.tipo === "negocio";
  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <div>
          <h1>Mis servicios</h1>
          <p>Lo que ofreces, con su precio y cómo atiendes: a distancia, a domicilio o en tu local. Los clientes te encuentran en «Servicios» y te escriben gratis.</p>
        </div>
        {completo && !editando && servicios.length < L.servicios && (
          <button type="button" className="primary" onClick={() => setEditando({ titulo: "" })}>＋ Nuevo servicio</button>
        )}
      </div>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {!completo || !perfil ? (
        <Vacio icono="🛠️" gesto="hola" titulo="Primero, tu perfil de profesional"
          texto="Para ofrecer servicios necesitas tu perfil de profesional: oficio, rubro y dónde trabajas. Si tienes un negocio (notaría, taller, empresa de limpieza…), elige «Como negocio».">
          <Link className="boton primary" to="/app/perfil#cachuelo">Completar mi perfil</Link>
        </Vacio>
      ) : (
        <>
          {datos?.aviso && (
            <div className="cchOcultos" role="status">
              <span>{datos.aviso}</span>
              <Link className="boton botonChico" to={negocio ? "/app/perfil#verificacion" : "/app/perfil#cachuelo"}>{negocio ? "Ver la verificación" : "Ir a mi perfil"}</Link>
            </div>
          )}
          {editando && (
            <EditorServicio key={"id" in editando ? editando.id : `nuevo-${editando.titulo}`} inicial={editando} perfil={perfil}
              alGuardar={guardado} alCancelar={() => setEditando(null)} />
          )}
          {!servicios.length && !editando ? (
            <Vacio icono="🏪" gesto="hola" titulo="Aún no ofreces servicios"
              texto="Publica cada servicio con su precio o «a cotizar». Puedes empezar con uno de estos:">
              <div className="cchChips cchSugeridos">
                {sugeridos(perfil.rubro).slice(0, 6).map((t) => <button type="button" key={t} onClick={() => setEditando({ titulo: t })}>＋ {t}</button>)}
                <button type="button" onClick={() => setEditando({ titulo: "" })}>＋ Otro servicio</button>
              </div>
            </Vacio>
          ) : (
            <div className="cchLista">
              {servicios.map((s) => (
                <article key={s.id} className={`cchTrabajo cchServicio${s.estado === "pausado" ? " cerrado" : ""}`}>
                  <div className="cchTrabajoInsignias">
                    {s.estado === "pausado" ? <span className="cchPastilla gris">⏸ Pausado</span> : <span className="cchPastilla verde">● Activo</span>}
                    <PastillasModalidad m={s.modalidades} />
                  </div>
                  <div className="cchTrabajoCabeza">
                    <h3><span aria-hidden>{emojiRubro(s.rubro)}</span> {s.titulo}</h3>
                    <div className="cchPrecio">{textoPrecioServicio(s.precio, s.unidad, s.precioDesde)}</div>
                  </div>
                  {s.descripcion && <p className="cchDescripcion">{s.descripcion}</p>}
                  <div className="cchTrabajoPie">
                    <Link className="boton botonChico" to={`/s/${s.id}`}>Ver como cliente</Link>
                    <button type="button" className="botonChico" disabled={ocupado === s.id} onClick={() => setEditando(s)}>✏️ Editar</button>
                    <button type="button" className="botonChico" disabled={ocupado === s.id} onClick={() => cambiarEstado(s)}>{s.estado === "activo" ? "⏸ Pausar" : "▶ Activar"}</button>
                    <button type="button" className="botonChico danger" disabled={ocupado === s.id} onClick={() => eliminar(s)}>Eliminar</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="small cchTenue">
            {servicios.length} de {L.servicios} servicios · Publicar es gratis. En cada zona salen primero quienes tienen más saldo en su cuenta. Cuando cierras un
            acuerdo con un cliente pagas la comisión de Cachuelo con tu saldo, como en cualquier trabajo.
          </p>
          <p className="small cchTenue">¿Quieres mostrar productos o trabajos con fotos? Ponlos en <Link to="/app/perfil#catalogo">tu catálogo</Link>: se ven al entrar a tu perfil.</p>
        </>
      )}
    </div>
  );
}

interface Borrador {
  titulo: string; descripcion: string; rubro: IdRubro; precio: string; precioDesde: boolean; unidad: IdUnidadServicio;
  modalidades: Record<IdModalidadServicio, boolean>; tiempo: string; requisitos: string; pausado: boolean;
}

/** Crear o editar un servicio. */
function EditorServicio({ inicial, perfil, alGuardar, alCancelar }: {
  inicial: ServicioPropio | { titulo: string }; perfil: PerfilCachuelo; alGuardar: (s: ServicioPropio) => void; alCancelar: () => void;
}) {
  const original = "id" in inicial ? inicial : null;
  const [d, setD] = useState<Borrador>(() => original ? {
    titulo: original.titulo, descripcion: original.descripcion, rubro: original.rubro, precio: original.precio == null ? "" : String(original.precio),
    precioDesde: original.precioDesde, unidad: original.unidad, modalidades: original.modalidades, tiempo: original.tiempo ?? "",
    requisitos: original.requisitos ?? "", pausado: original.estado === "pausado",
  } : {
    titulo: inicial.titulo, descripcion: "", rubro: (perfil.rubro ?? "otro") as IdRubro, precio: "", precioDesde: false, unidad: "servicio",
    modalidades: { aDistancia: false, aDomicilio: false, enLocal: perfil.tipo === "negocio" }, tiempo: "", requisitos: "", pausado: false,
  });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cambiar = (x: Partial<Borrador>) => setD((v) => ({ ...v, ...x }));
  const ideas = sugeridos(d.rubro).filter((t) => t !== d.titulo);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true); setErrores({}); setError("");
    const datos: DatosServicio = {
      titulo: d.titulo.trim(), descripcion: d.descripcion.trim(), rubro: d.rubro, precio: d.precio === "" ? null : Number(d.precio),
      precioDesde: d.precio !== "" && d.precioDesde, unidad: d.unidad, ...d.modalidades, tiempo: d.tiempo.trim() || null,
      requisitos: d.requisitos.trim() || null, estado: d.pausado ? "pausado" : "activo",
    };
    try {
      alGuardar(original ? await cachuelo.editarServicio(original.id, datos) : await cachuelo.crearServicio(datos));
    } catch (err) {
      setErrores(err instanceof ErrorApi ? err.campos : {});
      setError((err as Error).message);
      setEnviando(false);
    }
  }

  const radio = perfil.radioKm > 0 ? `hasta ${perfil.radioKm} km de ${perfil.lugarTexto ?? "tu zona"}` : "sin límite de distancia";
  const detalle: Record<IdModalidadServicio, string> = {
    aDistancia: "Por videollamada, chat o correo, a clientes de todo el país.",
    aDomicilio: `Vas a donde está el cliente, ${radio} (lo cambias en «Hasta qué distancia» de tu perfil).`,
    enLocal: perfil.direccion && perfil.direccionVisible === "publica"
      ? `El cliente va a tu local: ${perfil.direccion}.`
      : "El cliente va a tu local u oficina. Para mostrar la dirección, hazla pública en tu perfil.",
  };
  return (
    <form className="card pfSeccion cchEditorServicio" onSubmit={enviar} noValidate aria-labelledby="cchEditorServicio">
      <div className="pfSeccionCabecera"><div><h2 id="cchEditorServicio">{original ? "Editar servicio" : "Nuevo servicio"}</h2></div></div>
      <div className="pfRejilla">
        <label className={`pfCampo cchAncho ${errores.titulo ? "conError" : ""}`}>Nombre del servicio
          <input value={d.titulo} maxLength={L.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} placeholder="Ej. Legalización de firmas, cambio de aceite, limpieza profunda" autoFocus={!original} />
          {errores.titulo && <small className="pfError">{errores.titulo}</small>}
          {!original && ideas.length > 0 && (
            <div className="cchChips cchSugeridos" aria-label="Ideas">
              {ideas.slice(0, 8).map((t) => <button type="button" key={t} onClick={() => cambiar({ titulo: t })}>{t}</button>)}
            </div>
          )}
        </label>
        <label className={`pfCampo ${errores.rubro ? "conError" : ""}`}>Rubro
          <select value={d.rubro} onChange={(e) => cambiar({ rubro: e.target.value as IdRubro })}>
            {CACHUELO.rubros.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.nombre}</option>)}
          </select>
          {errores.rubro && <small className="pfError">{errores.rubro}</small>}
        </label>
        <div className={`pfCampo ${errores.precio || errores.unidad ? "conError" : ""}`}>Precio (S/)
          <div className="cchFilaCampos">
            <input type="number" min={0} max={L.presupuestoMaximo} step="0.5" inputMode="decimal" value={d.precio} aria-label="Precio"
              onChange={(e) => cambiar({ precio: e.target.value })} placeholder="Vacío: a cotizar" />
            <select value={d.unidad} onChange={(e) => cambiar({ unidad: e.target.value as IdUnidadServicio })} aria-label="Cómo se cobra">
              {CACHUELO.unidadesServicio.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </div>
          {d.precio !== "" && (
            <label className="cchCasilla"><input type="checkbox" checked={d.precioDesde} onChange={(e) => cambiar({ precioDesde: e.target.checked })} /> Es un precio «desde» (puede costar más)</label>
          )}
          {errores.precio ? <small className="pfError">{errores.precio}</small> : errores.unidad ? <small className="pfError">{errores.unidad}</small>
            : <small>{d.precio === "" ? "Sin precio: se muestra «A cotizar» y lo acuerdan en la conversación." : `Se muestra: ${textoPrecioServicio(Number(d.precio), d.unidad, d.precioDesde)}`}</small>}
        </div>
        <div className={`pfCampo cchAncho ${errores.modalidades ? "conError" : ""}`}>¿Cómo atiendes?
          <div className="cchModalidadesEditor">
            {MODALIDADES_SERVICIO.map((m) => {
              const x = modalidadServicio(m);
              return (
                <label key={m} className={`cchModalidad${d.modalidades[m] ? " sirve" : ""}`}>
                  <input type="checkbox" checked={d.modalidades[m]} onChange={(e) => cambiar({ modalidades: { ...d.modalidades, [m]: e.target.checked } })} />
                  <span className="cchModalidadIcono" aria-hidden>{x?.icono}</span>
                  <span><strong>{x?.nombre}</strong><small>{detalle[m]}</small></span>
                </label>
              );
            })}
          </div>
          {errores.modalidades && <small className="pfError">{errores.modalidades}</small>}
        </div>
        <label className={`pfCampo cchAncho ${errores.descripcion ? "conError" : ""}`}>Descripción
          <textarea rows={4} maxLength={L.descripcion} value={d.descripcion} onChange={(e) => cambiar({ descripcion: e.target.value })}
            placeholder="Qué incluye, cómo trabajas, garantía…" />
          {errores.descripcion ? <small className="pfError">{errores.descripcion}</small> : <small>{d.descripcion.length} / {L.descripcion}</small>}
        </label>
        <label className={`pfCampo ${errores.tiempo ? "conError" : ""}`}>¿Cuánto demora? (opcional)
          <input value={d.tiempo} maxLength={L.tiempo} onChange={(e) => cambiar({ tiempo: e.target.value })} placeholder="Ej. 30 minutos, 2 días hábiles" />
          {errores.tiempo && <small className="pfError">{errores.tiempo}</small>}
        </label>
        <label className={`pfCampo ${errores.requisitos ? "conError" : ""}`}>¿Qué debe tener o llevar el cliente? (opcional)
          <textarea rows={3} maxLength={L.requisitos} value={d.requisitos} onChange={(e) => cambiar({ requisitos: e.target.value })}
            placeholder={d.rubro === "tramites" ? "Ej. DNI vigente y el documento sin firmar." : "Ej. Fotos del problema, medidas del ambiente…"} />
          {errores.requisitos && <small className="pfError">{errores.requisitos}</small>}
        </label>
      </div>
      <AvisoRubro rubro={d.rubro} />
      <label className="cchCasilla"><input type="checkbox" checked={d.pausado} onChange={(e) => cambiar({ pausado: e.target.checked })} /> Pausado (no aparece en las búsquedas)</label>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="pfBotones">
        <button type="submit" className="primary" disabled={enviando}>{enviando ? "Guardando…" : original ? "Guardar cambios" : "Publicar servicio"}</button>
        <button type="button" onClick={alCancelar} disabled={enviando}>Cancelar</button>
      </div>
    </form>
  );
}
