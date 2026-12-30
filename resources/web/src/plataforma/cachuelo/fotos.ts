const KB = 1024;

/** Las fotos del perfil (catálogo y portafolio): ligeras, porque se abren muchas a la vez y se guardan todas. */
export const FOTO_PERFIL = { lado: 1280, maximo: 400 * KB };

/**
 * Reduce una foto en el navegador antes de subirla: JPG, con el lado mayor y el peso indicados (por defecto 1600 px y
 * ~880 KB; el servidor acepta hasta 900). Respeta la orientación de la cámara; lo transparente queda blanco.
 */
export async function reducirFoto(archivo: File, { lado = 1600, maximo = 880 * KB } = {}): Promise<Blob> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: "from-image" }).catch(() => null);
  if (!bmp) throw new Error("No se pudo leer la foto. Usa una imagen JPG o PNG.");
  try {
    for (const l of [lado, 1000, 800, 640].filter((x) => x <= lado)) {
      const escala = Math.min(1, l / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * escala));
      c.height = Math.max(1, Math.round(bmp.height * escala));
      const x = c.getContext("2d")!;
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(bmp, 0, 0, c.width, c.height);
      for (const calidad of [0.85, 0.72, 0.6]) {
        const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", calidad));
        if (b && b.size <= maximo) return b;
      }
    }
  } finally { bmp.close(); }
  throw new Error("La foto es demasiado pesada. Prueba con otra.");
}
