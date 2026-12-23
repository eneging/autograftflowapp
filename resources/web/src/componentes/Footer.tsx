import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { marcaDeRuta } from "../../../shared/marca";
import { LogoMarca } from "./CargaLogo";
import { VentanaLegal, type TipoLegal } from "./Legal";
import { LogoCachuelo } from "./marca";
import "./footer.css";

/**
 * Pie de página. En las páginas de Cachuelo, su marca y, aparte, las herramientas de AutograFlow; en las de AutograFlow
 * (herramientas, documentos y las que abren los firmantes), solo AutograFlow. Lo legal es el mismo en todas.
 */
export function Footer() {
  const [legal, setLegal] = useState<TipoLegal | null>(null);
  const { pathname } = useLocation();
  const cachuelo = marcaDeRuta(pathname) === "cachuelo";
  const herramientas = <>
    <Link to="/herramientas">Herramientas</Link><Link to="/app/documentos">Mis documentos</Link><Link to="/app/plantillas">Plantillas frecuentes</Link>
    <Link to="/como-funciona">Cómo funciona</Link><Link to="/verificar">Verificar un PDF</Link>
  </>;
  return <footer className={`footerAf ${cachuelo ? "footerCachuelo" : ""}`} aria-label="Información y atención al consumidor">
    <div className="footerInterior">
      {cachuelo
        ? <div className="footerMarca">
          <Link to="/" aria-label="Cachuelo"><LogoCachuelo tam={34} /></Link>
          <p>Trabajos cerca de ti.<br />Gente de tu zona que lo resuelve.</p>
          <span>Con las herramientas de <Link to="/herramientas" className="footerMarcaAf"><LogoMarca tam={14} />AutograFlow</Link> incluidas en tu cuenta.</span>
        </div>
        : <div className="footerMarca">
          <Link to="/herramientas" className="footerLogoAf"><LogoMarca tam={30} />AutograFlow</Link>
          <p>Menos papeles.<br />Más cosas resueltas.</p>
          <span>Firma electrónica de documentos PDF.</span>
        </div>}
      {cachuelo
        ? <>
          <nav aria-label="Cachuelo"><h2>Cachuelo</h2><Link to="/cachuelos">Cachuelos cerca de ti</Link><Link to="/app/publicar">Publicar un trabajo</Link><Link to="/tarifas">Tarifas</Link><Link to="/referidos">Invita y gana</Link></nav>
          <nav aria-label="Herramientas de AutograFlow"><h2>Herramientas de AutograFlow</h2>{herramientas}</nav>
        </>
        : <nav aria-label="Herramientas"><h2>Herramientas</h2>{herramientas}<Link to="/tarifas">Tarifas</Link></nav>}
      <div className="footerLegal"><h2>Información legal</h2><button type="button" onClick={() => setLegal('terminos')}>Términos y condiciones</button><button type="button" onClick={() => setLegal('privacidad')}>Política de privacidad</button><button type="button" onClick={() => setLegal('firmantes')}>Términos para firmantes</button><Link to="/libro-de-reclamaciones">Atención al consumidor</Link></div>
      <div className="footerLibro"><Link to="/libro-de-reclamaciones" className="avisoLibro"><svg viewBox="0 0 32 26" width="40" height="34" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><path d="M16 5C11 2 5 2 2 3v19c5-2 10-1 14 1 4-2 9-3 14-1V3c-3-1-9-1-14 2v18"/><path d="M6 7h6M6 11h6M20 7h6M20 11h6"/></svg><strong>LIBRO DE<br />RECLAMACIONES</strong><span>Presenta tu reclamo o queja →</span></Link><p>Este establecimiento cuenta con un Libro de Reclamaciones a tu disposición.</p></div>
      <div className="footerBase"><span>© {new Date().getFullYear()} {cachuelo ? "Cachuelo y AutograFlow" : "AutograFlow"}</span><span>Hecho para que sigas adelante.</span><a href="https://www.gob.pe/indecopi" target="_blank" rel="noreferrer">Orientación de Indecopi ↗</a></div>
    </div>
    {legal && <VentanaLegal tipo={legal} alCerrar={() => setLegal(null)} />}
  </footer>;
}
