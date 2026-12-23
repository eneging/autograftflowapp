import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PLANTILLAS_DOCS, dibujarPlantilla, fechaLarga, generarPlantilla, type CampoPlantilla } from "./plantillasDocs";

const HOY = new Date(2026, 11, 23);
const A4 = { ancho: 595.28, alto: 841.89 };
const IDS = PLANTILLAS_DOCS.map((p) => [p.id]);
const esDato = (c: CampoPlantilla) => c.tipo === "texto" || c.tipo === "fecha";
const seCruzan = (a: CampoPlantilla, b: CampoPlantilla) =>
  a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

describe("Docs Plantillas frecuentes", () => {
  it("la fecha larga, en español", () => {
    expect(fechaLarga(new Date(2026, 0, 5))).toBe("5 de enero de 2026");
    expect(fechaLarga(HOY)).toBe("23 de diciembre de 2026");
  });

  it("las que suelen hacerse ante notario llevan a las notarías de Cachuelo", () => {
    expect(PLANTILLAS_DOCS.filter((p) => p.notaria).map((p) => p.id).sort()).toEqual(["carta-poder-simple", "permiso-viaje-menor"]);
  });

  it("cada plantilla tiene un id único y los datos de su tarjeta", () => {
    expect(new Set(IDS.flat()).size).toBe(PLANTILLAS_DOCS.length);
    for (const p of PLANTILLAS_DOCS) {
      for (const k of ["titulo", "nombre", "resumen", "firma", "base", "icono"] as const) expect(p[k], `${p.id}.${k}`).toBeTruthy();
    }
  });

  it.each(IDS)("%s: una hoja A4 con los campos dentro, sin encimarse", async (id) => {
    const { bytes, campos, plantilla } = await generarPlantilla(id, HOY);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe(plantilla.nombre);
    const { width, height } = pdf.getPage(0).getSize();
    expect(width).toBeCloseTo(A4.ancho, 1);
    expect(height).toBeCloseTo(A4.alto, 1);
    for (const c of campos) {
      expect(c.pagina).toBe(1);
      expect(Math.min(c.x, c.y), c.etiqueta || c.tipo).toBeGreaterThanOrEqual(0);
      expect(c.x + c.w, c.etiqueta || c.tipo).toBeLessThanOrEqual(width);
      expect(c.y + c.h, c.etiqueta || c.tipo).toBeLessThanOrEqual(height);
      // Un renglón para escribir de verdad (el resto lo achica el PDF final si hace falta).
      if (esDato(c)) expect(c.w, c.etiqueta).toBeGreaterThanOrEqual(50);
    }
    for (let i = 0; i < campos.length; i++) {
      for (let j = i + 1; j < campos.length; j++) {
        expect(seCruzan(campos[i], campos[j]), `${campos[i].etiqueta || campos[i].tipo} / ${campos[j].etiqueta || campos[j].tipo}`).toBe(false);
      }
    }
    // En el editor, cada dato se reconoce por su nombre.
    const nombres = campos.filter(esDato).map((c) => c.etiqueta);
    expect(nombres.every(Boolean)).toBe(true);
    expect(new Set(nombres).size).toBe(nombres.length);
  });

  it.each(IDS)("%s: los firmantes van del 1 en adelante, cada uno con su firma; los datos, para quien prepara", async (id) => {
    const { campos } = await generarPlantilla(id, HOY);
    const firmantes = [...new Set(campos.flatMap((c) => (c.firmante ? [c.firmante] : [])))].sort((a, b) => a - b);
    expect(firmantes.length).toBeGreaterThan(0);
    expect(firmantes).toEqual(firmantes.map((_, i) => i + 1));
    for (const k of firmantes) expect(campos.some((c) => c.tipo === "firma" && c.firmante === k), `firma del firmante ${k}`).toBe(true);
    for (const c of campos) {
      if (esDato(c)) expect(c.firmante, c.etiqueta).toBeUndefined();
      else expect(c.firmante).toBeGreaterThanOrEqual(1);
    }
    expect(campos.find((c) => c.etiqueta === "Fecha del documento")?.valor).toBe("23 de diciembre de 2026");
    expect(campos.filter((c) => c.tipo === "fecha").every((c) => c.valor === undefined)).toBe(true);
  });

  it("la autorización de viaje la firman dos personas, cada una con su huella (índice derecho)", async () => {
    const { campos } = await generarPlantilla("permiso-viaje-menor", HOY);
    for (const k of [1, 2]) {
      expect(campos.filter((c) => c.firmante === k).map((c) => c.tipo).sort()).toEqual(["firma", "huella"]);
      expect(campos.find((c) => c.firmante === k && c.tipo === "huella")?.etiqueta).toBe("Índice derecho");
    }
    expect(campos.filter((c) => c.tipo === "fecha").map((c) => c.etiqueta)).toEqual(["Fecha de nacimiento del (de la) menor", "Fecha de salida", "Fecha de retorno"]);
  });

  it("las constancias llevan firma y sello; las declaraciones, firma y huella", async () => {
    for (const id of ["constancia-trabajo", "constancia-no-adeudo"]) {
      expect((await generarPlantilla(id, HOY)).campos.filter((c) => !esDato(c)).map((c) => c.tipo).sort(), id).toEqual(["firma", "sello"]);
    }
    for (const id of ["declaracion-jurada-simple", "declaracion-jurada-domicilio", "declaracion-jurada-antecedentes", "carta-poder-simple"]) {
      expect((await generarPlantilla(id, HOY)).campos.filter((c) => !esDato(c)).map((c) => c.tipo).sort(), id).toEqual(["firma", "huella"]);
    }
  });

  it("valores iniciales que se pueden cambiar en el editor", async () => {
    const valor = async (id: string, etiqueta: string) => (await generarPlantilla(id, HOY)).campos.find((c) => c.etiqueta === etiqueta)?.valor;
    expect(await valor("constancia-trabajo", "Hasta (fecha de cese o «la fecha»)")).toBe("la fecha");
    expect(await valor("carta-poder-simple", "Vigencia del poder")).toBe("la culminación del trámite");
    expect(await valor("declaracion-jurada-simple", "Ante quién se presenta")).toBe("quien corresponda");
    expect(await valor("constancia-no-adeudo", "Fecha de corte")).toBe("23 de diciembre de 2026");
  });

  it("una plantilla que no entra en una hoja falla (en vez de cortarse)", async () => {
    const [p] = PLANTILLAS_DOCS;
    await expect(dibujarPlantilla({ ...p, bloques: Array(30).fill(p.bloques[1]) }, HOY)).rejects.toThrow(/no entra en una página/);
  });

  it("un id que no existe", async () => {
    await expect(generarPlantilla("no-existe", HOY)).rejects.toThrow();
  });
});
