// Calcoli sui pixel di "Migliora le pagine", senza dipendenze: li usa il worker.
// Si lavora solo sulla luminosità (il chiaro/scuro): le pagine in bianco e nero restano grigie e
// quelle a colori non cambiano tinta.

/** Di quanto ingrandire: fino alla larghezza dello schermo, al massimo il doppio e senza superare gli 8 megapixel */
export function upscaleFactor(width: number, height: number, target: number): number {
  let s = Math.min(2, Math.max(1, target / width));
  const max = 8e6;
  if (width * height * s * s > max) s = Math.max(1, Math.sqrt(max / (width * height)));
  return s;
}

/** Una pagina è in bianco e nero se quasi nessun pixel ha colore (si guarda un campione) */
export function isGrayscale(d: Uint8ClampedArray): boolean {
  const n = d.length / 4;
  const step = Math.max(1, Math.floor(n / 20000));
  let colored = 0;
  let seen = 0;
  for (let p = 0; p < n; p += step) {
    const i = p * 4;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx - mn > 24) colored++;
    seen++;
  }
  return colored / seen < 0.02;
}

/** Sfocatura leggera 1-2-1 in orizzontale e in verticale; `tmp` è un appoggio della stessa misura */
function blur121(src: Float32Array, out: Float32Array, tmp: Float32Array, w: number, h: number): void {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const l = x > 0 ? i - 1 : i;
      const r = x < w - 1 ? i + 1 : i;
      tmp[i] = (src[l] + 2 * src[i] + src[r]) * 0.25;
    }
  }
  for (let y = 0; y < h; y++) {
    const up = y > 0 ? -w : 0;
    const down = y < h - 1 ? w : 0;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      out[i] = (tmp[i + up] + 2 * tmp[i] + tmp[i + down]) * 0.25;
    }
  }
}

/** Il valore sotto cui sta la quota `pct` dei pixel */
function percentile(hist: Uint32Array, n: number, pct: number): number {
  let cum = 0;
  for (let v = 0; v < 256; v++) {
    cum += hist[v];
    if (cum >= n * pct) return v;
  }
  return 255;
}

export interface EnhanceOptions {
  /** Quanto è stata ingrandita la pagina: dopo un ingrandimento i contorni vanno ripresi di più */
  scale: number;
  /** Forte: anche la pulizia della grana e una nitidezza più decisa, per le scansioni peggiori */
  strong?: boolean;
}

/**
 * Migliora una pagina già ingrandita:
 * 1. (Forte) ammorbidisce grana e blocchi JPEG nelle zone piatte, senza toccare linee e testo;
 * 2. porta la carta al bianco e l'inchiostro al nero (livelli automatici), con i mezzi toni un po' più scuri;
 * 3. rende più netti i contorni veri, ignorando le piccole variazioni che sono rumore.
 */
export function enhancePage(d: Uint8ClampedArray, w: number, h: number, { scale, strong = true }: EnhanceOptions): void {
  const n = w * h;
  const gray = isGrayscale(d);
  const y = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) y[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  // Per le pagine a colori serve la luminosità di partenza, per spostare i canali della stessa quantità
  const start = gray ? null : Uint8ClampedArray.from(y);
  const blur = new Float32Array(n);
  const tmp = new Float32Array(n);

  // 1. Zone piatte (solo con Forte): le piccole differenze dalla media vicina sono grana, si smorzano
  if (strong) {
    const noise = scale > 1.2 ? 10 : 8;
    blur121(y, blur, tmp, w, h);
    for (let p = 0; p < n; p++) {
      const diff = y[p] - blur[p];
      const a = Math.abs(diff);
      if (a < noise) y[p] = blur[p] + diff * (a / noise);
    }
  }

  // 2. Livelli automatici con un po' di gamma: carta bianca, inchiostro pieno
  const hist = new Uint32Array(256);
  for (let p = 0; p < n; p++) hist[Math.max(0, Math.min(255, y[p] | 0))]++;
  let lo = percentile(hist, n, 0.01);
  let hi = percentile(hist, n, 0.995);
  // Il bianco è la carta: il grigio chiaro più frequente. Con la grana i pixel più chiari sono rumore,
  // quindi il punto di bianco si ferma poco sopra la carta
  let paper = 128;
  for (let v = 129; v < 256; v++) if (hist[v] > hist[paper]) paper = v;
  if (hist[paper] > n * 0.05) hi = Math.min(hi, paper + 4);
  if (hi - lo >= 40) {
    // Non si esagera: il nero resta al massimo a 70, il bianco almeno a 185
    lo = Math.min(lo, 70);
    hi = Math.max(hi, 185);
    const lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
      lut[v] = Math.pow(t, strong ? 1.15 : 1.08) * 255;
    }
    for (let p = 0; p < n; p++) {
      const v = Math.max(0, Math.min(255, y[p]));
      const f = v | 0;
      const frac = v - f;
      y[p] = f < 255 ? lut[f] + (lut[f + 1] - lut[f]) * frac : lut[255];
    }
  }

  // 3. Nitidezza con soglia: raggio più ampio dopo un ingrandimento
  const big = scale > 1.2;
  blur121(y, blur, tmp, w, h);
  let base = blur;
  if (big) {
    // Seconda passata: una sfocatura più larga, per riprendere contorni ammorbiditi dall'ingrandimento
    base = new Float32Array(n);
    blur121(blur, base, tmp, w, h);
  }
  const amount = strong ? (big ? 1.0 : 0.7) : big ? 0.7 : 0.45;
  const threshold = 3;
  for (let p = 0; p < n; p++) {
    const det = y[p] - base[p];
    const a = Math.abs(det);
    if (a > threshold) y[p] += amount * (det - Math.sign(det) * threshold);
  }

  // Ritorno ai pixel
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (gray) {
      d[i] = d[i + 1] = d[i + 2] = y[p];
    } else {
      const delta = y[p] - start![p];
      d[i] = d[i] + delta;
      d[i + 1] = d[i + 1] + delta;
      d[i + 2] = d[i + 2] + delta;
    }
  }
}
