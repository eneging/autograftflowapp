import { useState } from "react";
import { Link } from "react-router-dom";
import { costoEnvio, formatoPrecio, TARIFAS } from "../../../shared/tarifas";
import { Icono } from "../componentes/Marco";
import { KusiGlobo, usarKusi, type GestoKusi } from "../componentes/Kusi";
import { CelularFirma } from "./CelularFirma";
import { usarTarifas } from "./Saldo";
import "./bienvenida.css";

const PASOS = [
  { titulo: "Prepara tu PDF", texto: "Sube tu documento, añade a los firmantes y coloca los campos donde los necesitas.", icono: "doc" },
  { titulo: "Comparte el enlace", texto: "Envía el enlace personal por WhatsApp. Cada persona abre el documento y firma desde su celular.", icono: "equipo" },
  { titulo: "Recibe las firmas", texto: "Consulta quién ha firmado y descarga el PDF completo con su certificado de firmas.", icono: "verificar" },
] as const;

/** Lo que cuenta Kusi en cada paso del recorrido. */
const KUSI: readonly { gesto: GestoKusi; dice: string }[] = [
  { gesto: "hola", dice: "¡Hola! Soy Kusi. Todo empieza con tu PDF: lo subes y lo preparas en un ratito." },
  { gesto: "explica", dice: "Mandas a cada uno su enlace por WhatsApp y firma desde su celular, sin instalar nada." },
  { gesto: "celebra", dice: "¡Listo! Ves quién ya firmó y descargas el PDF con su certificado." },
];

export function Bienvenida() {
  const [paso, setPaso] = useState(0);
  const conKusi = usarKusi();
  const { moneda } = usarTarifas();
  const bono = formatoPrecio(TARIFAS.bienvenida.monto, moneda);
  const envio = formatoPrecio(costoEnvio(1), moneda);
  return (
    <div className="bienvenida">
      <section className="entradaHero" aria-labelledby="tituloEntrada">
        <div className="entradaTexto">
          <span className="entradaEyebrow"><span /> DEL PDF A LA FIRMA, SIN VUELTAS</span>
          <h1 id="tituloEntrada">Tu documento.<br />Su firma.<br /><em>Todo más fácil.</em></h1>
          <p>Envía tu PDF por WhatsApp y recibe las firmas desde el celular. Sin imprimir, escanear ni coordinar reuniones.</p>
          <div className="entradaAcciones">
            <Link className="boton primary" to="/registro?volver=/app/documentos">Empezar gratis <span aria-hidden>↗</span></Link>
            <Link className="boton" to="/como-funciona">Ver cómo funciona <span aria-hidden>→</span></Link>
          </div>
          <p className="entradaMicro">{bono} de regalo al crear tu cuenta · Sin planes ni tarjeta</p>
        </div>
        <div className="entradaVisual">
          <div className="visualCabecera"><span className="visualPunto" /> ASÍ FIRMAN TUS CLIENTES, DESDE SU CELULAR <span>PDF</span></div>
          <CelularFirma />
          <p className="visualLeyenda">Sin instalar nada ni crear cuenta · Ejemplo ilustrativo</p>
        </div>
      </section>

      <div className="entradaBeneficios">
        <span><Icono n="doc" /> Trabaja con tus propios PDF</span>
        <span><Icono n="usuario" /> Tus firmantes no necesitan cuenta</span>
        <span><Icono n="verificar" /> Sigue el estado de cada firma</span>
      </div>

      <section id="como-funciona" className="entradaSeccion" aria-labelledby="tituloPasos">
        <span className="entradaEyebrow">UN RECORRIDO SIMPLE</span>
        <h2 id="tituloPasos">Menos trámites. Más cosas hechas.</h2>
        <p>De tu archivo al documento firmado, en tres pasos.</p>
        <div className="recorrido">
          <div className="recorridoOpciones" aria-label="Explorar los pasos">
            {PASOS.map((p, i) => <button type="button" key={p.titulo} className={paso === i ? "activo" : ""} aria-pressed={paso === i} aria-controls="vistaPaso" onClick={() => setPaso(i)}><span className="recorridoNumero">0{i + 1}</span><span><strong>{p.titulo}</strong><span>{p.texto}</span></span><span aria-hidden>↗</span></button>)}
          </div>
          <div id="vistaPaso" className="recorridoVista" aria-live="polite" aria-atomic="true">
            <span className="demoEtiqueta">DEMOSTRACIÓN · PASO {paso + 1} DE 3</span>
            {/* Kusi cuenta los tres pasos, uno por uno; oculta, vuelve el ícono del paso. */}
            {conKusi
              ? <KusiGlobo key={paso} gesto={KUSI[paso].gesto} tam={90} className="demoKusi">{KUSI[paso].dice}</KusiGlobo>
              : <div className="demoIcono"><Icono n={PASOS[paso].icono} tam={30} /></div>}
            <h3>{["Un PDF. Tu punto de partida.", "Un enlace. Sin instalar nada.", "Todas las firmas, en un lugar."][paso]}</h3>
            {paso === 0 ? <div className="demoArchivo"><Icono n="doc" tam={26} /><span><strong>Acuerdo-de-servicios.pdf</strong><small>Ejemplo de documento</small></span><span className="demoEstado">PDF</span></div>
              : paso === 1 ? <div className="demoMensaje"><strong>Hola, María 👋</strong><p>Te comparto el documento para que lo revises y firmes desde tu celular.</p><span>Enlace personal de firma ↗</span></div>
              : <div className="demoFinal"><span className="firmaCheck" aria-hidden>✓</span><strong>Firmas completadas</strong><p>PDF firmado + certificado</p><span className="demoEstado">Listo para descargar</span></div>}
            <p className="demoNota">{["En el editor eliges quién firma y dónde.", "Cada persona ve y completa los campos que le asignaste.", "El certificado registra la actividad de los firmantes."][paso]}</p>
            {paso === 2 && conKusi
              ? <div className="demoFinAcciones">
                <Link className="boton primary" to="/registro?volver=/app/documentos">Empezar <span aria-hidden>↗</span></Link>
                <button className="demoSiguiente" type="button" onClick={() => setPaso(0)}>Volver al primer paso</button>
              </div>
              : <button className="demoSiguiente" type="button" onClick={() => setPaso((paso + 1) % PASOS.length)}>{paso === 2 ? "Volver al primer paso" : "Ver siguiente paso"} <span aria-hidden>→</span></button>}
          </div>
        </div>
      </section>

      <section className="entradaGratis" aria-labelledby="tituloGratis">
        <div><span className="entradaEyebrow">EMPIEZA A TU RITMO</span><h2 id="tituloGratis">Tu primer documento empieza aquí.</h2><p>Sin planes ni mensualidades: recargas saldo cuando quieres y cada envío a firmar cuesta {envio} (hasta {TARIFAS.firmantesIncluidos} firmantes, con sello, huella y tu logo). Al crear tu cuenta recibes {bono} para empezar. Las herramientas de PDF, el escáner y la pizarra son gratis.</p><Link to="/tarifas">Ver todas las tarifas →</Link></div>
        <div className="gratisAccion"><Link className="boton primary" to="/registro?volver=/app/documentos">Crear mi cuenta gratis <span aria-hidden>↗</span></Link><span>Sin tarjeta · Sin pagos mensuales</span></div>
      </section>

      <section className="entradaPreguntas entradaSeccion" aria-labelledby="tituloPreguntas">
        <div><span className="entradaEyebrow">ANTES DE EMPEZAR</span><h2 id="tituloPreguntas">Las cosas claras.</h2><p>Lo que necesitas saber para enviar tu primer documento.</p></div>
        <div className="preguntasLista">
          {[
            ["¿La persona que firma necesita una cuenta?", "No. Recibe un enlace personal, abre el PDF en su navegador y completa sus campos desde el celular o la computadora. No necesita instalar una aplicación."],
            ["¿Cuánto cuesta?", `Crear tu cuenta es gratis y te regalamos ${bono} de saldo. Cada documento que envías a firmar descuenta ${envio}; firmar los documentos que te envían, organizar PDF, escanear y usar la pizarra no cuesta nada.`],
            ["¿Qué recibo cuando todos terminan de firmar?", "Un PDF con los campos completados y un certificado de firmas con el registro de actividad. Puedes descargarlo y compartirlo. También puedes consultar la integridad del archivo desde Verificar PDF."],
            ["¿Tengo que pagar una mensualidad?", `No. Ya no hay planes: recargas saldo cuando lo necesitas (desde ${formatoPrecio(TARIFAS.recargas.minimo, moneda)}) y lo que recargas no vence.`],
          ].map(([pregunta, respuesta]) => <details key={pregunta}><summary>{pregunta}<span aria-hidden>+</span></summary><p>{respuesta}</p></details>)}
        </div>
      </section>
    </div>
  );
}
