import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { etiquetaDedo } from "./plataforma";

/*
 * «Docs Plantillas frecuentes»: documentos de uso común en el Perú (declaraciones juradas, constancias, autorización de
 * viaje de menores y carta poder simple), armados en el navegador con pdf-lib en una hoja A4.
 *
 * Cada plantilla es una lista de bloques: título, párrafos con renglones para los datos, firmas… generarPlantilla dibuja
 * el PDF y devuelve, junto con sus bytes, los campos de AutograFlow ya ubicados. Los datos los llena quien prepara el
 * documento (algunos traen un valor inicial, como la fecha de hoy) y cada firma, sello o huella va a su firmante (1, 2…).
 *
 * Los textos siguen los formatos de uso oficial y citan su base legal, revisada en diciembre de 2026: el TUO de la
 * Ley 27444 aprobado por el D.S. 006-2026-JUS (se cita sin número de artículo), la Ley 28882 modificada por la Ley
 * 30338, la Ley 29607, el Código Penal y el Código de los Niños y Adolescentes. Son modelos de referencia: no
 * reemplazan la asesoría de un abogado. Si una norma cambia, actualiza el texto aquí.
 */

export type TipoCampoPlantilla = "texto" | "fecha" | "firma" | "sello" | "huella";

/** Un campo de la plantilla, como los que detecta prepararPdf: en puntos PDF, desde arriba a la izquierda. */
export interface CampoPlantilla {
  tipo: TipoCampoPlantilla;
  pagina: number;
  x: number;
  y: number;
  w: number;
  h: number;
  etiqueta: string;
  nombrePdf: string;
  /** Firma, sello o huella: el firmante que la pone (1, 2…). */
  firmante?: number;
  /** Dato con un valor inicial (en las fechas, AAAA-MM-DD). */
  valor?: string;
}

/** Un dato que escribe quien prepara el documento, sobre un renglón dentro del texto. */
interface Dato {
  /** Su nombre en el editor («Campos del PDF»): único en cada plantilla. */
  dato: string;
  /** Ancho en puntos, o «resto»: hasta el final del renglón (si no le queda «min», pasa al siguiente). */
  ancho: number | "resto";
  min?: number;
  fecha?: boolean;
  valor?: (hoy: Date) => string;
}
/** Texto (los espacios separan; lo pegado, como «[DNI],», no se corta), negrita, un espacio fijo o un dato. */
type Pieza = string | { n: string } | { hueco: number } | Dato;

interface ColumnaFirma {
  firmante: number;
  leyenda: string;
  huella?: boolean;
  sello?: boolean;
}

type Bloque =
  | { b: "titulo"; t: string }
  | { b: "subtitulo"; t: string }
  | { b: "parrafo"; p: Pieza[]; alinear?: "justificar" | "izquierda" | "centro"; antes?: number; despues?: number }
  /** Un renglón de formulario («DNI N.º […]»): a la izquierda, algo más alto y pegado al siguiente. */
  | { b: "fila"; p: Pieza[] }
  | { b: "caja"; dato: string; lineas: number }
  | { b: "seccion"; t: string }
  | { b: "lugarFecha" }
  | { b: "firmas"; columnas: ColumnaFirma[] }
  | { b: "nota"; t: string };

export interface PlantillaDoc {
  id: string;
  /** Nombre en la tarjeta. */
  titulo: string;
  /** Nombre del documento en AutograFlow (y de su PDF). */
  nombre: string;
  resumen: string;
  /** Quién firma. */
  firma: string;
  /** Base legal o de uso, en corto. */
  base: string;
  /** Lo que conviene saber antes de usarla. */
  aviso?: string;
  /** Suele hacerse ante notario: la tarjeta lleva a las notarías de Cachuelo. */
  notaria?: boolean;
  icono: string;
  bloques: Bloque[];
}

// ---------------------------------------------------------------- piezas para escribir las plantillas

const d = (dato: string, ancho: Dato["ancho"], extra: Omit<Dato, "dato" | "ancho"> = {}): Dato => ({ dato, ancho, ...extra });
const n = (t: string) => ({ n: t });
const hueco = (ancho: number) => ({ hueco: ancho });
const titulo = (t: string): Bloque => ({ b: "titulo", t });
const parrafo = (...p: Pieza[]): Bloque => ({ b: "parrafo", p });
const centrado = (...p: Pieza[]): Bloque => ({ b: "parrafo", p, alinear: "centro" });
const fila = (...p: Pieza[]): Bloque => ({ b: "fila", p });
const LUGAR_FECHA: Bloque = { b: "lugarFecha" };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «23 de diciembre de 2026». */
export const fechaLarga = (f: Date) => `${f.getDate()} de ${MESES[f.getMonth()]} de ${f.getFullYear()}`;

/** «, identificado(a) con DNI/CE N.º […]» */
const identificado = (de: string): Pieza[] => [", identificado(a) con DNI/CE N.º ", d(`DNI o CE ${de}`, 80)];
/** «, con domicilio en […], distrito de […], provincia de […] y departamento de […]» y lo que sigue pegado. */
const domicilio = (de: string, sigue: string): Pieza[] => [
  ", con domicilio en ", d(`Domicilio ${de}`, "resto", { min: 200 }), ", distrito de ", d("Distrito", 120), ", provincia de ",
  d("Provincia", 105), " y departamento de ", d("Departamento", 105), sigue,
];
const TUO_27444 = "Texto Único Ordenado de la Ley N.º 27444, Ley del Procedimiento Administrativo General, aprobado por Decreto Supremo N.º 006-2026-JUS";
const POR_SOLICITUD = parrafo("Se expide la presente a solicitud de la parte interesada, para los fines que estime conveniente.");

// ---------------------------------------------------------------- las plantillas

export const PLANTILLAS_DOCS: PlantillaDoc[] = [
  {
    id: "declaracion-jurada-simple",
    titulo: "Declaración jurada simple",
    nombre: "Declaración jurada simple",
    resumen: "Para declarar bajo juramento un hecho o una situación ante una entidad pública o privada.",
    firma: "Quien declara (firma y huella).",
    base: "TUO de la Ley 27444 (D.S. 006-2026-JUS) y artículo 411 del Código Penal.",
    icono: "📝",
    bloques: [
      titulo("Declaración jurada"),
      parrafo("Yo, ", d("Nombre completo de quien declara", "resto"), ...identificado("de quien declara"), ...domicilio("de quien declara", ":")),
      parrafo(n("DECLARO BAJO JURAMENTO:")),
      { b: "caja", dato: "Lo que declaras bajo juramento", lineas: 6 },
      parrafo(
        "Formulo la presente declaración para presentarla ante ", d("Ante quién se presenta", "resto", { min: 150, valor: () => "quien corresponda" }),
        `, en aplicación del principio de presunción de veracidad previsto en el ${TUO_27444}. De comprobarse falsedad en lo declarado, me someto a `
          + "las responsabilidades administrativas, civiles y penales que correspondan, de acuerdo con el artículo 411 del Código Penal.",
      ),
      LUGAR_FECHA,
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma de quien declara", huella: true }] },
    ],
  },
  {
    id: "declaracion-jurada-domicilio",
    titulo: "Declaración jurada de domicilio",
    nombre: "Declaración jurada de domicilio",
    resumen: "Reemplaza al certificado domiciliario en los trámites ante las entidades públicas.",
    firma: "Quien declara (firma y huella).",
    base: "Ley 28882, modificada por la Ley 30338, y artículo 427 del Código Penal.",
    aviso: "Las entidades públicas deben recibirla en lugar del certificado domiciliario. Una entidad privada puede pedirte otro documento.",
    icono: "🏠",
    bloques: [
      titulo("Declaración jurada de domicilio"),
      { b: "subtitulo", t: "Ley N.º 28882, Ley de Simplificación de la Certificación Domiciliaria" },
      parrafo(
        "Yo, ", d("Nombre completo de quien declara", "resto"), ...identificado("de quien declara"), ", ", n("DECLARO BAJO JURAMENTO"),
        " que mi domicilio actual se encuentra en ", d("Dirección del domicilio actual", "resto", { min: 200 }), ", distrito de ", d("Distrito", 120),
        ", provincia de ", d("Provincia", 105), " y departamento de ", d("Departamento", 105), ".",
      ),
      parrafo(
        "Formulo la presente declaración jurada simple y escrita conforme al artículo 1 de la Ley N.º 28882, Ley de Simplificación de la "
          + "Certificación Domiciliaria, modificado por la Ley N.º 30338, para presentarla ante ",
        d("Entidad ante la que se presenta", "resto", { min: 160 }), ".",
      ),
      parrafo(
        "Declaro conocer que la entidad requirente comunicará este domicilio al Registro Nacional de Identificación y Estado Civil (RENIEC) y "
          + "que, de comprobarse la falsedad de lo declarado, seré pasible de las sanciones previstas en el artículo 427 del Código Penal, sin "
          + "perjuicio de las sanciones administrativas correspondientes.",
      ),
      LUGAR_FECHA,
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma de quien declara", huella: true }] },
    ],
  },
  {
    id: "declaracion-jurada-antecedentes",
    titulo: "Declaración jurada de no tener antecedentes",
    nombre: "Declaración jurada de no registrar antecedentes",
    resumen: "Para postular a un empleo declarando que no registras antecedentes penales, policiales ni judiciales.",
    firma: "Quien postula (firma y huella).",
    base: "Ley 29607, sobre los antecedentes penales de quien postula a un empleo.",
    aviso: "Si te seleccionan, pueden pedirte los certificados. Algunos trámites exigen el certificado oficial.",
    icono: "🛡️",
    bloques: [
      titulo("Declaración jurada de no registrar antecedentes penales, policiales ni judiciales"),
      parrafo(
        "Yo, ", d("Nombre completo de quien declara", "resto"), ...identificado("de quien declara"),
        ...domicilio("de quien declara", ", en mi postulación al puesto de "), d("Puesto al que postulas", "resto", { min: 160 }),
        " en ", d("Empresa o entidad", "resto", { min: 200 }), ":",
      ),
      parrafo(n("DECLARO BAJO JURAMENTO:")),
      parrafo("1. Que no registro antecedentes penales, policiales ni judiciales."),
      parrafo(
        "2. Que presento esta declaración conforme a la Ley N.º 29607, que permite a quien postula a un empleo presentar una declaración "
          + "jurada en lugar del certificado de antecedentes penales.",
      ),
      parrafo("3. Que autorizo la verificación de lo declarado y que, de resultar seleccionado(a), presentaré los certificados que se me requieran."),
      parrafo("De comprobarse la falsedad de lo declarado, asumo las responsabilidades administrativas, civiles y penales que correspondan conforme a ley."),
      LUGAR_FECHA,
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma de quien declara", huella: true }] },
    ],
  },
  {
    id: "constancia-trabajo",
    titulo: "Constancia de trabajo",
    nombre: "Constancia de trabajo",
    resumen: "Para que la empresa deje constancia del tiempo de servicios y del cargo de un trabajador o una trabajadora.",
    firma: "Quien representa a la empresa (firma y, si tiene, sello).",
    base: "Formato de uso común: tiempo de servicios y cargo, como el certificado de trabajo.",
    icono: "💼",
    bloques: [
      titulo("Constancia de trabajo"),
      parrafo(
        "El (la) que suscribe, ", d("Nombre de quien firma por la empresa", "resto"), ", en calidad de ", d("Cargo de quien firma", 150), " de ",
        d("Razón social de la empresa", "resto", { min: 180 }), ", con RUC N.º ", d("RUC de la empresa", 95), ":",
      ),
      centrado(n("HACE CONSTAR:")),
      parrafo(
        "Que el (la) señor(a) ", d("Nombre completo de quien trabaja", "resto"), ...identificado("de quien trabaja"),
        ", ha prestado servicios en nuestra empresa desde el ", d("Fecha de ingreso", 100, { fecha: true }), " hasta ",
        d("Hasta (fecha de cese o «la fecha»)", 150, { valor: () => "la fecha" }), ", desempeñando el cargo de ",
        d("Cargo de quien trabaja", "resto", { min: 150 }), ".",
      ),
      { b: "caja", dato: "Información adicional (opcional): área, funciones, modalidad…", lineas: 3 },
      POR_SOLICITUD,
      LUGAR_FECHA,
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma del (de la) representante", sello: true }] },
    ],
  },
  {
    id: "constancia-no-adeudo",
    titulo: "Constancia de no adeudo",
    nombre: "Constancia de no adeudo",
    resumen: "Para dejar constancia de que alguien no tiene deudas pendientes: alquiler, cuotas, servicios, préstamos…",
    firma: "Quien emite la constancia (firma y, si tiene, sello).",
    base: "Formato de uso común entre empresas, asociaciones y particulares.",
    icono: "✅",
    bloques: [
      titulo("Constancia de no adeudo"),
      parrafo(
        "El (la) que suscribe, ", d("Nombre de quien emite la constancia", "resto"), ", identificado(a) con DNI/RUC N.º ",
        d("DNI o RUC de quien emite", 80), ", en calidad de ", d("Cargo o condición de quien emite (gerente de…, propietario(a) de…)", "resto", { min: 180 }), ":",
      ),
      centrado(n("HACE CONSTAR:")),
      parrafo(
        "Que ", d("Nombre o razón social de quien no adeuda", "resto"), ", identificado(a) con DNI/RUC N.º ", d("DNI o RUC de quien no adeuda", 80),
        ", en su condición de ", d("Condición (cliente, inquilino(a), asociado(a)…)", "resto", { min: 95 }), ", no mantiene deuda pendiente de pago por concepto de ",
        d("Concepto (alquiler, cuotas, servicio, préstamo…)", "resto", { min: 160 }), " al ", d("Fecha de corte", 150, { valor: fechaLarga }), ".",
      ),
      { b: "caja", dato: "Detalle adicional (opcional): contrato, suministro, inmueble, periodo…", lineas: 2 },
      POR_SOLICITUD,
      LUGAR_FECHA,
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma de quien emite la constancia", sello: true }] },
    ],
  },
  {
    id: "permiso-viaje-menor",
    notaria: true,
    titulo: "Permiso de viaje para menores de edad",
    nombre: "Autorización de viaje de menor de edad",
    resumen: "Autorización del padre, la madre o quien tenga la tutela para el viaje de un(a) menor, con los datos del viaje y del acompañante.",
    firma: "El padre y la madre, o quien tenga la tutela (firma y huella). Si autoriza una sola persona, quita al otro firmante.",
    base: "Código de los Niños y Adolescentes (Ley 27337).",
    aviso: "Para salir del país sin ambos padres, la autorización se hace ante notario (o ante el juez de familia si no hay acuerdo). Este formato sirve como autorización privada, por ejemplo para un viaje de estudios.",
    icono: "🧳",
    bloques: [
      titulo("Autorización de viaje de menor de edad"),
      parrafo(
        "Por el presente documento, quien(es) suscribe(n), en calidad de padre, madre o tutor(a) del (de la) menor cuyos datos se indican, ",
        n("AUTORIZA(N)"), " su viaje en las condiciones siguientes:",
      ),
      { b: "seccion", t: "1. Datos del (de la) menor" },
      fila("Nombres y apellidos: ", d("Nombres y apellidos del (de la) menor", "resto")),
      fila("DNI N.º ", d("DNI del (de la) menor", 90), hueco(30), "Fecha de nacimiento: ", d("Fecha de nacimiento del (de la) menor", 95, { fecha: true })),
      { b: "seccion", t: "2. Datos de quien(es) autoriza(n)" },
      fila("Nombres y apellidos: ", d("Nombres y apellidos de quien autoriza (1)", 205), hueco(16), "DNI N.º ", d("DNI de quien autoriza (1)", "resto", { min: 70 })),
      fila("Nombres y apellidos: ", d("Nombres y apellidos de quien autoriza (2)", 205), hueco(16), "DNI N.º ", d("DNI de quien autoriza (2)", "resto", { min: 70 })),
      { b: "seccion", t: "3. Datos del viaje" },
      fila("Destino: ", d("Destino del viaje", "resto")),
      fila("Fecha de salida: ", d("Fecha de salida", 95, { fecha: true }), hueco(30), "Fecha de retorno: ", d("Fecha de retorno", 95, { fecha: true })),
      fila("Motivo del viaje: ", d("Motivo del viaje", "resto")),
      fila("Medio de transporte y empresa: ", d("Medio de transporte y empresa", "resto")),
      { b: "seccion", t: "4. Persona que acompaña al (a la) menor (de ser el caso)" },
      fila("Nombres y apellidos: ", d("Nombres y apellidos de quien acompaña", "resto")),
      fila("DNI/Pasaporte N.º ", d("Documento de quien acompaña", 95), hueco(24), "Relación con el (la) menor: ", d("Relación de quien acompaña con el (la) menor", "resto", { min: 80 })),
      { b: "parrafo", p: ["Declaro(amos) que los datos consignados son verdaderos y asumo(imos) la responsabilidad por esta autorización."], antes: 10, despues: 4 },
      LUGAR_FECHA,
      {
        b: "firmas",
        columnas: [
          { firmante: 1, leyenda: "Firma del padre, madre o tutor(a)", huella: true },
          { firmante: 2, leyenda: "Firma del padre, madre o tutor(a)", huella: true },
        ],
      },
      {
        b: "nota",
        t: "Para viajar fuera del país sin la compañía de ambos padres, la autorización se otorga ante notario; si uno de ellos no puede o no quiere "
          + "darla, la otorga el juez de familia (Código de los Niños y Adolescentes, Ley N.º 27337). Para viajes dentro del país, consulta a la empresa "
          + "de transporte si exige el permiso notarial.",
      },
    ],
  },
  {
    id: "carta-poder-simple",
    notaria: true,
    titulo: "Carta poder simple",
    nombre: "Carta poder simple",
    resumen: "Para que otra persona haga un trámite en tu nombre ante una entidad pública.",
    firma: "Quien otorga el poder (firma y huella).",
    base: "TUO de la Ley 27444 (D.S. 006-2026-JUS): para tramitar un procedimiento basta una carta poder simple.",
    aviso: "Para desistirse, conciliar o cobrar dinero se necesita un poder especial con firma legalizada. Algunas entidades piden legalizar la firma también en la carta poder.",
    icono: "✍️",
    bloques: [
      titulo("Carta poder simple"),
      LUGAR_FECHA,
      fila("Señores:"),
      fila(d("Entidad a la que se dirige", "resto")),
      { b: "parrafo", p: ["Presente.-"], alinear: "izquierda" },
      parrafo(
        "Yo, ", d("Nombre completo de quien otorga el poder", "resto"), ...identificado("de quien otorga el poder"), ", con domicilio en ",
        d("Domicilio de quien otorga el poder", "resto", { min: 200 }), ", otorgo poder a ", d("Nombre completo del (de la) apoderado(a)", "resto"),
        ...identificado("del (de la) apoderado(a)"), ", para que en mi nombre y representación realice el siguiente trámite:",
      ),
      { b: "caja", dato: "Trámite o gestión que encargas", lineas: 4 },
      parrafo(
        "El presente poder tiene vigencia hasta ", d("Vigencia del poder", "resto", { min: 170, valor: () => "la culminación del trámite" }),
        ` y se otorga al amparo del ${TUO_27444}.`,
      ),
      { b: "parrafo", p: ["Atentamente,"], alinear: "izquierda" },
      { b: "firmas", columnas: [{ firmante: 1, leyenda: "Firma de quien otorga el poder", huella: true }] },
      {
        b: "nota",
        t: "Para desistirse, acogerse a una conciliación u otra forma de terminación convencional del procedimiento o cobrar dinero en nombre de "
          + "otra persona, se requiere un poder especial con firma legalizada ante notario o ante el funcionario autorizado de la entidad.",
      },
    ],
  },
];

// ---------------------------------------------------------------- dibujo (A4, Times)

const A4 = { ancho: 595.28, alto: 841.89 };
const MARGEN = { izq: 72, der: 72, arriba: 66, abajo: 54 };
const ANCHO = A4.ancho - MARGEN.izq - MARGEN.der;
const CUERPO = 12;
/**
 * Alto del renglón de un párrafo, con datos o sin ellos (así el interlineado es parejo), y de una fila de formulario.
 * La línea base va 6 pt sobre su borde de abajo; cada dato mide 16 pt de alto.
 */
const RENGLON = 19.5;
const RENGLON_FILA = 22;
const ALTO_DATO = 16;
/** Espacio que no se corta: «N.º 27444», «artículo 411» y «N.º […]» no quedan partidos en dos renglones. */
const NBSP = "\u00A0";
const sinCortes = (t: string) => t.replace(/(N\.º|artículo) (?=\d|$)/g, `$1${NBSP}`);
/** Los renglones se parten solo en los espacios normales (\s también incluye el que no se corta). */
const ESPACIOS = / +/;
const TINTA = rgb(0.08, 0.08, 0.1);
const GRIS = rgb(0.36, 0.37, 0.41);
const RAYA = rgb(0.45, 0.46, 0.5);
const MARCO_HUELLA = { w: 58, h: 72 };

interface Fuentes { normal: PDFFont; negrita: PDFFont; cursiva: PDFFont }
interface Hoja { pagina: PDFPage; f: Fuentes; hoy: Date; y: number; campos: CampoPlantilla[] }
type AtomoDato = { dato: Dato; ancho: number };
type Atomo = { palabra: string; fuente: PDFFont; ancho: number } | AtomoDato;
interface Grupo { atomos: Atomo[]; fijo: number; antes: number | null }

const redondo = (v: number) => Math.round(v * 100) / 100;

function escribir(h: Hoja, texto: string, x: number, base: number, fuente: PDFFont, tam: number, color: RGB = TINTA) {
  h.pagina.drawText(texto, { x, y: A4.alto - base, size: tam, font: fuente, color });
}
function centrar(h: Hoja, texto: string, x: number, ancho: number, base: number, fuente: PDFFont, tam: number, color: RGB = TINTA) {
  escribir(h, texto, x + (ancho - fuente.widthOfTextAtSize(texto, tam)) / 2, base, fuente, tam, color);
}
function raya(h: Hoja, x1: number, y: number, x2: number, grosor = 0.6, color: RGB = RAYA) {
  h.pagina.drawLine({ start: { x: x1, y: A4.alto - y }, end: { x: x2, y: A4.alto - y }, thickness: grosor, color });
}
function campo(h: Hoja, c: Omit<CampoPlantilla, "pagina" | "nombrePdf">) {
  h.campos.push({ ...c, pagina: 1, nombrePdf: "", x: redondo(c.x), y: redondo(c.y), w: redondo(c.w), h: redondo(c.h) });
}
/** Un dato sobre su renglón: la raya queda impresa y el recuadro de AutograFlow va encima. */
function dato(h: Hoja, dd: Dato, x: number, w: number, base: number) {
  raya(h, x, base + 2.5, x + w);
  const valor = dd.valor?.(h.hoy);
  campo(h, { tipo: dd.fecha ? "fecha" : "texto", x, y: base - 12, w, h: ALTO_DATO, etiqueta: dd.dato, ...(valor ? { valor } : {}) });
}

function partir(texto: string, fuente: PDFFont, tam: number, ancho: number): string[] {
  const lineas: string[] = [];
  let linea = "";
  for (const palabra of sinCortes(texto).split(ESPACIOS).filter(Boolean)) {
    const prueba = linea ? `${linea} ${palabra}` : palabra;
    if (linea && fuente.widthOfTextAtSize(prueba, tam) > ancho) {
      lineas.push(linea);
      linea = palabra;
    } else linea = prueba;
  }
  if (linea) lineas.push(linea);
  return lineas;
}

interface FormaParrafo {
  alinear?: "justificar" | "izquierda" | "centro";
  renglon?: number;
  antes?: number;
  despues?: number;
}

/** Párrafo con datos dentro del texto: justificado (salvo el último renglón), a la izquierda o centrado. */
function dibujarParrafo(h: Hoja, piezas: Pieza[], { alinear = "justificar", renglon = RENGLON, antes: arriba = 0, despues = 7 }: FormaParrafo = {}) {
  const { f } = h;
  const espacio = f.normal.widthOfTextAtSize(" ", CUERPO);
  h.y += arriba;
  // 1. Grupos: lo que va pegado (sin espacios) no se separa, como «[DNI],» o «N.º […]». Un hueco es un espacio fijo entre grupos.
  const grupos: Grupo[] = [];
  let actual: Atomo[] = [];
  let antes: number | null = null;
  const cerrar = () => {
    if (!actual.length) return;
    grupos.push({ atomos: actual, fijo: actual.reduce((s, a) => s + a.ancho, 0), antes });
    actual = [];
    antes = null;
  };
  for (const pz of piezas) {
    if (typeof pz === "string" || "n" in pz) {
      const fuente = typeof pz === "string" ? f.normal : f.negrita;
      for (const parte of sinCortes(typeof pz === "string" ? pz : pz.n).split(/( +)/)) {
        if (!parte) continue;
        if (parte.startsWith(" ")) cerrar();
        else actual.push({ palabra: parte, fuente, ancho: fuente.widthOfTextAtSize(parte, CUERPO) });
      }
    } else if ("hueco" in pz) {
      cerrar();
      antes = pz.hueco;
    } else actual.push({ dato: pz, ancho: pz.ancho === "resto" ? 0 : pz.ancho });
  }
  cerrar();

  // 2. Renglones. Un dato «resto» llega hasta el final de su renglón (o del siguiente, si no le queda lo mínimo).
  const renglones: { grupos: Grupo[]; usado: number }[] = [];
  let r = { grupos: [] as Grupo[], usado: 0 };
  const siguiente = () => {
    if (r.grupos.length) renglones.push(r);
    r = { grupos: [], usado: 0 };
  };
  const separacion = (g: Grupo) => (r.grupos.length ? g.antes ?? espacio : 0);
  for (const g of grupos) {
    const resto = g.atomos.find((a): a is AtomoDato => "dato" in a && a.dato.ancho === "resto");
    if (resto) {
      if (ANCHO - r.usado - separacion(g) < (resto.dato.min ?? 110) + g.fijo) siguiente();
      resto.ancho = ANCHO - r.usado - separacion(g) - g.fijo;
      g.fijo += resto.ancho;
      r.usado += separacion(g) + g.fijo;
      r.grupos.push(g);
      siguiente();
    } else {
      if (r.grupos.length && r.usado + separacion(g) + g.fijo > ANCHO) siguiente();
      r.usado += separacion(g) + g.fijo;
      r.grupos.push(g);
    }
  }
  siguiente();

  // 3. Dibujo. Al justificar, lo que sobra en un renglón con datos los alarga (los espacios quedan parejos, como en un
  //    formulario); en uno sin datos se reparte entre los espacios, salvo que queden enormes: entonces va a la izquierda.
  renglones.forEach((ren, i) => {
    const base = h.y + renglon - 6;
    const libre = ANCHO - ren.usado;
    const estirables = ren.grupos.slice(1).filter((g) => g.antes === null).length;
    let x = MARGEN.izq;
    let extra = 0;
    if (alinear === "centro") x += libre / 2;
    else if (alinear === "justificar" && i < renglones.length - 1 && libre > 0) {
      const datos = ren.grupos.flatMap((g) => g.atomos.filter((a): a is AtomoDato => "dato" in a));
      const largo = datos.reduce((s, a) => s + a.ancho, 0);
      if (largo) for (const a of datos) a.ancho += libre * (a.ancho / largo);
      else if (estirables && libre / estirables <= espacio * 2) extra = libre / estirables;
    }
    ren.grupos.forEach((g, j) => {
      if (j > 0) x += g.antes ?? espacio + extra;
      for (const a of g.atomos) {
        if ("dato" in a) dato(h, a.dato, x, a.ancho, base);
        else escribir(h, a.palabra, x, base, a.fuente, CUERPO);
        x += a.ancho;
      }
    });
    h.y += renglon;
  });
  h.y += despues;
}

function dibujarTitulo(h: Hoja, t: string) {
  const tam = 14.5;
  for (const linea of partir(t.toLocaleUpperCase("es"), h.f.negrita, tam, ANCHO - 30)) {
    centrar(h, linea, MARGEN.izq, ANCHO, h.y + 14, h.f.negrita, tam);
    h.y += 19;
  }
  h.y += 14;
}

function subtitulo(h: Hoja, t: string) {
  h.y -= 9;
  for (const linea of partir(t, h.f.cursiva, 10.5, ANCHO - 40)) {
    centrar(h, linea, MARGEN.izq, ANCHO, h.y + 11, h.f.cursiva, 10.5, GRIS);
    h.y += 14;
  }
  h.y += 12;
}

function seccion(h: Hoja, t: string) {
  h.y += 6;
  escribir(h, t, MARGEN.izq, h.y + 12, h.f.negrita, CUERPO);
  raya(h, MARGEN.izq, h.y + 16.5, MARGEN.izq + ANCHO, 0.5);
  h.y += 21;
}

/** Recuadro grande para un texto libre (lo que se declara, el trámite…): sin borde, como en una carta. */
function caja(h: Hoja, etiqueta: string, lineas: number) {
  const alto = lineas * 18 + 6;
  campo(h, { tipo: "texto", x: MARGEN.izq, y: h.y, w: ANCHO, h: alto, etiqueta });
  h.y += alto + 8;
}

/** «[Ciudad], [23 de diciembre de 2026]», a la derecha. */
function lugarFecha(h: Hoja) {
  const base = h.y + RENGLON_FILA - 6;
  const coma = h.f.normal.widthOfTextAtSize(", ", CUERPO);
  const [ciudad, fecha] = [120, 150];
  let x = MARGEN.izq + ANCHO - (ciudad + coma + fecha);
  dato(h, d("Ciudad", ciudad), x, ciudad, base);
  x += ciudad;
  escribir(h, ",", x, base, h.f.normal, CUERPO);
  dato(h, d("Fecha del documento", fecha, { valor: fechaLarga }), x + coma, fecha, base);
  h.y += RENGLON_FILA + 8;
}

/** Firmas: el recuadro va sobre la línea; al lado, el marco de la huella o el lugar del sello. */
function firmas(h: Hoja, columnas: ColumnaFirma[]) {
  h.y += 34;
  const top = h.y;
  const anchoColumna = ANCHO / columnas.length;
  columnas.forEach((c, i) => {
    const largo = columnas.length === 1 ? 190 : 150;
    const lado = c.huella ? 12 + MARCO_HUELLA.w : c.sello ? 14 + 128 : 0;
    const x0 = MARGEN.izq + i * anchoColumna + (anchoColumna - largo - lado) / 2;
    const [fw, fh] = [Math.min(160, largo - 16), 54];
    campo(h, { tipo: "firma", x: x0 + (largo - fw) / 2, y: top, w: fw, h: fh, etiqueta: "", firmante: c.firmante });
    raya(h, x0, top + fh + 3, x0 + largo, 0.8, TINTA);
    partir(c.leyenda, h.f.normal, 10, largo + 10).forEach((linea, k) => centrar(h, linea, x0, largo, top + fh + 16 + k * 12, h.f.normal, 10));
    if (c.huella) {
      const [mx, my] = [x0 + largo + 12, top - 8];
      h.pagina.drawRectangle({ x: mx, y: A4.alto - my - MARCO_HUELLA.h, width: MARCO_HUELLA.w, height: MARCO_HUELLA.h, borderColor: RAYA, borderWidth: 0.8 });
      campo(h, { tipo: "huella", x: mx + 5, y: my + 5, w: MARCO_HUELLA.w - 10, h: MARCO_HUELLA.h - 10, etiqueta: etiquetaDedo("derecha", "indice"), firmante: c.firmante });
      centrar(h, "Huella digital", mx - 10, MARCO_HUELLA.w + 20, my + MARCO_HUELLA.h + 11, h.f.normal, 8.5, GRIS);
    }
    if (c.sello) campo(h, { tipo: "sello", x: x0 + largo + 14, y: top - 6, w: 128, h: 70, etiqueta: "", firmante: c.firmante });
  });
  h.y = top + 98;
}

function nota(h: Hoja, t: string) {
  h.y += 8;
  for (const linea of partir(t, h.f.cursiva, 9.5, ANCHO)) {
    escribir(h, linea, MARGEN.izq, h.y + 10, h.f.cursiva, 9.5, GRIS);
    h.y += 12.5;
  }
}

/** Dibuja una plantilla en una hoja A4. Falla si no entra en una página (para que las pruebas lo detecten). */
export async function dibujarPlantilla(plantilla: PlantillaDoc, hoy: Date): Promise<{ bytes: Uint8Array; campos: CampoPlantilla[] }> {
  const doc = await PDFDocument.create();
  const f: Fuentes = {
    normal: await doc.embedFont(StandardFonts.TimesRoman),
    negrita: await doc.embedFont(StandardFonts.TimesRomanBold),
    cursiva: await doc.embedFont(StandardFonts.TimesRomanItalic),
  };
  const h: Hoja = { pagina: doc.addPage([A4.ancho, A4.alto]), f, hoy, y: MARGEN.arriba, campos: [] };
  for (const b of plantilla.bloques) {
    if (b.b === "titulo") dibujarTitulo(h, b.t);
    else if (b.b === "subtitulo") subtitulo(h, b.t);
    else if (b.b === "parrafo") dibujarParrafo(h, b.p, b);
    else if (b.b === "fila") dibujarParrafo(h, b.p, { alinear: "izquierda", renglon: RENGLON_FILA, despues: 0 });
    else if (b.b === "caja") caja(h, b.dato, b.lineas);
    else if (b.b === "seccion") seccion(h, b.t);
    else if (b.b === "lugarFecha") lugarFecha(h);
    else if (b.b === "firmas") firmas(h, b.columnas);
    else nota(h, b.t);
  }
  if (h.y > A4.alto - MARGEN.abajo) throw new Error(`La plantilla «${plantilla.nombre}» no entra en una página.`);
  doc.setTitle(plantilla.nombre);
  doc.setCreator("AutograFlow");
  doc.setProducer("AutograFlow");
  doc.setLanguage("es-PE");
  doc.setCreationDate(hoy);
  doc.setModificationDate(hoy);
  return { bytes: await doc.save({ useObjectStreams: false }), campos: h.campos };
}

/** PDF de una plantilla, listo para subir con sus campos (plataforma.subir). */
export async function generarPlantilla(id: string, hoy = new Date()) {
  const plantilla = PLANTILLAS_DOCS.find((p) => p.id === id);
  if (!plantilla) throw new Error("Esa plantilla no existe.");
  return { plantilla, ...(await dibujarPlantilla(plantilla, hoy)) };
}
