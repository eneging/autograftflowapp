import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usarT } from "./idioma";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { alcanzaPara, costoEnvio, formatoPrecio } from "../../../shared/tarifas";
import { iconoPestana, marcaDeRuta, simboloDeRuta, tituloPestana } from "../../../shared/marca";
import { LogoCachuelo, SimboloCachuelo, SimboloCambiante } from "./marca";
import { plataforma, type FilaDocumento } from "../plataforma/api";
import { usarSesion } from "../plataforma/sesion";
import { usarCachuelo } from "../plataforma/cachuelo/contexto";
import { Campana } from "../plataforma/cachuelo/Campana";
import { Footer } from "./Footer";
import { BotonGuia } from "../plataforma/GuiaProceso";
import { CargaLogoPantalla, LogoMarca } from "./CargaLogo";
import { cambiarApariencia, usarApariencia } from "./apariencia";
import { BotonPaletas } from "./Paletas";
import { EtiquetaEspecial, EtiquetaNueva, IconoDegradado } from "../plataforma/pdf/herramientas";
import { PanelOrganizarPdf } from "../plataforma/pdf/PanelOrganizarPdf";
import { BotonFavorito, usarFavoritos } from "./favoritos";
import { Avatar } from "./Avatar";
import { enElDocumento, irAlDocumento, olvidarOrigen, volverDelDocumento } from "./irAlDocumento";
import { ConBarraSuperior, RanuraBarraSuperior } from "./barraSuperior";
import { BotonKusi, KusiEsquina } from "./Kusi";

/*
 * Diseño (inspirado en Notion): lienzo blanco, barra lateral gris clara con el espacio de trabajo, la navegación y los
 * documentos recientes, tipografía del sistema, iconos de línea y un solo color de acento. Dos marcas: Cachuelo en lo
 * general y en lo compartido, AutograFlow en sus herramientas (resources/shared/marca.json decide por la ruta).
 */

export { LogoMarca };

const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Cuenta vueltas cada «ms» (0 = nunca): sirve de key para repetir una animación CSS desde el principio. */
function usarRepeticion(ms: number) {
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    if (!ms || sinMovimiento()) return;
    const id = setInterval(() => { if (!document.hidden) setVuelta((n) => n + 1); }, ms);
    return () => clearInterval(id);
  }, [ms]);
  return vuelta;
}

/**
 * Logo de la cabecera: el de Cachuelo, con el símbolo de la ocasión, o el de AutograFlow en sus páginas. El de
 * AutograFlow, con «animar» (ms), se escribe como una firma —la A se traza, luego la rúbrica y el nombre de izquierda a
 * derecha— al cargar la página y de nuevo cada «animar» ms.
 */
export function Logo({ grande = false, a = "/", animar = 0 }: { grande?: boolean; a?: string; animar?: number }) {
  const { pathname } = useLocation();
  const cachuelo = marcaDeRuta(pathname) === "cachuelo";
  const vuelta = usarRepeticion(cachuelo ? 0 : animar);
  if (cachuelo) {
    return (
      <Link to={a} className={`logo logoCachuelo ${grande ? "authLogo" : ""}`} aria-label="Cachuelo">
        <LogoCachuelo simbolo={simboloDeRuta(pathname)} tam={grande ? 40 : 28} />
      </Link>
    );
  }
  return (
    <Link key={vuelta} to={a} className={`logo ${grande ? "authLogo" : ""} ${animar ? "logoEscribe" : ""}`} aria-label="AutograFlow">
      <LogoMarca tam={grande ? 40 : 26} />
      <span className="logoWord">AutograFlow</span>
    </Link>
  );
}

// ---------------------------------------------------------------- iconos de línea (como los de Notion)

const trazo = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const ICONOS: Record<string, ReactNode> = {
  inicio: <><path d="M3.5 9.5 10 4l6.5 5.5" {...trazo} /><path d="M5.5 8.5V16h9V8.5" {...trazo} /></>,
  doc: <><path d="M6 3h5.5L15 6.5V17H6z" {...trazo} /><path d="M11 3v4h4" {...trazo} /></>,
  plan: <><rect x="3.5" y="5" width="13" height="10" rx="2" {...trazo} /><path d="M3.5 8.5h13" {...trazo} /></>,
  graficos: <><path d="M4 16V9M8.5 16V5M13 16v-5M17 16H3" {...trazo} /></>,
  equipo: <><circle cx="7.5" cy="7.5" r="2.5" {...trazo} /><circle cx="13.5" cy="8.5" r="2" {...trazo} /><path d="M3 16c.6-2.8 2.4-4 4.5-4s3.9 1.2 4.5 4M12.5 12.3c2 .1 3.4 1.3 4 3.7" {...trazo} /></>,
  estrella: <><path d="M10 3 12 7.5l5 .6-3.7 3.4 1 4.9L10 14l-4.3 2.4 1-4.9L3 8.1l5-.6z" {...trazo} /></>,
  verificar: <><circle cx="9" cy="9" r="5" {...trazo} /><path d="m13 13 4 4M7 9l1.5 1.5L11.5 7.5" {...trazo} /></>,
  recibo: <><path d="M5 3h10v14l-2-1.3-1.7 1.3-1.6-1.3-1.7 1.3L6.3 15.7 5 17z" {...trazo} /><path d="M7.5 7h5M7.5 10h5" {...trazo} /></>,
  mas: <path d="M10 4v12M4 10h12" {...trazo} />,
  salir: <><path d="M8 4H4.5v12H8" {...trazo} /><path d="M12 6.5 15.5 10 12 13.5M15.5 10H8" {...trazo} /></>,
  luna: <path d="M15.5 12.2A6 6 0 0 1 7.8 4.5 6 6 0 1 0 15.5 12.2z" {...trazo} />,
  sol: <><circle cx="10" cy="10" r="3.2" {...trazo} /><path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3 6 14M14 6l1.3-1.3" {...trazo} /></>,
  menu: <path d="M3.5 6h13M3.5 10h13M3.5 14h13" {...trazo} />,
  plegar: <path d="M10.5 5.5 6 10l4.5 4.5M15 5.5 10.5 10l4.5 4.5" {...trazo} />,
  usuario: <><circle cx="10" cy="7" r="3" {...trazo} /><path d="M4 17c.8-3.2 3.2-5 6-5s5.2 1.8 6 5" {...trazo} /></>,
  explorar: <><circle cx="10" cy="10" r="6.5" {...trazo} /><path d="m12.8 7.2-1.6 4-4 1.6 1.6-4z" {...trazo} /></>,
  maletin: <><rect x="3" y="6.5" width="14" height="9.5" rx="1.8" {...trazo} /><path d="M7.5 6.5V5a1.2 1.2 0 0 1 1.2-1.2h2.6A1.2 1.2 0 0 1 12.5 5v1.5M3 10.5h14" {...trazo} /></>,
  pin: <><path d="M10 17s5-4.6 5-8.7A5 5 0 0 0 5 8.3C5 12.4 10 17 10 17z" {...trazo} /><circle cx="10" cy="8.3" r="1.8" {...trazo} /></>,
  chat: <><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5z" {...trazo} /><path d="M7 7.6h6M7 10h4" {...trazo} /></>,
  megafono: <><path d="M4 8.2v3.6h2.5L13 15V5L6.5 8.2z" {...trazo} /><path d="M15.5 8a3 3 0 0 1 0 4M6.5 11.8 7.6 16" {...trazo} /></>,
};
export const Icono = ({ n, tam = 18 }: { n: keyof typeof ICONOS; tam?: number }) => (
  <svg className="icono" viewBox="0 0 20 20" width={tam} height={tam} aria-hidden>{ICONOS[n]}</svg>
);

// ---------------------------------------------------------------- tema claro / oscuro

// El tema vive junto con la paleta de colores (apariencia.ts): cambiar uno recalcula la otra.
export function usarTema() {
  const { tema } = usarApariencia();
  return { tema, cambiar: () => cambiarApariencia({ tema: tema === "dark" ? "light" : "dark" }) };
}

export function BotonTema({ conTexto = false }: { conTexto?: boolean }) {
  const { tema, cambiar } = usarTema();
  const texto = tema === "dark" ? "Tema claro" : "Tema oscuro";
  return (
    <button type="button" className={conTexto ? "navItem" : "botonIcono"} onClick={cambiar} title={texto} aria-label={texto}>
      <Icono n={tema === "dark" ? "sol" : "luna"} />{conTexto && <span>{texto}</span>}
    </button>
  );
}

// ---------------------------------------------------------------- marco

const enAplicacion = () =>
  /WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Telegram|; wv\)/i.test(navigator.userAgent || "");
const esIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
/** Portada, tarifas y acceso: página de presentación con su propia barra (ver PortadaMarco). */
const RUTAS_PORTADA = /^\/(tarifas|ingresar|registro|olvide|restablecer|libro-de-reclamaciones|referidos|como-funciona|herramientas|cachuelos)?$/;
/** Trabajos y perfiles de Cachuelo: sin sesión, con la barra de la portada (se abren desde enlaces compartidos). */
const RUTAS_CACHUELO_PUBLICAS = /^\/(t|p)\/\d+$/;
/** Páginas de documentos: ahí tiene sentido la guía del proceso de firma. */
const RUTAS_DOCUMENTOS = /^\/app\/(documentos|d\/\d+)$/;
/** Páginas que abren los firmantes con su enlace: sin menú de cuenta. */
const RUTAS_FIRMANTE = /^\/(f|s|a)\/|^\/reembolso$/;
const CLAVE_LATERAL = "autograflow_lateral_plegada";

/** Marco de la aplicación y aviso cuando el enlace se abre dentro de WhatsApp u otra aplicación. */
export function Marco({ children }: { children: ReactNode }) {
  const [verAviso, setVerAviso] = useState(enAplicacion);
  const { usuario } = usarSesion();
  const { pathname } = useLocation();
  const portada = RUTAS_PORTADA.test(pathname) || (usuario === null && RUTAS_CACHUELO_PUBLICAS.test(pathname));
  const firmante = RUTAS_FIRMANTE.test(pathname);
  // Editor y «Organizar PDF»: usan todo el ancho que deja la barra lateral (abierta o plegada).
  const ancho = pathname.startsWith("/app/d/") || pathname.startsWith("/app/pdf") || pathname.startsWith("/app/flow-tools") || pathname.startsWith("/app/mensajes");
  const marca = marcaDeRuta(pathname);
  useEffect(() => {
    document.body.classList.toggle("conPortada", portada);
    window.scrollTo({ top: 0 });
  }, [portada, pathname]);
  // La marca de la página (colores de marca.css, ícono y título de la pestaña). app.blade.php ya la pone al cargar;
  // aquí se actualiza al navegar, antes de dibujar, para que la página nueva no se vea un instante con los colores de la otra.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-marca", marca);
    const icono = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (icono) icono.href = iconoPestana(marca);
  }, [marca]);
  useEffect(() => { document.title = tituloPestana(marca, tituloPagina(pathname)); }, [marca, pathname]);

  const aviso = verAviso && (
    <div className="afInAppBanner" role="status">
      <span>
        {esIos()
          ? "Estás en el navegador interno de una aplicación. Si algo no funciona bien, toca Compartir (⬆) y ábrelo en Safari o Chrome."
          : "Estás en el navegador interno de una aplicación. Si algo no funciona bien, toca ⋮ y elige «Abrir en Chrome» o «Abrir en el navegador»."}
      </span>
      <button type="button" aria-label="Cerrar" onClick={() => setVerAviso(false)}>×</button>
    </div>
  );

  // Kusi habla desde la esquina en cualquier página (p. ej. el modo pasivo del editor): va una vez, en cada variante.
  if (portada) return <>{aviso}<main className="mainPortada">{children}</main><Footer /><KusiEsquina /></>;
  // Con sesión: barra lateral como en Notion. Firmantes y visitantes: barra superior sencilla.
  if (usuario && !firmante) return <>{aviso}<ConLateral ancho={ancho}>{children}</ConLateral><Footer /><KusiEsquina /></>;
  return (
    <>
      <KusiEsquina />
      {aviso}
      <header className="afHeader">
        <Logo a={firmante ? "#" : "/"} animar={30_000} />
        <div className="headDer">
          {firmante ? <span className="headNota">Firma electrónica de documentos</span>
            : usuario === null && <Link className="boton botonChico" to="/ingresar">Iniciar sesión</Link>}
          <BotonTema />
        </div>
      </header>
      <main className={ancho ? "mainAncho" : ""}>{children}</main>
      <Footer />
    </>
  );
}

/** Nombre de la página para la barra superior (como la ruta de una página en Notion). */
function tituloRuta(pathname: string) {
  if (pathname === "/app") return "Inicio";
  if (pathname === "/app/documentos") return "Mis documentos";
  if (pathname === "/app/explorar") return "Explorar";
  if (pathname.startsWith("/app/publicar")) return pathname === "/app/publicar" ? "Publicar un trabajo" : "Editar publicación";
  if (pathname === "/app/mis-trabajos") return "Mis trabajos";
  if (pathname.startsWith("/app/mensajes")) return "Mensajes";
  if (pathname === "/app/resenas") return "Reseñas";
  if (pathname.startsWith("/t/")) return "Trabajo";
  if (pathname.startsWith("/p/")) return "Perfil público";
  if (pathname.startsWith("/app/pdf")) return "Organizar PDF";
  if (pathname.startsWith("/app/flow-tools")) return "Flow Tools";
  if (pathname.startsWith("/app/d/")) return "Documento";
  if (pathname === "/app/saldo") return "Mi saldo";
  if (pathname === "/app/perfil") return "Mi perfil";
  if (pathname === "/app/referidos") return "Invita y gana";
  if (pathname === "/app/estadisticas") return "Estadísticas y directorio";
  if (pathname === "/app/pago") return "Recarga";
  if (pathname === "/verificar") return "Verificar un PDF";
  if (pathname === "/admin") return "Administración";
  if (pathname === "/admin/cachuelo") return "Moderación de Cachuelo";
  return "";
}

/** Nombre de la página para la pestaña del navegador: el de la barra superior y, sin sesión, el de las páginas públicas. */
const TITULOS_PUBLICOS: Record<string, string> = {
  "/cachuelos": "Cachuelos cerca de ti", "/tarifas": "Tarifas", "/ingresar": "Iniciar sesión", "/registro": "Crear cuenta",
  "/olvide": "Recuperar contraseña", "/restablecer": "Nueva contraseña", "/referidos": "Invita y gana", "/herramientas": "Herramientas",
  "/como-funciona": "Cómo funciona", "/libro-de-reclamaciones": "Libro de Reclamaciones", "/reembolso": "Solicitud de reembolso",
  "/admin/reclamaciones": "Libro de Reclamaciones",
};
function tituloPagina(pathname: string) {
  const ruta = pathname.replace(/\/+$/, "") || "/";
  if (/^\/f\//.test(ruta)) return "Firmar un documento";
  if (/^\/(s|a)\//.test(ruta)) return "Solicitud de reembolso";
  return tituloRuta(ruta) || TITULOS_PUBLICOS[ruta] || "";
}

/**
 * En el editor, en pantallas donde la vista previa queda debajo del menú: lleva al documento y, una vez ahí, de vuelta. El
 * texto depende de dónde se está, así que sigue siendo correcto si se desplaza a mano o si otro botón llevó al documento.
 */
function BotonVerDocumento() {
  const [enDocumento, setEnDocumento] = useState(false);
  useEffect(() => {
    let pendiente = 0;
    const medir = () => { pendiente = 0; setEnDocumento(enElDocumento()); };
    const alMoverse = () => { pendiente ||= requestAnimationFrame(medir); };
    medir();
    addEventListener("scroll", alMoverse, { passive: true });
    addEventListener("resize", alMoverse);
    return () => { cancelAnimationFrame(pendiente); removeEventListener("scroll", alMoverse); removeEventListener("resize", alMoverse); olvidarOrigen(); };
  }, []);
  return <button type="button" className="botonChico botonVerDocumento" onClick={() => (enDocumento ? volverDelDocumento() : irAlDocumento())}>{enDocumento ? "Volver al menú" : "Ver documento"}</button>;
}

function ConLateral({ ancho, children }: { ancho: boolean; children: ReactNode }) {
  const { usuario } = usarSesion();
  const { noLeidos } = usarCachuelo();
  const { pathname } = useLocation();
  const [plegada, setPlegada] = useState(() => { try { return localStorage.getItem(CLAVE_LATERAL) === "1"; } catch { return false; } });
  const [abierta, setAbierta] = useState(false); // celular: la barra lateral se abre encima
  useEffect(() => setAbierta(false), [pathname]);
  useEffect(() => { try { localStorage.setItem(CLAVE_LATERAL, plegada ? "1" : "0"); } catch { /* sin almacenamiento */ } }, [plegada]);
  const titulo = tituloRuta(pathname);
  const cachuelo = marcaDeRuta(pathname) === "cachuelo";
  const enEditor = /^\/app\/d\/\d+$/.test(pathname);
  return (
    <div className={`afShell ${plegada ? "plegada" : ""} ${abierta ? "abierta" : ""}`}>
      <Lateral alPlegar={() => setPlegada(true)} />
      <div className="afVelo" onClick={() => setAbierta(false)} aria-hidden />
      <ConBarraSuperior>
      <div className="afContenido">
        <div className="afTopbar">
          <button type="button" className="botonIcono soloMovil cchMenuGlobo" aria-label={noLeidos ? `Abrir menú (${noLeidos} mensajes sin leer)` : "Abrir menú"} onClick={() => setAbierta(true)}>
            <Icono n="menu" />{noLeidos > 0 && <i aria-hidden />}
          </button>
          {plegada && <button type="button" className="botonIcono soloEscritorio" title="Mostrar barra lateral" aria-label="Mostrar barra lateral" onClick={() => setPlegada(false)}><Icono n="menu" /></button>}
          {/* La marca de la página: el símbolo de Cachuelo de la ocasión (cambia con un giro) o la A de AutograFlow. */}
          <span className="migasMarca" title={cachuelo ? "Cachuelo" : "AutograFlow"} aria-hidden>
            {cachuelo ? <SimboloCambiante simbolo={simboloDeRuta(pathname)} tam={20} /> : <LogoMarca tam={20} />}
          </span>
          <nav className="migas" aria-label="Ruta">
            <Link to="/app">{usuario?.invitado ? "Invitado" : usuario?.cuenta || "Mi espacio"}</Link>
            {titulo && <><span className="migasSep">/</span><span className="migasActual">{titulo}</span></>}
          </nav>
          {/* conDocumento: en el editor, en el celular, la barra se acomoda para que quepa «Ver documento» (tema.css). */}
          <div className={`afTopbarDer ${enEditor ? "conDocumento" : ""}`}>
            {/* Herramientas de la página (en el editor: «Vista previa» y el zoom); solo en la computadora. */}
            <RanuraBarraSuperior />
            {enEditor && <BotonVerDocumento />}
            {RUTAS_DOCUMENTOS.test(pathname) && <BotonGuia />}
            {usuario && !usuario.invitado && <ChipLugar />}
            {usuario && !usuario.invitado && <ChipSaldo saldo={usuario.saldo} moneda={usuario.moneda} />}
            {usuario && !usuario.invitado && <Campana />}
          </div>
        </div>
        <main className={ancho ? "mainAncho" : ""}>{children}</main>
      </div>
      </ConBarraSuperior>
    </div>
  );
}

/** Ubicación de Cachuelo en la barra superior: desde ahí se calculan las distancias. Sin ubicación, invita a elegirla. */
function ChipLugar() {
  const { perfil } = usarCachuelo();
  if (!perfil) return null;
  // El texto va aparte: en el editor, en el celular, queda solo el ícono (el nombre accesible sigue en aria-label).
  return perfil.lugarTexto
    ? <Link className="chipLugar" to="/app/perfil#cachuelo" title={`Tu ubicación: ${perfil.lugarTexto} (cambiar)`} aria-label={`Tu ubicación: ${perfil.lugarTexto} (cambiar)`}>
        <Icono n="pin" tam={14} /><span className="chipLugarTexto">{perfil.lugarTexto}</span></Link>
    : <Link className="chipLugar falta" to="/app" title="Elige tu ubicación para ver trabajos cerca" aria-label="Elegir ubicación">
        <Icono n="pin" tam={14} /><span className="chipLugarTexto">Elegir ubicación</span></Link>;
}

/** Saldo en la barra superior; se marca en ámbar cuando alcanza para 2 envíos o menos. */
function ChipSaldo({ saldo, moneda }: { saldo: number; moneda: string }) {
  const bajo = alcanzaPara(saldo, costoEnvio(1)) <= 2;
  return (
    <Link className={`chipPlan chipSaldo ${bajo ? "bajo" : ""}`} to="/app/saldo" title={bajo ? "Saldo bajo: recarga para seguir enviando" : "Mi saldo"}>
      {formatoPrecio(saldo, moneda)}
    </Link>
  );
}

/** Cada cuánto vuelve a escribirse el logo en la barra lateral (se recuerda entre páginas y recargas). */
const INTRO_CADA = 5 * 60_000;
const CLAVE_INTRO = "af.introLogo";
/** Duración de la escritura (ver .logoEscribe en tema.css) y de la salida gradual. */
const INTRO_ESCRITURA = 2600, INTRO_SALIDA = 350, INTRO_ENTRADA = 400;

/**
 * En la barra lateral, el logo aparece en lugar del avatar y el nombre —el de AutograFlow se escribe como una firma; el
 * de Cachuelo entra y descubre su nombre—; al terminar se desvanece rápido y vuelven el avatar y lo demás. Ocurre al
 * entrar al panel y, después, una vez cada 5 minutos.
 */
function usarIntroLogo() {
  const [fase, setFase] = useState<"no" | "escribiendo" | "saliendo" | "entrando">("no");
  useEffect(() => {
    if (sinMovimiento()) return;
    const leer = () => { try { return Number(localStorage.getItem(CLAVE_INTRO)) || 0; } catch { return 0; } };
    const toca = () => !document.hidden && Date.now() - leer() >= INTRO_CADA;
    const empezar = () => {
      try { localStorage.setItem(CLAVE_INTRO, String(Date.now())); } catch { /* sin almacenamiento: igual se anima */ }
      setFase("escribiendo");
    };
    if (toca()) empezar();
    const id = setInterval(() => { if (toca()) empezar(); }, 15_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const siguiente = { escribiendo: ["saliendo", INTRO_ESCRITURA], saliendo: ["entrando", INTRO_SALIDA], entrando: ["no", INTRO_ENTRADA] } as const;
    if (fase === "no") return;
    const [proxima, ms] = siguiente[fase];
    const id = setTimeout(() => setFase(proxima), ms);
    return () => clearTimeout(id);
  }, [fase]);
  return fase;
}

/** Barra lateral: espacio de trabajo, navegación, documentos recientes y, abajo, nuevo documento, tema y salir. */
function Lateral({ alPlegar }: { alPlegar: () => void }) {
  const { usuario, salir } = usarSesion();
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const [recientes, setRecientes] = useState<FilaDocumento[]>([]);
  const [plantillas, setPlantillas] = useState<FilaDocumento[]>([]);
  const [reembolsoOculto, setReembolsoOculto] = usarReembolsoOculto();
  const [menuCuenta, setMenuCuenta] = useState(false);
  const [verOrganizar, setVerOrganizar] = useState(false);
  const { accesos: favoritos } = usarFavoritos();
  const { noLeidos } = usarCachuelo();
  const caja = useRef<HTMLDivElement>(null);
  const intro = usarIntroLogo();
  // Los documentos recientes se actualizan al cambiar de página (p. ej. al crear o enviar uno).
  useEffect(() => {
    plataforma.documentos().then((d) => {
      setRecientes(d.filter((x) => !x.esPlantilla).slice(0, 8));
      setPlantillas(d.filter((x) => x.esPlantilla));
    }).catch(() => {});
  }, [pathname]);
  useEffect(() => setMenuCuenta(false), [pathname]);
  useEffect(() => {
    if (!menuCuenta) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setMenuCuenta(false); };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [menuCuenta]);
  if (!usuario) return null;
  const item = (icono: keyof typeof ICONOS, texto: string, a: string, activo = pathname === a, globo = 0) => (
    <Link to={a} className={`navItem ${activo ? "activo" : ""}`}>
      <Icono n={icono} /><span>{texto}</span>
      {globo > 0 && <b className="navGlobo" aria-label={`${globo} sin leer`}>{globo > 99 ? "99+" : globo}</b>}
    </Link>
  );
  const inicial = (usuario.invitado ? "I" : usuario.nombre.trim()[0] || "A").toUpperCase();
  return (
    <aside className="afLateral" aria-label="Navegación">
      <div className="espacio" ref={caja}>
        <button type="button" className="espacioBoton" aria-haspopup="true" aria-expanded={menuCuenta} onClick={() => setMenuCuenta(!menuCuenta)}>
          {intro === "escribiendo" || intro === "saliendo"
            ? marcaDeRuta(pathname) === "cachuelo"
              ? <span className={`espacioIntro ${intro === "saliendo" ? "saliendo" : ""}`} aria-hidden><LogoCachuelo tam={28} entrar /></span>
              : <span className={`espacioIntro logoEscribe ${intro === "saliendo" ? "saliendo" : ""}`} aria-hidden><LogoMarca tam={28} /><span className="logoWord">AutograFlow</span></span>
            : <>
              <span className={intro === "entrando" ? "espacioEntra" : ""}><Avatar codigo={usuario.avatar} inicial={inicial} tam={28} /></span>
              <span className={`espacioNombre ${intro === "entrando" ? "espacioEntra" : ""}`}>{usuario.invitado ? "Invitado (sin cuenta)" : `Espacio de ${usuario.nombre}`}</span>
              <span className="espacioFlecha" aria-hidden>⌄</span>
            </>}
        </button>
        <button type="button" className="botonIcono soloEscritorio" title="Ocultar barra lateral" aria-label="Ocultar barra lateral" onClick={alPlegar}><Icono n="plegar" /></button>
        {menuCuenta && (
          <div className="menuDropdown" role="menu">
            {usuario.invitado
              ? <div className="menuCabecera">
                <Avatar inicial={inicial} tam={42} />
                <div><strong>Invitado (sin cuenta)</strong><small>Crea tu cuenta para seguir</small></div>
              </div>
              : <Link to="/app/perfil" className="menuCabecera" role="menuitem" title="Ver mi perfil">
                <Avatar codigo={usuario.avatar} inicial={inicial} tam={42} />
                <div><strong>{usuario.nombre}</strong><small>{usuario.email}</small></div>
              </Link>}
            <div className="menuDivider" />
            {!usuario.invitado && <Link to="/app/perfil" role="menuitem"><Icono n="usuario" />Mi perfil</Link>}
            {!usuario.invitado && <Link to="/app/saldo" role="menuitem"><Icono n="plan" />Mi saldo · {formatoPrecio(usuario.saldo, usuario.moneda)}</Link>}
            {usuario.invitado && <Link to="/registro" role="menuitem"><Icono n="usuario" />Crear mi cuenta</Link>}
            {reembolsoOculto && <button type="button" role="menuitem" onClick={() => { setReembolsoOculto(false); setMenuCuenta(false); }}><Icono n="recibo" />Mostrar «Plantilla de reembolso»</button>}
            <div className="menuDivider" />
            <button type="button" role="menuitem" className="menuLogoutBtn" onClick={async () => { await salir(); navegar("/"); }}>
              <Icono n="salir" />{usuario.invitado ? "Salir" : "Cerrar sesión"}
            </button>
          </div>
        )}
      </div>

      <nav className="navGrupo" aria-label="Cachuelo">
        <div className="navTitulo tituloMarca" aria-hidden><SimboloCachuelo tam={14} />Cachuelo</div>
        {item("inicio", "Inicio", "/app")}
        {item("explorar", "Explorar", "/app/explorar")}
        {!usuario.invitado && item("megafono", "Publicar", "/app/publicar", pathname.startsWith("/app/publicar"))}
        {!usuario.invitado && item("chat", "Mensajes", "/app/mensajes", pathname.startsWith("/app/mensajes"), noLeidos)}
        {!usuario.invitado && item("maletin", "Mis trabajos", "/app/mis-trabajos")}
        {!usuario.invitado && item("estrella", "Reseñas", "/app/resenas")}
        {!usuario.invitado && item("usuario", "Mi perfil", "/app/perfil")}
      </nav>

      <nav className="navGrupo" aria-label="Herramientas de AutograFlow">
        <div className="navTitulo tituloMarca" aria-hidden><LogoMarca tam={14} />Herramientas de AutograFlow</div>
        {item("doc", "Documentos y firma", "/app/documentos")}
        <button type="button" className={`navItem navEspecial ${pathname.startsWith("/app/pdf") ? "activo" : ""}`} aria-haspopup="dialog" onClick={() => setVerOrganizar(true)}>
          {/* La hoja de la derecha va abierta arriba: ahí titilan las estrellas. */}
          <IconoDegradado tam={18}><rect x="2.5" y="3" width="6" height="7.5" rx="1.2" {...trazo} /><path d="M11 6.5v2.8a1.2 1.2 0 0 0 1.2 1.2h3.6a1.2 1.2 0 0 0 1.2-1.2" {...trazo} /><path d="M2.5 14h15M2.5 17h9" {...trazo} /></IconoDegradado>
          <span className="hrNombreEspecial">Organizar PDF</span><EtiquetaNueva />
        </button>
        {verOrganizar && <PanelOrganizarPdf alCerrar={() => setVerOrganizar(false)} />}
        <Link to="/app/flow-tools" className={`navItem navEspecial ${pathname.startsWith("/app/flow-tools") ? "activo" : ""}`}>
          {/* El cuadro de arriba a la derecha va abierto: ahí titilan las estrellas. */}
          <IconoDegradado tam={18}><rect x="3" y="3" width="6" height="6" rx="1.5" {...trazo} /><path d="M11 5.5v2a1.5 1.5 0 0 0 1.5 1.5H16" {...trazo} /><rect x="3" y="11" width="6" height="6" rx="1.5" {...trazo} /><path d="M14 10.5v7M10.5 14h7" {...trazo} /></IconoDegradado>
          <span className="hrNombreEspecial">Flow Tools</span><EtiquetaEspecial texto="Demos" />
        </Link>
        {item("verificar", "Verificar un PDF", "/verificar")}
        {!reembolsoOculto && item("recibo", "Plantilla de reembolso", "/reembolso")}
      </nav>

      {recientes.length > 0 && (
        <nav className="navGrupo">
          <div className="navTitulo">Recientes</div>
          {recientes.map((d) => (
            <Link key={d.id} to={`/app/d/${d.id}`} className={`navItem doc ${pathname === `/app/d/${d.id}` ? "activo" : ""}`} title={d.nombre}>
              <Icono n="doc" /><span>{d.nombre}</span><i className={`puntoEstado e-${d.estado}`} aria-hidden />
            </Link>
          ))}
        </nav>
      )}

      {plantillas.length > 0 && (
        <nav className="navGrupo">
          <div className="navTitulo">Plantillas</div>
          {plantillas.map((d) => (
            <Link key={d.id} to={`/app/d/${d.id}`} className={`navItem doc ${pathname === `/app/d/${d.id}` ? "activo" : ""}`} title={`${d.nombre} — abrir para editarla, usarla o eliminarla`}>
              <span className="navEmoji" aria-hidden>📋</span><span>{d.nombre}</span>
            </Link>
          ))}
        </nav>
      )}

      <nav className="navGrupo" aria-label="Favoritos">
        <div className="navTitulo">Favoritos</div>
        {favoritos.length
          ? favoritos.map((f) => (
            <div key={f.id} className="navFavorito">
              <Link to={f.ruta} className={`navItem ${pathname === f.ruta ? "activo" : ""}`} title={`${f.nombre} · ${f.grupo}`}>{f.icono}<span>{f.nombre}</span></Link>
              <BotonFavorito acceso={f.id} />
            </div>
          ))
          : <p className="navFavoritosVacio">Marca con ☆ una herramienta de Organizar PDF o de Flow Tools para tenerla aquí a un clic.</p>}
      </nav>

      <nav className="navGrupo" aria-label="Cuenta">
        <div className="navTitulo">Cuenta</div>
        {!usuario.invitado && item("plan", "Mi saldo", "/app/saldo")}
        {!usuario.invitado && item("equipo", "Invita y gana", "/app/referidos")}
        {item("graficos", "Estadísticas y directorio", "/app/estadisticas")}
        {item("estrella", "Tarifas", "/tarifas")}
        {item("verificar", "Cómo funciona", "/como-funciona?desde=panel")}
      </nav>

      <div className="lateralPie">
        {!usuario.invitado
          ? <Link to="/app/publicar" className="navItem nuevoDoc"><Icono n="mas" /><span>Publicar un trabajo</span></Link>
          : <Link to="/app/documentos" className="navItem nuevoDoc"><Icono n="mas" /><span>Nuevo documento</span></Link>}
        <BotonPaletas />
        <BotonTema conTexto />
        <BotonKusi />
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- plantilla incluida «Solicitud de reembolso»

const CLAVE_REEMBOLSO_OCULTO = "autograflow_ocultar_reembolso";
const reembolsoOculto = () => { try { return localStorage.getItem(CLAVE_REEMBOLSO_OCULTO) === "1"; } catch { return false; } };
/** Si el usuario quitó la plantilla incluida de su barra lateral (se guarda en este navegador). */
function usarReembolsoOculto() {
  const [oculto, setOculto] = useState(reembolsoOculto);
  useEffect(() => {
    const actualizar = () => setOculto(reembolsoOculto());
    window.addEventListener("af-reembolso", actualizar);
    return () => window.removeEventListener("af-reembolso", actualizar);
  }, []);
  const cambiar = (v: boolean) => {
    try { localStorage.setItem(CLAVE_REEMBOLSO_OCULTO, v ? "1" : "0"); } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new Event("af-reembolso"));
  };
  return [oculto, cambiar] as const;
}

/**
 * Barra de la plantilla incluida (solo con sesión): no se puede modificar directamente porque viene con AutograFlow,
 * así que «Editar» crea una copia en el editor (editable, guardable como plantilla propia y eliminable) y
 * «Quitar» la saca de la barra lateral.
 */
export function AdministrarPlantillaIncluida() {
  const { usuario } = usarSesion();
  const navegar = useNavigate();
  const [oculto, setOculto] = usarReembolsoOculto();
  const [creando, setCreando] = useState(false);
  const [avance, setAvance] = useState(0);
  const [error, setError] = useState("");
  if (!usuario) return null;
  async function editar() {
    setCreando(true);
    setAvance(0);
    setError("");
    try {
      const r = await plataforma.desdePlantillaReembolso(setAvance);
      navegar(`/app/d/${r.id}`, { state: { detectados: r.camposDetectados, preguntarQuien: true } });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo abrir la plantilla.");
      setCreando(false);
    }
  }
  return (
    <div className="card plantillaIncluida">
      {creando && <CargaLogoPantalla avance={avance} texto="Abriendo la plantilla en el editor…" />}
      <div className="plantillaIncluidaFila">
        <div>
          <strong>📋 Plantilla incluida: Solicitud de reembolso</strong>
          <p className="small">Viene con AutograFlow y no se puede modificar directamente. Para cambiarla, ábrela en el editor: se crea una copia tuya que puedes editar, guardar como plantilla y eliminar cuando quieras.</p>
        </div>
        <div className="row">
          <button type="button" className="primary" disabled={creando} onClick={editar}>{creando ? "Abriendo…" : "✏️ Editar (copia en el editor)"}</button>
          {oculto
            ? <button type="button" onClick={() => setOculto(false)}>Mostrar en la barra lateral</button>
            : <button type="button" className="danger" onClick={() => {
                if (!confirm("¿Quitar «Plantilla de reembolso» de tu barra lateral? Podrás volver a mostrarla desde el menú de tu espacio.")) return;
                setOculto(true);
                navegar("/app/documentos");
              }}>🗑️ Quitar de mi barra lateral</button>}
        </div>
      </div>
      {error && <div className="afAlerta">{error}</div>}
    </div>
  );
}

/** Aviso de privacidad, adaptado a que la solicitud sí se guarda en el servidor. */
export function AvisoPrivacidad() {
  const t = usarT();
  return (
    <div className="privNotice">
      🔒 <strong>{t("Tu firma y tus datos se guardan de forma privada.")}</strong> {t("Solo pueden verlos quien te envió el documento y quienes tengan su enlace.")}
      <details>
        <summary>{t("Ver Política de Privacidad")}</summary>
        <div className="privBody">
          <p>{t("Este documento se llena y se firma en tu navegador. Al enviarlo, los datos, tu firma y el documento se guardan de forma privada para que quien te lo envió reciba el PDF firmado.")}</p>
          <p>{t("Cada firmante tiene un enlace secreto. No compartas tu enlace con personas que no deban ver tu información.")}</p>
        </div>
      </details>
    </div>
  );
}
