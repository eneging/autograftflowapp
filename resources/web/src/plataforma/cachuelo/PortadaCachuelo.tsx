import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { CACHUELO, rubro as datosRubro, type IdRubro, type RespuestaFeed, type Servicio } from "../../../../shared/cachuelo";
import type { Ubicacion } from "../../../../shared/geo";
import { formatoPrecio, TARIFAS } from "../../../../shared/tarifas";
import { LogoMarca } from "../../componentes/CargaLogo";
import { HistoriaScroll, irASeccion, usarSaltoInicial, type PasoHistoria } from "../../componentes/desplazamiento";
import { KusiCompania, KusiGlobo, usarKusi, type GestoKusi } from "../../componentes/Kusi";
import { cachuelo } from "../api";
import { PortadaMarco, type SeccionPortada } from "../Portada";
import { usarTarifas } from "../Saldo";
import { usarSesion } from "../sesion";
import { cuantosCachuelos } from "./anuncios";
import { TarjetaServicio, TarjetaTrabajo } from "./comun";
import { SelectorLugar } from "./lugar";
import "../perfil.css";
import "./cachuelo.css";

type Lado = "trabajo" | "alguien" | "servicio";

/** Los rubros con servicios sugeridos (notarías, talleres, limpieza…), para la franja de servicios. */
const RUBROS_SERVICIOS = Object.keys(CACHUELO.serviciosSugeridos).map((id) => datosRubro(id)).filter((r) => r !== null);

/**
 * La portada es una sola página que se recorre con el scroll: el menú de arriba lleva a cada sección (en el orden en que
 * aparecen) y marca la que se está leyendo. En el celular, donde el menú no cabe, un índice bajo el buscador.
 */
const SECCIONES: readonly SeccionPortada[] = [
  { id: "cachuelos", texto: "Cachuelos" },
  { id: "servicios", texto: "Servicios", opcional: true },
  { id: "como-funciona", texto: "Cómo funciona", opcional: true },
  { id: "herramientas", texto: "Herramientas", icono: <LogoMarca tam={16} /> },
  { id: "tarifas", texto: "Tarifas" },
];
const INDICE_MOVIL: readonly SeccionPortada[] = [...SECCIONES, { id: "preguntas", texto: "Preguntas" }];

/** «Así de simple», del pedido al trabajo terminado. Las escenas son un ejemplo ilustrativo (nombres y precios inventados). */
const PASOS: readonly { titulo: string; texto: string; gesto: GestoKusi; kusi: string; escena: ReactNode }[] = [
  {
    titulo: "Publica lo que necesitas",
    texto: "Cuéntalo en dos minutos: qué, dónde y cuánto pagas. Publicar es gratis, y antes de hacerlo ves cuántos profesionales lo verían.",
    gesto: "hola", kusi: "¡Hola! Soy Kusi. ¿Necesitas a alguien? Publícalo gratis en un toque.",
    escena: (
      <div className="escenaTarjeta">
        <span className="escenaRubro">🔧 Gasfitería</span>
        <strong>Reparar una fuga en el baño</strong>
        <span className="escenaMeta"><span>📍 Surco · Para hoy</span><b>S/ 80</b></span>
        <span className="escenaAviso">👀 Lo verían unos 20 profesionales cerca</span>
      </div>
    ),
  },
  {
    titulo: "Te escriben los que están cerca",
    texto: "Los profesionales de tu zona ven tu pedido primero y te escriben. Antes de elegir, revisa su calificación, las fotos de sus trabajos y a qué distancia están.",
    gesto: "explica", kusi: "Mira sus reseñas y sus fotos antes de elegir. ¡Sin apuro!",
    escena: (
      <div className="escenaPersonas">
        {[["RH", "Rosa H.", "★ 4.9 · a 1 km", "Te escribió"], ["JQ", "Juan Q.", "★ 4.8 · a 3 km", "Te escribió"], ["MC", "Marco C.", "★ 5.0 · a 4 km", ""]].map(([iniciales, nombre, datos, estado]) => (
          <div className="escenaPersona" key={nombre}>
            <span className="escenaAvatar">{iniciales}</span>
            <span><strong>{nombre}</strong><small>{datos}</small></span>
            {estado && <span className="escenaNuevo">{estado}</span>}
          </div>
        ))}
      </div>
    ),
  },
  {
    titulo: "Acuerdan el precio en el chat",
    texto: "Conversan, se mandan fotos y cualquiera de los dos propone un precio. Cuando el otro lo acepta, se cierra el acuerdo y recién ven sus teléfonos.",
    gesto: "piensa", kusi: "Conversen con calma: el teléfono se comparte recién al cerrar el acuerdo.",
    escena: (
      <div className="escenaChat">
        <span className="escenaBurbuja otro">Hola, puedo ir hoy a las 4 p. m. ¿Me mandas una foto de la fuga?</span>
        <span className="escenaBurbuja mio">¡Claro! Aquí está 📷</span>
        <span className="escenaPropuesta"><span>💰 Propuesta: <b>S/ 80</b></span><em>✓ Aceptada</em></span>
      </div>
    ),
  },
  {
    titulo: "Trabajo hecho, se califican",
    texto: "El profesional lo marca como terminado, tú lo confirmas y los dos se dejan una reseña. Así cada perfil gana confianza.",
    gesto: "celebra", kusi: "¡Chévere! Trabajo hecho. A calificar y al siguiente cachuelo.",
    escena: (
      <div className="escenaResena">
        <span className="escenaListo">✓ Trabajo completado</span>
        <span className="escenaEstrellas">★★★★★</span>
        <q>Llegó puntual y dejó todo limpio.</q>
        <small>Ana P. calificó a Rosa H.</small>
      </div>
    ),
  },
];

/** Los cuatro pasos contados con el scroll; Kusi los acompaña si no está oculta. */
function HistoriaCachuelo() {
  const conKusi = usarKusi();
  const pasos: PasoHistoria[] = PASOS.map((p) => ({
    titulo: p.titulo,
    texto: p.texto,
    escena: <>{p.escena}{conKusi && <KusiGlobo gesto={p.gesto} tam={64} className="escenaKusi">{p.kusi}</KusiGlobo>}</>,
  }));
  return <HistoriaScroll pasos={pasos} etiqueta={(i) => `PASO ${i + 1} DE ${pasos.length}`} leyenda="Ejemplo ilustrativo" />;
}

/** «/»: portada de Cachuelo. Con sesión, lleva al inicio de la cuenta. */
export function PortadaCachuelo() {
  const { usuario } = usarSesion();
  if (usuario) return <Navigate to="/app" replace />;
  return <PortadaMarco libre inicio secciones={SECCIONES}><Contenido /></PortadaMarco>;
}

function Contenido() {
  const navegar = useNavigate();
  const { moneda } = usarTarifas();
  const [lado, setLado] = useState<Lado>("trabajo");
  const [lugar, setLugar] = useState<Ubicacion | null>(null);
  const [rubro, setRubro] = useState<IdRubro | "">("");
  const [feed, setFeed] = useState<Pick<RespuestaFeed, "trabajos" | "total"> | null>(null);
  const [servicios, setServicios] = useState<Servicio[] | null>(null);
  useEffect(() => {
    cachuelo.feed().then(setFeed).catch(() => setFeed({ trabajos: [], total: 0 }));
    cachuelo.servicios().then((r) => setServicios(r.servicios.slice(0, 4))).catch(() => setServicios([]));
  }, []);
  // «/#tarifas» y compañía: lo publicado y los servicios cargan después y empujan las secciones de abajo.
  usarSaltoInicial(feed !== null && servicios !== null);
  // Sin cuenta, el servidor manda solo los más recientes y cuántos hay en total.
  const recientes = feed?.trabajos.slice(0, CACHUELO.limites.muestraSinCuenta);
  const faltanVer = !!feed && !!recientes && feed.total > recientes.length;
  const c = TARIFAS.comision;
  const bono = formatoPrecio(TARIFAS.bienvenida.monto, moneda);

  function buscar(e: FormEvent) {
    e.preventDefault();
    if (lado === "alguien") { navegar("/registro?volver=/app/publicar"); return; }
    const q = new URLSearchParams();
    if (lado === "servicio") q.set("ver", "servicios");
    if (lugar) q.set("lugar", lugar.placeId);
    if (rubro) q.set("rubro", rubro);
    navegar(`/cachuelos${q.toString() ? `?${q}` : ""}`);
  }

  return (
    <div className="cchPortada">
      <section className="cchHero">
        <span className="cchPastilla lima">✦ Trabajos cerca de ti, sin intermediarios</span>
        <h1>{lado === "trabajo" ? <>Encuentra <mark>cachuelos</mark> cerca de ti</>
          : lado === "servicio" ? <>Encuentra <mark>servicios</mark> cerca de ti</>
          : <>Encuentra <mark>quién lo haga</mark>, cerca de ti</>}</h1>
        <p>{lado === "trabajo"
          ? "Gasfitería, clases, limpieza, diseño, mudanzas… Mira lo que se necesita en tu distrito y en los de al lado."
          : lado === "servicio"
          ? "Notarías, talleres, limpieza, belleza, mudanzas… Negocios verificados y profesionales que atienden en su local, a domicilio o a distancia."
          : "Publica gratis lo que necesitas y te escriben profesionales de tu zona. Tú eliges con quién trabajar."}</p>
        <div className="cchHeroBusqueda">
        <form className="cchHeroCaja" onSubmit={buscar}>
          <div className="cchHeroPestanas" role="tablist" aria-label="¿Qué buscas?">
            <button type="button" role="tab" aria-selected={lado === "trabajo"} className={lado === "trabajo" ? "activo" : ""} onClick={() => setLado("trabajo")}>🛠️ Busco trabajo</button>
            <button type="button" role="tab" aria-selected={lado === "alguien"} className={lado === "alguien" ? "activo" : ""} onClick={() => setLado("alguien")}>🙋 Necesito a alguien</button>
            <button type="button" role="tab" aria-selected={lado === "servicio"} className={lado === "servicio" ? "activo" : ""} onClick={() => setLado("servicio")}>🏪 Busco un servicio</button>
          </div>
          <div className="cchHeroBuscar">
            <SelectorLugar valor={lugar} alCambiar={setLugar} etiqueta="¿Dónde?" permitirManual={false} placeholder="Tu distrito o ciudad" />
            <label className="pfCampo">{lado === "trabajo" ? "¿De qué?" : lado === "servicio" ? "¿Qué servicio?" : "¿Qué necesitas?"}
              <select value={rubro} onChange={(e) => setRubro(e.target.value as IdRubro | "")}>
                <option value="">{lado === "alguien" ? "Elige un rubro" : "Todos los rubros"}</option>
                {CACHUELO.rubros.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.nombre}</option>)}
              </select>
            </label>
            <button type="submit" className="primary">{lado === "trabajo" ? "Ver cachuelos" : lado === "servicio" ? "Ver servicios" : "Publicar gratis"}</button>
          </div>
        </form>
        {/* De pie sobre el buscador (en el celular, junto a la pastilla de arriba). */}
        <KusiCompania className="cchHeroKusi" />
        </div>
        <div className="cchConfianza">
          <span>✓ Registrarse y publicar es gratis</span>
          <span>✓ Te regalamos {bono} de saldo</span>
          <span>✓ Nadie ve tu ubicación exacta</span>
        </div>
        {/* Lo que sigue queda debajo del borde de la pantalla: la invitación a bajar (computadora) o el índice (celular). */}
        <a className="cchBajar soloEscritorio" href="#cachuelos" onClick={(e) => irASeccion("cachuelos", e)}>Mira lo último que se publicó <span aria-hidden="true">↓</span></a>
        <nav className="cchIndice soloMovil" aria-label="Secciones de esta página">
          {INDICE_MOVIL.map((s) => <a key={s.id} href={`#${s.id}`} onClick={(e) => irASeccion(s.id, e)}>{s.texto}</a>)}
        </nav>
      </section>

      <section id="cachuelos" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchRecientes">
        <h2 id="cchRecientes">Publicados hace poco</h2>
        {!recientes ? <p id="loading">Cargando…</p>
          : !recientes.length ? <p className="cchSub">Sé de los primeros: publica lo que necesitas y aparecerá aquí.</p>
          : <div className="cchLista dos">{recientes.map((t) => <TarjetaTrabajo key={t.id} t={t} compacta razones={false} />)}</div>}
        {faltanVer && <p className="cchSub">Estos son los {recientes.length} más recientes de {cuantosCachuelos(feed.total)}. Con tu cuenta los ves todos: empiezas con {bono} de saldo y mirarlos no lo gasta.</p>}
        <div className="cchMas">
          {faltanVer && <Link className="boton primary" to="/registro?volver=/app/explorar">Crear mi cuenta gratis</Link>}
          <Link className="boton" to="/cachuelos">Buscar por zona y rubro →</Link>
        </div>
      </section>

      <section id="servicios" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchServicios">
        <h2 id="cchServicios">Servicios especializados, cerca o a distancia</h2>
        <p className="cchSub">Notarías, talleres, empresas de limpieza y más ofrecen sus servicios con precio. Si viajas o te mudaste, encuentra rápido lo que necesitas en tu nueva ciudad.</p>
        <div className="cchChips cchRubrosServicios">
          {RUBROS_SERVICIOS.map((r) => <Link key={r.id} className="boton botonChico" to={`/cachuelos?ver=servicios&rubro=${r.id}`}>{r.emoji} {r.nombre}</Link>)}
        </div>
        {servicios && servicios.length > 0 && <div className="cchLista dos">{servicios.map((x) => <TarjetaServicio key={x.id} s={x} />)}</div>}
        <div className="cchMas">
          <Link className="boton" to="/cachuelos?ver=servicios">Ver todos los servicios →</Link>
          <Link className="boton" to="/registro?volver=/app/mis-servicios">Ofrecer mis servicios</Link>
        </div>
      </section>

      <section id="como-funciona" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchComo">
        <h2 id="cchComo">Así de simple</h2>
        <p className="cchSub">Del pedido al trabajo terminado, en cuatro pasos.</p>
        <HistoriaCachuelo />
        <div className="cchLados">
          <div>
            <h3>🛠️ Si trabajas</h3>
            <ul>
              <li>Elige tu oficio y tu distrito: verás primero los trabajos más cerca.</li>
              <li>Con saldo en tu cuenta los ves todos y les escribes a los clientes. Empiezas con {bono} de regalo.</li>
              <li>Arma tu perfil con fotos de tus trabajos y un catálogo de lo que ofreces.</li>
              <li>Solo pagas una pequeña comisión cuando cierras un trabajo.</li>
            </ul>
            <Link className="boton primary" to="/registro?volver=/app">Empezar a buscar cachuelos</Link>
          </div>
          <div>
            <h3>🙋 Si necesitas a alguien</h3>
            <ul>
              <li>Publica en 2 minutos qué necesitas, dónde y cuánto pagas.</li>
              <li>Elige hasta dónde buscar: tu distrito, tu ciudad o todo el país.</li>
              <li>Antes de publicar ves cuántos profesionales lo verían.</li>
              <li>Publicar y contactar no cuesta nada.</li>
            </ul>
            <Link className="boton" to="/registro?volver=/app/publicar">Publicar lo que necesito</Link>
          </div>
        </div>
      </section>

      <section id="herramientas" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchHerr">
        {/* Las herramientas son de AutograFlow, la otra marca: van con su logo. */}
        <span className="cchMarcaAf"><LogoMarca tam={22} />AutograFlow</span>
        <h2 id="cchHerr">Y además, herramientas para tu trabajo</h2>
        <p className="cchSub">Incluidas en tu cuenta de Cachuelo: firma contratos y presupuestos, organiza tus PDF y más.</p>
        <div className="cchComo">
          {[
            ["✍️", "Documentos y firma", "Envía un contrato o presupuesto por WhatsApp y recibe el PDF firmado con certificado."],
            ["📑", "Organizar PDF", "Une, divide, ordena y escanea documentos desde el celular. Gratis."],
            ["🧩", "Flow Tools", "Pizarra, lector de texto de fotos (EX-Trae) y otras utilidades."],
          ].map(([icono, titulo, texto]) => (
            <div key={titulo}>
              <span className="cchIncluido">Incluido en tu cuenta</span>
              <strong><span aria-hidden>{icono}</span> {titulo}</strong>
              <p>{texto}</p>
            </div>
          ))}
        </div>
        <div className="cchMas"><Link className="boton" to="/herramientas">Conocer las herramientas →</Link></div>
      </section>

      <section id="tarifas" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchPrecio">
        <h2 id="cchPrecio">Sin planes ni mensualidades</h2>
        <p className="cchSub">Tu cuenta funciona con saldo: lo recargas cuando quieres y lo que recargas no vence. Si buscas cachuelos, los ves con saldo en tu cuenta, y mirarlos no lo gasta.</p>
        <div className="cchPrecios">
          <div>
            <span className="cchTenue small">Registrarte</span>
            <span className="cchCifra">Gratis</span>
            <p>Y te regalamos {bono} de saldo: con eso ya ves los cachuelos y pruebas las herramientas.</p>
          </div>
          <div>
            <span className="cchTenue small">Publicar y contactar</span>
            <span className="cchCifra">Gratis</span>
            <p>Para quien busca a alguien, siempre. Sin límites escondidos.</p>
          </div>
          <div className="destacado">
            <span className="cchTenue small">Al cerrar un trabajo (solo profesionales)</span>
            <span className="cchCifra">{c.porcentaje} %</span>
            <p>Del precio acordado, descontado de tu saldo. Mínimo {formatoPrecio(c.minimo, moneda)} y máximo {formatoPrecio(c.maximo, moneda)} por trabajo.</p>
          </div>
        </div>
        <div className="cchMas"><Link className="enlace" to="/tarifas">Ver todas las tarifas</Link></div>
      </section>

      <section id="preguntas" data-seccion tabIndex={-1} className="cchSeccion" aria-labelledby="cchPreguntas">
        <h2 id="cchPreguntas">Preguntas frecuentes</h2>
        <div className="cchFaq">
          <details><summary>¿Cuánto cuesta publicar un trabajo?</summary><p>Nada. Publicar, recibir mensajes y elegir a quién contratar es gratis para quien necesita el servicio.</p></details>
          <details><summary>¿Cuándo se cobra la comisión?</summary><p>Solo cuando un profesional cierra un acuerdo de trabajo en Cachuelo: se descuenta el {c.porcentaje} % del precio acordado de su saldo (mínimo {formatoPrecio(c.minimo, moneda)}, máximo {formatoPrecio(c.maximo, moneda)}). Ver los anuncios, guardarlos y conversar no gasta tu saldo.</p></details>
          <details><summary>¿Quién puede ver los cachuelos?</summary><p>Sin cuenta ves los {CACHUELO.limites.muestraSinCuenta} más recientes. Con tu cuenta y saldo, recargado o de regalo, los ves todos, te llegan avisos y les escribes a los clientes. Si te quedas sin saldo, tus conversaciones, tus servicios y tu perfil siguen funcionando.</p></details>
          <details><summary>¿Por qué algunos profesionales salen antes que otros?</summary><p>En «Recomendados» van primero los de tu zona y, dentro de cada zona, quienes tienen más saldo en su cuenta. Nadie ve el saldo de los demás. También puedes ordenar por cercanía o por calificación.</p></details>
          <details><summary>¿Los demás ven dónde vivo?</summary><p>No. Las distancias se calculan entre los centros de los distritos, nunca con tu ubicación exacta. Tu teléfono no se muestra, y tu dirección solo la ve quien tú decidas.</p></details>
          <details><summary>¿Cómo funciona el saldo?</summary><p>Lo recargas cuando quieres, desde {formatoPrecio(TARIFAS.recargas.minimo, moneda)}, y no vence. Al crear tu cuenta te regalamos {bono}, que duran {TARIFAS.bienvenida.dias} días. Se descuenta la comisión de cada acuerdo y lo que usa el servidor: por ejemplo, {formatoPrecio(TARIFAS.cobros.envio.monto, moneda)} por enviar un documento a firmar. Organizar PDF, escanear y leer el texto de una foto son gratis.</p></details>
          <details><summary>¿Puedo legalizar un documento sin ir a la notaría?</summary><p>{CACHUELO.avisosRubro.tramites} En «Servicios» ves qué ofrece cada notaría a distancia y puedes enviarle tu documento de AutograFlow al solicitarlo.</p></details>
          <details><summary>¿Cómo ofrezco los servicios de mi negocio?</summary><p>Crea tu cuenta, elige «Como negocio» en tu perfil con el nombre y el RUC, y pide la verificación. Cuando la aprobamos, tus servicios aparecen en las búsquedas. Publicar es gratis: pagas la comisión solo cuando cierras un acuerdo con un cliente.</p></details>
          <details><summary>¿Cómo se paga el trabajo?</summary><p>El pago lo acuerdan directamente el cliente y el profesional (efectivo, transferencia, Yape…). Cachuelo no retiene tu dinero.</p></details>
        </div>
      </section>

      <section className="cchSeccion">
        <div className="cchFinal">
          <h2>¿Listo para empezar?</h2>
          <p>Crea tu cuenta en un minuto y recibe {bono} de saldo de regalo.</p>
          <Link className="boton oscuro" to="/registro?volver=/app">Crear mi cuenta gratis</Link>
        </div>
      </section>
    </div>
  );
}
