import { describe, expect, it } from "vitest";
import { iconoPestana, marcaDeRuta, rutaLimpia, simboloDeRuta, tituloPestana } from "./marca";

describe("marca por ruta", () => {
  it("las herramientas, los documentos y las páginas de firma son de AutograFlow", () => {
    for (const r of ["/herramientas", "/como-funciona", "/verificar", "/admin", "/app/documentos", "/app/plantillas", "/app/d/12",
      "/app/pdf", "/app/pdf/unir", "/app/flow-tools", "/app/flow-tools/ex-trae", "/app/estadisticas", "/f/abc123"]) {
      expect(marcaDeRuta(r), r).toBe("autograflow");
    }
  });

  it("la portada, los cachuelos y todo lo compartido son de Cachuelo", () => {
    for (const r of ["/", "/cachuelos", "/t/5", "/s/7", "/p/9", "/tarifas", "/ingresar", "/registro", "/olvide", "/restablecer", "/referidos",
      "/libro-de-reclamaciones", "/app", "/app/explorar", "/app/publicar", "/app/publicar/3", "/app/mensajes", "/app/mensajes/4",
      "/app/mis-trabajos", "/app/mis-servicios", "/app/resenas", "/app/perfil", "/app/saldo", "/app/referidos", "/app/pago", "/admin/cachuelo",
      "/admin/reclamaciones", "/no-existe"]) {
      expect(marcaDeRuta(r), r).toBe("cachuelo");
    }
  });

  it("no confunde rutas que solo empiezan igual", () => {
    expect(marcaDeRuta("/herramientasx")).toBe("cachuelo");
    expect(marcaDeRuta("/fx/1")).toBe("cachuelo");
    expect(marcaDeRuta("/app/documentosx")).toBe("cachuelo");
    expect(marcaDeRuta("/f/")).toBe("cachuelo");
    expect(simboloDeRuta("/tarifas")).toBe("conexion");
    expect(simboloDeRuta("/app/mensajesx")).toBe("conexion");
  });

  it("ignora la consulta, el ancla y la barra final", () => {
    expect(rutaLimpia("/como-funciona?desde=panel")).toBe("/como-funciona");
    expect(rutaLimpia("/app/perfil#cachuelo")).toBe("/app/perfil");
    expect(rutaLimpia("/herramientas/")).toBe("/herramientas");
    expect(rutaLimpia("/")).toBe("/");
    expect(rutaLimpia("")).toBe("/");
    expect(marcaDeRuta("/como-funciona?desde=panel")).toBe("autograflow");
    expect(simboloDeRuta("/cachuelos?rubro=gasfiteria")).toBe("pin");
  });
});

describe("símbolo de Cachuelo según la ocasión", () => {
  it("pin al buscar cerca", () => {
    for (const r of ["/cachuelos", "/t/5", "/s/7", "/app/explorar", "/app/publicar", "/app/publicar/7"]) expect(simboloDeRuta(r), r).toBe("pin");
  });
  it("trato hecho al conversar y acordar", () => {
    for (const r of ["/app/mensajes", "/app/mensajes/3", "/app/mis-trabajos"]) expect(simboloDeRuta(r), r).toBe("trato");
  });
  it("conexión en lo demás y en las páginas de AutograFlow", () => {
    for (const r of ["/", "/app", "/app/saldo", "/app/perfil", "/app/mis-servicios", "/p/2", "/ingresar", "/app/documentos", "/f/x"]) expect(simboloDeRuta(r), r).toBe("conexion");
  });
});

describe("pestaña", () => {
  it("título con la página o el de la marca", () => {
    expect(tituloPestana("cachuelo", "Explorar")).toBe("Explorar · Cachuelo");
    expect(tituloPestana("autograflow", "Mis documentos")).toBe("Mis documentos · AutograFlow");
    expect(tituloPestana("cachuelo")).toBe("Cachuelo · Trabajos cerca de ti");
    expect(tituloPestana("autograflow")).toBe("AutograFlow · Firma tus documentos");
  });
  it("ícono como SVG en data URI", () => {
    const c = decodeURIComponent(iconoPestana("cachuelo").replace("data:image/svg+xml,", ""));
    expect(c).toMatch(/^<svg xmlns='http:\/\/www.w3.org\/2000\/svg'/);
    expect(c).toContain("#c8f169");
    expect(decodeURIComponent(iconoPestana("autograflow"))).toContain(">A</text>");
  });
});
