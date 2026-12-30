import { describe, expect, it } from "vitest";
import { CACHUELO, MODALIDADES_SERVICIO, rubro, textoPrecioArticulo, textoPrecioServicio, tipoArticulo, unidadServicio } from "./cachuelo";

describe("servicios de Cachuelo", () => {
  it("el precio de un servicio, como se muestra", () => {
    expect(textoPrecioServicio(30, "servicio")).toBe("S/ 30 por servicio");
    expect(textoPrecioServicio(150, "servicio", true)).toBe("Desde S/ 150 por servicio");
    expect(textoPrecioServicio(25.5, "hora")).toBe("S/ 25.50 por hora");
    expect(textoPrecioServicio(8, "m2")).toBe("S/ 8 por m²");
    expect(textoPrecioServicio(120, "mes")).toBe("S/ 120 al mes");
    expect(textoPrecioServicio(0, "servicio")).toBe("Gratis");
    expect(textoPrecioServicio(0, "servicio", true)).toBe("Desde S/ 0 por servicio");
    expect(textoPrecioServicio(null, "servicio")).toBe("A cotizar");
  });

  it("el catálogo es coherente: rubros de las ideas y los avisos, formas de pago de las unidades y modalidades", () => {
    for (const id of Object.keys(CACHUELO.serviciosSugeridos)) expect(rubro(id), id).not.toBeNull();
    for (const id of Object.keys(CACHUELO.avisosRubro)) expect(rubro(id), id).not.toBeNull();
    for (const ideas of Object.values(CACHUELO.serviciosSugeridos)) {
      expect(ideas.length).toBeGreaterThan(0);
      for (const t of ideas) expect(t.length, t).toBeLessThanOrEqual(CACHUELO.limites.titulo);
    }
    const formas = CACHUELO.formasPago.map((f) => f.id);
    for (const u of CACHUELO.unidadesServicio) expect(formas, u.id).toContain(u.forma);
    expect(unidadServicio("servicio")?.forma).toBe("fijo");
    expect(CACHUELO.modalidadesServicio.map((m) => m.id)).toEqual([...MODALIDADES_SERVICIO]);
    expect(CACHUELO.ordenServicios.map((o) => o.id)).toEqual(["recomendados", "distancia", "calificacion", "precio-asc", "precio-desc", "recientes"]);
    expect(CACHUELO.ordenProfesionales.map((o) => o.id)).toEqual(["recomendados", "distancia", "calificacion"]);
    expect(CACHUELO.tiposPerfil.map((t) => t.id)).toEqual(["persona", "negocio"]);
  });

  it("los rubros nuevos, antes de «Otro»", () => {
    const ids = CACHUELO.rubros.map((r) => r.id);
    for (const id of ["tramites", "talleres", "belleza", "mudanzas", "eventos", "mascotas"]) expect(ids).toContain(id);
    expect(ids.at(-1)).toBe("otro");
  });
});

describe("catálogo del perfil", () => {
  it("el precio de un producto o servicio, como se muestra", () => {
    expect(textoPrecioArticulo(25)).toBe("S/ 25");
    expect(textoPrecioArticulo(60, true)).toBe("Desde S/ 60");
    expect(textoPrecioArticulo(12.5)).toBe("S/ 12.50");
    expect(textoPrecioArticulo(0)).toBe("Gratis");
    expect(textoPrecioArticulo(0, true)).toBe("Desde S/ 0");
    expect(textoPrecioArticulo(null)).toBe("Consultar precio");
    expect(textoPrecioArticulo(null, true)).toBe("Consultar precio");
  });

  it("los tipos y los límites", () => {
    expect(CACHUELO.tiposArticulo.map((t) => t.id)).toEqual(["producto", "servicio"]);
    expect(tipoArticulo("producto")?.nombre).toBe("Producto");
    expect(tipoArticulo("otro")).toBeNull();
    for (const k of ["articulos", "fotosArticulo", "descripcionArticulo", "muestraSinCuenta"] as const) expect(CACHUELO.limites[k], k).toBeGreaterThan(0);
  });
});
