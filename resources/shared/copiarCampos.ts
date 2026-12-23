import type { CampoEditor, Pagina } from "./plataforma";

/*
 * Copiar un campo del editor y pegarlo en otra página o en todas (Editor.tsx): por ejemplo, la firma al pie de cada
 * página sin tener que marcarla página por página. La copia va al mismo lugar relativo de la hoja, así también cuadra en
 * páginas de otro tamaño, y conserva su tamaño en puntos.
 */

/** Lo que se guarda al copiar: los datos del campo (sin lo que es solo del original) y el tamaño de su página. */
export interface CampoCopiado {
  campo: CampoEditor;
  hoja: Pagina;
}

/** Cuánto se corre una copia, en puntos, si donde se pega ya está el mismo campo (pegar en la misma página). */
export const DESFASE_PEGADO = 12;

/** Los campos que calcula el PDF y los bloqueados no se copian: nadie los llena. */
export const sePuedeCopiar = (c: Pick<CampoEditor, "tipo" | "bloqueado">) => c.tipo !== "calculo" && !c.bloqueado;

/** Copia los datos del campo. La copia ya no es el campo del formulario del PDF: queda como un campo propio. */
export function copiarCampo(c: CampoEditor, hoja: Pagina): CampoCopiado {
  const { firmante, tipo, pagina, x, y, w, h, etiqueta, obligatorio, valor } = c;
  return { campo: { firmante, tipo, pagina, x, y, w, h, etiqueta, obligatorio, valor: valor ?? null, nombrePdf: "", bloqueado: false }, hoja };
}

const redondear = (n: number) => Math.round(n * 100) / 100;
const dentro = (v: number, max: number) => redondear(Math.min(Math.max(0, v), max));

/** El mismo lugar relativo en otra hoja, en puntos, sin salirse de ella. */
export function lugarEn(r: { x: number; y: number; w: number; h: number }, desde: Pagina, hacia: Pagina) {
  const w = Math.min(r.w, hacia.ancho), h = Math.min(r.h, hacia.alto);
  return { x: dentro((r.x / desde.ancho) * hacia.ancho, hacia.ancho - w), y: dentro((r.y / desde.alto) * hacia.alto, hacia.alto - h), w, h };
}

/** ¿Ya hay en esa página un campo igual (del mismo firmante y tipo) en ese lugar? */
export const yaEsta = (campos: readonly CampoEditor[], c: Pick<CampoEditor, "firmante" | "tipo" | "pagina" | "x" | "y">) =>
  campos.some((o) => o.pagina === c.pagina && o.firmante === c.firmante && o.tipo === c.tipo && Math.abs(o.x - c.x) < 2 && Math.abs(o.y - c.y) < 2);

/**
 * La copia en una página. Si ahí ya está el mismo campo en ese lugar: con «apartar» se corre un poco (cada copia más que
 * la anterior, hacia arriba si no cabe abajo) para que se vea que es otra; sin «apartar» no se pega (null).
 */
export function pegarCampo(copia: CampoCopiado, pagina: number, hoja: Pagina, campos: readonly CampoEditor[], apartar: boolean): CampoEditor | null {
  const base = { ...copia.campo, pagina, ...lugarEn(copia.campo, copia.hoja, hoja) };
  if (!yaEsta(campos, base)) return base;
  if (!apartar) return null;
  const maxX = hoja.ancho - base.w, maxY = hoja.alto - base.h;
  for (let i = 1; i <= 40; i++) {
    for (const signo of [1, -1]) {
      const d = DESFASE_PEGADO * i * signo;
      const otro = { ...base, x: dentro(base.x + d, maxX), y: dentro(base.y + d, maxY) };
      if (!yaEsta(campos, otro)) return otro;
    }
  }
  return base;
}

/**
 * Pega en varias páginas (p. ej. «en todas»): se salta las que ya tienen el mismo campo en ese lugar (también la del
 * original) y deja de pegar al llegar al cupo de campos nuevos.
 */
export function pegarEnPaginas(copia: CampoCopiado, paginas: readonly number[], hojas: readonly Pagina[], campos: readonly CampoEditor[], cupo: number) {
  const nuevos: CampoEditor[] = [], yaEstaban: number[] = [], sinCupo: number[] = [];
  for (const n of paginas) {
    const hoja = hojas[n - 1];
    if (!hoja) continue;
    const c = pegarCampo(copia, n, hoja, campos, false);
    if (!c) yaEstaban.push(n);
    else if (nuevos.length >= cupo) sinCupo.push(n);
    else nuevos.push(c);
  }
  return { nuevos, yaEstaban, sinCupo };
}
