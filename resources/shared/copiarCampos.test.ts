import { describe, expect, it } from "vitest";
import { DESFASE_PEGADO, copiarCampo, lugarEn, pegarCampo, pegarEnPaginas, sePuedeCopiar, yaEsta } from "./copiarCampos";
import type { CampoEditor } from "./plataforma";

const A4 = { ancho: 595, alto: 842 };
const HORIZONTAL = { ancho: 842, alto: 595 };
const firma = (cambio: Partial<CampoEditor> = {}): CampoEditor => ({
  firmante: "f1", tipo: "firma", pagina: 1, x: 400, y: 760, w: 150, h: 48, etiqueta: "", obligatorio: true, valor: null, nombrePdf: "", bloqueado: false, ...cambio,
});

describe("copiarCampo", () => {
  it("guarda solo los datos del campo: la copia ya no es el campo del formulario del PDF", () => {
    const original = { ...firma({ tipo: "texto", firmante: "preparador", valor: "Lima", nombrePdf: "Ciudad" }), id: 7, lleno: true } as CampoEditor;
    const { campo, hoja } = copiarCampo(original, A4);
    expect(campo).toEqual({ ...firma({ tipo: "texto", firmante: "preparador", valor: "Lima" }) });
    expect(campo).not.toHaveProperty("id");
    expect(hoja).toEqual(A4);
  });
  it("no se copian los cálculos del PDF ni los campos bloqueados", () => {
    expect(sePuedeCopiar(firma())).toBe(true);
    expect(sePuedeCopiar(firma({ tipo: "calculo" }))).toBe(false);
    expect(sePuedeCopiar(firma({ tipo: "texto", bloqueado: true }))).toBe(false);
  });
});

describe("lugarEn", () => {
  it("en una hoja del mismo tamaño queda en el mismo lugar", () =>
    expect(lugarEn(firma(), A4, A4)).toEqual({ x: 400, y: 760, w: 150, h: 48 }));
  it("en una hoja de otro tamaño va al mismo lugar relativo, con su tamaño", () => {
    const r = lugarEn(firma(), A4, HORIZONTAL);
    expect(r).toMatchObject({ w: 150, h: 48 });
    expect(r.x).toBeCloseTo((400 / 595) * 842, 1);
    expect(r.y).toBeCloseTo((760 / 842) * 595, 1);
  });
  it("sin salirse de la hoja: al pie de una hoja más baja queda pegado al borde", () =>
    expect(lugarEn(firma({ y: 794 }), A4, HORIZONTAL).y).toBe(595 - 48));
  it("un campo más grande que la hoja se ajusta a ella", () =>
    expect(lugarEn(firma({ x: 0, y: 0, w: 900, h: 50 }), HORIZONTAL, A4)).toEqual({ x: 0, y: 0, w: 595, h: 50 }));
});

describe("pegarCampo", () => {
  const copia = copiarCampo(firma(), A4);
  it("en otra página va al mismo lugar", () =>
    expect(pegarCampo(copia, 3, A4, [firma()], true)).toEqual(firma({ pagina: 3 })));
  it("donde ya está el mismo campo: sin apartar no se pega, apartando se corre un poco cada vez", () => {
    expect(pegarCampo(copia, 1, A4, [firma()], false)).toBeNull();
    const primera = pegarCampo(copia, 1, A4, [firma()], true)!;
    expect(primera).toMatchObject({ pagina: 1, x: 400 + DESFASE_PEGADO, y: 760 + DESFASE_PEGADO });
    const segunda = pegarCampo(copia, 1, A4, [firma(), primera], true)!;
    expect(segunda).toMatchObject({ x: 400 - DESFASE_PEGADO, y: 760 - DESFASE_PEGADO });
  });
  it("otro firmante o tipo en el mismo lugar no cuenta como el mismo campo", () => {
    const ocupado = [firma({ firmante: "f2" }), firma({ tipo: "sello" })];
    expect(yaEsta(ocupado, firma())).toBe(false);
    expect(pegarCampo(copia, 1, A4, ocupado, false)).toEqual(firma());
  });
});

describe("pegarEnPaginas", () => {
  const copia = copiarCampo(firma(), A4);
  const hojas = [A4, A4, A4, A4, A4];
  it("pega en las páginas que no lo tienen, también en las que tienen otros campos", () => {
    const r = pegarEnPaginas(copia, [1, 2, 3, 4, 5], hojas, [firma(), firma({ pagina: 4 }), firma({ pagina: 2, firmante: "f2" })], 400);
    expect(r.nuevos.map((c) => c.pagina)).toEqual([2, 3, 5]);
    expect(r.yaEstaban).toEqual([1, 4]);
    expect(r.sinCupo).toEqual([]);
  });
  it("deja de pegar al llegar al máximo de campos", () => {
    const r = pegarEnPaginas(copia, [1, 2, 3, 4, 5], hojas, [firma()], 2);
    expect(r.nuevos.map((c) => c.pagina)).toEqual([2, 3]);
    expect(r.sinCupo).toEqual([4, 5]);
  });
  it("ignora páginas que no existen", () =>
    expect(pegarEnPaginas(copia, [2, 9], hojas, [], 400).nuevos.map((c) => c.pagina)).toEqual([2]));
});
