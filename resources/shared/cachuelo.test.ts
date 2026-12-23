import { describe, expect, it } from "vitest";
import { CACHUELO, MODALIDADES_SERVICIO, rubro, textoPrecioServicio, unidadServicio } from "./cachuelo";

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
    expect(CACHUELO.ordenServicios.map((o) => o.id)).toEqual(["distancia", "calificacion", "precio-asc", "precio-desc", "recientes"]);
    expect(CACHUELO.tiposPerfil.map((t) => t.id)).toEqual(["persona", "negocio"]);
  });

  it("los rubros nuevos, antes de «Otro»", () => {
    const ids = CACHUELO.rubros.map((r) => r.id);
    for (const id of ["tramites", "talleres", "belleza", "mudanzas", "eventos", "mascotas"]) expect(ids).toContain(id);
    expect(ids.at(-1)).toBe("otro");
  });
});
