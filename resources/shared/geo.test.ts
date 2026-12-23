import { beforeAll, describe, expect, it } from "vitest";
import datos from "./geo/lugares.json";
import { areasDe, crearGeo, dentroDe, formatoKm, formatoMinutos, haversine, norm, ordenFranja, redondearCoord, type DatosGeo, type Geo } from "./geo";

const LIMA = "PE/lima/lima-metropolitana";
const SURCO = `${LIMA}/santiago-de-surco`, MIRAFLORES = `${LIMA}/miraflores`, BARRANCO = `${LIMA}/barranco`;
const CAYMA = "PE/arequipa/arequipa/cayma", BELLAVISTA = "PE/callao/callao/bellavista", TRUJILLO = "PE/la-libertad/trujillo/trujillo";

const sha1 = async (texto: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(texto)))].map((b) => b.toString(16).padStart(2, "0")).join("");

let g: Geo;
beforeAll(() => { g = crearGeo(datos as DatosGeo); });

describe("catálogo de lugares", () => {
  it("arma los mismos ids que Laravel (huella del archivo)", async () => {
    const ids: string[] = [];
    const recorrer = (id: string) => { ids.push(id); for (const h of g.lugar(id)!.hijos) recorrer(h); };
    g.paises.forEach((p) => recorrer(p.id));
    expect(ids.length).toBe(datos.huella.total);
    expect(await sha1([...ids].sort().join("\n"))).toBe(datos.huella.sha1);
  });

  it("tiene los lugares que usaba Cachuelo, con su cadena", () => {
    for (const id of [SURCO, MIRAFLORES, CAYMA, BELLAVISTA, TRUJILLO]) expect(g.lugar(id), id).not.toBeNull();
    const surco = g.lugar(SURCO)!;
    expect(surco.nivel).toBe("distrito");
    expect(surco.etiqueta).toBe("Perú, Lima, Lima Metropolitana, Santiago de Surco");
    expect(surco.corto).toBe("Santiago de Surco, Lima");
    expect(g.paises[0].id).toBe("PE");
    expect(g.lugar("PE")!.etiquetas.region).toBe("Departamento / Región");
  });

  it("busca sin tildes, por alias y prefiere lo cercano", () => {
    // «Surco» es el alias de Santiago de Surco y también un distrito de Huarochirí: empatan, y cerca de Lima gana el de Lima.
    expect(g.buscar("surco").slice(0, 2).map((l) => l.id).sort()).toEqual(["PE/lima/huarochiri/surco", SURCO]);
    expect(g.buscar("surco", { cerca: g.lugar(MIRAFLORES)! })[0].id).toBe(SURCO);
    expect(g.buscar("SJL")[0].id).toBe(`${LIMA}/san-juan-de-lurigancho`);
    expect(g.buscar("miraflores arequipa")[0].id).toMatch(/^PE\/arequipa\//);
    expect(g.buscar("cayma")[0].id).toBe(CAYMA);
    expect(g.buscar("")).toEqual([]);
    const cerca = g.buscar("san", { cerca: g.lugar(MIRAFLORES)! })[0];
    expect(cerca.id.startsWith(LIMA)).toBe(true);
  });

  it("ancestros por nivel, también cuando el nivel no existe", () => {
    expect(g.ancestro(SURCO, "provincia")!.id).toBe(LIMA);
    expect(g.ancestro(SURCO, "region")!.id).toBe("PE/lima");
    expect(g.ancestro(SURCO, "pais")!.id).toBe("PE");
    // Una provincia no tiene «distrito» encima: el área de distrito de una provincia es la provincia misma.
    expect(g.ancestro(LIMA, "distrito")!.id).toBe(LIMA);
    expect(g.ancestro("NO/EXISTE", "region")).toBeNull();
  });

  it("alcances posibles y su texto", () => {
    expect(g.alcancesPara(SURCO).map((a) => a.id)).toEqual(["distrito", "provincia", "region", "pais"]);
    expect(g.alcancesPara(LIMA).map((a) => a.id)).toEqual(["provincia", "region", "pais"]);
    expect(g.textoAlcance({ modalidad: "presencial", ubicacion: { placeId: SURCO, alcance: "provincia" } })).toBe("Todo Lima Metropolitana (provincia)");
    expect(g.textoAlcance({ modalidad: "presencial", ubicacion: { placeId: SURCO, alcance: "distrito" } })).toBe("Solo Santiago de Surco (distrito)");
    expect(g.textoAlcance({ modalidad: "remoto", ubicacion: { placeId: SURCO, alcance: "pais" } })).toBe("Remoto · desde cualquier lugar");
  });

  it("campos escritos a mano → el lugar más preciso", () => {
    expect(g.resolverCampos({ pais: "PE", region: "Lima", distrito: "Santiago de Surco" })).toEqual({ placeId: SURCO, precision: "distrito" });
    // «Surco» a secas es otro distrito real (Huarochirí): el alias solo sirve para buscar.
    expect(g.resolverCampos({ pais: "PE", region: "Lima", distrito: "Surco" })!.placeId).toBe("PE/lima/huarochiri/surco");
    expect(g.resolverCampos({ pais: "PE", region: "arequipa" })).toEqual({ placeId: "PE/arequipa", precision: "region" });
    expect(g.resolverCampos({ pais: "ZZ" })).toBeNull();
    expect(g.camposDe({ placeId: CAYMA })).toEqual({ pais: "PE", region: "Arequipa", provincia: "Arequipa", ciudad: "Arequipa", distrito: "Cayma" });
    expect(g.sugerencias({ pais: "PE", region: "Lima", provincia: "Lima Metropolitana" }, "distrito")).toContain("Miraflores");
  });

  it("textos de una ubicación guardada", () => {
    expect(g.corto({ placeId: MIRAFLORES })).toBe("Miraflores, Lima");
    expect(g.nombre({ placeId: MIRAFLORES })).toBe("Miraflores");
    expect(g.corto({ placeId: "PE/lima", manual: true, pais: "PE", region: "Lima", distrito: "Mi barrio" })).toBe("Mi barrio, Lima");
    expect(g.corto(null)).toBe("Ubicación sin definir");
  });

  it("el lugar más cercano a unas coordenadas", () => {
    const m = g.lugar(MIRAFLORES)!;
    expect(g.masCercano(m.lat, m.lng).lugar!.id).toBe(MIRAFLORES);
  });

  it("franjas de cercanía (como el feed del servidor)", () => {
    const trabajo = (placeId: string, alcance: "distrito" | "provincia" | "region" | "pais" = "distrito", modalidad = "presencial") => ({ modalidad, ubicacion: { placeId, alcance } });
    const yo = { placeId: MIRAFLORES };
    expect(g.cercania(yo, trabajo(MIRAFLORES)).franja).toBe("distrito");
    expect(g.cercania(yo, trabajo(BARRANCO)).franja).toBe("cerca");
    expect(g.cercania(yo, trabajo(`${LIMA}/san-juan-de-lurigancho`)).franja).toBe("ciudad");
    expect(g.cercania(yo, trabajo(CAYMA)).franja).toBe("pais");
    expect(g.cercania(yo, trabajo(CAYMA, "distrito", "remoto"))).toMatchObject({ franja: "remoto", enArea: true });
    expect(g.cercania(yo, trabajo(SURCO, "provincia")).enArea).toBe(true);
    expect(g.cercania(yo, trabajo(SURCO, "distrito")).enArea).toBe(false);
    expect(g.cercania({ placeId: "AR" }, trabajo(MIRAFLORES)).franja).toBe("lejos");
    expect(ordenFranja("distrito")).toBeLessThan(ordenFranja("remoto"));
  });
});

describe("utilidades sin catálogo", () => {
  it("normaliza, contiene y lista áreas", () => {
    expect(norm("  Peñalolén ")).toBe("penalolen");
    expect(dentroDe(SURCO, LIMA)).toBe(true);
    expect(dentroDe(`${LIMA}x`, LIMA)).toBe(false);
    expect(areasDe(SURCO)).toEqual(["PE", "PE/lima", LIMA, SURCO]);
  });

  it("distancias y formatos", () => {
    const km = haversine({ lat: -12.046, lng: -77.043 }, { lat: -16.399, lng: -71.535 })!;
    expect(km).toBeGreaterThan(740);
    expect(km).toBeLessThan(790);
    expect(haversine(null, { lat: 0, lng: 0 })).toBeNull();
    expect(formatoKm(0.04)).toBe("100 m");
    expect(formatoKm(3.24)).toBe("3.2 km");
    expect(formatoKm(23.6)).toBe("24 km");
    expect(formatoMinutos(45)).toBe("~45 min");
    expect(formatoMinutos(75)).toBe("~1 h 15 min");
    expect(redondearCoord(-12.123456)).toBe(-12.123);
  });
});
