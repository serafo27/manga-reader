// Elabora una pagina fuori dal thread principale: la scarica, la ingrandisce a passi, la migliora
// (vedi enhancePage) e la restituisce come JPEG
import { enhancePage, upscaleFactor } from "./enhancePixels";

/** Ridisegna l'immagine a una nuova misura con l'interpolazione migliore del browser */
function resize(src: CanvasImageSource, w: number, h: number): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  return c;
}

self.onmessage = async (e: MessageEvent<{ id: number; url: string; targetWidth: number; strong: boolean }>) => {
  const { id, url, targetWidth, strong } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Errore ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob());
    const s = upscaleFactor(bitmap.width, bitmap.height, targetWidth);
    const w = Math.round(bitmap.width * s);
    const h = Math.round(bitmap.height * s);
    // Ingrandimenti forti in due passi: i contorni restano più puliti che in un salto solo
    let source: CanvasImageSource = bitmap;
    if (s > 1.4) {
      const mid = Math.sqrt(s);
      source = resize(bitmap, Math.round(bitmap.width * mid), Math.round(bitmap.height * mid));
    }
    const canvas = resize(source, w, h);
    bitmap.close();
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const img = ctx.getImageData(0, 0, w, h);
    enhancePage(img.data, w, h, { scale: s, strong });
    ctx.putImageData(img, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    self.postMessage({ id, blob });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message });
  }
};
