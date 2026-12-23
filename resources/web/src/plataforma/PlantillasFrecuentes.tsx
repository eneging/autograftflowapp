import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PLANTILLAS_DOCS, generarPlantilla, type PlantillaDoc } from "../../../shared/plantillasDocs";
import { CargaLogoPantalla } from "../componentes/CargaLogo";
import { KusiGlobo } from "../componentes/Kusi";
import { plataforma } from "./api";
import { usarGuia } from "./GuiaProceso";
import { RUTA_NOTARIAS, elegirParaLegalizar } from "./cachuelo/legalizar";
import "./plantillas-frecuentes.css";

/**
 * «Docs Plantillas frecuentes»: declaraciones juradas, constancias, autorización de viaje de menores y carta poder.
 * Al elegir una, su PDF se arma en el navegador, se sube con los campos ya ubicados (datos, firmas y huellas de cada
 * firmante) y se abre en el editor para escribir los datos y enviarlo a firmar, como cualquier documento.
 */
export function PlantillasFrecuentes() {
  const navegar = useNavigate();
  const { seguirDocumento } = usarGuia();
  const [usando, setUsando] = useState<PlantillaDoc | null>(null);
  const [avance, setAvance] = useState(0);
  const [error, setError] = useState("");

  async function usar(p: PlantillaDoc) {
    if (usando) return;
    setUsando(p);
    setAvance(0);
    setError("");
    try {
      const { bytes, campos } = await generarPlantilla(p.id);
      const r = await plataforma.subir(new File([bytes as BlobPart], `${p.nombre}.pdf`, { type: "application/pdf" }), setAvance, campos);
      seguirDocumento(r.id, 2, true);
      // Como al subir un PDF: el editor pregunta quién firma; el aviso cuenta que las firmas ya tienen su lugar.
      navegar(`/app/d/${r.id}`, { state: { detectados: r.camposDetectados, preguntarQuien: true, plantilla: p.titulo } });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo preparar la plantilla. Inténtalo otra vez.");
      setUsando(null);
    }
  }

  /** El modelo en blanco, en otra pestaña (se abre antes de armarlo para que el navegador no la bloquee). */
  async function ver(p: PlantillaDoc) {
    const pestana = window.open("", "_blank");
    try {
      const { bytes } = await generarPlantilla(p.id);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      if (pestana) pestana.location.href = url;
      else Object.assign(document.createElement("a"), { href: url, download: `${p.nombre}.pdf` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      pestana?.close();
      setError("No se pudo abrir el modelo. Inténtalo otra vez.");
    }
  }

  return (
    <div className="dpPagina">
      {usando && <CargaLogoPantalla avance={avance} texto={avance < 0.95 ? `Preparando «${usando.titulo}»…` : "Abriendo el editor…"} />}
      <header className="dpCabecera">
        <span className="dpMarca" aria-hidden>📑</span>
        <div>
          <h1>Docs Plantillas frecuentes</h1>
          <p>Documentos de uso frecuente en el Perú, listos para llenar y enviar a firmar.</p>
        </div>
      </header>
      <KusiGlobo gesto="explica">
        Escoge un formato y te lo dejo listo en el editor: escribes los datos en los recuadros, lo mandas a firmar por WhatsApp y listo, ¡al toque!
      </KusiGlobo>
      <p className="dpAvisoLegal">
        <strong>Son modelos de referencia</strong>, redactados según las normas vigentes en el Perú (revisadas en diciembre de 2026). Revisa que se
        ajusten a tu caso: no reemplazan la asesoría de un abogado ni los trámites que la ley exige ante notario.
      </p>
      {error && <div className="afAlerta" role="alert">{error}</div>}
      <div className="dpLista">
        {PLANTILLAS_DOCS.map((p) => (
          <article key={p.id} className="dpTarjeta" aria-labelledby={`dp-${p.id}`}>
            <div className="dpTarjetaCabecera">
              <span className="dpIcono" aria-hidden>{p.icono}</span>
              <h2 id={`dp-${p.id}`}>{p.titulo}</h2>
            </div>
            <p>{p.resumen}</p>
            <p className="dpDato"><strong>Firma:</strong> {p.firma}</p>
            <p className="dpDato"><strong>Base:</strong> {p.base}</p>
            {p.aviso && <p className="dpAviso">{p.aviso}</p>}
            {p.notaria && <Link className="dpNotaria" to={RUTA_NOTARIAS} onClick={() => elegirParaLegalizar(null)}>⚖️ ¿Lo harás ante notario? Busca una notaría cerca →</Link>}
            <div className="dpAcciones">
              <button type="button" className="primary" disabled={!!usando} onClick={() => usar(p)}>Usar esta plantilla</button>
              <button type="button" disabled={!!usando} onClick={() => ver(p)}>Ver modelo</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
