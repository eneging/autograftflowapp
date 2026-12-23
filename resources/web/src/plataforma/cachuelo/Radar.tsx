import { useNavigate } from "react-router-dom";
import type { Trabajo } from "../../../../shared/cachuelo";
import { formatoKm } from "../../../../shared/geo";
import { emojiRubro } from "./comun";

const R = 104, C = 120;

/**
 * Radar de cachuelos: tú al centro; anillos de 5, 10 y 25 km (escala de raíz: más detalle cerca) y cada trabajo
 * presencial según su rumbo y distancia. Los del mismo distrito, sin rumbo, van junto al centro.
 */
export function Radar({ trabajos, maxKm = 25 }: { trabajos: Trabajo[]; maxKm?: number }) {
  const navegar = useNavigate();
  const escala = (km: number) => R * Math.sqrt(Math.min(km, maxKm) / maxKm);
  const puntos = trabajos
    .filter((t) => t.cercania && t.cercania.km != null && t.cercania.km <= maxKm)
    .map((t, i) => {
      const c = t.cercania!;
      // Sin rumbo (mismo distrito): alrededor del centro, repartidos para no taparse.
      const grados = c.rumbo ?? (i * 137.5) % 360;
      const r = c.rumbo == null ? 16 : Math.max(16, escala(c.km!));
      const a = ((grados - 90) * Math.PI) / 180;
      return { t, x: C + r * Math.cos(a), y: C + r * Math.sin(a), km: c.km! };
    });
  return (
    <figure className="cchRadar">
      <svg viewBox="0 0 240 240" role="group" aria-label={`Radar: ${puntos.length} trabajos a ${maxKm} km o menos`}>
        <circle cx={C} cy={C} r={R} className="cchRadarFondo" />
        {[5, 10, 25].filter((k) => k <= maxKm).map((k) => (
          <g key={k}>
            <circle cx={C} cy={C} r={escala(k)} className="cchRadarAnillo" />
            <text x={C + 3} y={C - escala(k) + 11} className="cchRadarTexto">{k} km</text>
          </g>
        ))}
        <line x1={C} y1={C - R} x2={C} y2={C + R} className="cchRadarEje" />
        <line x1={C - R} y1={C} x2={C + R} y2={C} className="cchRadarEje" />
        <text x={C} y={12} textAnchor="middle" className="cchRadarTexto">N</text>
        <g className="cchRadarBarrido"><path d={`M${C},${C} L${C},${C - R} A${R},${R} 0 0,1 ${C + R * Math.sin(Math.PI / 5)},${C - R * Math.cos(Math.PI / 5)} Z`} /></g>
        {puntos.map(({ t, x, y, km }) => (
          <g key={t.id} className={`cchRadarPunto ${t.urgencia === "hoy" ? "urgente" : ""}`} tabIndex={0} role="link"
            aria-label={`${t.titulo}, a ${formatoKm(km)}`} onClick={() => navegar(`/t/${t.id}`)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); navegar(`/t/${t.id}`); } }}>
            <circle cx={x} cy={y} r={9} />
            <text x={x} y={y + 4} textAnchor="middle">{emojiRubro(t.rubro)}</text>
            <title>{t.titulo} · {formatoKm(km)}</title>
          </g>
        ))}
        <circle cx={C} cy={C} r={6} className="cchRadarYo" />
      </svg>
      <figcaption>Tú estás al centro. Toca un punto para ver el trabajo. <span className="cchPuntoUrgente" aria-hidden /> urgente</figcaption>
    </figure>
  );
}
