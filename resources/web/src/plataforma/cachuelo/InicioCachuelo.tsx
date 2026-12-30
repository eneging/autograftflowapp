import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  CACHUELO, type IdRubro, type Modo, type PerfilCachuelo, type ProfesionalCercano, type RespuestaFeed, type Servicio, type Trabajo,
} from "../../../../shared/cachuelo";
import type { Ubicacion } from "../../../../shared/geo";
import { formatoPrecio, TARIFAS } from "../../../../shared/tarifas";
import { LogoMarca } from "../../componentes/CargaLogo";
import { KusiCompania, KusiGlobo } from "../../componentes/Kusi";
import { NotaLegalCachuelo } from "../../componentes/Legal";
import { ErrorApi, cachuelo } from "../api";
import { usarSesion } from "../sesion";
import { NotaOrden, SinSaldo, cuantosCachuelos } from "./anuncios";
import { perfilProfesionalCompleto, usarCachuelo } from "./contexto";
import { SelectorLugar } from "./lugar";
import { ElegirModo } from "./PerfilCachuelo";
import { Radar } from "./Radar";
import { TarjetaProfesional, TarjetaServicio, TarjetaTrabajo, Vacio, saludo } from "./comun";
import "../perfil.css";
import "./cachuelo.css";

/** «/app»: inicio de la cuenta. Primero Cachuelo (trabajos, servicios o profesionales cerca); las herramientas, al costado. */
export function InicioCachuelo() {
  const { usuario } = usarSesion();
  const { perfil } = usarCachuelo();
  if (!usuario || perfil === undefined) return <div className="card"><p id="loading">Cargando…</p></div>;
  if (usuario.invitado || !perfil) {
    return (
      <div className="cchPagina">
        <Vacio icono="👋" gesto="hola" titulo="Crea tu cuenta para usar Cachuelo" texto="Con tu cuenta puedes publicar lo que necesitas o encontrar cachuelos cerca de ti. Es gratis.">
          <Link className="boton primary" to="/registro">Crear mi cuenta</Link>
        </Vacio>
        <Herramientas />
      </div>
    );
  }
  if (!perfil.ubicacion) return <PrimerosPasos perfil={perfil} />;
  return perfil.modo === "profesional" ? <InicioProfesional perfil={perfil} /> : <InicioCliente perfil={perfil} />;
}

/** Primera vez: cómo usará Cachuelo, dónde está y (si trabaja) qué hace. Con eso ya ve trabajos cerca. */
function PrimerosPasos({ perfil }: { perfil: PerfilCachuelo }) {
  const { usuario } = usarSesion();
  const { guardar } = usarCachuelo();
  const [modo, setModo] = useState<Modo>(perfil.modo);
  const [ubicacion, setUbicacion] = useState<Ubicacion | null>(null);
  const [oficio, setOficio] = useState(perfil.oficio ?? "");
  const [rubro, setRubro] = useState<IdRubro | "">(perfil.rubro ?? "");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  async function listo() {
    const e: Record<string, string> = {};
    if (!ubicacion) e.ubicacion = "Elige tu distrito o usa «Mi ubicación»";
    if (modo === "profesional" && !oficio.trim()) e.oficio = "Escribe tu oficio";
    if (modo === "profesional" && !rubro) e.rubro = "Elige un rubro";
    setErrores(e);
    if (Object.keys(e).length) return;
    setGuardando(true); setError("");
    try {
      await guardar(modo === "profesional" ? { modo, ubicacion, oficio, rubro: rubro as IdRubro } : { modo, ubicacion });
    } catch (x) {
      setErrores(x instanceof ErrorApi ? x.campos : {});
      setError((x as Error).message);
      setGuardando(false);
    }
  }
  return (
    <div className="cchBienvenida">
      <div>
        <h1>{saludo(usuario?.nombre ?? "")}</h1>
        <KusiGlobo gesto="hola" className="cchKusiBienvenida">
          <strong>¡Hola! Soy Kusi.</strong> ¿Buscas chamba o quieres que te hagan un cachuelo? Dos datos y te muestro lo que está cerca de ti.
        </KusiGlobo>
      </div>
      <section className="card pfSeccion">
        <h2>1. ¿Cómo usarás Cachuelo?</h2>
        <ElegirModo valor={modo} alCambiar={setModo} />
        {modo === "profesional" && (
          <div className="pfRejilla">
            <label className={`pfCampo ${errores.oficio ? "conError" : ""}`}>Tu oficio
              <input value={oficio} maxLength={CACHUELO.limites.oficio} onChange={(e) => setOficio(e.target.value)} placeholder="Ej. Gasfitero, electricista, profesora" />
              {errores.oficio && <small className="pfError">{errores.oficio}</small>}
            </label>
            <label className={`pfCampo ${errores.rubro ? "conError" : ""}`}>Rubro
              <select value={rubro} onChange={(e) => setRubro(e.target.value as IdRubro | "")}>
                <option value="">Elige…</option>
                {CACHUELO.rubros.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.nombre}</option>)}
              </select>
              {errores.rubro && <small className="pfError">{errores.rubro}</small>}
            </label>
          </div>
        )}
      </section>
      <section className="card pfSeccion">
        <h2>2. ¿Dónde estás?</h2>
        <SelectorLugar valor={ubicacion} alCambiar={setUbicacion} etiqueta="Tu distrito" error={errores.ubicacion}
          ayuda="Tranqui, nadie ve tu ubicación exacta: medimos las distancias desde el centro de tu distrito." />
      </section>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <NotaLegalCachuelo />
      <div className="cchBotonesPaso">
        <span className="small cchTenue">Puedes cambiar todo esto en «Mi perfil».</span>
        <button type="button" className="primary" disabled={guardando} onClick={listo}>{guardando ? "Guardando…" : modo === "profesional" ? "Ver trabajos cerca →" : "Empezar →"}</button>
      </div>
    </div>
  );
}

/** «¡Buen día, Ana!», con Kusi de pie al lado. */
function Saludo({ children }: { children: ReactNode }) {
  const { usuario } = usarSesion();
  return (
    <div className="cchSaludo">
      <KusiCompania />
      <div className="cchSaludoTexto" data-cede-a-kusi>
        <h1>{saludo(usuario?.nombre ?? "")}</h1>
        <p>{children}</p>
      </div>
    </div>
  );
}

function InicioProfesional({ perfil }: { perfil: PerfilCachuelo }) {
  const [feed, setFeed] = useState<RespuestaFeed | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    cachuelo.feed({ orden: "prioridad" }).then(setFeed).catch((e) => setError((e as Error).message));
  }, [perfil.ubicacion?.placeId, perfil.radioKm, perfil.rubro, perfil.aceptaRemoto]);
  const completo = perfilProfesionalCompleto(perfil);
  const radio = perfil.radioKm > 0 ? Math.min(perfil.radioKm, 25) : 25;
  // Sin saldo en la cuenta no se ven los anuncios: solo cuántos hay.
  const sinSaldo = feed?.bloqueo === "saldo";
  return (
    <div className="cchPagina">
      <div className="cchCabeza">
        <Saludo>{feed ? (feed.total ? `${cuantosCachuelos(feed.total)} para ti cerca de ${perfil.lugarTexto}` : `Cerca de ${perfil.lugarTexto}`) : "Buscando cachuelos cerca de ti…"}</Saludo>
        {!sinSaldo && <Link className="boton primary" to="/app/explorar">Explorar todos →</Link>}
      </div>
      {!completo && (
        <div className="cchOcultos">
          <span>Completa tu oficio y rubro para que te encuentren y ver los trabajos de lo tuyo primero.</span>
          <Link className="boton botonChico" to="/app/perfil#cachuelo">Completar mi perfil</Link>
        </div>
      )}
      <div className="cchRejillaInicio">
        <section className="cchLista" aria-labelledby="cchParaTi">
          <div className="cchCajaCabeza"><h2 id="cchParaTi" className="cchSubtitulo">Para ti, por prioridad</h2>{!sinSaldo && <Link to="/app/explorar">Ver todos</Link>}</div>
          {error ? <div className="afAlerta">{error}</div>
            : !feed ? <p id="loading">Cargando…</p>
            : sinSaldo ? <SinSaldo sinKusi titulo={feed.total ? `Hay ${cuantosCachuelos(feed.total)} esperándote` : "Aquí aparecen los cachuelos de tu zona"} />
            : !feed.trabajos.length
              ? <Vacio icono="🧭" sinKusi titulo="Aún no hay cachuelos en tu radio" texto={feed.ocultosPorRadio ? `Hay ${feed.ocultosPorRadio} más lejos de ${perfil.radioKm} km.` : "Amplía tu radio o vuelve pronto: los trabajos nuevos aparecen aquí primero."}>
                <Link className="boton" to={`/app/explorar${feed.ocultosPorRadio ? "?radio=0" : ""}`}>{feed.ocultosPorRadio ? "Ver sin límite de distancia" : "Explorar"}</Link>
              </Vacio>
              : feed.trabajos.slice(0, 5).map((t) => <TarjetaTrabajo key={t.id} t={t} />)}
        </section>
        <aside className="cchLado">
          {!sinSaldo && (
            <div className="cchCaja">
              <div className="cchCajaCabeza"><h2>Radar</h2><span className="cchTenue small">{radio} km</span></div>
              <Radar trabajos={feed?.trabajos ?? []} maxKm={radio} />
            </div>
          )}
          <div className="cchCaja">
            <div className="cchCajaCabeza"><h2>Lo que ofreces</h2></div>
            <p className="small cchTenue">Publica tus servicios con su precio para que te encuentren en «Servicios», y arma el catálogo de tu perfil con fotos.</p>
            <div className="pfBotones">
              <Link className="boton botonChico" to="/app/mis-servicios">🏪 Mis servicios</Link>
              <Link className="boton botonChico" to="/app/perfil#catalogo">🛍️ Mi catálogo</Link>
            </div>
          </div>
          <CajaSaldo profesional />
          <Herramientas />
        </aside>
      </div>
    </div>
  );
}

function InicioCliente({ perfil }: { perfil: PerfilCachuelo }) {
  const [mios, setMios] = useState<Trabajo[] | null>(null);
  const [pros, setPros] = useState<ProfesionalCercano[] | null>(null);
  const [servicios, setServicios] = useState<Servicio[] | null>(null);
  useEffect(() => {
    cachuelo.misTrabajos().then((r) => setMios(r.trabajos.filter((t) => t.estado === "publicado"))).catch(() => setMios([]));
    cachuelo.profesionales({}).then((r) => setPros(r.profesionales)).catch(() => setPros([]));
    cachuelo.servicios({}).then((r) => setServicios(r.servicios)).catch(() => setServicios([]));
  }, [perfil.ubicacion?.placeId]);
  return (
    <div className="cchPagina">
      <Saludo>¿Qué necesitas hoy? Publícalo gratis y te escriben los profesionales cerca de {perfil.lugarTexto}.</Saludo>
      <div className="cchRejillaInicio">
        <div className="cchLista cchColumna">
          <Link to="/app/publicar" className="cchAccionGrande">
            <span aria-hidden>📣</span>
            <span><strong>Publicar lo que necesito</strong><small>Gasfitería, clases, limpieza, diseño… Gratis y en 2 minutos.</small></span>
          </Link>
          <Link to="/app/explorar?ver=servicios" className="cchAccionGrande">
            <span aria-hidden>🏪</span>
            <span><strong>Buscar un servicio</strong><small>Notarías, talleres, limpieza, belleza… en tu zona, a domicilio o a distancia.</small></span>
          </Link>
          <section className="cchLista" aria-labelledby="cchMios">
            <div className="cchCajaCabeza"><h2 id="cchMios" className="cchSubtitulo">Mis publicaciones abiertas</h2><Link to="/app/mis-trabajos">Ver todas</Link></div>
            {!mios ? <p id="loading">Cargando…</p>
              : !mios.length ? <p className="cchTenue">No tienes publicaciones abiertas.</p>
              : mios.slice(0, 3).map((t) => <TarjetaTrabajo key={t.id} t={t} compacta razones={false} />)}
          </section>
          <section className="cchLista" aria-labelledby="cchServiciosCerca">
            <div className="cchCajaCabeza"><h2 id="cchServiciosCerca" className="cchSubtitulo">Servicios para ti</h2><Link to="/app/explorar?ver=servicios">Ver todos</Link></div>
            {!servicios ? <p id="loading">Cargando…</p>
              : !servicios.length ? <p className="cchTenue">Aún no hay servicios que atiendan en tu zona. Mientras, publica lo que necesitas: lo verán los profesionales cercanos.</p>
              : <div className="cchLista dos">{servicios.slice(0, 4).map((x) => <TarjetaServicio key={x.id} s={x} />)}</div>}
          </section>
          <section className="cchLista" aria-labelledby="cchPros">
            <div className="cchCajaCabeza"><h2 id="cchPros" className="cchSubtitulo">Profesionales cerca de ti</h2><Link to="/app/explorar?ver=profesionales">Ver todos</Link></div>
            {!pros ? <p id="loading">Cargando…</p>
              : !pros.length ? <p className="cchTenue">Aún no hay profesionales cerca. Publica tu trabajo: lo verán los que estén en tu zona.</p>
              : <div className="cchLista dos">{pros.slice(0, 4).map((p) => <TarjetaProfesional key={p.id} p={p} />)}</div>}
          </section>
          {((servicios?.length ?? 0) > 1 || (pros?.length ?? 0) > 1) && <NotaOrden conLugar />}
        </div>
        <aside className="cchLado">
          <CajaSaldo />
          <Herramientas />
          <div className="cchCaja">
            <h2>¿También trabajas?</h2>
            <p className="small cchTenue">Activa el modo profesional para ver cachuelos cerca y que los clientes te encuentren.</p>
            <Link className="boton botonChico" to="/app/perfil#cachuelo">Cambiar a profesional</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Saldo de la cuenta y, para profesionales, cómo se cobra la comisión. */
function CajaSaldo({ profesional = false }: { profesional?: boolean }) {
  const { usuario } = usarSesion();
  if (!usuario || usuario.invitado) return null;
  const c = TARIFAS.comision, m = usuario.moneda;
  return (
    <div className="cchCaja">
      <div className="cchCajaCabeza"><h2>Mi saldo</h2><Link to="/app/saldo">Recargar</Link></div>
      <div className="cchSaldoCifra">{formatoPrecio(usuario.saldo, m)}</div>
      <p className="cchNotaComision">
        {profesional
          ? <>Con saldo ves los cachuelos, les escribes a los clientes y apareces más arriba en tu zona. No se gasta por eso: al cerrar un trabajo se descuenta una comisión del {c.porcentaje} % del precio acordado (mín. {formatoPrecio(c.minimo, m)}, máx. {formatoPrecio(c.maximo, m)}).</>
          : <>Publicar y contactar es gratis. El saldo se usa poco a poco en herramientas como enviar documentos a firmar ({formatoPrecio(TARIFAS.cobros.envio.monto, m)}).</>}
      </p>
    </div>
  );
}

/** Herramientas de AutograFlow incluidas en la cuenta. */
export function Herramientas() {
  const lista: [string, string, string, string][] = [
    ["✍️", "Documentos y firma", "Envía PDF a firmar por WhatsApp", "/app/documentos"],
    ["📑", "Organizar PDF", "Unir, dividir, ordenar · gratis", "/app/pdf"],
    ["🧩", "Flow Tools", "Escáner, pizarra, EX-Trae", "/app/flow-tools"],
    ["🔍", "Verificar un PDF", "Comprueba un documento firmado", "/verificar"],
  ];
  return (
    <div className="cchCaja">
      <div className="cchCajaCabeza"><h2 className="tituloMarca" title="Herramientas de AutograFlow"><LogoMarca tam={20} />Herramientas</h2><span className="cchIncluido">Incluido en tu cuenta</span></div>
      <ul className="cchHerramientas">
        {lista.map(([icono, nombre, detalle, a]) => (
          <li key={a}><Link to={a}><span aria-hidden>{icono}</span><span>{nombre}<small>{detalle}</small></span></Link></li>
        ))}
      </ul>
    </div>
  );
}
