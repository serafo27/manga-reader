// Calcoli sui pixel di "Migliora le pagine", senza dipendenze: li usa il worker

/**
 * Livelli automatici: il grigio più chiaro diventa bianco e il più scuro nero, ignorando i pochi pixel
 * estremi. Le pagine quasi uniformi (bianche o nere) restano come sono.
 */
export function autoLevels(d: Uint8ClampedArray, lowPct = 0.01, highPct = 0.995): void {
  const hist = new Uint32Array(256);
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
  let lo = 0;
  let hi = 255;
  let cum = 0;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum >= n * lowPct) {
      lo = v;
      break;
    }
  }
  cum = 0;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum >= n * highPct) {
      hi = v;
      break;
    }
  }
  if (hi - lo < 40) return;
  // Non si esagera: il nero resta al massimo a 70, il bianco almeno a 185
  lo = Math.min(lo, 70);
  hi = Math.max(hi, 185);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) lut[v] = ((v - lo) * 255) / (hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = lut[d[i]];
    d[i + 1] = lut[d[i + 1]];
    d[i + 2] = lut[d[i + 2]];
  }
}

/** Maschera di contrasto: si toglie un po' della versione sfocata (filtro 1-2-1 in due passate) */
export function sharpen(d: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const blur = new Uint8ClampedArray(d.length);
  const tmp = new Uint8ClampedArray(d.length);
  const row = w * 4;
  // Orizzontale
  for (let y = 0; y < h; y++) {
    const base = y * row;
    for (let x = 0; x < w; x++) {
      const i = base + x * 4;
      const l = x > 0 ? i - 4 : i;
      const r = x < w - 1 ? i + 4 : i;
      tmp[i] = (d[l] + 2 * d[i] + d[r]) >> 2;
      tmp[i + 1] = (d[l + 1] + 2 * d[i + 1] + d[r + 1]) >> 2;
      tmp[i + 2] = (d[l + 2] + 2 * d[i + 2] + d[r + 2]) >> 2;
    }
  }
  // Verticale
  for (let y = 0; y < h; y++) {
    const up = y > 0 ? -row : 0;
    const down = y < h - 1 ? row : 0;
    for (let x = 0; x < w; x++) {
      const i = y * row + x * 4;
      blur[i] = (tmp[i + up] + 2 * tmp[i] + tmp[i + down]) >> 2;
      blur[i + 1] = (tmp[i + 1 + up] + 2 * tmp[i + 1] + tmp[i + 1 + down]) >> 2;
      blur[i + 2] = (tmp[i + 2 + up] + 2 * tmp[i + 2] + tmp[i + 2 + down]) >> 2;
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] + amount * (d[i] - blur[i]);
    d[i + 1] = d[i + 1] + amount * (d[i + 1] - blur[i + 1]);
    d[i + 2] = d[i + 2] + amount * (d[i + 2] - blur[i + 2]);
  }
}

/** Di quanto ingrandire: fino alla larghezza dello schermo, al massimo il doppio e senza superare i 12 megapixel */
export function upscaleFactor(width: number, height: number, target: number): number {
  let s = Math.min(2, Math.max(1, target / width));
  const max = 12e6;
  if (width * height * s * s > max) s = Math.max(1, Math.sqrt(max / (width * height)));
  return s;
}
