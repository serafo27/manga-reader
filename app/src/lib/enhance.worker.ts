// Elabora una pagina fuori dal thread principale: la scarica, la ingrandisce, ne sistema i livelli e la
// rende più nitida, poi la restituisce come JPEG
import { autoLevels, sharpen, upscaleFactor } from "./enhancePixels";

self.onmessage = async (e: MessageEvent<{ id: number; url: string; targetWidth: number }>) => {
  const { id, url, targetWidth } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Errore ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob());
    const s = upscaleFactor(bitmap.width, bitmap.height, targetWidth);
    const w = Math.round(bitmap.width * s);
    const h = Math.round(bitmap.height * s);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const img = ctx.getImageData(0, 0, w, h);
    autoLevels(img.data);
    // Dopo l'ingrandimento i contorni sono più morbidi: serve un po' più di nitidezza
    sharpen(img.data, w, h, s > 1.2 ? 0.9 : 0.6);
    ctx.putImageData(img, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
    self.postMessage({ id, blob });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message });
  }
};
