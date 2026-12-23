import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { Marco } from "./componentes/Marco";
import { Acceso, Inicio } from "./plataforma/Portada";
import { Panel } from "./plataforma/Panel";
import { ConSesion, SesionProveedor } from "./plataforma/sesion";
import { MiSaldo, ResultadoPago } from "./plataforma/Saldo";
import { Estadisticas } from "./plataforma/Estadisticas";
import { Verificar } from "./plataforma/Verificar";
import { Olvide, Restablecer } from "./plataforma/Recuperar";
import { GuiaProveedor } from "./plataforma/GuiaProceso";
import { CachueloProveedor } from "./plataforma/cachuelo/contexto";
const LibroReclamaciones = lazy(() => import("./reclamaciones/Libro").then(m => ({ default: m.LibroReclamaciones })));
const AdminReclamaciones = lazy(() => import("./reclamaciones/AdminReclamaciones").then(m => ({ default: m.AdminReclamaciones })));
const ReferidosPagina = lazy(() => import("./plataforma/Referidos").then(m => ({ default: m.ReferidosPagina })));
const Asistente = lazy(() => import("./plataforma/Asistente").then(m => ({ default: m.Asistente })));
// Las páginas que dibujan PDF cargan pdf.js aparte, solo cuando se abren.
const DocumentoPagina = lazy(() => import("./plataforma/Documento").then((m) => ({ default: m.DocumentoPagina })));
const FlowTools = lazy(() => import("./plataforma/flow/FlowTools").then((m) => ({ default: m.FlowTools })));
const HerramientasPdf = lazy(() => import("./plataforma/pdf/HerramientasPdf").then((m) => ({ default: m.HerramientasPdf })));
const PerfilPagina = lazy(() => import("./plataforma/Perfil").then((m) => ({ default: m.PerfilPagina })));
// «Docs Plantillas frecuentes»: arma el PDF de la plantilla en el navegador (pdf-lib), por eso va aparte.
const PlantillasFrecuentes = lazy(() => import("./plataforma/PlantillasFrecuentes").then((m) => ({ default: m.PlantillasFrecuentes })));
const Firmar = lazy(() => import("./plataforma/Firmar").then((m) => ({ default: m.Firmar })));
// Cachuelo: trabajos cerca (la portada y el inicio de la cuenta).
const PortadaCachuelo = lazy(() => import("./plataforma/cachuelo/PortadaCachuelo").then((m) => ({ default: m.PortadaCachuelo })));
const InicioCachuelo = lazy(() => import("./plataforma/cachuelo/InicioCachuelo").then((m) => ({ default: m.InicioCachuelo })));
const Explorar = lazy(() => import("./plataforma/cachuelo/Explorar").then((m) => ({ default: m.Explorar })));
const Publicar = lazy(() => import("./plataforma/cachuelo/Publicar").then((m) => ({ default: m.Publicar })));
const MisTrabajos = lazy(() => import("./plataforma/cachuelo/MisTrabajos").then((m) => ({ default: m.MisTrabajos })));
const DetalleTrabajo = lazy(() => import("./plataforma/cachuelo/DetalleTrabajo").then((m) => ({ default: m.DetalleTrabajo })));
const PerfilPublico = lazy(() => import("./plataforma/cachuelo/PerfilPublico").then((m) => ({ default: m.PerfilPublico })));
// Servicios especializados (notarías, talleres, limpieza…): la página de un servicio y «Mis servicios».
const DetalleServicio = lazy(() => import("./plataforma/cachuelo/DetalleServicio").then((m) => ({ default: m.DetalleServicio })));
const MisServicios = lazy(() => import("./plataforma/cachuelo/MisServicios").then((m) => ({ default: m.MisServicios })));
const Mensajes = lazy(() => import("./plataforma/cachuelo/Mensajes").then((m) => ({ default: m.Mensajes })));
const Resenas = lazy(() => import("./plataforma/cachuelo/Resenas").then((m) => ({ default: m.Resenas })));
const Admin = lazy(() => import("./paginas/Admin").then((m) => ({ default: m.Admin })));
const AdminCachuelo = lazy(() => import("./paginas/AdminCachuelo").then((m) => ({ default: m.AdminCachuelo })));
const cargando = <div className="card"><p id="loading">Cargando…</p></div>;
import "./estilos.css";
import "./plataforma/plataforma.css";
import "./plataforma/saldo.css";
import "./tema.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SesionProveedor>
      <CachueloProveedor>
      <GuiaProveedor>
        <Marco>
          <Suspense fallback={cargando}>
          <Routes>
            {/* Cachuelo: trabajos y servicios cerca. Trabajos, servicios y perfiles se abren sin sesión (se comparten por WhatsApp). */}
            <Route path="/" element={<PortadaCachuelo />} />
            <Route path="/cachuelos" element={<Explorar publico />} />
            <Route path="/t/:id" element={<DetalleTrabajo />} />
            <Route path="/s/:id" element={<DetalleServicio />} />
            <Route path="/p/:id" element={<PerfilPublico />} />
            <Route path="/app" element={<ConSesion><InicioCachuelo /></ConSesion>} />
            <Route path="/app/explorar" element={<ConSesion><Explorar /></ConSesion>} />
            <Route path="/app/publicar/:id?" element={<ConSesion><Publicar /></ConSesion>} />
            <Route path="/app/mis-trabajos" element={<ConSesion><MisTrabajos /></ConSesion>} />
            <Route path="/app/mis-servicios" element={<ConSesion><MisServicios /></ConSesion>} />
            <Route path="/app/mensajes/:id?" element={<ConSesion><Mensajes /></ConSesion>} />
            <Route path="/app/resenas" element={<ConSesion><Resenas /></ConSesion>} />
            {/* Herramientas de AutograFlow (incluidas en la cuenta): firma de cualquier PDF */}
            <Route path="/herramientas" element={<Inicio />} />
            <Route path="/como-funciona" element={<Asistente />} />
            <Route path="/ingresar" element={<Acceso modo="ingresar" />} />
            <Route path="/registro" element={<Acceso modo="registro" />} />
            <Route path="/olvide" element={<Olvide />} />
            <Route path="/restablecer" element={<Restablecer />} />
            <Route path="/app/documentos" element={<ConSesion><Panel /></ConSesion>} />
            <Route path="/app/plantillas" element={<ConSesion><PlantillasFrecuentes /></ConSesion>} />
            <Route path="/app/flow-tools/:app?" element={<ConSesion><FlowTools /></ConSesion>} />
            <Route path="/app/pdf/:herramienta?"element={<ConSesion><HerramientasPdf /></ConSesion>} />
            <Route path="/app/d/:id"element={<ConSesion><DocumentoPagina /></ConSesion>} />
            <Route path="/f/:token" element={<Firmar />} />
            <Route path="/tarifas" element={<Inicio soloTarifas />} />
            <Route path="/verificar" element={<Verificar />} />
            <Route path="/app/saldo" element={<ConSesion><MiSaldo /></ConSesion>} />
            <Route path="/app/perfil" element={<ConSesion><PerfilPagina /></ConSesion>} />
            <Route path="/app/referidos" element={<ConSesion><ReferidosPagina /></ConSesion>} />
            <Route path="/referidos" element={<ReferidosPagina publico />} />
            <Route path="/app/estadisticas" element={<ConSesion><Estadisticas /></ConSesion>} />
            <Route path="/app/pago" element={<ConSesion><ResultadoPago /></ConSesion>} />
            {/* Direcciones de los planes (ya retirados): enlaces guardados y correos antiguos */}
            <Route path="/planes" element={<Navigate to="/tarifas" replace />} />
            <Route path="/sin-cuenta" element={<Navigate to="/registro" replace />} />
            <Route path="/app/cuenta" element={<Navigate to="/app/saldo" replace />} />
            <Route path="/app/suscripcion" element={<Navigate to="/app/saldo" replace />} />
            <Route path="/app/equipo" element={<Navigate to="/app" replace />} />
            <Route path="/trabajos" element={<Navigate to="/cachuelos" replace />} />
            {/* Administración (contraseña ADMIN_PASSWORD) y Libro de Reclamaciones */}
            <Route path="/admin" element={<Admin />} />
            <Route path="/libro-de-reclamaciones" element={<LibroReclamaciones />} />
            <Route path="/admin/reclamaciones" element={<AdminReclamaciones />} />
            <Route path="/admin/cachuelo" element={<AdminCachuelo />} />
            <Route path="*" element={<div className="card"><div className="afAlerta">Página no encontrada. <Link to="/">Ir al inicio</Link></div></div>} />
          </Routes>
          </Suspense>
        </Marco>
      </GuiaProveedor>
      </CachueloProveedor>
      </SesionProveedor>
    </BrowserRouter>
  </StrictMode>,
);
