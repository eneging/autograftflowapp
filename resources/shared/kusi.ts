/**
 * Kusi, la vicuña que acompaña en Cachuelo y en AutograFlow, en pixel art.
 *
 * Se dibuja sobre una cuadrícula de 30×33 cuadros. Primero van las formas, después un contorno automático de un cuadro
 * alrededor de todo lo pintado y al final los detalles (bufanda, brazos, ojos, boca y extras de cada gesto). El
 * resultado es un trazo SVG por color, hecho de cuadros de 1×1, que se ve nítido a cualquier tamaño con
 * shape-rendering="crispEdges". No usa el DOM: lo usan los componentes, el CSS (como imagen) y las pruebas.
 */

export type GestoKusi = "hola" | "explica" | "piensa" | "celebra" | "pucha" | "duerme";
/** La bufanda cambia según dónde está: lima en Cachuelo, azul en AutograFlow. */
export type ZonaKusi = "cachuelo" | "autograflow";
export type ColorKusi = "H" | "K" | "O" | "D" | "T" | "R" | "C" | "W" | "P" | "L" | "G" | "A" | "B" | "S" | "Q";

/** Qué cambia de un cuadro de la animación a otro. */
export interface CuadroKusi {
  parpadeo: boolean;
  hablando: boolean;
  /** Brazo en su segunda posición (saludo o señal). */
  brazoAlt: boolean;
  /** En el aire, al celebrar. */
  salto: boolean;
  confetiAlt: boolean;
  /** Cuántas burbujas de pensamiento se ven (1 a 3). */
  pensamientos: number;
  /** Cuántas zetas se ven al dormir (1 o 2). */
  zetas: number;
  gotaBaja: boolean;
}

export const ANCHO_KUSI = 30;
export const ALTO_KUSI = 33;
/** Cada cuánto avanza la animación. */
export const TICK_KUSI_MS = 200;
/** Ticks que dura el gesto animado al aparecer o al cambiar de gesto (después solo parpadea). */
export const TICKS_ACTIVA = 20;
/** Ticks que mueve la boca al empezar a hablar. */
export const TICKS_HABLA = 8;
/** Parpadea una vez cada tantos ticks. */
export const TICKS_PARPADEO = 18;

export const GESTOS_KUSI: readonly GestoKusi[] = ["hola", "explica", "piensa", "celebra", "pucha", "duerme"];

/** Orden en que se pintan los colores (la sombra primero, el gris de pensar al final). */
export const ORDEN_COLORES: readonly ColorKusi[] = ["H", "K", "O", "D", "T", "R", "C", "W", "P", "L", "G", "A", "B", "S", "Q"];

export const COLORES_KUSI: Readonly<Record<ColorKusi, string>> = {
  H: "#19251b", // sombra (con opacidad)
  K: "#19251b", // contorno, ojos y boca
  O: "#ff9867", // pelaje, el naranja de Cachuelo
  D: "#f07c4a", // patas de atrás
  T: "#ffb48f", // copete
  R: "#ffd3bd", // dentro de las orejas
  C: "#fff1e6", // hocico y pecho
  W: "#ffffff", // brillo de los ojos
  P: "#ff6b5b", // cachetes y lengua
  L: "#c8f169", // bufanda de Cachuelo
  G: "#8fbf2f", // rayas de la bufanda de Cachuelo
  A: "#2383e2", // bufanda de AutograFlow
  B: "#a9d0f7", // rayas de la bufanda de AutograFlow
  S: "#8ec5ff", // gota de «¡pucha!»
  Q: "#8b958c", // burbujas de pensar y zetas
};
export const OPACIDAD_SOMBRA = 0.14;

/** Para lectores de pantalla: «Kusi, la vicuña, saludando». */
export const ACCION_KUSI: Readonly<Record<GestoKusi, string>> = {
  hola: "saludando",
  explica: "explicando y señalando",
  piensa: "pensando",
  celebra: "celebrando",
  pucha: "preocupada",
  duerme: "descansando",
};

export const esGestoKusi = (v: unknown): v is GestoKusi => typeof v === "string" && (GESTOS_KUSI as readonly string[]).includes(v);

export const etiquetaKusi = (gesto: GestoKusi) => `Kusi, la vicuña, ${ACCION_KUSI[gesto]}`;

/** Kusi quieta: sin parpadear, con todas las burbujas y zetas a la vista (para movimiento reducido y para imágenes). */
export const CUADRO_QUIETO: Readonly<CuadroKusi> = Object.freeze({
  parpadeo: false,
  hablando: false,
  brazoAlt: false,
  salto: false,
  confetiAlt: false,
  pensamientos: 3,
  zetas: 2,
  gotaBaja: false,
});

const HABLAN: ReadonlySet<GestoKusi> = new Set<GestoKusi>(["hola", "explica", "celebra"]);

/**
 * El cuadro que toca `t` ticks después de que Kusi apareció o cambió de gesto. Los primeros TICKS_ACTIVA mueve el
 * gesto completo (y habla los primeros TICKS_HABLA); después se queda en su pose y solo parpadea. `desfase` corre el
 * parpadeo para que dos Kusis en la misma pantalla no parpadeen a la vez.
 */
export function cuadroKusi(gesto: GestoKusi, t: number, mover = true, desfase = 0): CuadroKusi {
  if (!mover || t < 0) return { ...CUADRO_QUIETO };
  const activa = t < TICKS_ACTIVA;
  const fase = (n: number) => Math.floor(t / n) % 2 === 1;
  return {
    parpadeo: (t + desfase) % TICKS_PARPADEO === TICKS_PARPADEO - 1,
    hablando: HABLAN.has(gesto) && t < TICKS_HABLA && t % 2 === 1,
    brazoAlt: activa && fase(gesto === "explica" ? 3 : 2),
    salto: activa && gesto === "celebra" && fase(2),
    confetiAlt: activa && fase(2),
    pensamientos: activa ? [1, 2, 3, 3][Math.floor(t / 3) % 4] : 3,
    zetas: activa ? (fase(4) ? 2 : 1) : 2,
    gotaBaja: activa && fase(3),
  };
}

/** Una clave corta del cuadro, para saber si cambió algo y no volver a pintar. */
export const claveCuadro = (c: CuadroKusi) =>
  `${+c.parpadeo}${+c.hablando}${+c.brazoAlt}${+c.salto}${+c.confetiAlt}${c.pensamientos}${c.zetas}${+c.gotaBaja}`;

type Fila = readonly [y: number, desde: number, hasta: number];
type Tramo = readonly [desde: number, hasta: number];
const repetir = (r: Tramo, n: number): Tramo[] => Array.from({ length: n }, () => r);

/** El brazo que saluda (de la punta a la raíz, junto a la pata de adelante) y su segunda posición. */
const SALUDA: readonly Fila[] = [[16, 18, 19], [17, 17, 18], [18, 16, 17], [19, 15, 16], [20, 14, 15], [21, 13, 14]];
const SALUDA2: readonly Fila[] = [[15, 16, 17], [16, 16, 17], [17, 16, 17], [18, 15, 16], [19, 15, 16], [20, 14, 15], [21, 13, 14]];
const espejo = (filas: readonly Fila[]): Fila[] => filas.map(([y, a, b]) => [y, 19 - b, 19 - a] as const);
const punta = (filas: readonly Fila[]): [number, number][] => {
  const [y, a, b] = filas[0];
  return Array.from({ length: b - a + 1 }, (_, i) => [a + i, y]);
};

type Ojos = "abiertos" | "arriba" | "felices" | "cerrados";
type Boca = "sonrisa" | "abierta" | "o" | "ondulada" | "dormida";
const CARA: Readonly<Record<GestoKusi, readonly [Ojos, Boca]>> = {
  hola: ["abiertos", "sonrisa"],
  explica: ["abiertos", "abierta"],
  piensa: ["arriba", "o"],
  celebra: ["felices", "abierta"],
  pucha: ["abiertos", "ondulada"],
  duerme: ["cerrados", "dormida"],
};
const CONFETI_A: readonly (readonly [number, number, ColorKusi])[] = [
  [-4, 3, "L"], [-3, 4, "L"], [21, 1, "A"], [22, 2, "A"], [-4, 10, "O"], [23, 9, "L"], [-3, 18, "P"], [23, 16, "O"], [9, -3, "P"],
];
const CONFETI_B: readonly (readonly [number, number, ColorKusi])[] = [
  [-3, 5, "L"], [-2, 6, "L"], [22, 3, "A"], [23, 4, "A"], [-4, 12, "O"], [23, 11, "L"], [-4, 20, "P"], [22, 18, "O"], [11, -2, "P"],
];

/**
 * Pinta a Kusi y devuelve, por color, el trazo SVG de sus cuadros («M x y h n v1 h-n z» por cada tramo seguido del
 * mismo color en una fila). Un color que no se usa queda vacío.
 */
export function pintarKusi(gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO): Record<ColorKusi, string> {
  const W = ANCHO_KUSI, H = ALTO_KUSI, ox = 5, oy = cuadro.salto ? 3 : 4;
  const g: (ColorKusi | null)[][] = Array.from({ length: H }, () => new Array<ColorKusi | null>(W).fill(null));
  const dentro = (gx: number, gy: number) => gx >= 0 && gx < W && gy >= 0 && gy < H;
  const P = (x: number, y: number, c: ColorKusi) => {
    if (dentro(x + ox, y + oy)) g[y + oy][x + ox] = c;
  };
  const F = (y0: number, tramos: readonly Tramo[], c: ColorKusi) =>
    tramos.forEach(([a, b], i) => {
      for (let x = a; x <= b; x++) P(x, y0 + i, c);
    });
  const bufanda: ColorKusi = zona === "autograflow" ? "A" : "L";
  const raya: ColorKusi = zona === "autograflow" ? "B" : "G";
  const pata = gesto === "hola" ? "saluda" : gesto === "explica" ? "apunta" : gesto === "celebra" ? "arriba" : null;

  // Orejas, cabeza, copete, hocico, cuello, cuerpo, patas, pecho y bufanda.
  F(0, repetir([5, 6], 6), "O"); F(0, repetir([13, 14], 6), "O");
  F(1, repetir([6, 6], 4), "R"); F(1, repetir([13, 13], 4), "R");
  F(5, [[5, 14], [4, 15], [3, 16], [3, 16], [3, 16], [3, 16], [3, 16], [4, 15], [5, 14]], "O");
  F(4, [[8, 11], [7, 12]], "T");
  F(10, [[7, 12], [6, 13], [6, 13], [6, 13], [7, 12]], "C");
  F(15, repetir([6, 13], 5), "O");
  F(19, [[4, 15], [2, 17], [1, 18], [1, 18], [2, 17]], "O");
  F(24, repetir([2, 3], 3), "D"); F(24, repetir([16, 17], 3), "D");
  if (pata !== "arriba") F(24, repetir([5, 6], 3), "O");
  if (!pata) F(24, repetir([13, 14], 3), "O");
  F(17, [[7, 12], [7, 12], [8, 11], [8, 11], [9, 10]], "C");
  F(15, [[5, 14], [5, 14]], bufanda);

  // Contorno: todo cuadro vacío que toca algo pintado.
  const lleno = (gy: number, gx: number) => dentro(gx, gy) && g[gy][gx] !== null;
  const borde: [number, number][] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!g[y][x] && (lleno(y, x + 1) || lleno(y, x - 1) || lleno(y + 1, x) || lleno(y - 1, x))) borde.push([x, y]);
    }
  }
  for (const [x, y] of borde) g[y][x] = "K";

  // Rayas y punta de la bufanda, y pezuñas.
  for (let x = 6; x <= 14; x += 2) P(x, 16, raya);
  F(17, repetir([12, 13], 3), bufanda); P(12, 19, raya); P(13, 19, raya);
  P(2, 26, "K"); P(3, 26, "K"); P(16, 26, "K"); P(17, 26, "K");
  if (pata !== "arriba") { P(5, 26, "K"); P(6, 26, "K"); }
  if (!pata) { P(13, 26, "K"); P(14, 26, "K"); }

  // Brazos por delante del cuerpo, con su propio contorno (que no tapa el cuerpo desde la raíz para abajo).
  const brazo = (filas: readonly Fila[], pezuna: readonly (readonly [number, number])[]) => {
    const en = new Set<string>();
    for (const [y, a, b] of filas) for (let x = a; x <= b; x++) en.add(`${x},${y}`);
    const raiz = Math.max(...filas.map(([y]) => y));
    for (const k of en) {
      const [x, y] = k.split(",").map(Number);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy;
        if (en.has(`${nx},${ny}`)) continue;
        const hay = dentro(nx + ox, ny + oy) ? g[ny + oy][nx + ox] : null;
        if (ny >= raiz && hay === "O") continue;
        P(nx, ny, "K");
      }
    }
    for (const [y, a, b] of filas) for (let x = a; x <= b; x++) P(x, y, "O");
    for (const [x, y] of pezuna) P(x, y, "K");
  };
  if (pata === "saluda") {
    const b = cuadro.brazoAlt ? SALUDA2 : SALUDA;
    brazo(b, punta(b));
  }
  if (pata === "apunta") {
    const xf = cuadro.brazoAlt ? 21 : 20;
    brazo([[20, 14, xf], [21, 14, xf]], [[xf, 20], [xf, 21]]);
  }
  if (pata === "arriba") {
    brazo(SALUDA, punta(SALUDA));
    const iz = espejo(SALUDA);
    brazo(iz, punta(iz));
  }

  // Cachetes y nariz.
  P(3, 10, "P"); P(4, 10, "P"); P(15, 10, "P"); P(16, 10, "P");
  P(8, 11, "K"); P(11, 11, "K");

  const [ojos, boca] = CARA[gesto];
  const ojosAhora: Ojos = cuadro.parpadeo && ojos !== "felices" && ojos !== "cerrados" ? "cerrados" : ojos;
  if (ojosAhora === "abiertos") { F(7, repetir([5, 6], 3), "K"); F(7, repetir([13, 14], 3), "K"); P(6, 7, "W"); P(14, 7, "W"); }
  if (ojosAhora === "arriba") { F(6, repetir([5, 6], 2), "K"); F(6, repetir([13, 14], 2), "K"); P(6, 6, "W"); P(14, 6, "W"); }
  if (ojosAhora === "felices") { P(4, 9, "K"); P(5, 8, "K"); P(6, 8, "K"); P(7, 9, "K"); P(12, 9, "K"); P(13, 8, "K"); P(14, 8, "K"); P(15, 9, "K"); }
  if (ojosAhora === "cerrados") { F(9, [[4, 7]], "K"); F(9, [[12, 15]], "K"); }

  const bocaAhora: Boca = cuadro.hablando ? (boca === "abierta" ? "sonrisa" : "abierta") : boca;
  if (bocaAhora === "sonrisa") { P(8, 12, "K"); P(11, 12, "K"); P(9, 13, "K"); P(10, 13, "K"); }
  if (bocaAhora === "abierta") { F(12, [[8, 11], [9, 10]], "K"); P(9, 13, "P"); P(10, 13, "P"); }
  if (bocaAhora === "o") F(12, [[9, 10], [9, 10]], "K");
  if (bocaAhora === "ondulada") { P(7, 13, "K"); P(8, 12, "K"); P(9, 13, "K"); P(10, 12, "K"); P(11, 13, "K"); P(12, 12, "K"); }
  if (bocaAhora === "dormida") F(13, [[9, 10]], "K");

  if (gesto === "pucha") {
    P(3, 5, "K"); P(4, 4, "K"); P(15, 4, "K"); P(16, 5, "K");
    F(cuadro.gotaBaja ? 3 : 2, [[19, 19], [18, 20], [18, 20], [19, 19]], "S");
  }
  if (gesto === "piensa") {
    P(18, 3, "Q");
    if (cuadro.pensamientos >= 2) F(0, repetir([20, 21], 2), "Q");
    if (cuadro.pensamientos >= 3) F(-3, repetir([22, 24], 3), "Q");
  }
  if (gesto === "duerme") {
    F(1, [[17, 21]], "Q"); P(20, 2, "Q"); P(19, 3, "Q"); P(18, 4, "Q"); F(5, [[17, 21]], "Q");
    if (cuadro.zetas >= 2) { F(-4, [[21, 24]], "Q"); P(23, -3, "Q"); P(22, -2, "Q"); F(-1, [[21, 24]], "Q"); }
  }
  if (gesto === "celebra") for (const [x, y, c] of cuadro.confetiAlt ? CONFETI_B : CONFETI_A) P(x, y, c);

  // Sombra en el piso (más corta cuando está en el aire).
  const [s0, s1] = cuadro.salto ? [3, 16] : [1, 18];
  for (let x = s0 + ox; x <= s1 + ox; x++) if (!g[H - 1][x]) g[H - 1][x] = "H";

  const d = Object.fromEntries(ORDEN_COLORES.map((c) => [c, ""])) as Record<ColorKusi, string>;
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const c = g[y][x];
      if (!c) { x++; continue; }
      let n = 1;
      while (x + n < W && g[y][x + n] === c) n++;
      d[c] += `M${x} ${y}h${n}v1h-${n}z`;
      x += n;
    }
  }
  return d;
}

/** Kusi como documento SVG completo (para usarla como imagen, por ejemplo en el CSS). */
export function svgKusi(gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO): string {
  const d = pintarKusi(gesto, zona, cuadro);
  const trazos = ORDEN_COLORES.filter((c) => d[c])
    .map((c) => `<path d="${d[c]}" fill="${COLORES_KUSI[c]}"${c === "H" ? ` fill-opacity="${OPACIDAD_SOMBRA}"` : ""}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ANCHO_KUSI} ${ALTO_KUSI}" shape-rendering="crispEdges">${trazos}</svg>`;
}

/** La misma imagen como data URI, lista para un `url(...)` de CSS o un `src`. */
export const urlKusi = (gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO) =>
  `data:image/svg+xml,${encodeURIComponent(svgKusi(gesto, zona, cuadro))}`;
