import type { AdornoKusi } from "./kusi";
import type { IdFiesta } from "./fiestas";

/**
 * El distintivo que Kusi lleva en la semana de cada fiesta (qué fecha toca lo decide fiestas.ts). Cada letra es un
 * cuadro de su color (COLORES_KUSI en kusi.ts), «.» deja ver lo de atrás y «s» es la sombra sobre el pelaje. La
 * cuadrícula es la de Kusi: la cara va de x 3 a 16 y de y 5 a 13, las orejas en x 5-6 y 13-14 desde y 0, y el piso en
 * y 27. Lo de los costados va a su izquierda: a la derecha están sus brazos, las burbujas, las zetas y la gota.
 */
export const ADORNOS: Readonly<Record<IdFiesta, AdornoKusi>> = {
  // Gorrito de fiesta con pompón y serpentinas.
  "anio-nuevo": [
    {
      x: 6, y: -4, filas: [
        "...nn...",
        "..nWnn..",
        "..KyyK..",
        "..KyyK..",
        ".KAAAAK.",
        ".KyyyyK.",
        "KPPPPPPK",
        "KyyyyyyK",
        "KAAAAAAK",
        "ssssssss",
      ],
    },
    { x: -4, y: 0, filas: ["y..", ".y.", "y..", ".y.", "..y"], alt: { dy: 1 } },
    { x: 0, y: -3, filas: ["A"], alt: { dy: 2 } },
    { x: 18, y: -2, filas: ["..P", ".P.", "..P", ".P."], alt: { dy: 1 } },
  ],
  // Corona dorada con piedras.
  reyes: [{
    x: 4, y: -2, filas: [
      ".....KK.....",
      "....KrrK....",
      "....KrrK....",
      "KK..KyyK..KK",
      "KyKKyyyyKKyK",
      "KyyKyyWyKyyK",
      "KyyyyyyyyyyK",
      "KurruSSurruK",
      ".ssssssssss.",
    ],
  }],
  // Vincha con un corazón y corazoncitos que suben.
  "san-valentin": [
    {
      x: 6, y: -4, filas: [
        ".KK..KK.",
        "KrrKKrrK",
        "KrWrrrrK",
        "KrrrrreK",
        "KrrrrreK",
        ".KrrreK.",
        "..KreK..",
        "...KK...",
      ],
    },
    { x: -4, y: 4, filas: ["n.n", "nnn", ".n."], alt: { dy: -1 } },
    { x: 0, y: -2, filas: ["r.r", "rrr", ".r."], alt: { dy: 1 } },
  ],
  // Antifaz con plumas.
  carnaval: [
    {
      capa: "cara", x: 3, y: 5, filas: [
        "mm..........mm",
        "mimm......mmim",
        "miiimm..mmiiim",
        "miiiimyymiiiim",
        "miiiimyymiiiim",
        ".mmmm....mmmm.",
      ],
    },
    {
      x: 3, y: -4, filas: [
        ".KKK..KK..KKK.",
        "KnnnKKyyKKSSSK",
        "KnnnnKyyKSSSSK",
        ".KnnnKyyKSSSK.",
        "..KnnnyySSSK..",
        "...KnnyySSK...",
        "....KnyySK....",
        "....KnyySK....",
        ".....KrrK.....",
        ".....KrrK.....",
      ],
    },
  ],
  // Una flor morada en la oreja.
  mujer: [{
    x: -1, y: -1, filas: [
      "..KKK....",
      ".KmmmK...",
      "KmiiimKK.",
      "KmiyyimmK",
      "KmiyyimmK",
      "KmmiiimK.",
      ".KmmmmKv.",
      "..KKKKvv.",
    ],
  }],
  // Una rama de palma.
  "semana-santa": [{
    capa: "piso", x: -5, y: 5, filas: [
      "..jj..",
      ".jLLj.",
      "jLLGLj",
      ".jLGj.",
      "jLLGLj",
      "jLLGLj",
      ".jLGj.",
      "jLLGLj",
      "jLLGLj",
      ".jLGj.",
      "jLLGLj",
      "jLLGLj",
      ".jLGj.",
      "..jGj.",
      "..jGj.",
      "...Gj.",
      "...Gj.",
      "...Gj.",
      "...Gj.",
      "...Gj.",
      "...Gj.",
      "...Gj.",
      "...jj.",
    ],
  }],
  // Un huevo de Pascua, que se mueve como si fuera a abrirse.
  pascua: [{
    capa: "piso", x: -5, y: 17, filas: [
      "..KKK..",
      ".KnnnK.",
      "KnnnnnK",
      "KyyyyyK",
      "KWyWyWK",
      "KnnnnnK",
      "KSSSSSK",
      "KWSWSWK",
      "KnnnnnK",
      ".KnnnK.",
      "..KKK..",
    ],
    alt: {
      filas: [
        "...KKK.",
        "..KnnnK",
        ".KnnnnK",
        "KyyyyyK",
        "KWyWyWK",
        "KnnnnnK",
        "KSSSSSK",
        "KWSWSWK",
        "KnnnnnK",
        ".KnnnK.",
        "..KKK..",
      ],
    },
  }],
  // Un brote en la cabeza y el planeta a su lado.
  tierra: [
    {
      x: 5, y: -4, filas: [
        ".KKK..KKK.",
        "KvvvKKvvvK",
        "KvvjvvjvvK",
        ".KKvjjvKK.",
        "....jv....",
        "....jv....",
        "....jv....",
        "....jv....",
        "....jv....",
      ],
      alt: {
        filas: [
          ".KKK......",
          "KvvvK.KKK.",
          "KvvjvKvvvK",
          ".KKvjvjvvK",
          "....jvKKK.",
          "....jv....",
          "....jv....",
          "....jv....",
          "....jv....",
        ],
      },
    },
    { capa: "piso", x: -5, y: 21, filas: ["..KKK..", ".KAvvK.", "KAAvvAK", "KvAAvAK", "KvvAAAK", ".KvAAK.", "..KKK.."] },
  ],
  // Casco de obra.
  trabajo: [{
    x: 1, y: 0, filas: [
      ".......KKKK.......",
      "......KyWyyK......",
      "...KKKKyWyyKKKK...",
      "..KyyWyyWyyyyyyK..",
      ".KyyWyyyWyyyyyyyK.",
      "KuuuuuuuuuuuuuuuuK",
      ".KKssssssssssssKK.",
    ],
  }],
  // Corona de flores.
  madre: [{
    x: 1, y: 1, filas: [
      "...KKK.KKKK.KKK...",
      ".KKnnnKWWWWKnnnKK.",
      "KrrnynvWyyWvnynrrK",
      "KryrnnvWyyWvnnryrK",
      ".KrrKvvvWWvvvKrrK.",
      "..KKsssssssssssK..",
    ],
  }],
  // Bigote y corbata.
  padre: [
    { x: 5, y: 11, filas: ["b........b", "bbbbbbbbbb", ".bbb..bbb."] },
    { x: 7, y: 17, filas: [".KAAK.", "..AA..", ".KABK.", ".KBAK.", "KAABAK", "KABAAK", ".KAAK.", "..KK.."] },
  ],
  // Una amiguita a su lado, que da saltitos, y un corazón entre las dos.
  amistad: [
    {
      capa: "piso", x: -5, y: 15, filas: [
        ".K.....K.",
        "KCK...KCK",
        "KnK...KnK",
        "KnKKKKKnK",
        "KCCWWWCCK",
        "KCKCCCKCK",
        "KCKCCCKCK",
        "KnCWKWCnK",
        ".KCWWWCK.",
        "..KnnnK..",
        ".KCCCCCK.",
        ".KCKKKCK.",
        ".KK...KK.",
      ],
      alt: { dy: -1 },
    },
    { capa: "piso", x: -3, y: 9, filas: ["rr.rr", "rrrrr", ".rrr.", "..r.."], alt: { dy: -1 } },
  ],
  // Gorra de lado.
  juventud: [{
    x: -3, y: 0, filas: [
      "..........KKKKK....",
      "........KKAAWAAKK..",
      ".......KAAAAWAAAAK.",
      "...KKKKKAAAAWAAAAAK",
      "KKKrrrrrrAAAWAAAAAK",
      "KrrrrrrrrrrrrrrrrrK",
      ".KKKKKssssssssssss.",
    ],
  }],
  // La paloma de la paz, posada con su ramita de olivo.
  paz: [{
    x: 1, y: -4, filas: [
      ".....KKKK.....",
      "....KWWWWK....",
      "...KWKWWWK....",
      "v.uuWWWWWK.KKK",
      "vv.KWWWWWWKWWK",
      ".vvKWWgggWWWWK",
      ".v.KWWWgggWWK.",
      "....KWWWWWWK..",
      ".....KKKKKK...",
    ],
    alt: {
      filas: [
        ".....KKKK.....",
        "....KWWWWK.KK.",
        "...KWKWWWKKgWK",
        "v.uuWWWWKWggWK",
        "vv.KWWWWKWgWKK",
        ".vvKWWWWWWWWWK",
        ".v.KWWWWWWWWK.",
        "....KWWWWWWK..",
        ".....KKKKKK...",
      ],
    },
  }],
  // Audífonos y notas musicales.
  musica: [
    {
      x: -1, y: 1, filas: [
        ".....KKKKKKKKKKKK.....",
        "...KKmmmmmmmmmmmmKK...",
        "..KmmKKKKKKKKKKKKmmK..",
        "..KmK............KmK..",
        ".KKmK............KmKK.",
        "KmmKK............KKmmK",
        "KmimK............KmimK",
        "KmimK............KmimK",
        "KmimK............KmimK",
        "KmmK..............KmmK",
        ".KK................KK.",
      ],
    },
    { x: -5, y: -3, filas: [".AA", ".A.", ".A.", "AA."], alt: { dy: 1 } },
    { x: 0, y: -4, filas: ["PP", "P.", "P."], alt: { dy: 1 } },
  ],
  // Lentes y una manzana.
  docentes: [
    { capa: "cara", x: 3, y: 5, filas: ["rrrrrr..rrrrrr", "rWWWWr..rWWWWr", "rWWWWrrrrWWWWr", "rWWWWr..rWWWWr", "rWWWWr..rWWWWr", "rrrrrr..rrrrrr"] },
    {
      x: 6, y: -3, filas: [
        "...bjj..",
        ".KKbjKK.",
        "KrrKrrrK",
        "KrWrrrrK",
        "KrWrrreK",
        "KrrrrreK",
        ".KrreeK.",
        "..KKKK..",
      ],
    },
  ],
  // Sombrero de bruja y calabaza.
  halloween: [
    {
      x: 1, y: -4, filas: [
        ".....KKKK.........",
        "....KmmmmK........",
        "....KKKmmmK.......",
        "......KmmmmK......",
        "......KmimmK......",
        ".....KmmimmmK.....",
        ".....KuuyyuuK.....",
        "..KKKKuuyyuuKKKK..",
        "KKmmmmmmmmmmmmmmKK",
        ".KKKssssssssssKKK.",
      ],
    },
    {
      capa: "piso", x: -5, y: 20, filas: ["...vK...", ".KKvKKK.", "KDuDDuDK", "KuyDDyuK", "KDuDDuDK", "KuyyyyuK", "KDuyyuDK", ".KKKKKK."],
      alt: { filas: ["...vK...", ".KKvKKK.", "KDuDDuDK", "KuKDDKuK", "KDuDDuDK", "KuKKKKuK", "KDuKKuDK", ".KKKKKK."] },
    },
  ],
  // Una vela encendida y una flor.
  santos: [
    {
      capa: "piso", x: -5, y: 13, filas: [
        "..y...",
        ".yyy..",
        ".yuy..",
        "..K...",
        "KKKKK.",
        "KWWWK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KWWgK.",
        "KKKKK.",
      ],
      alt: {
        filas: [
          "...y..",
          "..yy..",
          ".yuy..",
          "..K...",
          "KKKKK.",
          "KWWWK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KWWgK.",
          "KKKKK.",
        ],
      },
    },
    {
      x: -1, y: -1, filas: [
        "..KKK....",
        ".KuuuK...",
        "KuyyyuKK.",
        "KuyDDyuuK",
        "KuyDDyuuK",
        "KuuyyyuK.",
        ".KuuuuKv.",
        "..KKKKvv.",
      ],
    },
  ],
  // Gorrita con hélice.
  infancia: [{
    x: 3, y: -3, filas: [
      ".KKKKK..KKKKK.",
      "KrrrrrKKAAAAAK",
      ".KKKKKKKKKKKK.",
      "......KK......",
      "....KKyyKK....",
      "..KKryyAAvKK..",
      ".KrrryyAAvvvK.",
      "KrrrryyAAvvvvK",
      ".ssssssssssss.",
    ],
    alt: {
      filas: [
        "....KK..KK....",
        "...KrrKKAAK...",
        "....KKKKKK....",
        "......KK......",
        "....KKyyKK....",
        "..KKryyAAvKK..",
        ".KrrryyAAvvvK.",
        "KrrrryyAAvvvvK",
        ".ssssssssssss.",
      ],
    },
  }],
  // Gorro de Papá Noel.
  navidad: [{
    x: -1, y: -4, filas: [
      ".......KKKKK......",
      ".....KKrrrrrKK....",
      "....KrrrrrrrrrK...",
      "...KrrrrrrrrrrrK..",
      "..KrreKrrrrrrrrK..",
      ".KrreKKrrrrrrrrK..",
      "KWWKK.KrrrrrrreK..",
      "KWWWKKWWWWWWWWWWK.",
      "KWWWKWWWWWWWWWWWWK",
      ".KKK.ssssssssssss.",
    ],
  }],
};
