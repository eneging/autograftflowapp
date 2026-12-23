#!/usr/bin/env node
/*
 * Convierte el catálogo de lugares de CACHUELO-JOBS (js/geo-data.js) en resources/shared/geo/lugares.json, que leen
 * la página (resources/shared/geo.ts) y Laravel (App\Servicios\Geo).
 *
 *   node scripts/geo-a-json.mjs <ruta de CACHUELO-JOBS/js/geo-data.js>
 *
 * El archivo de origen se lee como texto (no se ejecuta). Cada lugar lleva escrito el último tramo de su id
 * («santiago-de-surco» en «PE/lima/lima-metropolitana/santiago-de-surco»), calculado aquí una sola vez con la misma
 * regla que usaba Cachuelo (minúsculas, sin tildes, «-2» si se repite en la misma zona). Así PHP no necesita la
 * extensión intl para normalizar y los ids son idénticos en el servidor y en la página.
 *
 * Fuentes del catálogo: INEI vía ubigeo-peru-aumentado (Perú) y countries-states-cities-database, licencia ODbL
 * (resto de América). La licencia ODbL pide citar la fuente donde se usen los datos.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [origen] = process.argv.slice(2);
if (!origen) { console.error("Uso: node scripts/geo-a-json.mjs <ruta de geo-data.js>"); process.exit(1); }
const destino = join(dirname(fileURLToPath(import.meta.url)), "..", "resources", "shared", "geo", "lugares.json");

/* Países: código, nombre, bandera y centro aproximado (de CACHUELO-JOBS/js/geo.js). */
const PAISES = [
  ["PE", "Perú", "🇵🇪", -9.19, -75.02], ["AR", "Argentina", "🇦🇷", -38.42, -63.62], ["BO", "Bolivia", "🇧🇴", -16.29, -63.59],
  ["BR", "Brasil", "🇧🇷", -14.24, -51.93], ["CA", "Canadá", "🇨🇦", 56.13, -106.35], ["CL", "Chile", "🇨🇱", -35.68, -71.54],
  ["CO", "Colombia", "🇨🇴", 4.57, -74.3], ["CR", "Costa Rica", "🇨🇷", 9.75, -83.75], ["CU", "Cuba", "🇨🇺", 21.52, -77.78],
  ["DO", "República Dominicana", "🇩🇴", 18.74, -70.16], ["EC", "Ecuador", "🇪🇨", -1.83, -78.18], ["SV", "El Salvador", "🇸🇻", 13.79, -88.9],
  ["GT", "Guatemala", "🇬🇹", 15.78, -90.23], ["HN", "Honduras", "🇭🇳", 15.2, -86.24], ["MX", "México", "🇲🇽", 23.63, -102.55],
  ["NI", "Nicaragua", "🇳🇮", 12.87, -85.21], ["PA", "Panamá", "🇵🇦", 8.54, -80.78], ["PY", "Paraguay", "🇵🇾", -23.44, -58.44],
  ["PR", "Puerto Rico", "🇵🇷", 18.22, -66.59], ["UY", "Uruguay", "🇺🇾", -32.52, -55.77], ["VE", "Venezuela", "🇻🇪", 6.42, -66.59],
  ["US", "Estados Unidos", "🇺🇸", 39.83, -98.58], ["HT", "Haití", "🇭🇹", 18.97, -72.29], ["JM", "Jamaica", "🇯🇲", 18.11, -77.3],
  ["TT", "Trinidad y Tobago", "🇹🇹", 10.69, -61.22], ["BS", "Bahamas", "🇧🇸", 25.03, -77.4], ["BB", "Barbados", "🇧🇧", 13.19, -59.54],
  ["BZ", "Belice", "🇧🇿", 17.19, -88.5], ["GY", "Guyana", "🇬🇾", 4.86, -58.93], ["SR", "Surinam", "🇸🇷", 3.92, -56.03],
  ["AG", "Antigua y Barbuda", "🇦🇬", 17.06, -61.8], ["DM", "Dominica", "🇩🇲", 15.41, -61.37], ["GD", "Granada", "🇬🇩", 12.11, -61.68],
  ["KN", "San Cristóbal y Nieves", "🇰🇳", 17.36, -62.78], ["LC", "Santa Lucía", "🇱🇨", 13.91, -60.98], ["VC", "San Vicente y las Granadinas", "🇻🇨", 12.98, -61.29],
];
/* Código telefónico y nombre de cada nivel por país (Región › Provincia › Ciudad › Distrito). */
const META = {
  PE: ["51", "Departamento / Región", "Provincia", "Ciudad", "Distrito"], AR: ["54", "Provincia", "Partido / Departamento", "Ciudad", "Barrio"],
  BO: ["591", "Departamento", "Provincia", "Ciudad / Municipio", "Zona / Barrio"], BR: ["55", "Estado", "Mesorregión", "Ciudad / Município", "Barrio (Bairro)"],
  CA: ["1", "Provincia / Territorio", "Condado / Región", "Ciudad", "Barrio"], CL: ["56", "Región", "Provincia", "Ciudad", "Comuna"],
  CO: ["57", "Departamento", "Provincia / Subregión", "Ciudad / Municipio", "Localidad / Barrio"], CR: ["506", "Provincia", "Cantón", "Ciudad", "Distrito"],
  CU: ["53", "Provincia", "Municipio", "Ciudad", "Reparto / Consejo popular"], DO: ["1", "Provincia", "Municipio", "Ciudad", "Sector"],
  EC: ["593", "Provincia", "Cantón", "Ciudad", "Parroquia"], SV: ["503", "Departamento", "Municipio", "Ciudad", "Distrito / Colonia"],
  GT: ["502", "Departamento", "Municipio", "Ciudad", "Zona"], HN: ["504", "Departamento", "Municipio", "Ciudad", "Colonia / Barrio"],
  MX: ["52", "Estado", "Municipio / Alcaldía", "Ciudad", "Colonia"], NI: ["505", "Departamento", "Municipio", "Ciudad", "Distrito / Barrio"],
  PA: ["507", "Provincia", "Distrito", "Ciudad", "Corregimiento"], PY: ["595", "Departamento", "Distrito", "Ciudad", "Barrio"],
  PR: ["1", "Región", "Municipio", "Ciudad", "Barrio"], UY: ["598", "Departamento", "Municipio", "Ciudad", "Barrio"],
  VE: ["58", "Estado", "Municipio", "Ciudad", "Parroquia"], US: ["1", "Estado", "Condado", "Ciudad", "Barrio"],
  HT: ["509", "Departamento", "Distrito (arrondissement)", "Ciudad", "Comuna"], JM: ["1", "Condado", "Parroquia", "Ciudad", "Barrio"],
  TT: ["1", "Región", "Corporación", "Ciudad", "Barrio"], BS: ["1", "Isla", "Distrito", "Ciudad", "Barrio"],
  BB: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"], BZ: ["501", "Distrito", "Circunscripción", "Ciudad", "Barrio"],
  GY: ["592", "Región", "Distrito", "Ciudad", "Barrio"], SR: ["597", "Distrito", "Ressort", "Ciudad", "Barrio"],
  AG: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"], DM: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"],
  GD: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"], KN: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"],
  LC: ["1", "Distrito", "Sector", "Ciudad", "Barrio"], VC: ["1", "Parroquia", "Distrito", "Ciudad", "Barrio"],
};
/* Nombres populares con los que la gente busca su distrito. */
const LIMA = "PE/lima/lima-metropolitana";
const ALIAS = {
  [`${LIMA}/santiago-de-surco`]: ["Surco"], [`${LIMA}/san-juan-de-lurigancho`]: ["SJL"], [`${LIMA}/san-juan-de-miraflores`]: ["SJM"],
  [`${LIMA}/san-martin-de-porres`]: ["SMP"], [`${LIMA}/villa-el-salvador`]: ["VES"], [`${LIMA}/villa-maria-del-triunfo`]: ["VMT"],
  [`${LIMA}/lima`]: ["Cercado de Lima", "Cercado"], [`${LIMA}/lurigancho`]: ["Chosica", "Lurigancho-Chosica"],
};

const norm = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";
const limpio = (s) => String(s).replace(/[|\n\r]/g, " ").trim();

// export const GEO_DATA = { PE: `…`, AR: `…` }: cada país es un literal de plantilla sin interpolaciones.
const texto = readFileSync(origen, "utf8");
const datos = {};
for (const m of texto.matchAll(/^\s*([A-Z]{2}): `([^`]*)`/gm)) datos[m[1]] = m[2];
if (!datos.PE) { console.error("No se encontró el Perú en el archivo: ¿es CACHUELO-JOBS/js/geo-data.js?"); process.exit(1); }

const ids = new Set();
let total = 0, idMasLargo = "";
const paises = PAISES.map(([id, nombre, bandera, lat, lng]) => {
  const [tel, region, provincia, ciudad, distrito] = META[id] ?? ["", "Región", "Provincia", "Ciudad", "Distrito"];
  ids.add(id);
  // Misma regla que geo.js: id = id del padre + «/» + tramo; si ya existe, «-2», «-3»…
  const nodo = (padre, nombreLugar) => {
    const base = `${padre}/${slug(nombreLugar)}`;
    let nuevo = base;
    for (let n = 2; ids.has(nuevo); n++) nuevo = `${base}-${n}`;
    ids.add(nuevo);
    total++;
    if (nuevo.length > idMasLargo.length) idMasLargo = nuevo;
    return nuevo;
  };
  const lineas = [];
  let reg = null, prov = null;
  for (const linea of (datos[id] ?? "").split("\n")) {
    if (!linea) continue;
    const [t, nm, la = "", lo = "", extra = ""] = linea.split("|");
    let padre;
    if (t === "R") padre = id;
    else if (t === "P" && reg) padre = reg;
    else if (t === "C" && reg) padre = prov || reg;
    else if (t === "D" && prov) padre = prov;
    else continue; // geo.js también los ignoraba
    const nuevo = nodo(padre, nm);
    if (t === "R") { reg = nuevo; prov = null; }
    if (t === "P") prov = nuevo;
    // tipo|tramo|nombre|lat|lng|ciudad (lat y lng vacíos: los del padre)
    lineas.push([t, nuevo.slice(padre.length + 1), limpio(nm), la, lo, t === "P" || t === "D" ? limpio(extra) : ""].join("|"));
  }
  return { id, nombre, bandera, lat, lng, tel, etiquetas: { region, provincia, ciudad, distrito }, lugares: lineas.join("\n") };
});

const salida = {
  _fuentes: "Perú: INEI vía ubigeo-peru-aumentado (github.com/jmcastagnetto/ubigeo-peru-aumentado). Resto de América: countries-states-cities-database (github.com/dr5hn/countries-states-cities-database), licencia ODbL 1.0. Generado con scripts/geo-a-json.mjs: no editar a mano.",
  _formato: "Cada línea de «lugares»: tipo|tramo|nombre|lat|lng|ciudad. Tipos: R región, P provincia, C ciudad, D distrito. id = id del padre + «/» + tramo (el padre de R es el país; de P, la región; de C, la provincia o la región; de D, la provincia). lat y lng vacíos: los del padre.",
  alias: ALIAS,
  // Para comprobar que la página y Laravel arman los mismos ids: cuántos son y el SHA-1 de todos, ordenados y unidos con «\\n».
  huella: { total: ids.size, sha1: createHash("sha1").update([...ids].sort().join("\n")).digest("hex") },
  paises,
};
mkdirSync(dirname(destino), { recursive: true });
writeFileSync(destino, JSON.stringify(salida));
const faltan = Object.keys(ALIAS).filter((a) => !ids.has(a));
if (faltan.length) { console.error("Alias con un id que no existe:", faltan); process.exit(1); }
console.log(`${total} lugares en ${paises.length} países → ${destino} (${Math.round(JSON.stringify(salida).length / 1024)} KB). Id más largo: ${idMasLargo.length} caracteres.`);
