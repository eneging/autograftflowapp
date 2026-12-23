import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { CACHUELO, type FotoPortafolio, type IdRubro, type Modo, type PerfilCachuelo, type TipoPerfil, type VisibilidadDireccion } from "../../../../shared/cachuelo";
import type { Ubicacion } from "../../../../shared/geo";
import { ErrorApi, cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { KusiNota } from "../../componentes/Kusi";
import { hace } from "./comun";
import { perfilProfesionalCompleto, usarCachuelo } from "./contexto";
import { SelectorLugar } from "./lugar";
import "../perfil.css";
import "./cachuelo.css";

const L = CACHUELO.limites;
export const RADIOS: [number, string][] = [[5, "5 km"], [10, "10 km"], [15, "15 km"], [25, "25 km"], [50, "50 km"], [0, "Sin límite"]];

/** Elegir modo: trabajar como profesional o buscar quién lo haga. */
export function ElegirModo({ valor, alCambiar }: { valor: Modo; alCambiar: (m: Modo) => void }) {
  const opciones: [Modo, string, string, string][] = [
    ["profesional", "🛠️", "Busco cachuelos", "Trabajo como profesional y quiero ver trabajos cerca de mí."],
    ["cliente", "🙋", "Necesito a alguien", "Publico gratis lo que necesito y encuentro quién lo haga."],
  ];
  return (
    <>
      <div className="cchModos" role="radiogroup" aria-label="¿Cómo usarás Cachuelo?">
        {opciones.map(([m, icono, titulo, texto]) => (
          <label key={m} className={`cchModo ${valor === m ? "activo" : ""}`}>
            <input type="radio" name="modoCachuelo" value={m} checked={valor === m} onChange={() => alCambiar(m)} />
            <span className="cchModoIcono" aria-hidden>{icono}</span>
            <span><strong>{titulo}</strong><small>{texto}</small></span>
          </label>
        ))}
      </div>
      {/* Kusi explica el modo en una línea, justo cuando lo eliges. */}
      <div className="cchModoKusi" aria-live="polite">
        <KusiNota key={valor} gesto="explica">{valor === "profesional"
          ? "¡Chévere! Te muestro los cachuelos cerca de ti y tú eliges a cuáles postular. Conectar es gratis."
          : "¡Bacán! Publicas gratis lo que necesitas y los profesionales de tu zona te escriben."}</KusiNota>
      </div>
    </>
  );
}

/** Lista de habilidades: Enter o coma agrega; × quita. */
function Habilidades({ valor, alCambiar }: { valor: string[]; alCambiar: (h: string[]) => void }) {
  const [texto, setTexto] = useState("");
  function agregar() {
    const h = texto.trim().slice(0, L.habilidad);
    if (h && !valor.some((x) => x.toLowerCase() === h.toLowerCase()) && valor.length < L.habilidades) alCambiar([...valor, h]);
    setTexto("");
  }
  const teclas = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); agregar(); }
    else if (e.key === "Backspace" && !texto && valor.length) alCambiar(valor.slice(0, -1));
  };
  return (
    <div className="cchEtiquetas">
      {valor.map((h) => (
        <span key={h} className="cchPastilla">{h}<button type="button" aria-label={`Quitar ${h}`} onClick={() => alCambiar(valor.filter((x) => x !== h))}>×</button></span>
      ))}
      {valor.length < L.habilidades && (
        <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclas} onBlur={agregar} maxLength={L.habilidad}
          placeholder={valor.length ? "Otra habilidad…" : "Ej. Termas, tuberías, drywall"} aria-label="Agregar una habilidad" />
      )}
    </div>
  );
}

/** Por su cuenta o como negocio: un negocio aparece con su nombre comercial cuando se verifica. */
function ElegirTipo({ valor, alCambiar }: { valor: TipoPerfil; alCambiar: (t: TipoPerfil) => void }) {
  return (
    <div className="cchModos" role="radiogroup" aria-label="¿Trabajas por tu cuenta o como negocio?">
      {CACHUELO.tiposPerfil.map((t) => (
        <label key={t.id} className={`cchModo ${valor === t.id ? "activo" : ""}`}>
          <input type="radio" name="tipoPerfil" value={t.id} checked={valor === t.id} onChange={() => alCambiar(t.id as TipoPerfil)} />
          <span className="cchModoIcono" aria-hidden>{t.icono}</span>
          <span><strong>{t.nombre}</strong><small>{t.detalle}</small></span>
        </label>
      ))}
    </div>
  );
}

/** Perfil de Cachuelo (sección de «Mi perfil»): modo, oficio o negocio, ubicación, radio, teléfono privado, verificación y portafolio. */
export function EditorPerfilCachuelo() {
  const { perfil, guardar } = usarCachuelo();
  const [d, setD] = useState<PerfilCachuelo | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { if (perfil && !d) setD(perfil); }, [perfil, d]);
  if (perfil === undefined || (perfil && !d)) return <section className="card pfSeccion"><p id="loading">Cargando tu perfil de Cachuelo…</p></section>;
  if (!perfil || !d) return null;

  const cambiar = (x: Partial<PerfilCachuelo>) => { setD({ ...d, ...x }); setEstado(null); };
  const pro = d.modo === "profesional";
  const cambios = JSON.stringify(d) !== JSON.stringify(perfil);
  async function enviar() {
    if (!d) return;
    setGuardando(true); setErrores({}); setEstado(null);
    try {
      const p = await guardar({
        modo: d.modo, oficio: d.oficio, rubro: d.rubro, tarifaDesde: d.tarifaDesde, sobreMi: d.sobreMi, habilidades: d.habilidades,
        telefono: d.telefono, ubicacion: d.ubicacion, direccion: d.direccion, direccionVisible: d.direccionVisible,
        radioKm: d.radioKm, aceptaRemoto: d.aceptaRemoto, alertas: d.alertas,
        tipo: d.tipo, nombreNegocio: d.nombreNegocio, ruc: d.ruc, horario: d.horario,
      });
      const revisar = p.tipo === "negocio" && perfil?.verificado && !p.verificado;
      setD(p);
      setEstado({ tipo: "ok", texto: revisar ? "✓ Guardado. Cambiaste el nombre o el RUC del negocio: lo revisamos de nuevo antes de mostrarlo." : "✓ Perfil de Cachuelo guardado." });
    } catch (e) {
      setErrores(e instanceof ErrorApi ? e.campos : {});
      setEstado({ tipo: "error", texto: (e as Error).message });
    } finally { setGuardando(false); }
  }

  return (
    <>
      <section className="card pfSeccion" id="cachuelo" aria-labelledby="pfCachuelo">
        <div className="pfSeccionCabecera">
          <div><h2 id="pfCachuelo">Tu perfil en Cachuelo</h2><p>Así te encuentran cerca. Puedes cambiar de modo cuando quieras.</p></div>
        </div>
        <ElegirModo valor={d.modo} alCambiar={(modo) => cambiar({ modo })} />

        {pro && (
          <div className="pfCampo">¿Trabajas por tu cuenta o como negocio?
            <ElegirTipo valor={d.tipo} alCambiar={(tipo) => cambiar({ tipo })} />
            {errores.tipo && <small className="pfError">{errores.tipo}</small>}
          </div>
        )}
        {pro && d.tipo === "negocio" && (
          <div className="pfRejilla">
            <label className={`pfCampo ${errores.nombreNegocio ? "conError" : ""}`}>Nombre del negocio
              <input value={d.nombreNegocio ?? ""} maxLength={L.nombreNegocio} onChange={(e) => cambiar({ nombreNegocio: e.target.value || null })}
                placeholder="Ej. Notaría Quispe, Taller El Rápido, Limpiezas Lima" autoComplete="organization" />
              {errores.nombreNegocio ? <small className="pfError">{errores.nombreNegocio}</small> : <small>Así aparece en las búsquedas cuando lo verifiquemos.</small>}
            </label>
            <label className={`pfCampo ${errores.ruc ? "conError" : ""}`}>RUC
              <input value={d.ruc ?? ""} inputMode="numeric" maxLength={13} onChange={(e) => cambiar({ ruc: e.target.value || null })} placeholder="20123456789" />
              {errores.ruc ? <small className="pfError">{errores.ruc}</small> : <small>Solo lo ve la administración, para verificar el negocio.</small>}
            </label>
          </div>
        )}
        {pro && (
          <div className="pfRejilla">
            <label className={`pfCampo ${errores.oficio ? "conError" : ""}`}>{d.tipo === "negocio" ? "Qué hace tu negocio" : "Tu oficio o lo que haces"}
              <input value={d.oficio ?? ""} maxLength={L.oficio} onChange={(e) => cambiar({ oficio: e.target.value })} placeholder="Ej. Gasfitero, profesora de inglés, diseñador" />
              {errores.oficio && <small className="pfError">{errores.oficio}</small>}
            </label>
            <label className={`pfCampo ${errores.rubro ? "conError" : ""}`}>Rubro
              <select value={d.rubro ?? ""} onChange={(e) => cambiar({ rubro: (e.target.value || null) as IdRubro | null })}>
                <option value="">Elige tu rubro…</option>
                {CACHUELO.rubros.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.nombre}</option>)}
              </select>
              {errores.rubro && <small className="pfError">{errores.rubro}</small>}
            </label>
            <label className={`pfCampo ${errores.tarifaDesde ? "conError" : ""}`}>Tarifa desde (S/, opcional)
              <input type="number" min={0} max={L.presupuestoMaximo} step="1" inputMode="decimal" value={d.tarifaDesde ?? ""}
                onChange={(e) => cambiar({ tarifaDesde: e.target.value === "" ? null : Number(e.target.value) })} placeholder="Ej. 40" />
              {errores.tarifaDesde && <small className="pfError">{errores.tarifaDesde}</small>}
            </label>
            <div className="pfCampo">Habilidades (hasta {L.habilidades})
              <Habilidades valor={d.habilidades} alCambiar={(habilidades) => cambiar({ habilidades })} />
              {errores.habilidades && <small className="pfError">{errores.habilidades}</small>}
            </div>
            <label className={`pfCampo ${errores.horario ? "conError" : ""}`}>Horario de atención (opcional)
              <input value={d.horario ?? ""} maxLength={L.horario} onChange={(e) => cambiar({ horario: e.target.value || null })} placeholder="Ej. Lun a vie 9:00–18:00 · sáb 9:00–13:00" />
              {errores.horario && <small className="pfError">{errores.horario}</small>}
            </label>
            <label className={`pfCampo cchAncho ${errores.sobreMi ? "conError" : ""}`}>{d.tipo === "negocio" ? "Sobre tu negocio" : "Sobre ti"}
              <textarea rows={4} maxLength={L.sobreMi} value={d.sobreMi ?? ""} onChange={(e) => cambiar({ sobreMi: e.target.value })}
                placeholder="Tu experiencia, qué trabajos haces, horarios, garantía…" />
              <small>{(d.sobreMi ?? "").length} / {L.sobreMi}</small>
            </label>
          </div>
        )}

        <div id="cch-ubicacion">
          <SelectorLugar valor={d.ubicacion} texto={d.lugarTexto} alCambiar={(ubicacion: Ubicacion | null) => cambiar({ ubicacion })}
            etiqueta={pro ? "¿Dónde trabajas?" : "¿Dónde estás? (aproximado)"} error={errores.ubicacion}
            ayuda="Tranqui, nadie ve tu ubicación exacta: medimos desde el centro de tu distrito. Con «Mi ubicación», el GPS se guarda redondeado (~110 m) y solo sirve para tus propias distancias." />
        </div>

        {pro && (
          <div className="pfCampo">Hasta qué distancia quieres ver trabajos (y vas a domicilio)
            <div className="cchChips" role="radiogroup" aria-label="Radio">
              {RADIOS.map(([km, texto]) => (
                <button type="button" key={km} role="radio" aria-checked={d.radioKm === km} className={d.radioKm === km ? "activo" : ""} onClick={() => cambiar({ radioKm: km })}>{texto}</button>
              ))}
            </div>
            <label className="cchCasilla"><input type="checkbox" checked={d.aceptaRemoto} onChange={(e) => cambiar({ aceptaRemoto: e.target.checked })} /> También quiero ver trabajos remotos</label>
            <label className="cchCasilla"><input type="checkbox" checked={d.alertas} onChange={(e) => cambiar({ alertas: e.target.checked })} /> Avisarme en la campana 🔔 cuando publiquen trabajos de mi rubro cerca</label>
          </div>
        )}

        <div className="pfRejilla">
          <label className={`pfCampo ${errores.telefono ? "conError" : ""}`}>Teléfono o WhatsApp (privado)
            <input type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={d.telefono ?? ""} onChange={(e) => cambiar({ telefono: e.target.value || null })} placeholder="+51 987 654 321" />
            {errores.telefono ? <small className="pfError">{errores.telefono}</small> : <small>Nadie lo ve. Se comparte solo con la otra persona cuando cierren un acuerdo.</small>}
          </label>
        </div>

        <details className="cchDetalles" open={pro && d.tipo === "negocio" ? true : undefined}>
          <summary>{pro && d.tipo === "negocio" ? "🏪 Dirección de tu local" : "🏠 Dirección exacta"} <span>(opcional · tú decides quién la ve)</span></summary>
          {pro && d.tipo === "negocio" && <small className="cchTenue">Si atiendes en tu local, hazla pública: aparece en tus servicios «en su local».</small>}
          <label className={`pfCampo ${errores.direccion ? "conError" : ""}`}>Dirección o referencia
            <input maxLength={L.direccion} autoComplete="street-address" value={d.direccion ?? ""} onChange={(e) => cambiar({ direccion: e.target.value || null })}
              placeholder="Ej. Av. Primavera 123, dpto. 402 · frente al parque" />
          </label>
          <VisibilidadDireccionCampo valor={d.direccionVisible} alCambiar={(direccionVisible) => cambiar({ direccionVisible })} />
        </details>

        {estado && <div className={estado.tipo === "ok" ? "okNotice cchNota" : "afAlerta"} role={estado.tipo === "ok" ? "status" : "alert"}>{estado.texto}</div>}
        <div className="pfBotones">
          <button type="button" className="primary" disabled={guardando || !cambios} onClick={enviar}>{guardando ? "Guardando…" : "Guardar perfil de Cachuelo"}</button>
        </div>
      </section>
      {perfil.modo === "profesional" && perfilProfesionalCompleto(perfil) && (
        <>
          <section className="card pfSeccion cchEnlaceServicios" aria-labelledby="pfServicios">
            <div className="pfSeccionCabecera">
              <div>
                <h2 id="pfServicios">🏪 Tus servicios</h2>
                <p>Ofrece cada servicio con su precio y cómo atiendes: a distancia, a domicilio o en tu local. Los clientes de tu zona te encuentran en «Servicios».</p>
              </div>
              <Link className="boton primary" to="/app/mis-servicios">Mis servicios →</Link>
            </div>
          </section>
          <SeccionVerificacion />
        </>
      )}
      {perfil.modo === "profesional" && <AdministrarPortafolio />}
    </>
  );
}

/**
 * Verificación del perfil (#verificacion, adonde lleva la campana). Un negocio la necesita para aparecer en las búsquedas;
 * una persona puede pedirla para mostrar el ✓.
 */
function SeccionVerificacion() {
  const { perfil, recargar } = usarCachuelo();
  const [detalle, setDetalle] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  if (!perfil) return null;
  const v = perfil.verificacion;
  const negocio = perfil.tipo === "negocio";
  const faltanDatos = negocio && (!perfil.nombreNegocio || !perfil.ruc);
  async function pedir() {
    setOcupado(true); setError("");
    try { await cachuelo.pedirVerificacion(detalle.trim()); await recargar(); setDetalle(""); }
    catch (e) { setError(e instanceof ErrorApi && Object.values(e.campos)[0] ? Object.values(e.campos)[0] : (e as Error).message); }
    finally { setOcupado(false); }
  }
  const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" }) : "");
  return (
    <section className="card pfSeccion" id="verificacion" aria-labelledby="pfVerificacion">
      <div className="pfSeccionCabecera">
        <div>
          <h2 id="pfVerificacion">{negocio ? "Verificación de tu negocio" : "Verifica tu perfil"}</h2>
          <p>{negocio
            ? "Revisamos los datos de tu negocio antes de mostrarlo en las búsquedas: así los clientes saben que es real."
            : "Opcional: con el ✓ los clientes confían más en ti."}</p>
        </div>
      </div>
      {perfil.verificado ? (
        <div className="okNotice cchNota" role="status">
          ✓ {negocio ? "Tu negocio está verificado" : "Tu perfil está verificado"}{v.verificadoEn ? ` desde el ${fecha(v.verificadoEn)}` : ""}.
          {negocio && " Si cambias el nombre o el RUC, lo revisamos de nuevo."}
        </div>
      ) : v.estado === "pendiente" ? (
        <div className="cchOcultos" role="status">
          <span>⏳ Estamos revisando tus datos{v.pedidaEn ? ` (lo pediste ${hace(v.pedidaEn)})` : ""}. Te avisamos en la campana 🔔.</span>
        </div>
      ) : (
        <>
          {v.estado === "rechazada" && (
            <div className="afAlerta">No pudimos verificarlo{v.nota ? `: ${v.nota}` : "."} Corrige lo que falta y vuelve a pedirla.</div>
          )}
          {faltanDatos && <p className="small">Primero guarda arriba el nombre y el RUC de tu negocio.</p>}
          <label className="pfCampo">¿Cómo podemos comprobar tus datos?
            <textarea rows={3} maxLength={CACHUELO.limites.detalleVerificacion} value={detalle} onChange={(e) => setDetalle(e.target.value)} disabled={faltanDatos}
              placeholder={negocio
                ? "Ej. RUC activo y habido, licencia municipal N.° …, colegiatura del notario, web o ficha en Google Maps…"
                : "Ej. Puedo mostrar mi DNI por videollamada, certificados de mis cursos, redes donde se ve mi trabajo…"} />
          </label>
          {error && <div className="afAlerta" role="alert">{error}</div>}
          <div className="pfBotones">
            <button type="button" className="primary" disabled={ocupado || faltanDatos || detalle.trim().length < 10} onClick={pedir}>
              {ocupado ? "Enviando…" : "Pedir verificación"}
            </button>
          </div>
          <p className="small cchTenue">Es gratis. Podemos llamarte al teléfono de tu perfil. Verificar no garantiza la calidad de un servicio: eso lo cuentan tus reseñas.</p>
        </>
      )}
    </section>
  );
}

export function VisibilidadDireccionCampo({ valor, alCambiar }: { valor: VisibilidadDireccion; alCambiar: (v: VisibilidadDireccion) => void }) {
  return (
    <div className="cchVisibilidad" role="radiogroup" aria-label="¿Quién puede ver tu dirección exacta?">
      {CACHUELO.visibilidadDireccion.map((v) => (
        <label key={v.id} className={valor === v.id ? "activo" : ""}>
          <input type="radio" name="visibilidadDireccion" checked={valor === v.id} onChange={() => alCambiar(v.id as VisibilidadDireccion)} />
          <span><b>{v.icono} {v.nombre}</b><small>{v.detalle}</small></span>
        </label>
      ))}
    </div>
  );
}

/**
 * Reduce una foto en el navegador antes de subirla: JPG, lado mayor 1600 px y menos de ~880 KB (el servidor acepta
 * hasta 900 KB). Respeta la orientación de la cámara.
 */
export async function reducirFoto(archivo: File, lado = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) throw new Error("No se pudo leer la foto. Usa una imagen JPG o PNG.");
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  for (const calidad of [0.85, 0.72, 0.6]) {
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", calidad));
    if (b && b.size <= 880 * 1024) return b;
  }
  if (lado > 1000) return reducirFoto(archivo, 1000);
  throw new Error("La foto es demasiado pesada. Prueba con otra.");
}

/** Portafolio: fotos de trabajos hechos (hasta 12), visibles en el perfil público. */
function AdministrarPortafolio() {
  const [fotos, setFotos] = useState<FotoPortafolio[] | null>(null);
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  const { perfil } = usarCachuelo();
  useEffect(() => { cachuelo.portafolio().then((r) => setFotos(r.fotos)).catch((e) => setError((e as Error).message)); }, []);

  async function subir(archivos: FileList | null) {
    if (!archivos?.length || !fotos) return;
    setSubiendo(true); setError("");
    try {
      for (const a of Array.from(archivos).slice(0, 12 - fotos.length)) {
        const f = await cachuelo.subirFoto(await reducirFoto(a), "");
        setFotos((x) => [...(x ?? []), f]);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setSubiendo(false); if (entrada.current) entrada.current.value = ""; }
  }
  async function titular(f: FotoPortafolio, titulo: string) {
    if ((f.titulo ?? "") === titulo.trim()) return;
    try { const n = await cachuelo.titularFoto(f.id, titulo); setFotos((x) => x?.map((y) => (y.id === f.id ? n : y)) ?? null); }
    catch (e) { setError((e as Error).message); }
  }
  async function quitar(f: FotoPortafolio) {
    if (!confirm("¿Quitar esta foto de tu portafolio?")) return;
    try { await cachuelo.quitarFoto(f.id); setFotos((x) => x?.filter((y) => y.id !== f.id) ?? null); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <section className="card pfSeccion" aria-labelledby="pfPortafolio">
      <div className="pfSeccionCabecera">
        <div><h2 id="pfPortafolio">Tu portafolio</h2><p>Fotos de trabajos que hiciste. Las ve cualquiera que abra tu perfil público.</p></div>
        <span className="pfBotones">
          {perfil?.oficio && <PerfilPublicoEnlace />}
          <button type="button" className="primary" disabled={subiendo || !fotos || fotos.length >= 12} onClick={() => entrada.current?.click()}>{subiendo ? "Subiendo…" : "＋ Agregar fotos"}</button>
        </span>
        <input ref={entrada} type="file" accept="image/jpeg,image/png,image/*" multiple hidden onChange={(e) => subir(e.target.files)} />
      </div>
      {error && <div className="afAlerta">{error}</div>}
      {!fotos ? <p id="loading">Cargando…</p>
        : !fotos.length ? <p className="cchTenue">Aún no tienes fotos. Los perfiles con fotos de trabajos reales generan más confianza.</p>
        : <div className="cchGaleria">
          {fotos.map((f) => (
            <figure key={f.id} className="cchFoto">
              <img src={f.url} alt={f.titulo ?? "Foto del portafolio"} loading="lazy" />
              <figcaption>
                <input defaultValue={f.titulo ?? ""} maxLength={80} placeholder="Título (opcional)" aria-label="Título de la foto" onBlur={(e) => titular(f, e.target.value)} />
                <button type="button" className="botonIcono" aria-label="Quitar foto" title="Quitar foto" onClick={() => quitar(f)}>🗑️</button>
              </figcaption>
            </figure>
          ))}
        </div>}
      <p className="small">{fotos?.length ?? 0} de 12 fotos · JPG o PNG; se reducen en tu celular antes de subir.</p>
    </section>
  );
}

/** «Ver mi perfil público». */
function PerfilPublicoEnlace() {
  const { usuario } = usarSesion();
  return usuario ? <Link className="boton botonChico" to={`/p/${usuario.id}`}>Ver mi perfil público →</Link> : null;
}
