/**
 * Kusi, la vicuña que acompaña en Cachuelo y en AutograFlow, en pixel art.
 *
 * Se dibuja sobre una cuadrícula de 30×33 cuadros. Primero van las formas, después un contorno automático de un cuadro
 * alrededor de todo lo pintado y al final los detalles (bufanda, brazos, ojos, boca y extras de cada gesto). El
 * resultado es un trazo SVG por color, hecho de cuadros de 1×1, que se ve nítido a cualquier tamaño con
 * shape-rendering="crispEdges". No usa el DOM: lo usan los componentes, el CSS (como imagen) y las pruebas.
 *
 * El distintivo de cada fecha (gorro, corona, lentes…) va encima, sin cambiar a Kusi: sus dibujos están en
 * kusiAdornos.ts y qué fecha toca, en fiestas.ts.
 */

export type GestoKusi = "hola" | "explica" | "piensa" | "celebra" | "pucha" | "duerme" | "camina" | "baila" | "acompana";
/** La bufanda cambia según dónde está: lima en Cachuelo, azul en AutograFlow. */
export type ZonaKusi = "cachuelo" | "autograflow";
/** Las mayúsculas son los colores de Kusi; las minúsculas, los que suman los distintivos de cada fecha. */
export type ColorKusi =
  | "H" | "K" | "O" | "D" | "T" | "R" | "C" | "W" | "P" | "L" | "G" | "A" | "B" | "S" | "Q"
  | "r" | "e" | "y" | "u" | "v" | "j" | "m" | "i" | "n" | "b" | "t" | "g";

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
  /** Respira (o asiente al hablar): de las patas para arriba, todo baja un cuadro. */
  baja: boolean;
  /** Hacia dónde mira: -1 izquierda, 1 derecha. */
  miraX: number;
  /** Hacia dónde mira: -1 arriba, 1 abajo. */
  miraY: number;
  /** La oreja que sacude: 0 ninguna, 1 la izquierda, 2 la derecha. */
  oreja: number;
  /** Mastica, como toda vicuña: 0 no, 1 y 2 a cada lado. */
  mastica: number;
  /** Las patas al caminar o bailar: 0 quietas, 1 y 2 alternadas. */
  paso: number;
  /** La segunda posición del distintivo (la hélice que gira, la llama de la vela…). */
  adornoAlt: boolean;
}

/**
 * Una pieza del distintivo de una fecha: filas de letras (una por cuadro, la del color; «.» deja ver lo de atrás y «s»
 * es la sombra que hace sobre el pelaje). Va con la cabeza y el cuerpo, o quieta en el piso junto a ella.
 */
export interface PiezaAdorno {
  x: number;
  y: number;
  filas: readonly string[];
  /** Segunda posición (adornoAlt): otras filas o un corrimiento. */
  alt?: { filas?: readonly string[]; dx?: number; dy?: number };
  /** «encima» (por defecto): delante de todo. «cara»: detrás de los ojos y la boca. «piso»: no salta ni respira con ella. */
  capa?: "encima" | "cara" | "piso";
}
export type AdornoKusi = readonly PiezaAdorno[];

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
/** En reposo, cada tantos ticks se le ocurre algo (mirar a un lado, mover una oreja, masticar, repetir su gesto). */
export const TICKS_OCURRENCIA = 28;

export const GESTOS_KUSI: readonly GestoKusi[] = ["hola", "explica", "piensa", "celebra", "pucha", "duerme", "camina", "baila", "acompana"];

/** Orden en que se pintan los colores (la sombra primero; después de Kusi, los de los distintivos). */
export const ORDEN_COLORES: readonly ColorKusi[] = ["H", "K", "O", "D", "T", "R", "C", "W", "P", "L", "G", "A", "B", "S", "Q",
  "r", "e", "y", "u", "v", "j", "m", "i", "n", "b", "t", "g"];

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
  r: "#e63946", // rojo
  e: "#b3232f", // rojo en sombra
  y: "#ffd23f", // amarillo y dorado
  u: "#e39b12", // dorado en sombra
  v: "#4caf50", // verde de hojas
  j: "#2b7a3a", // verde en sombra
  m: "#8e5bd0", // morado
  i: "#c9a7ff", // lila
  n: "#ff8fb3", // rosa
  b: "#8b5a2b", // marrón
  t: "#e8b878", // paja y mimbre
  g: "#cfd6d1", // gris claro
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
  camina: "caminando",
  baila: "bailando",
  acompana: "a tu lado",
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
  baja: false,
  miraX: 0,
  miraY: 0,
  oreja: 0,
  mastica: 0,
  paso: 0,
  adornoAlt: false,
});

const HABLAN: ReadonlySet<GestoKusi> = new Set<GestoKusi>(["hola", "explica", "celebra"]);
/** Los gestos que se mueven todo el tiempo que duran (los demás, solo al empezar). */
const SIN_PARAR: ReadonlySet<GestoKusi> = new Set<GestoKusi>(["camina", "baila"]);

/** Un número que parece al azar pero siempre es el mismo para el mismo `n` (así la animación se puede probar). */
const azar = (n: number) => {
  let h = Math.imul(n + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};

/** Lo que se le puede ocurrir en reposo; las repetidas salen más seguido. */
const OCURRENCIAS = ["mira", "oreja", "mastica", "gesto", "mira", "oreja"] as const;

/** Kusi en reposo: respira siempre y, una vez cada TICKS_OCURRENCIA, hace algo cortito. `s` son los ticks en reposo. */
function vidaKusi(gesto: GestoKusi, s: number, desfase: number): Partial<CuadroKusi> {
  if (gesto === "duerme") return { baja: Math.floor(s / 8) % 2 === 1, zetas: Math.floor(s / 6) % 2 ? 2 : 1 };
  const respira = { baja: (s + desfase) % 12 >= 8 };
  const vuelta = Math.floor(s / TICKS_OCURRENCIA), k = s % TICKS_OCURRENCIA - 6;
  if (k < 0) return respira; // primero un rato tranquila
  const cual = OCURRENCIAS[azar(vuelta * 97 + desfase) % OCURRENCIAS.length], par = Math.floor(k / 2) % 2;
  if (cual === "mira" && k < 12) return { ...respira, miraX: k < 6 ? -1 : 1 };
  if (cual === "oreja" && k < 6) return { ...respira, oreja: par ? 0 : 1 + (vuelta + desfase) % 2 };
  if (cual === "mastica" && k < 14 && (gesto === "hola" || gesto === "explica" || gesto === "acompana")) return { ...respira, mastica: 1 + par };
  if (cual === "gesto" && k < 8 && gesto === "acompana") return { ...respira, paso: par }; // golpea el piso con las patas
  if (cual === "gesto" && k < 8) return { ...respira, brazoAlt: par === 1, confetiAlt: par === 1, salto: gesto === "celebra" && par === 1, gotaBaja: par === 1 };
  return respira;
}

/**
 * El cuadro que toca `t` ticks después de que Kusi apareció o cambió de gesto. Los primeros TICKS_ACTIVA mueve el
 * gesto completo (y habla los primeros TICKS_HABLA); después se queda en su pose y solo parpadea o, si está `viva`,
 * respira y cada tanto se le ocurre algo. Al caminar y al bailar no para. `desfase` corre todo para que dos Kusis en
 * la misma pantalla no se muevan a la vez.
 */
export function cuadroKusi(gesto: GestoKusi, t: number, mover = true, desfase = 0, viva = false): CuadroKusi {
  if (!mover || t < 0) return { ...CUADRO_QUIETO };
  const sigue = SIN_PARAR.has(gesto);
  const activa = sigue || t < TICKS_ACTIVA;
  const fase = (n: number) => Math.floor(t / n) % 2 === 1;
  return {
    ...CUADRO_QUIETO,
    parpadeo: (t + desfase) % TICKS_PARPADEO === TICKS_PARPADEO - 1,
    hablando: HABLAN.has(gesto) && t < TICKS_HABLA && t % 2 === 1,
    brazoAlt: activa && fase(gesto === "explica" ? 3 : 2),
    salto: activa && gesto === "celebra" && fase(2),
    confetiAlt: activa && fase(2),
    pensamientos: activa ? [1, 2, 3, 3][Math.floor(t / 3) % 4] : 3,
    zetas: activa ? (fase(4) ? 2 : 1) : 2,
    gotaBaja: activa && fase(3),
    baja: sigue && t % 2 === 1,
    paso: sigue ? 1 + Math.floor(t / (gesto === "baila" ? 2 : 1)) % 2 : 0,
    ...(viva && !activa ? vidaKusi(gesto, t - TICKS_ACTIVA, desfase) : {}),
    adornoAlt: viva && fase(2),
  };
}

/** Una clave corta del cuadro, para saber si cambió algo y no volver a pintar. */
export const claveCuadro = (c: CuadroKusi) =>
  [+c.parpadeo, +c.hablando, +c.brazoAlt, +c.salto, +c.confetiAlt, c.pensamientos, c.zetas, +c.gotaBaja, +c.baja, c.miraX, c.miraY, c.oreja, c.mastica, c.paso, +c.adornoAlt].join();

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
type Boca = "sonrisa" | "abierta" | "o" | "ondulada" | "dormida" | "mastica1" | "mastica2";
const CARA: Readonly<Record<GestoKusi, readonly [Ojos, Boca]>> = {
  hola: ["abiertos", "sonrisa"],
  explica: ["abiertos", "abierta"],
  piensa: ["arriba", "o"],
  celebra: ["felices", "abierta"],
  pucha: ["abiertos", "ondulada"],
  duerme: ["cerrados", "dormida"],
  camina: ["abiertos", "sonrisa"],
  baila: ["felices", "abierta"],
  acompana: ["abiertos", "sonrisa"],
};
const CONFETI_A: readonly (readonly [number, number, ColorKusi])[] = [
  [-4, 3, "L"], [-3, 4, "L"], [21, 1, "A"], [22, 2, "A"], [-4, 10, "O"], [23, 9, "L"], [-3, 18, "P"], [23, 16, "O"], [9, -3, "P"],
];
const CONFETI_B: readonly (readonly [number, number, ColorKusi])[] = [
  [-3, 5, "L"], [-2, 6, "L"], [22, 3, "A"], [23, 4, "A"], [-4, 12, "O"], [23, 11, "L"], [-4, 20, "P"], [22, 18, "O"], [11, -2, "P"],
];
/** Las notas musicales de cuando baila (se turnan). */
const NOTA: readonly (readonly [number, number])[] = [[1, 0], [2, 0], [1, 1], [1, 2], [0, 3], [1, 3]];

/**
 * Pinta a Kusi y devuelve, por color, el trazo SVG de sus cuadros («M x y h n v1 h-n z» por cada tramo seguido del
 * mismo color en una fila). Un color que no se usa queda vacío. `adorno` es el distintivo de la fecha, si lo hay.
 */
export function pintarKusi(gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO, adorno: AdornoKusi | null = null): Record<ColorKusi, string> {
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
  const pata = gesto === "hola" ? "saluda" : gesto === "explica" ? "apunta" : gesto === "celebra" || gesto === "baila" ? "arriba" : null;
  /** Las filas del distintivo de una capa; con `alto` se corrige la altura (el piso no salta con ella). */
  const adornar = (capa: "encima" | "cara" | "piso", alto = 0) => {
    for (const p of adorno ?? []) {
      if ((p.capa ?? "encima") !== capa) continue;
      const alt = cuadro.adornoAlt ? p.alt : undefined;
      (alt?.filas ?? p.filas).forEach((fila, i) => {
        for (let j = 0; j < fila.length; j++) {
          if (fila[j] === ".") continue;
          const x = p.x + (alt?.dx ?? 0) + j, y = p.y + (alt?.dy ?? 0) + i + alto;
          if (fila[j] !== "s") P(x, y, fila[j] as ColorKusi);
          else if (dentro(x + ox, y + oy) && g[y + oy][x + ox] === "O") P(x, y, "D");
        }
      });
    }
  };

  // Orejas, cabeza, copete, hocico, cuello, cuerpo, patas, pecho y bufanda. La oreja que sacude dobla la punta hacia afuera.
  const izq = cuadro.oreja === 1 ? 1 : 0, der = cuadro.oreja === 2 ? 1 : 0;
  F(0, repetir([5 - izq, 6 - izq], 2), "O"); F(2, repetir([5, 6], 4), "O");
  F(0, repetir([13 + der, 14 + der], 2), "O"); F(2, repetir([13, 14], 4), "O");
  P(6 - izq, 1, "R"); F(2, repetir([6, 6], 3), "R"); P(13 + der, 1, "R"); F(2, repetir([13, 13], 3), "R");
  F(5, [[5, 14], [4, 15], [3, 16], [3, 16], [3, 16], [3, 16], [3, 16], [4, 15], [5, 14]], "O");
  F(4, [[8, 11], [7, 12]], "T");
  F(10, [[7, 12], [6, 13], [6, 13], [6, 13], [7, 12]], "C");
  F(15, repetir([6, 13], 5), "O");
  F(19, [[4, 15], [2, 17], [1, 18], [1, 18], [2, 17]], "O");
  // Las patas: al caminar levanta una de cada lado; las que ocupa de brazo no se dibujan abajo.
  const patas: readonly (readonly [x: number, color: ColorKusi, paso: number])[] = [
    [2, "D", 1], [16, "D", 2], ...(pata !== "arriba" ? [[5, "O", 2] as const] : []), ...(!pata ? [[13, "O", 1] as const] : []),
  ];
  const largo = (paso: number) => (cuadro.paso === paso ? 2 : 3);
  for (const [x, color, paso] of patas) F(24, repetir([x, x + 1], largo(paso)), color);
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
  for (const [x, , paso] of patas) F(23 + largo(paso), [[x, x + 1]], "K");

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
    // Al bailar, los brazos van de un lado al otro.
    const baila = gesto === "baila";
    const de = baila && cuadro.brazoAlt ? SALUDA2 : SALUDA, iz = espejo(baila && !cuadro.brazoAlt ? SALUDA2 : SALUDA);
    brazo(de, punta(de));
    brazo(iz, punta(iz));
  }

  // Cachetes, nariz y lo que va detrás de los ojos (un antifaz, unos lentes).
  P(3, 10, "P"); P(4, 10, "P"); P(15, 10, "P"); P(16, 10, "P");
  adornar("cara");
  P(8, 11, "K"); P(11, 11, "K");

  const [ojos, boca] = CARA[gesto];
  const ojosAhora: Ojos = cuadro.parpadeo && ojos !== "felices" && ojos !== "cerrados" ? "cerrados" : ojos;
  const mx = cuadro.miraX, my = cuadro.miraY;
  if (ojosAhora === "abiertos") { F(7 + my, repetir([5 + mx, 6 + mx], 3), "K"); F(7 + my, repetir([13 + mx, 14 + mx], 3), "K"); P(6 + mx, 7 + my, "W"); P(14 + mx, 7 + my, "W"); }
  if (ojosAhora === "arriba") { F(6, repetir([5 + mx, 6 + mx], 2), "K"); F(6, repetir([13 + mx, 14 + mx], 2), "K"); P(6 + mx, 6, "W"); P(14 + mx, 6, "W"); }
  if (ojosAhora === "felices") { P(4, 9, "K"); P(5, 8, "K"); P(6, 8, "K"); P(7, 9, "K"); P(12, 9, "K"); P(13, 8, "K"); P(14, 8, "K"); P(15, 9, "K"); }
  if (ojosAhora === "cerrados") { F(9, [[4, 7]], "K"); F(9, [[12, 15]], "K"); }

  const bocaAhora: Boca = cuadro.hablando ? (boca === "abierta" ? "sonrisa" : "abierta") : cuadro.mastica ? (cuadro.mastica === 1 ? "mastica1" : "mastica2") : boca;
  if (bocaAhora === "sonrisa") { P(8, 12, "K"); P(11, 12, "K"); P(9, 13, "K"); P(10, 13, "K"); }
  if (bocaAhora === "abierta") { F(12, [[8, 11], [9, 10]], "K"); P(9, 13, "P"); P(10, 13, "P"); }
  if (bocaAhora === "o") F(12, [[9, 10], [9, 10]], "K");
  if (bocaAhora === "ondulada") { P(7, 13, "K"); P(8, 12, "K"); P(9, 13, "K"); P(10, 12, "K"); P(11, 13, "K"); P(12, 12, "K"); }
  if (bocaAhora === "dormida") F(13, [[9, 10]], "K");
  if (bocaAhora === "mastica1") F(13, [[8, 9]], "K");
  if (bocaAhora === "mastica2") F(13, [[10, 11]], "K");
  if (gesto === "pucha") { P(3, 5, "K"); P(4, 4, "K"); P(15, 4, "K"); P(16, 5, "K"); }
  adornar("encima");

  // Respira: todo lo que está sobre las patas baja un cuadro (la panza se achata). Lo que flota y lo del piso, no.
  if (cuadro.baja) {
    for (let y = 23 + oy; y > 0; y--) g[y] = g[y - 1];
    g[0] = new Array<ColorKusi | null>(W).fill(null);
  }
  if (gesto !== "camina") adornar("piso", 4 - oy); // lo que está en el piso no camina con ella

  if (gesto === "pucha") F(cuadro.gotaBaja ? 3 : 2, [[19, 19], [18, 20], [18, 20], [19, 19]], "S");
  if (gesto === "piensa") {
    P(18, 3, "Q");
    if (cuadro.pensamientos >= 2) F(0, repetir([20, 21], 2), "Q");
    if (cuadro.pensamientos >= 3) F(-3, repetir([22, 24], 3), "Q");
  }
  if (gesto === "duerme") {
    F(1, [[17, 21]], "Q"); P(20, 2, "Q"); P(19, 3, "Q"); P(18, 4, "Q"); F(5, [[17, 21]], "Q");
    if (cuadro.zetas >= 2) { F(-4, [[21, 24]], "Q"); P(23, -3, "Q"); P(22, -2, "Q"); F(-1, [[21, 24]], "Q"); }
  }
  /** Confeti y notas: solo donde no hay nada (un gorro alto queda delante). */
  const flota = (x: number, y: number, c: ColorKusi) => { if (dentro(x + ox, y + oy) && !g[y + oy][x + ox]) P(x, y, c); };
  if (gesto === "celebra") for (const [x, y, c] of cuadro.confetiAlt ? CONFETI_B : CONFETI_A) flota(x, y, c);
  if (gesto === "baila") {
    const [a, b] = cuadro.brazoAlt ? [1, -1] : [0, 0];
    for (const [x, y] of NOTA) { flota(-5 + x, 5 + y + a, bufanda); flota(20 + x, 3 + y + b, "P"); }
  }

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
export function svgKusi(gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO, adorno: AdornoKusi | null = null): string {
  const d = pintarKusi(gesto, zona, cuadro, adorno);
  const trazos = ORDEN_COLORES.filter((c) => d[c])
    .map((c) => `<path d="${d[c]}" fill="${COLORES_KUSI[c]}"${c === "H" ? ` fill-opacity="${OPACIDAD_SOMBRA}"` : ""}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ANCHO_KUSI} ${ALTO_KUSI}" shape-rendering="crispEdges">${trazos}</svg>`;
}

/** La misma imagen como data URI, lista para un `url(...)` de CSS o un `src`. */
export const urlKusi = (gesto: GestoKusi, zona: ZonaKusi, cuadro: CuadroKusi = CUADRO_QUIETO, adorno: AdornoKusi | null = null) =>
  `data:image/svg+xml,${encodeURIComponent(svgKusi(gesto, zona, cuadro, adorno))}`;
