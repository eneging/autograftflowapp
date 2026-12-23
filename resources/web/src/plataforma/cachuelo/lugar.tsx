import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { cargarGeo, redondearCoord, type Geo, type Ubicacion } from "../../../../shared/geo";
import { KusiNota } from "../../componentes/Kusi";

/**
 * El catálogo de lugares (unos 760 KB comprimido) se descarga aparte y una sola vez: solo cuando la persona busca un
 * lugar, usa su GPS o el asistente necesita los alcances. El navegador lo guarda (el archivo lleva su huella en el nombre).
 */
export function usarGeo(activo = true): { geo: Geo | null; error: string } {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!activo || geo) return;
    let vivo = true;
    cargarGeo().then((g) => vivo && setGeo(g)).catch(() => vivo && setError("No se pudo cargar la lista de lugares. Revisa tu conexión."));
    return () => { vivo = false; };
  }, [activo, geo]);
  return { geo, error };
}

/** Atribución que exige la licencia de los datos (ODbL). */
export function FuenteLugares() {
  return (
    <small className="cchFuente">
      Lugares: INEI (Perú) y <a href="https://github.com/dr5hn/countries-states-cities-database" target="_blank" rel="noreferrer">countries-states-cities-database</a> (ODbL).
    </small>
  );
}

interface PropsSelector {
  valor: Ubicacion | null;
  /** Lo que ya mostró el servidor («Miraflores, Lima»), para no descargar el catálogo solo para el texto. */
  texto?: string | null;
  alCambiar: (u: Ubicacion | null) => void;
  etiqueta?: string;
  ayuda?: string;
  error?: string;
  /** «Mi ubicación» con el GPS (redondeado a ~110 m). */
  conGps?: boolean;
  /** Escribir a mano un distrito que no está en la lista. */
  permitirManual?: boolean;
  placeholder?: string;
}

/** Buscador de lugares (distrito, ciudad, provincia, región o país), con «Mi ubicación» y distrito escrito a mano. */
export function SelectorLugar({
  valor, texto, alCambiar, etiqueta = "Ubicación", ayuda, error, conGps = true, permitirManual = true,
  placeholder = "Busca tu distrito, ciudad o provincia…",
}: PropsSelector) {
  const id = `lugar${useId().replace(/:/g, "")}`;
  const [activo, setActivo] = useState(false);
  // Con un lugar ya elegido y sin su texto, hace falta el catálogo para mostrarlo.
  const { geo, error: errorGeo } = usarGeo(activo || (!!valor && !texto));
  const [q, setQ] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [gps, setGps] = useState("");
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [verManual, setVerManual] = useState(!!valor?.manual);

  const lugar = geo && valor ? geo.lugar(valor.placeId) : null;
  const resultados = useMemo(() => (geo && q ? geo.buscar(q, { limite: 8, cerca: geo.puntoDe(valor) }) : []), [geo, q, valor]);
  const abierto = q !== null && q.trim() !== "";
  const mostrado = q ?? (geo && valor ? geo.corto(valor) : texto ?? "");

  function elegir(placeId: string) {
    alCambiar({ placeId });
    setQ(null);
    setGps("");
    setVerManual(false);
  }

  function teclas(e: KeyboardEvent<HTMLInputElement>) {
    if (!abierto) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setIndice((i) => Math.min(i + 1, resultados.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndice((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (resultados[indice]) elegir(resultados[indice].id); }
    else if (e.key === "Escape") { e.preventDefault(); setQ(null); }
  }

  function usarGps() {
    if (!navigator.geolocation) { setGps("Tu navegador no permite usar la ubicación. Busca tu distrito por su nombre."); return; }
    setActivo(true);
    setBuscandoGps(true);
    setGps("");
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const g = await cargarGeo();
        const { latitude: lat, longitude: lng } = pos.coords;
        const { lugar: cerca, km } = g.masCercano(lat, lng);
        if (!cerca || km > 60) setGps("No encontramos un lugar de la lista cerca de ti. Búscalo por su nombre.");
        else { alCambiar({ placeId: cerca.id, lat: redondearCoord(lat), lng: redondearCoord(lng) }); setQ(null); setVerManual(false); }
      } catch { setGps("No se pudo cargar la lista de lugares. Revisa tu conexión."); }
      finally { setBuscandoGps(false); }
    }, (e) => {
      setBuscandoGps(false);
      setGps(e.code === e.PERMISSION_DENIED
        ? "No diste permiso para usar tu ubicación. Puedes buscar tu distrito por su nombre."
        : "No pudimos obtener tu ubicación. Búscala por su nombre.");
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600_000 });
  }

  /** Distrito escrito a mano: se guarda con la región, provincia y ciudad del lugar elegido (que sí está en la lista). */
  function distritoManual(nombre: string) {
    if (!valor || !geo || !lugar) return;
    const base = { placeId: valor.placeId, ...(valor.lat != null ? { lat: valor.lat, lng: valor.lng } : {}) };
    if (!nombre.trim()) { alCambiar(base); return; }
    const { pais, region, provincia, ciudad } = geo.camposDeLugar(lugar);
    alCambiar({ ...base, manual: true, pais, region, provincia, ciudad, distrito: nombre });
  }

  const ruta = geo && valor ? geo.completo(valor) : "";
  return (
    <div className={`cchLugar ${error ? "conError" : ""}`}>
      <label htmlFor={id} className="cchEtiqueta">{etiqueta}</label>
      <div className="cchLugarAncla">
      <div className="cchLugarCaja">
        <span aria-hidden className="cchLugarPin">📍</span>
        <input
          id={id} type="text" autoComplete="off" role="combobox" aria-autocomplete="list" aria-expanded={abierto}
          aria-controls={`${id}-lista`} aria-activedescendant={abierto && resultados[indice] ? `${id}-op${indice}` : undefined}
          aria-invalid={!!error} placeholder={placeholder} value={mostrado}
          onFocus={(e) => { setActivo(true); e.currentTarget.select(); }}
          onChange={(e) => { setQ(e.target.value); setIndice(0); }}
          onBlur={() => setQ(null)}
          onKeyDown={teclas}
        />
        {conGps && (
          <button type="button" className="cchGps" onClick={usarGps} disabled={buscandoGps} title="Usar mi ubicación actual">
            ◎ <span>{buscandoGps ? "Buscando…" : "Mi ubicación"}</span>
          </button>
        )}
      </div>
      {abierto && (
        <ul className="cchLugarLista" id={`${id}-lista`} role="listbox">
          {!geo ? <li className="cchLugarNada">{errorGeo || "Cargando la lista de lugares…"}</li>
            : !resultados.length ? <li className="cchLugarNada">Sin coincidencias. Prueba con el distrito o la ciudad.</li>
            : resultados.map((l, i) => (
              <li key={l.id} id={`${id}-op${i}`} role="option" aria-selected={i === indice} className={i === indice ? "activo" : ""}
                onMouseDown={(e) => { e.preventDefault(); elegir(l.id); }} onMouseEnter={() => setIndice(i)}>
                <b>{l.nivel === "pais" ? `${l.bandera ?? ""} ` : ""}{l.nombre}</b>
                <small>{geo.etiquetaNivel(l)} · {l.etiqueta}</small>
              </li>
            ))}
        </ul>
      )}
      </div>
      <div className="cchLugarRuta" aria-live="polite">
        {valor
          ? <>
            <span>{ruta || texto || "Ubicación elegida"}</span>
            {lugar && <em>{valor.manual && valor.distrito ? `≈ distancias por ${geo!.textoPrecision(lugar.nivel, lugar.pais)}` : geo!.etiquetaNivel(lugar)}</em>}
            {valor.lat != null && <em className="cchGpsOk">◎ GPS aproximado</em>}
          </>
          : <span className="cchTenue">Aún no eliges una ubicación</span>}
      </div>
      {/* Solo si el lugar elegido no es un distrito (o ya se escribió uno a mano). */}
      {permitirManual && valor && (valor.manual || (lugar && lugar.nivel !== "distrito")) && (
        verManual && lugar
          ? <label className="cchManual">
            <span>Tu distrito (si no aparece en la lista)</span>
            <input type="text" maxLength={80} defaultValue={valor.manual ? valor.distrito ?? "" : ""} placeholder="Escribe el nombre de tu distrito"
              onBlur={(e) => distritoManual(e.target.value)} />
          </label>
          : <button type="button" className="enlace cchManualBoton" onClick={() => { setActivo(true); setVerManual(true); }}>
            {valor.manual && valor.distrito ? `Distrito escrito a mano: ${valor.distrito} · cambiar` : "¿Tu distrito no aparece en la lista?"}
          </button>
      )}
      {(gps || errorGeo) && !abierto && <span className="cchAviso" role="status">{gps || errorGeo}</span>}
      {error && <span className="error">{error}</span>}
      {/* La ayuda del lugar la dice Kusi (sobre todo, que nadie ve tu ubicación exacta). */}
      {ayuda && <KusiNota className="cchAyuda">{ayuda}</KusiNota>}
      <FuenteLugares />
    </div>
  );
}
