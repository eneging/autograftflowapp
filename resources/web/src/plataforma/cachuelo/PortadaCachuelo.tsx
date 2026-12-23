import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { CACHUELO, rubro as datosRubro, type IdRubro, type Servicio, type Trabajo } from "../../../../shared/cachuelo";
import type { Ubicacion } from "../../../../shared/geo";
import { formatoPrecio, TARIFAS } from "../../../../shared/tarifas";
import { LogoMarca } from "../../componentes/CargaLogo";
import { cachuelo } from "../api";
import { PortadaMarco } from "../Portada";
import { usarTarifas } from "../Saldo";
import { usarSesion } from "../sesion";
import { TarjetaServicio, TarjetaTrabajo } from "./comun";
import { SelectorLugar } from "./lugar";
import "../perfil.css";
import "./cachuelo.css";

type Lado = "trabajo" | "alguien" | "servicio";

/** Los rubros con servicios sugeridos (notarías, talleres, limpieza…), para la franja de servicios. */
const RUBROS_SERVICIOS = Object.keys(CACHUELO.serviciosSugeridos).map((id) => datosRubro(id)).filter((r) => r !== null);

/** «/»: portada de Cachuelo. Con sesión, lleva al inicio de la cuenta. */
export function PortadaCachuelo() {
  const { usuario } = usarSesion();
  if (usuario) return <Navigate to="/app" replace />;
  return <PortadaMarco libre inicio><Contenido /></PortadaMarco>;
}

function Contenido() {
  const navegar = useNavigate();
  const { moneda } = usarTarifas();
  const [lado, setLado] = useState<Lado>("trabajo");
  const [lugar, setLugar] = useState<Ubicacion | null>(null);
  const [rubro, setRubro] = useState<IdRubro | "">("");
  const [recientes, setRecientes] = useState<Trabajo[] | null>(null);
  const [servicios, setServicios] = useState<Servicio[] | null>(null);
  useEffect(() => {
    cachuelo.feed({ orden: "recientes" }).then((r) => setRecientes(r.trabajos.slice(0, 6))).catch(() => setRecientes([]));
    cachuelo.servicios({ orden: "recientes" }).then((r) => setServicios(r.servicios.slice(0, 4))).catch(() => setServicios([]));
  }, []);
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
        <div className="cchConfianza">
          <span>✓ Registrarse y publicar es gratis</span>
          <span>✓ Te regalamos {bono} de saldo</span>
          <span>✓ Nadie ve tu ubicación exacta</span>
        </div>
      </section>

      <section className="cchSeccion" aria-labelledby="cchRecientes">
        <h2 id="cchRecientes">Publicados hace poco</h2>
        {!recientes ? <p id="loading">Cargando…</p>
          : !recientes.length ? <p className="cchSub">Sé de los primeros: publica lo que necesitas y aparecerá aquí.</p>
          : <div className="cchLista dos">{recientes.map((t) => <TarjetaTrabajo key={t.id} t={t} compacta razones={false} />)}</div>}
        <div className="cchMas"><Link className="boton" to="/cachuelos">Ver todos los cachuelos →</Link></div>
      </section>

      <section className="cchSeccion" aria-labelledby="cchServicios">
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

      <section className="cchSeccion" aria-labelledby="cchComo">
        <h2 id="cchComo">Así de simple</h2>
        <div className="cchLados">
          <div>
            <h3>🛠️ Si trabajas</h3>
            <ul>
              <li>Elige tu oficio y tu distrito: verás primero los trabajos más cerca.</li>
              <li>Guarda los que te interesan y compártelos por WhatsApp.</li>
              <li>Arma tu perfil con fotos de trabajos que hiciste.</li>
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

      <section className="cchSeccion" aria-labelledby="cchHerr">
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

      <section className="cchSeccion" aria-labelledby="cchPrecio">
        <h2 id="cchPrecio">Sin planes ni mensualidades</h2>
        <p className="cchSub">Tu cuenta funciona con saldo: lo recargas cuando quieres y se gasta poco a poco. El saldo recargado no vence.</p>
        <div className="cchPrecios">
          <div>
            <span className="cchTenue small">Registrarte</span>
            <span className="cchCifra">Gratis</span>
            <p>Y te regalamos {bono} de saldo para probar las herramientas.</p>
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

      <section className="cchSeccion" aria-labelledby="cchPreguntas">
        <h2 id="cchPreguntas">Preguntas frecuentes</h2>
        <div className="cchFaq">
          <details><summary>¿Cuánto cuesta publicar un trabajo?</summary><p>Nada. Publicar, recibir mensajes y elegir a quién contratar es gratis para quien necesita el servicio.</p></details>
          <details><summary>¿Cuándo se cobra la comisión?</summary><p>Solo cuando un profesional cierra un acuerdo de trabajo en Cachuelo: se descuenta el {c.porcentaje} % del precio acordado de su saldo (mínimo {formatoPrecio(c.minimo, moneda)}, máximo {formatoPrecio(c.maximo, moneda)}). Buscar, guardar y conversar no cuesta nada.</p></details>
          <details><summary>¿Los demás ven dónde vivo?</summary><p>No. Las distancias se calculan entre los centros de los distritos, nunca con tu ubicación exacta. Tu teléfono no se muestra, y tu dirección solo la ve quien tú decidas.</p></details>
          <details><summary>¿Cómo funciona el saldo?</summary><p>Lo recargas con Mercado Pago desde {formatoPrecio(TARIFAS.recargas.minimo, moneda)}. Se descuenta solo lo que usa el servidor: por ejemplo, {formatoPrecio(TARIFAS.cobros.envio.monto, moneda)} por enviar un documento a firmar. Organizar PDF, escanear y leer el texto de una foto son gratis.</p></details>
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
