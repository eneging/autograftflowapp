import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CACHUELO, textoPrecioArticulo, tipoArticulo, type ArticuloCatalogo, type PerfilPublico, type TipoArticulo,
} from "../../../../shared/cachuelo";
import { ErrorApi, cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { HojaCachuelo } from "./confianza";
import { usarCachuelo } from "./contexto";
import { FOTO_PERFIL, reducirFoto } from "./fotos";
import "../perfil.css";
import "./cachuelo.css";

/*
 * El catálogo del perfil: los productos y servicios que muestra un profesional o un negocio, con fotos, descripción y
 * precio. Se arma en «Mi perfil» (#catalogo) y solo se ve al entrar a su perfil público: no sale en las búsquedas ni en
 * ninguna lista, y no tiene «me gusta» ni comentarios. Quien quiere algo pregunta en privado.
 */

const L = CACHUELO.limites;

/** La portada de un producto o servicio; sin fotos, su ícono. */
function Portada({ a }: { a: ArticuloCatalogo }) {
  return (
    <span className="cchArticuloFoto">
      {a.fotos.length ? <img src={a.fotos[0].url} alt="" loading="lazy" /> : <span aria-hidden>{tipoArticulo(a.tipo)?.icono}</span>}
      {a.fotos.length > 1 && <span className="cchArticuloCuenta">📷 {a.fotos.length}</span>}
    </span>
  );
}

// ------------------------------------------------------------------ en el perfil público

/** «Catálogo» en el perfil público. Al tocar uno se abre con todas sus fotos y la descripción completa. */
export function CatalogoPublico({ p }: { p: PerfilPublico }) {
  const [abierto, setAbierto] = useState<ArticuloCatalogo | null>(null);
  if (!p.catalogo.length && !p.esMio) return null;
  return (
    <section className="card pfSeccion" id="catalogo" aria-labelledby="cchCatalogo">
      <div className="cchCajaCabeza">
        <h2 id="cchCatalogo">Catálogo</h2>
        {p.esMio && <Link to="/app/perfil#catalogo">Administrar mi catálogo</Link>}
      </div>
      {!p.catalogo.length ? <p className="cchTenue">Aún no muestras productos ni servicios con fotos. <Link to="/app/perfil#catalogo">Agrega el primero</Link>.</p>
        : <ul className="cchCatalogo">
          {p.catalogo.map((a) => (
            <li key={a.id}>
              <button type="button" className="cchArticulo" onClick={() => setAbierto(a)}>
                <Portada a={a} />
                <span className="cchArticuloTexto">
                  <strong>{a.titulo}</strong>
                  <span className="cchPrecio">{textoPrecioArticulo(a.precio, a.precioDesde)}</span>
                  {a.descripcion && <span className="cchDescripcion">{a.descripcion}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>}
      {abierto && <HojaArticulo a={abierto} p={p} alCerrar={() => setAbierto(null)} />}
    </section>
  );
}

function HojaArticulo({ a, p, alCerrar }: { a: ArticuloCatalogo; p: PerfilPublico; alCerrar: () => void }) {
  const { usuario } = usarSesion();
  const t = tipoArticulo(a.tipo);
  return (
    <HojaCachuelo titulo={a.titulo} subtitulo={`${t?.icono} ${t?.nombre} de ${p.nombre}`} alCerrar={alCerrar}>
      {a.fotos.length > 0 && <Fotos a={a} />}
      <div className="cchDetallePrecio">{textoPrecioArticulo(a.precio, a.precioDesde)}</div>
      {a.descripcion && <p className="cchDetalleTexto">{a.descripcion}</p>}
      {p.esMio ? <p className="small cchTenue">Así lo ven los demás. Aquí tendrán el botón para preguntarte.</p>
        : usuario && !usuario.invitado ? <Preguntar a={a} nombre={p.nombre} />
        : <Link className="boton primary" to={`/registro?volver=${encodeURIComponent(`/p/${p.id}#catalogo`)}`}>Crear mi cuenta para preguntar</Link>}
    </HojaCachuelo>
  );
}

/** Las fotos en fila: se pasan con el dedo, con las flechas del teclado o con las miniaturas. */
function Fotos({ a }: { a: ArticuloCatalogo }) {
  const tira = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  const varias = a.fotos.length > 1;
  const ir = (i: number) => tira.current?.scrollTo({ left: i * tira.current.clientWidth, behavior: "smooth" });
  return (
    <div className="cchArticuloFotos">
      <div ref={tira} className="cchTira" tabIndex={varias ? 0 : undefined} role="group" aria-label={`Fotos de ${a.titulo}`}
        onScroll={(e) => setActual(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {a.fotos.map((f, i) => <img key={f.id} src={f.url} alt={varias ? `Foto ${i + 1} de ${a.fotos.length}` : a.titulo} loading={i ? "lazy" : undefined} />)}
      </div>
      {varias && (
        <div className="cchMiniaturas">
          {a.fotos.map((f, i) => (
            <button type="button" key={f.id} className={i === actual ? "activa" : ""} aria-current={i === actual} aria-label={`Ver la foto ${i + 1}`} onClick={() => ir(i)}>
              <img src={f.url} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** El cliente pregunta y se abre una conversación con quien lo ofrece; nadie más la ve. */
function Preguntar({ a, nombre }: { a: ArticuloCatalogo; nombre: string }) {
  const navegar = useNavigate();
  const [texto, setTexto] = useState(`Hola, me interesa «${a.titulo}». `);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true); setError("");
    try { navegar(`/app/mensajes/${(await cachuelo.preguntarArticulo(a.id, texto.trim())).id}`); }
    catch (err) { setError((err as Error).message); setOcupado(false); }
  }
  return (
    <form className="cchPostular" onSubmit={enviar}>
      <label className="pfCampo">Pregúntale a {nombre}
        <textarea rows={2} maxLength={L.mensaje} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <button type="submit" className="primary" disabled={ocupado || !texto.trim()}>{ocupado ? "Enviando…" : "💬 Preguntar"}</button>
      <p className="small cchTenue">Es gratis y solo lo ve {nombre}. Sus datos de contacto se comparten cuando cierren un acuerdo.</p>
    </form>
  );
}

// ------------------------------------------------------------------ en «Mi perfil»

/** «Tu catálogo»: agregar, editar y eliminar productos y servicios con fotos. */
export function AdministrarCatalogo() {
  const { usuario } = usarSesion();
  const { perfil } = usarCachuelo();
  const [articulos, setArticulos] = useState<ArticuloCatalogo[] | null>(null);
  const [editando, setEditando] = useState<number | "nuevo" | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  useEffect(() => { cachuelo.catalogo().then((r) => setArticulos(r.articulos)).catch((e) => setError((e as Error).message)); }, []);

  /** Al cerrar el editor: lo que quedó guardado, si algo (también si se cancela con fotos a medio subir). */
  function cerrar(a: ArticuloCatalogo | null) {
    if (a) setArticulos((x) => (x ?? []).some((y) => y.id === a.id) ? x!.map((y) => (y.id === a.id ? a : y)) : [...(x ?? []), a]);
    setEditando(null);
  }
  async function eliminar(a: ArticuloCatalogo) {
    if (!confirm(`¿Eliminar «${a.titulo}» de tu catálogo? También se borran sus fotos.`)) return;
    setOcupado(a.id); setError("");
    try { await cachuelo.eliminarArticulo(a.id); setArticulos((x) => x?.filter((y) => y.id !== a.id) ?? null); }
    catch (e) { setError((e as Error).message); }
    finally { setOcupado(null); }
  }

  const n = articulos?.length ?? 0;
  const enRevision = perfil?.tipo === "negocio" && !perfil.verificado;
  return (
    <section className="card pfSeccion" id="catalogo" aria-labelledby="pfCatalogo">
      <div className="pfSeccionCabecera">
        <div>
          <h2 id="pfCatalogo">🛍️ Tu catálogo</h2>
          <p>Tus productos y servicios con fotos, descripción y precio. Solo se ven al entrar a tu perfil.</p>
        </div>
        <span className="pfBotones">
          {n > 0 && usuario && <Link className="boton botonChico" to={`/p/${usuario.id}#catalogo`}>Verlo en mi perfil →</Link>}
          {articulos && editando === null && n < L.articulos && <button type="button" className="primary" onClick={() => setEditando("nuevo")}>＋ Agregar</button>}
        </span>
      </div>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      {editando === "nuevo" && <EditorArticulo original={null} alCerrar={cerrar} />}
      {!articulos ? !error && <p id="loading">Cargando…</p>
        : !n ? editando === null && <p className="cchTenue">Aún no agregas nada. Empieza por lo que más te piden: con fotos se entiende mejor lo que ofreces.</p>
        : <ul className="cchCatalogoLista">
          {articulos.map((a) => (
            <li key={a.id}>
              {editando === a.id ? <EditorArticulo original={a} alCerrar={cerrar} /> : (
                <div className="cchArticuloFila">
                  <Portada a={a} />
                  <div className="cchArticuloTexto">
                    <strong>{a.titulo}</strong>
                    <span className="small cchTenue">{tipoArticulo(a.tipo)?.nombre} · {textoPrecioArticulo(a.precio, a.precioDesde)}</span>
                  </div>
                  <div className="pfBotones">
                    <button type="button" className="botonChico" disabled={editando !== null || ocupado === a.id} onClick={() => setEditando(a.id)}>✏️ Editar</button>
                    <button type="button" className="botonChico danger" disabled={editando !== null || ocupado === a.id} onClick={() => eliminar(a)}>Eliminar</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>}
      <p className="small cchTenue">
        {n} de {L.articulos} · {enRevision ? "Los demás lo verán cuando verifiquemos tu negocio. " : ""}¿Quieres aparecer también en las
        búsquedas? Publícalo en <Link to="/app/mis-servicios">Mis servicios</Link>.
      </p>
    </section>
  );
}

/** Una foto en el editor: ya guardada (id) o por subir (blob). */
interface FotoEditor { clave: string; url: string; id?: number; blob?: Blob }

/**
 * Agregar o editar. Primero se guardan los datos y después se suben las fotos nuevas, de una en una. Si alguna falla, el
 * editor queda abierto con lo que falta: volver a guardar continúa desde ahí.
 */
function EditorArticulo({ original, alCerrar }: { original: ArticuloCatalogo | null; alCerrar: (a: ArticuloCatalogo | null) => void }) {
  const [d, setD] = useState(() => ({
    tipo: original?.tipo ?? ("producto" as TipoArticulo), titulo: original?.titulo ?? "", descripcion: original?.descripcion ?? "",
    precio: original?.precio == null ? "" : String(original.precio), precioDesde: original?.precioDesde ?? false,
  }));
  const [fotos, setFotos] = useState<FotoEditor[]>(() => (original?.fotos ?? []).map((f) => ({ clave: `g${f.id}`, url: f.url, id: f.id })));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  /** Lo que está haciendo («Preparando fotos…», «Subiendo foto 2 de 3…»); vacío: nada. */
  const [paso, setPaso] = useState("");
  const guardado = useRef(original);
  const entrada = useRef<HTMLInputElement>(null);
  // Las vistas previas de las fotos nuevas ocupan memoria hasta que se sueltan.
  const previas = useRef<string[]>([]);
  useEffect(() => () => previas.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const cambiar = (x: Partial<typeof d>) => {
    setD((v) => ({ ...v, ...x }));
    setErrores((v) => Object.fromEntries(Object.entries(v).filter(([campo]) => !(campo in x))));
  };

  async function agregar(archivos: FileList | null) {
    if (!archivos?.length) return;
    setPaso("Preparando fotos…"); setError("");
    const elegidas = Array.from(archivos), caben = L.fotosArticulo - fotos.length;
    const avisos: string[] = [];
    for (const a of elegidas.slice(0, caben)) {
      // Si una no se puede leer, las demás se agregan igual.
      try {
        const blob = await reducirFoto(a, FOTO_PERFIL);
        const url = URL.createObjectURL(blob);
        previas.current.push(url);
        setFotos((x) => [...x, { clave: url, url, blob }]);
      } catch (e) { avisos.push(elegidas.length > 1 ? `${a.name}: ${(e as Error).message}` : (e as Error).message); }
    }
    if (elegidas.length > caben) avisos.push(`Solo caben ${L.fotosArticulo} fotos: se tomaron las primeras.`);
    setError(avisos.join(" "));
    setPaso("");
    if (entrada.current) entrada.current.value = "";
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setErrores({}); setError(""); setPaso("Guardando…");
    const datos = {
      tipo: d.tipo, titulo: d.titulo.trim(), descripcion: d.descripcion.trim(), precio: d.precio === "" ? null : Number(d.precio),
      precioDesde: d.precio !== "" && d.precioDesde,
    };
    let lista = fotos;
    const guardadas = () => lista.flatMap((f) => (f.id ? [f.id] : []));
    try {
      let a = guardado.current
        ? await cachuelo.editarArticulo(guardado.current.id, { ...datos, fotos: guardadas() })
        : await cachuelo.crearArticulo(datos);
      guardado.current = a;
      const nuevas = lista.filter((f) => f.blob);
      for (const [i, f] of nuevas.entries()) {
        setPaso(nuevas.length > 1 ? `Subiendo foto ${i + 1} de ${nuevas.length}…` : "Subiendo la foto…");
        a = await cachuelo.subirFotoArticulo(a.id, f.blob!);
        guardado.current = a;
        const id = a.fotos.at(-1)!.id;
        lista = lista.map((x) => (x === f ? { ...x, id, blob: undefined } : x));
        setFotos(lista);
      }
      // Cada foto nueva queda al final: si se eligió otro orden (otra portada), se pide al terminar.
      if (guardadas().join() !== a.fotos.map((f) => f.id).join()) a = await cachuelo.editarArticulo(a.id, { fotos: guardadas() });
      alCerrar(a);
    } catch (err) {
      setErrores(err instanceof ErrorApi ? err.campos : {});
      setError((err as Error).message);
      setPaso("");
    }
  }

  const ocupado = paso !== "";
  return (
    <form className="cchEditorArticulo" onSubmit={guardar} noValidate aria-label={original ? `Editar ${original.titulo}` : "Agregar al catálogo"}>
      <div className="cchChips" role="radiogroup" aria-label="¿Qué es?">
        {CACHUELO.tiposArticulo.map((t) => (
          <button type="button" key={t.id} role="radio" aria-checked={d.tipo === t.id} className={d.tipo === t.id ? "activo" : ""}
            onClick={() => cambiar({ tipo: t.id as TipoArticulo })}>{t.icono} {t.nombre}</button>
        ))}
      </div>
      <div className="pfRejilla">
        <label className={`pfCampo ${errores.titulo ? "conError" : ""}`}>Nombre
          <input value={d.titulo} maxLength={L.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} autoFocus
            placeholder={d.tipo === "producto" ? "Ej. Torta de chocolate para 20 personas" : "Ej. Mantenimiento de laptop"} />
          {errores.titulo && <small className="pfError">{errores.titulo}</small>}
        </label>
        <div className={`pfCampo ${errores.precio ? "conError" : ""}`}>Precio (S/, opcional)
          <input type="number" min={0} max={L.presupuestoMaximo} step="0.5" inputMode="decimal" value={d.precio} aria-label="Precio"
            onChange={(e) => cambiar({ precio: e.target.value })} placeholder="Vacío: «Consultar precio»" />
          {d.precio !== "" && (
            <label className="cchCasilla"><input type="checkbox" checked={d.precioDesde} onChange={(e) => cambiar({ precioDesde: e.target.checked })} /> Es un precio «desde» (puede costar más)</label>
          )}
          {errores.precio && <small className="pfError">{errores.precio}</small>}
        </div>
        <label className={`pfCampo cchAncho ${errores.descripcion ? "conError" : ""}`}>Descripción
          <textarea rows={4} maxLength={L.descripcionArticulo} value={d.descripcion} onChange={(e) => cambiar({ descripcion: e.target.value })}
            placeholder={d.tipo === "producto" ? "Tamaños, materiales, colores, cuánto demora la entrega…" : "Qué incluye, cuánto demora, garantía…"} />
          {errores.descripcion ? <small className="pfError">{errores.descripcion}</small> : <small>{d.descripcion.length} / {L.descripcionArticulo}</small>}
        </label>
      </div>
      <div className={`pfCampo ${errores.fotos ? "conError" : ""}`}>Fotos ({fotos.length} de {L.fotosArticulo})
        <div className="cchFotosEditor">
          {fotos.map((f, i) => (
            <figure key={f.clave}>
              <img src={f.url} alt={`Foto ${i + 1}`} />
              <button type="button" className="cchFotoQuitar" disabled={ocupado} aria-label={`Quitar la foto ${i + 1}`} title="Quitar"
                onClick={() => setFotos((x) => x.filter((y) => y !== f))}>×</button>
              {i === 0 ? <figcaption>Portada</figcaption>
                : <button type="button" className="cchFotoPortada" disabled={ocupado} onClick={() => setFotos((x) => [f, ...x.filter((y) => y !== f)])}>Usar de portada</button>}
            </figure>
          ))}
          {fotos.length < L.fotosArticulo && (
            <button type="button" className="cchFotoAgregar" disabled={ocupado} onClick={() => entrada.current?.click()}><span aria-hidden>📷</span> Agregar fotos</button>
          )}
          <input ref={entrada} type="file" accept="image/jpeg,image/png,image/*" multiple hidden onChange={(e) => agregar(e.target.files)} />
        </div>
        {errores.fotos && <small className="pfError">{errores.fotos}</small>}
      </div>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="pfBotones">
        <button type="submit" className="primary" disabled={ocupado}>{paso || (original ? "Guardar cambios" : "Agregar a mi catálogo")}</button>
        <button type="button" disabled={ocupado} onClick={() => alCerrar(guardado.current === original ? null : guardado.current)}>Cancelar</button>
      </div>
    </form>
  );
}
