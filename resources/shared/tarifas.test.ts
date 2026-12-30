import { describe, expect, it } from "vitest";
import { TARIFAS, alcanzaPara, comision, costoEnvio, formatoPrecio, veAnuncios, type Tarifas } from "./tarifas";

// Los mismos casos que prueba Laravel (tests/Feature/SaldoTest.php): la página y el servidor deben cobrar lo mismo.
describe("tarifas", () => {
  const t: Tarifas = {
    ...TARIFAS,
    firmantesIncluidos: 5,
    cobros: {
      ...TARIFAS.cobros,
      envio: { ...TARIFAS.cobros.envio, monto: 0.5 },
      firmanteExtra: { ...TARIFAS.cobros.firmanteExtra, monto: 0.1 },
      envioVarios: { ...TARIFAS.cobros.envioVarios, monto: 0.3 },
    },
  };

  it("un envío incluye hasta 5 firmantes y cada uno adicional suma su tarifa", () => {
    expect(costoEnvio(1, false, t)).toBe(0.5);
    expect(costoEnvio(5, false, t)).toBe(0.5);
    expect(costoEnvio(6, false, t)).toBe(0.6);
    expect(costoEnvio(7, false, t)).toBe(0.7);
    expect(costoEnvio(20, false, t)).toBe(2);
  });

  it("el envío a varios usa su propia tarifa por destinatario", () => {
    expect(costoEnvio(1, true, t)).toBe(0.3);
    expect(costoEnvio(7, true, t)).toBe(0.5);
  });

  it("sin errores de coma flotante (0.1 + 0.2)", () => {
    expect(costoEnvio(8, false, t)).toBe(0.8);
    expect(alcanzaPara(0.3, 0.1)).toBe(3);
  });

  it("cuántos usos alcanzan con un saldo", () => {
    expect(alcanzaPara(5, 0.5)).toBe(10);
    expect(alcanzaPara(4.99, 0.5)).toBe(9);
    expect(alcanzaPara(0, 0.5)).toBe(0);
    expect(alcanzaPara(5, 0)).toBe(0);
  });

  it("formato del precio según la moneda", () => {
    expect(formatoPrecio(0.5, "PEN")).toBe("S/ 0.50");
    expect(formatoPrecio(1500, "CLP")).toBe("$ 1500");
    expect(formatoPrecio(3, "XYZ")).toBe("XYZ 3.00");
  });

  it("el bono de bienvenida y las recargas son coherentes", () => {
    expect(TARIFAS.bienvenida.monto).toBeGreaterThan(0);
    expect(TARIFAS.recargas.minimo).toBeLessThanOrEqual(Math.min(...TARIFAS.recargas.montos));
    expect(TARIFAS.recargas.maximo).toBeGreaterThanOrEqual(Math.max(...TARIFAS.recargas.montos));
  });

  // Con las tarifas reales (5 %, mínimo 1, máximo 40): los mismos casos que SaldoTest::test_comision_de_cachuelo.
  it("la comisión de Cachuelo: porcentaje entre el mínimo y el máximo, nunca más que el total", () => {
    expect(TARIFAS.comision).toMatchObject({ porcentaje: 5, minimo: 1, maximo: 40 });
    expect(comision(150)).toBe(7.5);
    expect(comision(30.3)).toBe(1.52);
    expect(comision(10)).toBe(1);
    expect(comision(0.5)).toBe(0.5);
    expect(comision(1000)).toBe(40);
    expect(comision(0)).toBe(0);
  });

  // Los mismos casos que AnunciosTest (Saldo::veAnuncios).
  it("los anuncios de trabajo se ven con cualquier saldo, y con cero no", () => {
    expect(veAnuncios(0)).toBe(false);
    expect(veAnuncios(-1)).toBe(false);
    expect(veAnuncios(0.01)).toBe(true);
    expect(veAnuncios(TARIFAS.bienvenida.monto)).toBe(true);
  });

  it("el saldo mínimo para ver anuncios se compara en centavos, y nunca es cero", () => {
    const con = (saldoMinimo: number): Tarifas => ({ ...TARIFAS, anuncios: { ...TARIFAS.anuncios, saldoMinimo } });
    expect(veAnuncios(0.29, con(0.3))).toBe(false);
    expect(veAnuncios(0.1 + 0.2, con(0.3))).toBe(true);
    expect(veAnuncios(0, con(0))).toBe(false);
  });
});
