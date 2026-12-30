import { describe, expect, it } from "vitest";
import {
  ALTO_KUSI, ANCHO_KUSI, COLORES_KUSI, CUADRO_QUIETO, GESTOS_KUSI, ORDEN_COLORES, TICKS_ACTIVA, TICKS_HABLA, TICKS_OCURRENCIA, TICKS_PARPADEO,
  claveCuadro, cuadroKusi, esGestoKusi, etiquetaKusi, pintarKusi, svgKusi, urlKusi,
  type ColorKusi, type CuadroKusi, type ZonaKusi,
} from "./kusi";

const ZONAS: ZonaKusi[] = ["cachuelo", "autograflow"];
const TRAMO = /M(\d+) (\d+)h(\d+)v1h-(\d+)z/g;

/** Los cuadros de un trazo, como «x,y»; falla si el trazo tiene algo que no sea un tramo bien formado. */
function cuadros(d: string): Set<string> {
  if (d.replace(TRAMO, "") !== "") throw new Error(`trazo con basura: ${d}`);
  const s = new Set<string>();
  for (const m of d.matchAll(TRAMO)) {
    const [x, y, n, n2] = [m[1], m[2], m[3], m[4]].map(Number);
    if (n2 !== n) throw new Error(`tramo que no cierra: ${m[0]}`);
    for (let i = 0; i < n; i++) s.add(`${x + i},${y}`);
  }
  return s;
}

const cuadro = (cambios: Partial<CuadroKusi>): CuadroKusi => ({ ...CUADRO_QUIETO, ...cambios });
const colorEn = (p: Record<ColorKusi, string>, x: number, y: number) =>
  ORDEN_COLORES.find((c) => cuadros(p[c]).has(`${x},${y}`)) ?? null;

describe("Kusi en pixel art", () => {
  it("cada gesto, en cada zona y en cada cuadro de su animación, se pinta dentro de la cuadrícula y sin cuadros repetidos", () => {
    const problemas: string[] = [];
    for (const gesto of GESTOS_KUSI) for (const zona of ZONAS) for (const viva of [false, true]) for (let t = 0; t <= TICKS_ACTIVA + (viva ? TICKS_OCURRENCIA * 6 : TICKS_PARPADEO); t++) {
      const p = pintarKusi(gesto, zona, cuadroKusi(gesto, t, true, 0, viva));
      const vistos = new Set<string>();
      for (const c of ORDEN_COLORES) {
        for (const k of cuadros(p[c])) {
          const [x, y] = k.split(",").map(Number);
          if (x < 0 || x >= ANCHO_KUSI || y < 0 || y >= ALTO_KUSI) problemas.push(`${gesto} ${zona} t=${t}: ${c} fuera en ${k}`);
          if (vistos.has(k)) problemas.push(`${gesto} ${zona} t=${t}: ${k} pintado dos veces`);
          vistos.add(k);
        }
      }
      for (const c of ["K", "O", "C", "P", "H"] as const) if (!p[c]) problemas.push(`${gesto} ${zona} t=${t}: sin ${c}`);
    }
    expect(problemas).toEqual([]);
  });

  it("la bufanda es lima en Cachuelo y azul en AutograFlow", () => {
    for (const gesto of GESTOS_KUSI) {
      const c = pintarKusi(gesto, "cachuelo");
      const a = pintarKusi(gesto, "autograflow");
      // (10, 19) es el centro de la bufanda: x = 5 + 5, y = 15 + 4.
      expect(colorEn(c, 10, 19), gesto).toBe("L");
      expect(colorEn(a, 10, 19), gesto).toBe("A");
      expect(colorEn(c, 11, 20), gesto).toBe("G");
      expect(colorEn(a, 11, 20), gesto).toBe("B");
      if (gesto !== "celebra") { // el confeti usa lima y azul en las dos zonas
        expect(a.L + a.G, gesto).toBe("");
        expect(c.A + c.B, gesto).toBe("");
      }
    }
  });

  it("parpadea con los ojos abiertos, pero no cuando ya los tiene cerrados o felices", () => {
    for (const gesto of ["hola", "explica", "piensa", "pucha"] as const) {
      const abierta = pintarKusi(gesto, "cachuelo");
      const cerrada = pintarKusi(gesto, "cachuelo", cuadro({ parpadeo: true }));
      expect(abierta.W, gesto).not.toBe("");
      expect(cerrada.W, gesto).toBe("");
      expect(cerrada.K, gesto).not.toBe(abierta.K);
    }
    for (const gesto of ["celebra", "duerme"] as const) {
      expect(pintarKusi(gesto, "cachuelo", cuadro({ parpadeo: true })), gesto).toEqual(pintarKusi(gesto, "cachuelo"));
    }
  });

  it("al hablar abre y cierra la boca", () => {
    const sonrie = pintarKusi("hola", "cachuelo");
    const habla = pintarKusi("hola", "cachuelo", cuadro({ hablando: true }));
    expect(cuadros(habla.P).size).toBeGreaterThan(cuadros(sonrie.P).size); // se le ve la lengua
    const explica = pintarKusi("explica", "cachuelo");
    const explicaHabla = pintarKusi("explica", "cachuelo", cuadro({ hablando: true }));
    expect(cuadros(explicaHabla.P).size).toBeLessThan(cuadros(explica.P).size);
  });

  it("al celebrar salta: todo sube una fila y la sombra se achica", () => {
    for (const confetiAlt of [false, true]) {
      const piso = pintarKusi("celebra", "cachuelo", cuadro({ confetiAlt }));
      const aire = pintarKusi("celebra", "cachuelo", cuadro({ confetiAlt, salto: true }));
      for (const c of ORDEN_COLORES.filter((c) => c !== "H")) {
        const subido = new Set([...cuadros(piso[c])].map((k) => { const [x, y] = k.split(",").map(Number); return `${x},${y - 1}`; }));
        expect(cuadros(aire[c]), c).toEqual(subido);
      }
      expect(cuadros(piso.H).size).toBe(18);
      expect(cuadros(aire.H).size).toBe(14);
    }
  });

  it("cada gesto tiene su detalle: brazo que saluda o señala, burbujas, zetas, gota y confeti", () => {
    const quieta = (g: Parameters<typeof pintarKusi>[0]) => pintarKusi(g, "cachuelo");
    expect(quieta("piensa").Q).not.toBe("");
    expect(quieta("duerme").Q).not.toBe("");
    expect(quieta("pucha").S).not.toBe("");
    expect(quieta("hola").Q + quieta("hola").S).toBe("");
    // El brazo cambia de posición al saludar y al señalar.
    for (const g of ["hola", "explica"] as const) {
      expect(pintarKusi(g, "cachuelo", cuadro({ brazoAlt: true })).O, g).not.toBe(quieta(g).O);
    }
    // Una, dos y tres burbujas al pensar; una o dos zetas al dormir.
    const burbujas = [1, 2, 3].map((n) => cuadros(pintarKusi("piensa", "cachuelo", cuadro({ pensamientos: n })).Q).size);
    expect(burbujas[0]).toBeLessThan(burbujas[1]);
    expect(burbujas[1]).toBeLessThan(burbujas[2]);
    expect(cuadros(pintarKusi("duerme", "cachuelo", cuadro({ zetas: 1 })).Q).size)
      .toBeLessThan(cuadros(pintarKusi("duerme", "cachuelo", cuadro({ zetas: 2 })).Q).size);
    // La gota de «¡pucha!» baja una fila.
    const gota = (gotaBaja: boolean) => [...cuadros(pintarKusi("pucha", "cachuelo", cuadro({ gotaBaja })).S)].map((k) => Number(k.split(",")[1]));
    expect(Math.min(...gota(true))).toBe(Math.min(...gota(false)) + 1);
  });
});

describe("animación de Kusi", () => {
  it("sin movimiento (o antes de aparecer) se queda quieta", () => {
    for (const gesto of GESTOS_KUSI) for (const t of [-3, 0, 1, 7, 17, 50]) {
      expect(cuadroKusi(gesto, t, false), `${gesto} ${t}`).toEqual(CUADRO_QUIETO);
    }
    expect(cuadroKusi("hola", -1)).toEqual(CUADRO_QUIETO);
  });

  it("parpadea una vez cada TICKS_PARPADEO ticks, corrida según su desfase", () => {
    const parpadeos = (desfase: number) =>
      Array.from({ length: TICKS_PARPADEO * 10 }, (_, t) => t).filter((t) => cuadroKusi("hola", t, true, desfase).parpadeo);
    expect(parpadeos(0)).toHaveLength(10);
    expect(parpadeos(0)[0]).toBe(TICKS_PARPADEO - 1);
    expect(parpadeos(5)[0]).toBe(TICKS_PARPADEO - 6);
  });

  it("solo hablan los gestos que dicen algo, y solo al empezar", () => {
    for (const gesto of GESTOS_KUSI) {
      const habla = Array.from({ length: 40 }, (_, t) => t).filter((t) => cuadroKusi(gesto, t).hablando);
      if (gesto === "hola" || gesto === "explica" || gesto === "celebra") expect(habla, gesto).toEqual([1, 3, 5, 7]);
      else expect(habla, gesto).toEqual([]);
      expect(habla.every((t) => t < TICKS_HABLA)).toBe(true);
    }
  });

  it("mueve el gesto completo al aparecer y después vuelve a su pose, donde solo parpadea", () => {
    for (const gesto of GESTOS_KUSI.filter((g) => g !== "camina" && g !== "baila")) {
      const claves = new Set<string>();
      for (let t = 0; t < TICKS_ACTIVA; t++) claves.add(claveCuadro({ ...cuadroKusi(gesto, t), parpadeo: false }));
      expect(claves.size, gesto).toBeGreaterThan(1);
      for (let t = TICKS_ACTIVA; t < TICKS_ACTIVA + 60; t++) {
        expect(claveCuadro({ ...cuadroKusi(gesto, t), parpadeo: false }), `${gesto} ${t}`).toBe(claveCuadro(CUADRO_QUIETO));
      }
    }
    expect(Array.from({ length: TICKS_ACTIVA }, (_, t) => cuadroKusi("celebra", t).salto)).toContain(true);
    expect(Array.from({ length: TICKS_ACTIVA }, (_, t) => cuadroKusi("hola", t).salto)).not.toContain(true);
  });

  it("al caminar y al bailar no para: alterna las patas", () => {
    for (const gesto of ["camina", "baila"] as const) {
      const pasos = Array.from({ length: 80 }, (_, t) => cuadroKusi(gesto, t).paso);
      expect(new Set(pasos), gesto).toEqual(new Set([1, 2]));
      expect(new Set(pasos.slice(60)).size, gesto).toBe(2);
      expect(pintarKusi(gesto, "cachuelo", cuadro({ paso: 1 })), gesto).not.toEqual(pintarKusi(gesto, "cachuelo", cuadro({ paso: 2 })));
    }
  });

  it("viva, en reposo respira y cada tanto mira, mueve una oreja o mastica; siempre igual para el mismo instante", () => {
    const largo = TICKS_ACTIVA + TICKS_OCURRENCIA * 24;
    const cuadros = Array.from({ length: largo }, (_, t) => cuadroKusi("acompana", t, true, 3, true)).slice(TICKS_ACTIVA);
    expect(cuadros).toEqual(Array.from({ length: largo }, (_, t) => cuadroKusi("acompana", t, true, 3, true)).slice(TICKS_ACTIVA));
    for (const [nombre, pasa] of [
      ["respira", (c: CuadroKusi) => c.baja], ["mira a la izquierda", (c: CuadroKusi) => c.miraX === -1], ["mira a la derecha", (c: CuadroKusi) => c.miraX === 1],
      ["mueve una oreja", (c: CuadroKusi) => c.oreja > 0], ["mastica", (c: CuadroKusi) => c.mastica > 0], ["golpea el piso", (c: CuadroKusi) => c.paso > 0], ["parpadea", (c: CuadroKusi) => c.parpadeo],
    ] as const) {
      const veces = cuadros.filter(pasa).length;
      expect(veces, nombre).toBeGreaterThan(0);
      expect(veces, nombre).toBeLessThan(cuadros.length / 2); // está tranquila la mayor parte del tiempo
    }
    // Dormida solo respira y suma zetas.
    const sueno = Array.from({ length: 200 }, (_, t) => cuadroKusi("duerme", TICKS_ACTIVA + t, true, 0, true));
    expect(sueno.some((c) => c.baja) && sueno.some((c) => c.zetas === 1) && sueno.some((c) => c.zetas === 2)).toBe(true);
    expect(sueno.some((c) => c.miraX || c.oreja || c.mastica || c.paso)).toBe(false);
  });

  it("cada cosa que hace se ve en el dibujo", () => {
    const base = pintarKusi("acompana", "cachuelo");
    for (const cambio of [{ baja: true }, { miraX: -1 }, { miraX: 1 }, { miraY: -1 }, { miraY: 1 }, { oreja: 1 }, { oreja: 2 }, { mastica: 1 }, { mastica: 2 }, { paso: 1 }, { paso: 2 }]) {
      expect(pintarKusi("acompana", "cachuelo", cuadro(cambio)), JSON.stringify(cambio)).not.toEqual(base);
    }
  });

  it("de pie a tu lado tiene las cuatro patas en el piso; saludando, levanta una", () => {
    // Las pezuñas: cuadros de contorno en la fila 26 (más 4 de margen), de a dos por pata.
    const pezunas = (g: "acompana" | "hola") => [2, 3, 5, 6, 13, 14, 16, 17].filter((x) => colorEn(pintarKusi(g, "cachuelo"), x + 5, 30) === "K").length;
    expect([pezunas("acompana"), pezunas("hola")]).toEqual([8, 6]);
  });

  it("la clave del cuadro cambia con cada detalle", () => {
    const base = claveCuadro(CUADRO_QUIETO);
    for (const cambio of [{ parpadeo: true }, { hablando: true }, { brazoAlt: true }, { salto: true }, { confetiAlt: true },
      { pensamientos: 1 }, { zetas: 1 }, { gotaBaja: true }, { baja: true }, { miraX: 1 }, { miraY: 1 }, { oreja: 1 }, { mastica: 1 }, { paso: 1 }, { adornoAlt: true }]) {
      expect(claveCuadro(cuadro(cambio)), JSON.stringify(cambio)).not.toBe(base);
    }
  });
});

describe("Kusi como imagen", () => {
  it("es un SVG completo, con un trazo por color usado y la sombra translúcida", () => {
    for (const gesto of GESTOS_KUSI) for (const zona of ZONAS) {
      const svg = svgKusi(gesto, zona);
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 33" shape-rendering="crispEdges">')).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
      expect(svg).not.toMatch(/undefined|NaN|d=""/);
      expect(svg).toContain('fill-opacity="0.14"');
      for (const m of svg.matchAll(/fill="(#[0-9a-f]{6})"/g)) expect(Object.values(COLORES_KUSI)).toContain(m[1]);
    }
  });

  it("como data URI se puede volver a leer", () => {
    const url = urlKusi("pucha", "autograflow");
    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    expect(decodeURIComponent(url.slice("data:image/svg+xml,".length))).toBe(svgKusi("pucha", "autograflow"));
  });

  it("tiene nombre para lectores de pantalla y reconoce sus gestos", () => {
    expect(etiquetaKusi("hola")).toBe("Kusi, la vicuña, saludando");
    expect(etiquetaKusi("pucha")).toBe("Kusi, la vicuña, preocupada");
    expect(GESTOS_KUSI.every(esGestoKusi)).toBe(true);
    for (const v of ["", "vuela", 3, null, undefined]) expect(esGestoKusi(v)).toBe(false);
  });
});
