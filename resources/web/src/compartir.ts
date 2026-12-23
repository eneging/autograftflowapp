/** Abre WhatsApp con un mensaje (y, si se da, directo al chat de ese número). */
export function enlaceWhatsApp(texto: string, telefono?: string) {
  const numero = (telefono ?? "").replace(/\D/g, "");
  return `https://wa.me/${numero.length >= 8 ? numero : ""}?text=${encodeURIComponent(texto)}`;
}

export async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    prompt("Copia el enlace:", texto);
    return false;
  }
}
