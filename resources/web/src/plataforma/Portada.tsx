import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { formatoPrecio, TARIFAS } from "../../../shared/tarifas";
import { marcaDeRuta } from "../../../shared/marca";
import { BotonTema, Logo, LogoMarca } from "../componentes/Marco";
import { SimboloCachuelo } from "../componentes/marca";
import { irASeccion, usarSeccionActiva, VolverArriba } from "../componentes/desplazamiento";
import { ErrorApi, plataforma } from "./api";
import { Recargar, TablaTarifas, usarTarifas } from "./Saldo";
import { usarSesion } from "./sesion";
import { Bienvenida } from "./Bienvenida";
import { RegistroDinamico } from "./Registro";

/** Una sección de una portada de una sola página: el menú lleva a ella. «opcional»: se oculta si el menú no cabe. */
export type SeccionPortada = { id: string; texto: string; icono?: ReactNode; opcional?: boolean };

/**
 * Portada, tarifas y acceso (estilo Notion): barra superior con el logo y los accesos, un titular opcional y el
 * contenido sobre el lienzo blanco. «angosta» centra una columna estrecha (iniciar sesión, crear cuenta…); «libre», sin
 * la tarjeta central (portada de Cachuelo y las páginas públicas de trabajos y perfiles).
 * «inicio» (las portadas de cada marca) suma la barra de avance y «Volver arriba»; con «secciones», el menú lleva a las
 * secciones de la misma página y marca la que se está leyendo (desplazamiento.tsx).
 */
export function PortadaMarco({ children, despues, titular, angosta = false, inicio = false, libre = false, secciones }: {
  children: ReactNode; despues?: ReactNode; titular?: ReactNode; angosta?: boolean; inicio?: boolean; libre?: boolean;
  secciones?: readonly SeccionPortada[];
}) {
  const { usuario } = usarSesion();
  const { pathname } = useLocation();
  // El enlace a la otra marca lleva su símbolo: así se ve que Cachuelo y AutograFlow son dos cosas distintas.
  const cachuelo = marcaDeRuta(pathname) === "cachuelo";
  const actual = usarSeccionActiva(!!secciones);
  return (
    <div className={`landing ${inicio ? "landingInicio" : ""}`}>
      <a className="saltarContenido" href="#contenidoPortada">Saltar al contenido</a>
      <nav className="landingNav" aria-label="Navegación principal">
        <Logo animar={30_000} />
        <div className="landingNavDer">
          {secciones
            ? secciones.map((s) => (
              <a key={s.id} href={`#${s.id}`} onClick={(e) => irASeccion(s.id, e)} aria-current={actual === s.id ? "true" : undefined}
                className={`navLink navLinkMarca soloEscritorio${s.opcional ? " navOpcional" : ""}`}>{s.icono}{s.texto}</a>
            ))
            : <>
              <Link className="navLink navLinkMarca soloEscritorio" to="/cachuelos">{!cachuelo && <SimboloCachuelo tam={16} />}Cachuelos</Link>
              <Link className="navLink navLinkMarca soloEscritorio" to="/herramientas">{cachuelo && <LogoMarca tam={16} />}Herramientas</Link>
              {inicio && <Link className="navLink soloEscritorio" to="/como-funciona">Cómo funciona</Link>}
              <Link className="navLink soloEscritorio" to="/tarifas">Tarifas</Link>
            </>}
          <BotonTema />
          {usuario
            ? <Link className="boton primary botonChico" to="/app">Ir a mi cuenta</Link>
            : <>
                <Link className="navLink" to="/ingresar">Iniciar sesión</Link>
                <Link className="boton oscuro botonChico" to="/registro">Crear cuenta gratis</Link>
              </>}
        </div>
        {inicio && <span className="landingProgreso" aria-hidden="true" />}
      </nav>
      {/* tabIndex: «Saltar al contenido» y «Volver arriba» llevan el foco aquí. */}
      {libre
        ? <div id="contenidoPortada" tabIndex={-1} className="authWrap cchLibre">{children}</div>
        : <div id="contenidoPortada" tabIndex={-1} className={`authWrap ${angosta ? "angosta" : ""}`}>
          {titular && <header className="authHeader">{titular}</header>}
          <div className="authCard">{children}</div>
          {despues}
        </div>}
      {inicio && <VolverArriba />}
    </div>
  );
}

/** Titular de «/tarifas» sin sesión: la página es de Cachuelo y cuenta qué es gratis y qué se paga con saldo. */
function TitularTarifas({ moneda }: { moneda: string }) {
  const c = TARIFAS.comision;
  return (
    <>
      <SimboloCachuelo tam={64} />
      <h1 className="heroTitulo">Usa Cachuelo gratis.<br /><span>Recarga solo si lo necesitas.</span></h1>
      <p className="heroTexto">Registrarte, publicar lo que necesitas y elegir a quién contratar no cuesta nada. Si buscas cachuelos, los ves con saldo en tu cuenta: mirarlos no lo gasta, y pagas una comisión del {c.porcentaje} % solo cuando cierras un acuerdo. Con el mismo saldo usas las herramientas de AutograFlow: enviar un documento a firmar cuesta {formatoPrecio(TARIFAS.cobros.envio.monto, moneda)}.</p>
    </>
  );
}

/**
 * «/herramientas»: las herramientas de AutograFlow (firma de documentos, PDF, Flow Tools), que vienen incluidas en la
 * cuenta de Cachuelo. Con «soloTarifas» («/tarifas»), lo que cuesta cada una. Se ve también con sesión.
 */
export function Inicio({ soloTarifas = false }: { soloTarifas?: boolean }) {
  const { usuario } = usarSesion();
  const { moneda, pagosActivos } = usarTarifas();
  if (!soloTarifas) return <PortadaMarco inicio despues={<Presentacion compacto />}><Bienvenida /></PortadaMarco>;
  return (
    <PortadaMarco titular={usuario ? undefined : <TitularTarifas moneda={moneda} />} despues={<Presentacion />}>
      {usuario && !usuario.invitado && (
        <div className="accountBar">
          <div className="accountInfo"><strong>{usuario.nombre}</strong> · Saldo {formatoPrecio(usuario.saldo, usuario.moneda)}</div>
          <Link className="boton botonChico" to="/app/saldo">Mi saldo</Link>
        </div>
      )}
      <h2 className="plansTitle">Sin planes ni mensualidades</h2>
      <p className="plansSub">Recarga saldo cuando lo necesites (desde {formatoPrecio(TARIFAS.recargas.minimo, moneda)}) y se descuenta solo lo que usas. Tu saldo recargado no vence.</p>
      <TablaTarifas moneda={moneda} />
      {usuario && !usuario.invitado
        ? pagosActivos !== undefined && <Recargar moneda={moneda} pagosActivos={pagosActivos} />
        : <div className="row centro"><Link className="boton primary" to="/registro">Crear mi cuenta y recibir {formatoPrecio(TARIFAS.bienvenida.monto, moneda)} →</Link></div>}
    </PortadaMarco>
  );
}

function Presentacion({ compacto = false }: { compacto?: boolean }) {
  return (
    <>
      {!compacto && <h2 className="pasosAfTitulo tituloMarca"><LogoMarca tam={24} />Así se envía a firmar con AutograFlow</h2>}
      {!compacto && <section className="pasosAf" aria-label="Pasos para enviar un documento a firmar">
        {[
          ["📄", "Sube tu PDF", "Contratos, solicitudes, actas, recibos… Si el PDF ya trae campos rellenables, se detectan solos."],
          ["✍️", "Marca los campos", "Firma, sello, huella, texto, fecha y casillas para cada firmante."],
          ["💬", "Envía por WhatsApp", "Cada firmante recibe su enlace y firma con el dedo desde el celular, sin instalar nada."],
          ["🔒", "PDF con certificado", "El PDF firmado incluye fecha, hora, IP, dispositivo y huella SHA-256 de cada firma."],
        ].map(([icono, titulo, texto]) => (
          <div className="pasoAf" key={titulo}>
            <div className="pasoIcono">{icono}</div>
            <h3>{titulo}</h3>
            <p>{texto}</p>
          </div>
        ))}
      </section>}
    </>
  );
}

/** Iniciar sesión o crear una cuenta. */
export function Acceso({ modo }: { modo: "ingresar" | "registro" }) {
  return modo === "registro" ? <RegistroDinamico /> : <Ingreso />;
}

function Ingreso() {
  const { usuario, recargar } = usarSesion();
  const navegar = useNavigate();
  const { search } = useLocation();
  const [params] = useSearchParams();
  const destino = params.get("volver") ?? "";
  const volver = destino.startsWith("/") && !destino.startsWith("//") ? destino : "/app";
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  if (usuario && !usuario.invitado && !enviando) return <Navigate to={volver} replace />;
  async function enviar(e: FormEvent) {
    e.preventDefault(); if (enviando) return;
    setErrores({}); setAviso(""); setEnviando(true);
    try {
      await plataforma.ingresar({ email: email.trim(), clave });
      await recargar(); navegar(volver, { replace: true });
    } catch (err) {
      if (err instanceof ErrorApi) { setErrores(err.campos ?? {}); setAviso(err.message); }
      else setAviso("No se pudo continuar. Inténtalo de nuevo.");
      setEnviando(false);
    }
  }
  return <PortadaMarco angosta>
    <div className="flowBackRow"><Link to="/">← Volver al inicio</Link></div>
    <div className="authTabs"><span className="active">Iniciar sesión</span><Link to={"/registro" + search} replace>Crear cuenta</Link></div>
    <form className="authForm" onSubmit={enviar}>
      <h1>Bienvenido</h1><span className="small centro bloque">Ingresa para seguir con tus cachuelos y tus documentos.</span>
      <div className="field"><label htmlFor="email">Correo electrónico</label><input id="email" name="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="nombre@correo.com" required />{errores.email && <span className="error">{errores.email}</span>}</div>
      <div className="field"><label htmlFor="clave">Contraseña</label><input id="clave" name="clave" type="password" value={clave} onChange={e => setClave(e.target.value)} autoComplete="current-password" placeholder="Tu contraseña" required />{errores.clave && <span className="error">{errores.clave}</span>}</div>
      {aviso && <div className="afAlerta" role="alert">{aviso}</div>}
      <button className="primary ancho" disabled={enviando}>{enviando ? "Un momento…" : "Ingresar →"}</button>
      <p className="small centro"><Link to="/olvide">¿Olvidaste tu contraseña?</Link></p>
    </form>
  </PortadaMarco>;
}
