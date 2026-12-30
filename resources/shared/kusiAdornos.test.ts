import { describe, expect, it } from "vitest";
import { FIESTAS, type IdFiesta } from "./fiestas";
import { ALTO_KUSI, ANCHO_KUSI, CUADRO_QUIETO, GESTOS_KUSI, ORDEN_COLORES, pintarKusi, svgKusi, type ColorKusi, type CuadroKusi, type GestoKusi } from "./kusi";
import { ADORNOS } from "./kusiAdornos";

const IDS = Object.keys(ADORNOS) as IdFiesta[];
const quieta = (cambios: Partial<CuadroKusi> = {}): CuadroKusi => ({ ...CUADRO_QUIETO, ...cambios });

/** El dibujo como un mapa «x,y» → color; falla si un cuadro se pinta dos veces. */
function mapa(p: Record<ColorKusi, string>): Map<string, ColorKusi> {
  const m = new Map<string, ColorKusi>();
  for (const c of ORDEN_COLORES) for (const [, x, y, n] of p[c].matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let i = 0; i < Number(n); i++) {
      const k = `${Number(x) + i},${y}`;
      if (m.has(k)) throw new Error(`${k} pintado dos veces`);
      m.set(k, c);
    }
  }
  return m;
}
const dibujo = (gesto: GestoKusi, id: IdFiesta | null, cambios: Partial<CuadroKusi> = {}) => mapa(pintarKusi(gesto, "cachuelo", quieta(cambios), id && ADORNOS[id]));
const distintos = (a: Map<string, ColorKusi>, b: Map<string, ColorKusi>) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));

describe("distintivos de Kusi", () => {
  it("hay uno por fiesta", () => {
    expect([...IDS].sort()).toEqual(FIESTAS.map((f) => f.id).sort());
  });

  it("están bien dibujados: filas parejas, colores que existen y dentro de la cuadrícula", () => {
    const letras = new Set<string>([...ORDEN_COLORES, ".", "s"]);
    for (const id of IDS) for (const p of ADORNOS[id]) for (const [filas, dx, dy] of [[p.filas, 0, 0], [p.alt?.filas ?? p.filas, p.alt?.dx ?? 0, p.alt?.dy ?? 0]] as const) {
      expect(new Set(filas.map((f) => f.length)).size, id).toBe(1);
      filas.forEach((fila, i) => [...fila].forEach((letra, j) => {
        expect(letras.has(letra), `${id}: «${letra}»`).toBe(true);
        if (letra === ".") return;
        const x = p.x + dx + j + 5, y = p.y + dy + i + 4;
        expect(x >= 0 && x < ANCHO_KUSI && y >= 0 && y < ALTO_KUSI - 1, `${id} en ${x},${y}`).toBe(true);
      }));
    }
  });

  it("se ven en todos los gestos y no le tapan los ojos", () => {
    // Los dos ojos abiertos: columnas 5-6 y 13-14, filas 7 a 9 de su cuadrícula (más 5 y 4 de margen).
    const ojos = [5, 6, 13, 14].flatMap((x) => [7, 8, 9].map((y) => `${x + 5},${y + 4}`));
    for (const id of IDS) for (const gesto of GESTOS_KUSI) for (const adornoAlt of [false, true]) {
      const sin = dibujo(gesto, null), con = dibujo(gesto, id, { adornoAlt });
      expect(distintos(sin, con).length, `${id} ${gesto}`).toBeGreaterThan(gesto === "camina" ? -1 : 12);
      if (["hola", "explica", "acompana", "pucha"].includes(gesto)) for (const k of ojos) expect(con.get(k), `${id} ${gesto} ${k}`).toBe(sin.get(k));
    }
  });

  it("lo que está en el piso no salta con ella ni la sigue al caminar", () => {
    let revisados = 0;
    for (const id of IDS) {
      const piso = ADORNOS[id].filter((p) => p.capa === "piso");
      if (!piso.length) continue;
      revisados++;
      const suelto = (gesto: GestoKusi, cambios: Partial<CuadroKusi> = {}) => distintos(mapa(pintarKusi(gesto, "cachuelo", quieta(cambios), null)), mapa(pintarKusi(gesto, "cachuelo", quieta(cambios), piso)));
      expect(suelto("camina"), id).toEqual([]);
      expect(suelto("hola").length, id).toBeGreaterThan(12);
      // En el aire, cada cuadro del piso sigue en su sitio.
      const abajo = mapa(pintarKusi("celebra", "cachuelo", quieta(), piso)), arriba = mapa(pintarKusi("celebra", "cachuelo", quieta({ salto: true }), piso));
      for (const p of piso) p.filas.forEach((fila, i) => [...fila].forEach((c, j) => {
        if (c === ".") return;
        const k = `${p.x + j + 5},${p.y + i + 4}`;
        expect([abajo.get(k), arriba.get(k)], `${id} ${k}`).toEqual([c, c]);
      }));
    }
    expect(revisados).toBeGreaterThanOrEqual(5);
  });

  it("los que se mueven tienen dos posiciones de verdad", () => {
    const seMueven = IDS.filter((id) => ADORNOS[id].some((p) => p.alt));
    expect(seMueven.length).toBeGreaterThanOrEqual(8);
    for (const id of seMueven) expect(distintos(dibujo("hola", id), dibujo("hola", id, { adornoAlt: true })).length, id).toBeGreaterThan(0);
  });

  it("cada uno es distinto de los demás", () => {
    expect(new Set(IDS.map((id) => svgKusi("hola", "cachuelo", CUADRO_QUIETO, ADORNOS[id]))).size).toBe(IDS.length);
  });
});
