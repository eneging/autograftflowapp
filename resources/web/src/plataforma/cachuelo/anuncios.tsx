import { Link } from "react-router-dom";
import { Vacio } from "./comun";

/*
 * Los anuncios de trabajo son para quien tiene saldo en su cuenta (Cachuelo\Trabajos en el servidor). Tenerlo no lo gasta:
 * solo se paga la comisión al cerrar un acuerdo.
 */

/** «12 cachuelos», «1 cachuelo». */
export const cuantosCachuelos = (n: number) => `${n} ${n === 1 ? "cachuelo" : "cachuelos"}`;

/**
 * En lugar de los anuncios, para quien no tiene saldo: cuántos hay (en el título) y cómo verlos. Lo demás de Cachuelo
 * (mensajes, servicios, catálogo) sigue funcionando.
 */
export function SinSaldo({ titulo, sinKusi }: { titulo: string; sinKusi?: boolean }) {
  return (
    <Vacio icono="💰" gesto="explica" sinKusi={sinKusi} titulo={titulo}
      texto="Para verlos y escribirles a los clientes necesitas saldo en tu cuenta. Tenerlo no lo gasta: solo pagas una comisión cuando cierras un acuerdo.">
      <Link className="boton primary" to="/app/saldo#recargar">Recargar saldo</Link>
      <p className="small">
        Mientras tanto, sigue gratis con <Link to="/app/mensajes">tus mensajes</Link>, <Link to="/app/mis-servicios">tus servicios</Link> y <Link to="/app/perfil#catalogo">tu catálogo</Link>.
      </p>
    </Vacio>
  );
}

/** Cómo se ordena «Recomendados», dicho a la vista de quien elige: el saldo cambia el orden, nunca la zona. */
export function NotaOrden({ conLugar }: { conLugar: boolean }) {
  return (
    <p className="small cchTenue cchNotaOrden">
      {conLugar
        ? "✦ Primero, los de tu zona. Dentro de cada zona, quienes tienen más saldo en su cuenta."
        : "✦ Primero, quienes tienen más saldo en su cuenta. Elige un lugar para ver antes a los de tu zona."}
    </p>
  );
}
