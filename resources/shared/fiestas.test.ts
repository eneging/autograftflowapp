import { describe, expect, it } from "vitest";
import {
  FIESTAS, diaDeLaSemana, domingoDePascua, fiestaDeLaSemana, loQueLlevo, numeroDeDia, porQueLoLlevo, type FiestaActiva, type IdFiesta,
} from "./fiestas";

const dia = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return numeroDeDia(a, m, d); };
/** La fiesta en un día del calendario, a mediodía de quien mira. */
const en = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return fiestaDeLaSemana(new Date(a, m - 1, d, 12)); };
const corto = (f: FiestaActiva | null) => (f ? `${f.fiesta.id} ${f.cuando}` : null);
/** El mismo día, contado en número, a mediodía de quien mira. */
const enNumero = (n: number) => { const d = new Date(n * 86_400_000); return fiestaDeLaSemana(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12)); };
const ANIOS = Array.from({ length: 27 }, (_, i) => 2024 + i);

describe("fechas", () => {
  it("el domingo de Pascua cae donde debe", () => {
    for (const iso of ["2000-04-23", "2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2038-04-25"]) {
      expect(domingoDePascua(Number(iso.slice(0, 4))), iso).toBe(dia(iso));
    }
    for (let a = 1950; a <= 2100; a++) expect(diaDeLaSemana(domingoDePascua(a)), String(a)).toBe(6);
  });

  it("reconoce el día de la semana, también antes de 1970", () => {
    expect(diaDeLaSemana(dia("2026-12-28"))).toBe(0); // lunes
    expect(diaDeLaSemana(dia("2027-01-03"))).toBe(6); // domingo
    for (let n = -400; n < 400; n++) expect(diaDeLaSemana(n), String(n)).toBe((new Date(n * 86_400_000).getUTCDay() + 6) % 7);
  });

  it("el Día de la Madre y el del Padre caen en domingo, el segundo de mayo y el tercero de junio", () => {
    const de = (id: IdFiesta, a: number) => FIESTAS.find((f) => f.id === id)!.dias(a)[0];
    expect([de("madre", 2026), de("padre", 2026), de("madre", 2027), de("padre", 2027)]).toEqual(["2026-05-10", "2026-06-21", "2027-05-09", "2027-06-20"].map(dia));
    for (const a of ANIOS) for (const [id, mes, desde] of [["madre", 5, 8], ["padre", 6, 15]] as const) {
      expect(diaDeLaSemana(de(id, a)), `${id} ${a}`).toBe(6);
      expect(de(id, a) - numeroDeDia(a, mes, desde), `${id} ${a}`).toBeGreaterThanOrEqual(0);
      expect(de(id, a) - numeroDeDia(a, mes, desde), `${id} ${a}`).toBeLessThan(7);
    }
  });
});

describe("la fiesta de la semana", () => {
  it("dura de lunes a domingo: antes, el mismo día y después", () => {
    expect(["2026-12-20", "2026-12-21", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"].map((d) => corto(en(d))))
      .toEqual([null, "navidad antes", "navidad antes", "navidad hoy", "navidad hoy", "navidad despues", "navidad despues", "anio-nuevo antes"]);
  });

  it("el Año Nuevo cruza de un año al otro", () => {
    expect(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-06", "2027-01-11"].map((d) => corto(en(d))))
      .toEqual(["anio-nuevo antes", "anio-nuevo hoy", "anio-nuevo hoy", "anio-nuevo despues", "anio-nuevo despues", "reyes antes", "reyes hoy", null]);
    expect(en("2026-12-30")?.saludo).toContain("El 2027");
    expect(en("2026-12-31")?.saludo).toContain("Nos vemos en el 2027");
    expect(en("2027-01-01")?.saludo).toContain("¡Feliz 2027");
    // Si el 31 es domingo, las dos semanas la celebran.
    expect(["2028-12-25", "2028-12-26", "2028-12-31", "2029-01-01", "2029-01-02", "2029-01-06", "2029-01-07"].map((d) => corto(en(d))))
      .toEqual(["navidad hoy", "anio-nuevo antes", "anio-nuevo hoy", "anio-nuevo hoy", "reyes antes", "reyes hoy", "reyes despues"]);
  });

  it("con dos fiestas en la misma semana, primero la que viene y cada una en su día", () => {
    // Semana Santa y Pascua de 2026.
    expect(["2026-03-30", "2026-04-02", "2026-04-04", "2026-04-05", "2026-04-06"].map((d) => corto(en(d))))
      .toEqual(["semana-santa antes", "semana-santa hoy", "semana-santa hoy", "pascua hoy", null]);
    // San Valentín (sábado) y el domingo de Carnaval de 2026.
    expect(["2026-02-10", "2026-02-14", "2026-02-15", "2026-02-17", "2026-02-20"].map((d) => corto(en(d))))
      .toEqual(["san-valentin antes", "san-valentin hoy", "carnaval hoy", "carnaval hoy", "carnaval despues"]);
    // El 8 de marzo de 2011 fue también martes de Carnaval: ese día es de la fiesta que solo tiene ese día.
    expect(["2011-03-07", "2011-03-08", "2011-03-09"].map((d) => corto(en(d)))).toEqual(["carnaval hoy", "mujer hoy", "mujer despues"]);
    // Halloween y Todos los Santos.
    expect(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-08", "2026-11-09"].map((d) => corto(en(d))))
      .toEqual(["halloween antes", "halloween hoy", "santos hoy", "santos hoy", "santos despues", null]);
  });

  it("en una semana sin fiestas no hay distintivo", () => {
    for (const iso of ["2026-01-20", "2026-07-08", "2026-07-21", "2026-12-08", "2027-08-30"]) expect(en(iso), iso).toBeNull();
  });

  it("todos los años, cada fiesta tiene su día", () => {
    for (const a of ANIOS) for (const f of FIESTAS) {
      const [desde, hasta] = f.dias(a);
      const suyos = Array.from({ length: hasta - desde + 1 }, (_, i) => enNumero(desde + i)).filter((x) => x?.fiesta.id === f.id && x.cuando === "hoy");
      expect(suyos.length, `${f.id} ${a}`).toBeGreaterThan(0);
    }
  });

  it("no depende de la hora", () => {
    for (const h of [0, 6, 23]) expect(corto(fiestaDeLaSemana(new Date(2026, 11, 25, h, 59, 59))), String(h)).toBe("navidad hoy");
  });
});

describe("lo que dice Kusi", () => {
  /** Todo lo que diría en estos años, con su fiesta. */
  const dichos = () => {
    const vistos = new Map<string, FiestaActiva>();
    for (let n = numeroDeDia(2024, 1, 1); n < numeroDeDia(2051, 1, 1); n++) { const f = enNumero(n); if (f) vistos.set(`${f.clave} ${f.cuando}`, f); }
    return [...vistos.values()];
  };

  it("los textos están completos, son cortos y no dejan nada por reemplazar", () => {
    for (const f of dichos()) {
      const texto = porQueLoLlevo(f);
      expect(texto, f.clave).not.toMatch(/[{}]|undefined|NaN/);
      expect(texto.length, texto).toBeLessThanOrEqual(110);
      if (f.cuando !== "despues") expect(f.saludo, f.clave).toBe(texto); else expect(f.saludo, f.clave).toBeNull();
    }
  });

  it("si nombra un día, es el de la fiesta", () => {
    const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    let revisados = 0;
    for (const f of FIESTAS) for (const texto of [f.antes ?? "", ...f.hoy]) {
      const m = texto.match(/\b(\d{1,2}) de (\p{L}+)/u);
      if (!m) continue;
      revisados++;
      for (const a of [2026, 2027]) expect(f.dias(a)[0], f.id).toBe(numeroDeDia(a, meses.indexOf(m[2]) + 1, Number(m[1])));
    }
    expect(revisados).toBeGreaterThanOrEqual(8);
    // Las que dicen «el domingo» caen en domingo.
    for (const f of FIESTAS) if (/^El domingo/.test(f.antes ?? "")) for (const a of ANIOS) expect(diaDeLaSemana(f.dias(a)[0]), f.id).toBe(6);
  });

  it("las que no saludan antes es porque siempre vienen detrás de otra", () => {
    for (const f of dichos()) if (f.cuando === "antes") expect(f.fiesta.antes, f.clave).toBeTruthy();
  });

  it("en las fechas serias habla con respeto", () => {
    const sobrias = FIESTAS.filter((f) => f.sobria);
    expect(sobrias.map((f) => f.id)).toEqual(["mujer", "semana-santa", "santos"]);
    for (const f of sobrias) for (const texto of [f.antes ?? "", ...f.hoy]) expect(texto, f.id).not.toMatch(/[¡!]|causa|bacán|chamba/);
  });

  it("no repite el saludo: hay uno antes y otro por cada texto del mismo día", () => {
    const claves = (isos: string[]) => isos.map((d) => en(d)!.clave);
    const [antes, antes2, n24, n25] = claves(["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-25"]);
    expect(antes).toBe(antes2);
    expect(new Set([antes, n24, n25]).size).toBe(3);
    expect(new Set(claves(["2026-02-15", "2026-02-16", "2026-02-17"])).size).toBe(1); // Carnaval: tres días, un saludo
    expect(en("2027-12-25")!.clave).not.toBe(n25); // el año siguiente sí vuelve a saludar
  });

  it("cuenta lo que lleva puesto en primera persona", () => {
    const lleva = (id: IdFiesta) => loQueLlevo(FIESTAS.find((f) => f.id === id)!);
    expect(lleva("navidad")).toBe("mi gorro navideño");
    expect(lleva("musica")).toBe("mis audífonos");
    expect(lleva("padre")).toBe("mi bigote y mi corbata");
    expect(lleva("docentes")).toBe("mis lentes y una manzana");
    for (const f of FIESTAS) expect(loQueLlevo(f), f.id).toMatch(/^mis? /);
    expect(porQueLoLlevo(en("2026-12-26")!)).toBe("Esta semana fue Navidad. Me quedo con mi gorro navideño hasta el domingo.");
  });
});
