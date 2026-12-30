/**
 * Las fiestas que Kusi celebra: solo las que se celebran en todo el mundo, ninguna propia de un país. Aquí está qué fecha
 * toca, cómo se llama y qué dice Kusi; el dibujo de cada distintivo está en kusiAdornos.ts.
 *
 * Kusi lleva el distintivo toda la semana (de lunes a domingo) en que cae la fiesta, según el día del aparato de quien
 * mira. Los días se cuentan con números enteros (cuántos van desde 1970), así no hay horas ni zonas horarias de por medio.
 */

export type IdFiesta =
  | "anio-nuevo" | "reyes" | "san-valentin" | "carnaval" | "mujer" | "semana-santa" | "pascua" | "tierra" | "trabajo" | "madre"
  | "padre" | "amistad" | "juventud" | "paz" | "musica" | "docentes" | "halloween" | "santos" | "infancia" | "navidad";

export interface Fiesta {
  id: IdFiesta;
  /** Como se dice en una frase: «Navidad», «el Día de la Tierra». */
  nombre: string;
  /** Lo que Kusi lleva esa semana, dicho en tercera persona: «su gorro navideño». */
  lleva: string;
  /** Lo que dice en los días anteriores. Falta en las que siempre vienen detrás de otra fiesta. */
  antes?: string;
  /** Lo que dice el mismo día; si la fiesta dura varios, un texto por día (el último se repite). */
  hoy: readonly string[];
  /** Se saluda con respeto: sin baile ni confeti. */
  sobria?: boolean;
  /** Primer y último día de la fiesta en ese año, como números de día. */
  dias: (anio: number) => readonly [desde: number, hasta: number];
}

/** La fiesta que toca esta semana y en qué momento estamos. */
export interface FiestaActiva {
  fiesta: Fiesta;
  desde: number;
  hasta: number;
  cuando: "antes" | "hoy" | "despues";
  /** Lo que Kusi tiene para decir hoy, ya con el año puesto. Null si no saluda por su cuenta (la fiesta ya pasó). */
  saludo: string | null;
  /** Una clave por saludo, para no repetirlo: cambia cada año y con cada texto distinto. */
  clave: string;
}

/** El número de un día del calendario (mes de 1 a 12). */
export const numeroDeDia = (anio: number, mes: number, dia: number) => Math.round(Date.UTC(anio, mes - 1, dia) / 86_400_000);
/** Qué día de la semana es: 0 lunes … 6 domingo. */
export const diaDeLaSemana = (n: number) => (((n + 3) % 7) + 7) % 7;

/** El domingo de Pascua de un año (algoritmo gregoriano de Meeus, Jones y Butcher). */
export function domingoDePascua(anio: number): number {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return numeroDeDia(anio, Math.floor(n / 31), (n % 31) + 1);
}

const fijo = (mes: number, dia: number, dura = 1) => (anio: number) => {
  const n = numeroDeDia(anio, mes, dia);
  return [n, n + dura - 1] as const;
};
/** Contando desde el domingo de Pascua (negativo: antes). */
const segunPascua = (desde: number, hasta: number) => (anio: number) => {
  const n = domingoDePascua(anio);
  return [n + desde, n + hasta] as const;
};
/** El segundo domingo de mayo, el tercero de junio… */
const domingo = (mes: number, cual: number) => (anio: number) => {
  const primero = numeroDeDia(anio, mes, 1), n = primero + 6 - diaDeLaSemana(primero) + 7 * (cual - 1);
  return [n, n] as const;
};

/** En orden del año. `{anio}` es el año del último día de la fiesta. */
export const FIESTAS: readonly Fiesta[] = [
  {
    id: "anio-nuevo", nombre: "Año Nuevo", lleva: "su gorrito de fiesta", dias: fijo(12, 31, 2),
    antes: "¡El {anio} ya está a la vuelta! Me puse mi gorrito para recibirlo.",
    hoy: ["¡Último día del año! Gracias por la compañía. Nos vemos en el {anio}.", "¡Feliz {anio}, causa! Que no te falten ni la chamba ni las ganas."],
  },
  {
    id: "reyes", nombre: "el Día de Reyes", lleva: "su corona", dias: fijo(1, 6),
    antes: "¡Ya vienen los Reyes Magos! Me probé una corona. ¿Qué tal me queda?",
    hoy: ["¡Feliz Día de Reyes! Hoy me toca ser de la realeza."],
  },
  {
    id: "san-valentin", nombre: "San Valentín", lleva: "su vincha de corazón", dias: fijo(2, 14),
    antes: "Esta semana es San Valentín. Ando con el corazón en la cabeza.",
    hoy: ["¡Feliz San Valentín! Un abrazo para ti y para tu gente."],
  },
  {
    id: "carnaval", nombre: "Carnaval", lleva: "su antifaz con plumas", dias: segunPascua(-49, -47),
    antes: "¡Ya se viene el Carnaval! Con este antifaz nadie me va a reconocer.",
    hoy: ["¡Es Carnaval! Hoy se baila, causa."],
  },
  {
    id: "mujer", nombre: "el Día de la Mujer", lleva: "su flor morada", dias: fijo(3, 8), sobria: true,
    antes: "El 8 de marzo es el Día Internacional de la Mujer. Llevo mi flor morada toda la semana.",
    hoy: ["Hoy es el Día Internacional de la Mujer. Mi cariño y mi respeto para todas."],
  },
  {
    id: "semana-santa", nombre: "Semana Santa", lleva: "su palma", dias: segunPascua(-3, -1), sobria: true,
    antes: "Es Semana Santa. Llevo mi palma y te deseo unos días de paz.",
    hoy: ["Que tengas una Semana Santa tranquila, cerca de los tuyos."],
  },
  {
    id: "pascua", nombre: "Pascua", lleva: "su huevo de Pascua", dias: segunPascua(0, 0),
    hoy: ["¡Feliz Pascua! Encontré este huevo y se mueve solito."],
  },
  {
    id: "tierra", nombre: "el Día de la Tierra", lleva: "su brote verde", dias: fijo(4, 22),
    antes: "El 22 de abril es el Día de la Tierra. Ya me brotó una plantita.",
    hoy: ["¡Feliz Día de la Tierra! Cada documento que firmas en línea es papel que no se imprime."],
  },
  {
    id: "trabajo", nombre: "el Día del Trabajo", lleva: "su casco de obra", dias: fijo(5, 1),
    antes: "El 1 de mayo es el Día del Trabajo. Me puse el casco por toda la gente que chambea.",
    hoy: ["¡Feliz Día del Trabajo! Mi respeto para toda la gente que chambea."],
  },
  {
    id: "madre", nombre: "el Día de la Madre", lleva: "su corona de flores", dias: domingo(5, 2),
    antes: "El domingo es el Día de la Madre. Ya junté flores para todas las mamás.",
    hoy: ["¡Feliz Día de la Madre! Un abrazo a todas las mamás."],
  },
  {
    id: "padre", nombre: "el Día del Padre", lleva: "su bigote y su corbata", dias: domingo(6, 3),
    antes: "El domingo es el Día del Padre. ¿Me queda bien el bigote?",
    hoy: ["¡Feliz Día del Padre! Un abrazo a todos los papás."],
  },
  {
    id: "amistad", nombre: "el Día de la Amistad", lleva: "su amiguita", dias: fijo(7, 30),
    antes: "El 30 de julio es el Día de la Amistad. Te presento a mi amiguita.",
    hoy: ["¡Feliz Día de la Amistad! Gracias por ser mi causa."],
  },
  {
    id: "juventud", nombre: "el Día de la Juventud", lleva: "su gorra de lado", dias: fijo(8, 12),
    antes: "El 12 de agosto es el Día de la Juventud. Por eso la gorra de lado.",
    hoy: ["¡Feliz Día de la Juventud! La edad es lo de menos, causa."],
  },
  {
    id: "paz", nombre: "el Día de la Paz", lleva: "su paloma", dias: fijo(9, 21),
    antes: "El 21 de septiembre es el Día de la Paz. Esta paloma se posó y no la pienso mover.",
    hoy: ["Hoy es el Día de la Paz. Que todos tus tratos terminen con un apretón de manos."],
  },
  {
    id: "musica", nombre: "el Día de la Música", lleva: "sus audífonos", dias: fijo(10, 1),
    antes: "El 1 de octubre es el Día de la Música. No me saco los audífonos en toda la semana.",
    hoy: ["¡Feliz Día de la Música! Ponle tu canción favorita a la chamba de hoy."],
  },
  {
    id: "docentes", nombre: "el Día de los Docentes", lleva: "sus lentes y una manzana", dias: fijo(10, 5),
    antes: "El 5 de octubre es el Día de los Docentes. Me puse lentes para parecer profe.",
    hoy: ["¡Feliz día a quienes enseñan! Una manzana para cada profe."],
  },
  {
    id: "halloween", nombre: "Halloween", lleva: "su sombrero de bruja", dias: fijo(10, 31),
    antes: "¡Se acerca Halloween! No te asustes, soy yo con sombrero de bruja.",
    hoy: ["¡Feliz Halloween! ¿Dulce o firma? Yo voto por el dulce."],
  },
  {
    id: "santos", nombre: "Todos los Santos", lleva: "su vela encendida", dias: fijo(11, 1, 2), sobria: true,
    hoy: ["Hoy es Todos los Santos. Encendí una vela por quienes recordamos.", "Hoy es el Día de los Difuntos. Mi vela sigue encendida por quienes ya no están."],
  },
  {
    id: "infancia", nombre: "el Día de la Infancia", lleva: "su gorrito con hélice", dias: fijo(11, 20),
    antes: "El 20 de noviembre es el Día Mundial de la Infancia. Con esta hélice casi despego.",
    hoy: ["¡Feliz Día de la Infancia! Hoy se vale jugar un ratito."],
  },
  {
    id: "navidad", nombre: "Navidad", lleva: "su gorro navideño", dias: fijo(12, 24, 2),
    antes: "¡Ya se viene la Navidad! Saqué mi gorro. ¿Me queda bacán?",
    hoy: ["¡Hoy es Nochebuena! Que la pases bonito con tu gente.", "¡Feliz Navidad! Un abrazo de esta vicuña con gorro."],
  },
];

const anioDe = (n: number) => new Date(n * 86_400_000).getUTCFullYear();

/**
 * La fiesta de la semana de `fecha`, o null si esa semana no hay ninguna. Si caen varias: la que es hoy (si son dos, la
 * más corta, que solo tiene ese día); si no, la próxima; y si ya pasaron todas, la última.
 */
export function fiestaDeLaSemana(fecha: Date): FiestaActiva | null {
  const anio = fecha.getFullYear(), hoy = numeroDeDia(anio, fecha.getMonth() + 1, fecha.getDate());
  const lunes = hoy - diaDeLaSemana(hoy), domingoFinal = lunes + 6;
  // El año anterior y el siguiente hacen falta para el Año Nuevo, que empieza en uno y termina en otro.
  const semana = [anio - 1, anio, anio + 1]
    .flatMap((a) => FIESTAS.map((fiesta) => { const [desde, hasta] = fiesta.dias(a); return { fiesta, desde, hasta }; }))
    .filter((f) => f.desde <= domingoFinal && f.hasta >= lunes);
  const deHoy = semana.filter((f) => f.desde <= hoy && f.hasta >= hoy).sort((a, b) => a.hasta - a.desde - (b.hasta - b.desde))[0];
  const proxima = semana.filter((f) => f.desde > hoy).sort((a, b) => a.desde - b.desde)[0];
  const ultima = semana.filter((f) => f.hasta < hoy).sort((a, b) => b.hasta - a.hasta || b.desde - a.desde)[0];
  const f = deHoy ?? proxima ?? ultima;
  if (!f) return null;
  const cuando = f === deHoy ? "hoy" : f === proxima ? "antes" : "despues";
  const cual = cuando === "hoy" ? Math.min(hoy - f.desde, f.fiesta.hoy.length - 1) : -1;
  const texto = cuando === "hoy" ? f.fiesta.hoy[cual] : cuando === "antes" ? f.fiesta.antes : undefined;
  return { ...f, cuando, saludo: texto?.replaceAll("{anio}", String(anioDe(f.hasta))) ?? null, clave: `${f.fiesta.id}:${f.desde}:${cual}` };
}

/** Lo que Kusi lleva puesto, dicho por Kusi: «mi gorro navideño», «mis audífonos», «mi bigote y mi corbata». */
export const loQueLlevo = (f: Fiesta) => f.lleva.replace(/\bsu(s?)\b/g, "mi$1");

/** Lo que responde si le preguntan por su distintivo: el saludo del día o, si la fiesta ya pasó, por qué sigue así. */
export const porQueLoLlevo = (a: FiestaActiva) => a.saludo ?? `Esta semana fue ${a.fiesta.nombre}. Me quedo con ${loQueLlevo(a.fiesta)} hasta el domingo.`;
