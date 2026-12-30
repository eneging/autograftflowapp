import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { rubro, textoPresupuesto, type PerfilPublico as Perfil, type Trabajo } from "../../../../shared/cachuelo";
import { formatoKm } from "../../../../shared/geo";
import { Avatar } from "../../componentes/Avatar";
import { cachuelo } from "../api";
import { PortadaMarco } from "../Portada";
import { usarSesion } from "../sesion";
import { CatalogoPublico } from "./Catalogo";
import { Compartir, InsigniaCalificacion, TarjetaServicio } from "./comun";
import { BotonReportar, ListaResenas } from "./confianza";
import "../perfil.css";
import "./cachuelo.css";

/** «/p/:id»: perfil público de un profesional o un negocio verificado, con sus servicios, su catálogo y su portafolio. Lo puede abrir cualquiera. */
export function PerfilPublico() {
  const { usuario } = usarSesion();
  if (usuario === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  return usuario ? <Contenido /> : <PortadaMarco libre><Contenido /></PortadaMarco>;
}

function Contenido() {
  const { id } = useParams();
  const { hash } = useLocation();
  const { usuario } = usarSesion();
  const [p, setP] = useState<Perfil | null>(null);
  const [error, setError] = useState("");
  const [abierta, setAbierta] = useState<number | null>(null);
  const [invitando, setInvitando] = useState(false);
  useEffect(() => {
    setP(null); setError("");
    cachuelo.profesional(Number(id)).then(setP).catch((e) => setError((e as Error).message));
  }, [id]);
  // «/p/12#catalogo»: la sección aparece recién cuando llega el perfil.
  useEffect(() => { if (p && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" }); }, [p, hash]);
  if (error) return <div className="cchPerfil"><div className="afAlerta">{error}</div><Link to="/">← Ir al inicio</Link></div>;
  if (!p) return <div className="card"><p id="loading">Cargando…</p></div>;
  const r = rubro(p.rubro);
  const desde = p.miembroDesde ? new Date(p.miembroDesde).toLocaleDateString("es", { month: "long", year: "numeric" }) : null;
  return (
    <div className="cchPerfil">
      {p.esMio && (
        <div className="cchOcultos">
          <span>Así ven tu perfil los demás. Tu teléfono no se muestra{p.direccion ? "" : ", y tu dirección tampoco"}.</span>
          <Link className="boton botonChico" to="/app/perfil#cachuelo">Editar mi perfil</Link>
        </div>
      )}
      {p.esMio && p.aviso && (
        <div className="cchOcultos" role="status">
          <span>{p.aviso}</span>
          <Link className="boton botonChico" to={p.tipo === "negocio" ? "/app/perfil#verificacion" : "/app/perfil#cachuelo"}>{p.tipo === "negocio" ? "Ver la verificación" : "Completar mi perfil"}</Link>
        </div>
      )}
      <section className="card pfSeccion">
        <div className="cchPerfilCabeza">
          <Avatar codigo={p.avatar} inicial={(p.nombre[0] || "P").toUpperCase()} tam={72} />
          <div>
            <h1>{p.nombre} {p.verificado && <span className="cchVerificado" title="Identidad verificada">✓</span>}</h1>
            <div className="cchCliente">{r?.emoji} {p.oficio}{p.lugarTexto ? ` · ${p.lugarTexto}` : ""}</div>
            <a className="cchCalificacionEnlace" href="#cchResenas"><InsigniaCalificacion c={p.calificacion} /></a>
            <div className="cchMeta">
              {p.tipo === "negocio" && p.verificado && <span className="cchPastilla lima">🏪 Negocio verificado</span>}
              {p.km != null && !p.esMio && <span className={`cchPastilla ${p.km <= 5 ? "verde" : p.km <= 15 ? "azul" : "gris"}`}>📍 A {formatoKm(p.km)} de ti</span>}
              {p.aceptaRemoto && <span className="cchPastilla morado">💻 También remoto</span>}
              {desde && <span className="cchPastilla gris">En Cachuelo desde {desde}</span>}
            </div>
          </div>
          <div style={{ flex: "0 0 auto", minWidth: 0, textAlign: "right" }}>
            <div className="cchTenue small">Tarifa</div>
            <div className="cchDetallePrecio">{p.tarifaDesde != null ? `Desde ${textoPresupuesto(p.tarifaDesde, "convenir")}` : "A convenir"}</div>
          </div>
        </div>
        {(p.horario || p.direccion) && (
          <dl className="cchDatos">
            {p.horario && <div><dt>Horario</dt><dd>🕘 {p.horario}</dd></div>}
            {p.direccion && <div><dt>Dirección</dt><dd>🏪 {p.direccion}{p.lugarTexto ? `, ${p.lugarTexto}` : ""}</dd></div>}
          </dl>
        )}
        {p.sobreMi && <p className="cchDetalleTexto">{p.sobreMi}</p>}
        {p.habilidades.length > 0 && <div className="cchMeta">{p.habilidades.map((h) => <span key={h} className="cchPastilla">{h}</span>)}</div>}
        <div className="pfBotones">
          {!p.esMio && (usuario && !usuario.invitado
            ? !invitando && <button type="button" className="primary" onClick={() => setInvitando(true)}>💬 Invitar a mi trabajo</button>
            : <Link className="boton primary" to={`/registro?volver=${encodeURIComponent(`/p/${p.id}`)}`}>Crear mi cuenta para contactarlo</Link>)}
          {p.catalogo.length > 0 && <a className="boton botonChico" href="#catalogo">🛍️ Ver su catálogo ({p.catalogo.length})</a>}
          <Compartir ruta={`/p/${p.id}`} texto={`${p.nombre} · ${p.oficio}${p.lugarTexto ? ` en ${p.lugarTexto}` : ""}`} />
        </div>
        {invitando && <Invitar p={p} alCerrar={() => setInvitando(false)} />}
      </section>

      {(p.servicios.length > 0 || p.esMio) && (
        <section className="card pfSeccion" aria-labelledby="cchServicios">
          <div className="cchCajaCabeza">
            <h2 id="cchServicios">Servicios</h2>
            {p.esMio && <Link to="/app/mis-servicios">Administrar mis servicios</Link>}
          </div>
          {!p.servicios.length ? <p className="cchTenue">Aún no ofreces servicios (o están pausados). <Link to="/app/mis-servicios">Agrega el primero</Link>.</p>
            : <div className="cchLista dos">{p.servicios.map((x) => <TarjetaServicio key={x.id} s={{ ...x, esMio: p.esMio }} conProveedor={false} />)}</div>}
        </section>
      )}

      <CatalogoPublico p={p} />

      <section className="card pfSeccion" aria-labelledby="cchPortafolio">
        <h2 id="cchPortafolio">Trabajos realizados</h2>
        {!p.portafolio.length ? <p className="cchTenue">{p.esMio ? "Aún no subes fotos. Agrégalas desde «Mi perfil»." : "Aún no hay fotos en su portafolio."}</p>
          : <div className="cchGaleria">
            {p.portafolio.map((f, i) => (
              <figure key={f.id} className="cchFoto">
                <button type="button" className="cchFotoAbrir" onClick={() => setAbierta(i)} aria-label={`Ver foto${f.titulo ? `: ${f.titulo}` : ""}`}>
                  <img src={f.url} alt={f.titulo ?? ""} loading="lazy" />
                </button>
                {f.titulo && <figcaption>{f.titulo}</figcaption>}
              </figure>
            ))}
          </div>}
      </section>
      <section className="card pfSeccion" aria-labelledby="cchResenas">
        <h2 id="cchResenas">Reseñas de clientes</h2>
        <ListaResenas proId={p.id} c={p.calificacion} inicial={p.resenas} nombre={p.esMio ? "Tú" : p.nombre.split(" ")[0]} />
      </section>
      {!p.esMio && usuario && !usuario.invitado && (
        <div className="cchReportarPie"><BotonReportar objeto={{ perfilId: p.id }} que="este perfil">⚑ Reportar este perfil</BotonReportar></div>
      )}
      {abierta !== null && p.portafolio[abierta] && <Visor fotos={p.portafolio} indice={abierta} alCambiar={setAbierta} />}
    </div>
  );
}

/** El cliente invita al profesional a uno de sus trabajos publicados: se abre la conversación (gratis). */
function Invitar({ p, alCerrar }: { p: Perfil; alCerrar: () => void }) {
  const navegar = useNavigate();
  const [trabajos, setTrabajos] = useState<Trabajo[] | null>(null);
  const [trabajo, setTrabajo] = useState("");
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    cachuelo.misTrabajos().then((r) => {
      // Las solicitudes de servicios van a una sola persona: no se invita a nadie más.
      const abiertos = r.trabajos.filter((t) => t.estado === "publicado" && !t.solicitud);
      setTrabajos(abiertos);
      if (abiertos.length) setTrabajo(String(abiertos[0].id));
    }).catch((e) => setError((e as Error).message));
  }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true); setError("");
    try { navegar(`/app/mensajes/${(await cachuelo.invitar(p.id, Number(trabajo), texto.trim())).id}`); }
    catch (err) { setError((err as Error).message); setOcupado(false); }
  }
  if (!trabajos) return error ? <div className="afAlerta">{error}</div> : <p id="loading">Cargando tus trabajos…</p>;
  if (!trabajos.length) {
    return (
      <div className="cchProximamente">
        Para invitar a {p.nombre}, primero publica lo que necesitas (es gratis). <Link to="/app/publicar">Publicar un trabajo</Link>
      </div>
    );
  }
  return (
    <form className="cchPostular" onSubmit={enviar}>
      <label className="pfCampo"><span>¿A cuál de tus trabajos?</span>
        <select value={trabajo} onChange={(e) => setTrabajo(e.target.value)}>
          {trabajos.map((t) => <option key={t.id} value={t.id}>{t.titulo} · {textoPresupuesto(t.presupuesto, t.formaPago)}</option>)}
        </select></label>
      <label className="pfCampo"><span>Mensaje (opcional)</span>
        <textarea rows={3} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={`Hola, vi tu perfil. ¿Podrías ayudarme con esto?`} /></label>
      {error && <div className="afAlerta">{error}</div>}
      <div className="pfBotones">
        <button type="submit" className="primary" disabled={ocupado}>Enviar invitación</button>
        <button type="button" onClick={alCerrar}>Cancelar</button>
      </div>
      <p className="small cchTenue">Conversar es gratis. Sus datos de contacto se comparten cuando cierren un acuerdo.</p>
    </form>
  );
}

/** Visor de fotos a pantalla completa (← → para pasar, Esc para cerrar). */
function Visor({ fotos, indice, alCambiar }: { fotos: Perfil["portafolio"]; indice: number; alCambiar: (i: number | null) => void }) {
  const f = fotos[indice];
  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      if (e.key === "Escape") alCambiar(null);
      else if (e.key === "ArrowRight") alCambiar((indice + 1) % fotos.length);
      else if (e.key === "ArrowLeft") alCambiar((indice - 1 + fotos.length) % fotos.length);
    };
    document.addEventListener("keydown", teclas);
    const desborde = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", teclas); document.body.style.overflow = desborde; };
  }, [indice, fotos.length, alCambiar]);
  return (
    <div className="cchVisor" role="dialog" aria-modal="true" aria-label="Foto del portafolio" onClick={(e) => { if (e.target === e.currentTarget) alCambiar(null); }}>
      <div className="cchVisorBarra">
        <span>{indice + 1} / {fotos.length}{f.titulo ? ` · ${f.titulo}` : ""}</span>
        <button type="button" autoFocus onClick={() => alCambiar(null)} aria-label="Cerrar">×</button>
      </div>
      <div className="cchVisorCentro">
        {fotos.length > 1 ? <button type="button" onClick={() => alCambiar((indice - 1 + fotos.length) % fotos.length)} aria-label="Foto anterior">‹</button> : <span />}
        <div><img src={f.url} alt={f.titulo ?? "Foto del portafolio"} /></div>
        {fotos.length > 1 ? <button type="button" onClick={() => alCambiar((indice + 1) % fotos.length)} aria-label="Foto siguiente">›</button> : <span />}
      </div>
      <span />
    </div>
  );
}
