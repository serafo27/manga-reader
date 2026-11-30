import { describe, expect, it } from "vitest";
import { enhancePage, isGrayscale, upscaleFactor } from "./enhancePixels";

const gray = (values: number[]) => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]));
const at = (d: Uint8ClampedArray, p: number) => d[p * 4];

describe("migliora le pagine", () => {
  it("porta la carta grigia al bianco e l'inchiostro sbiadito al nero", () => {
    // 20×10: carta a 200, una banda di inchiostro a 60
    const w = 20;
    const h = 10;
    const d = gray(Array.from({ length: w * h }, (_, p) => (p % w >= 8 && p % w < 12 ? 60 : 200)));
    enhancePage(d, w, h, { scale: 1 });
    expect(at(d, 2)).toBeGreaterThan(245);
    expect(at(d, 5 * w + 10)).toBeLessThan(10);
  });

  it("smorza la grana nelle zone piatte", () => {
    const w = 40;
    const h = 40;
    // Carta a 230 con grana ±3, e un bordo scuro per avere un contrasto vero
    const vals = Array.from({ length: w * h }, (_, p) => (p % w < 4 ? 30 : 230 + ((p * 7919) % 7) - 3));
    const d = gray(vals);
    const spread = (x: Uint8ClampedArray) => {
      const v = Array.from({ length: 100 }, (_, k) => at(x, (20 + Math.floor(k / 10)) * w + 20 + (k % 10)));
      return Math.max(...v) - Math.min(...v);
    };
    const before = spread(d);
    enhancePage(d, w, h, { scale: 1 });
    expect(spread(d)).toBeLessThan(before);
  });

  it("rende più netto un bordo vero", () => {
    const w = 12;
    const h = 3;
    const d = gray(Array.from({ length: w * h }, (_, p) => (p % w < 6 ? 220 : 40)));
    enhancePage(d, w, h, { scale: 1 });
    // Il lato chiaro accanto al bordo diventa bianco pieno, quello scuro nero pieno
    expect(at(d, w + 5)).toBeGreaterThanOrEqual(250);
    expect(at(d, w + 6)).toBeLessThanOrEqual(5);
  });

  it("una pagina in bianco e nero resta grigia, una a colori tiene la sua tinta", () => {
    expect(isGrayscale(gray([10, 128, 250]))).toBe(true);
    const w = 10;
    const h = 10;
    const d = new Uint8ClampedArray(Array.from({ length: w * h }, (_, p) => (p < 50 ? [200, 120, 100, 255] : [60, 40, 30, 255])).flat());
    expect(isGrayscale(d)).toBe(false);
    enhancePage(d, w, h, { scale: 1 });
    // Il rosso resta più forte del verde e del blu
    expect(d[0]).toBeGreaterThan(d[1]);
    expect(d[1]).toBeGreaterThan(d[2]);
  });

  it("ingrandisce fino allo schermo, al massimo il doppio e non oltre gli 8 megapixel", () => {
    expect(upscaleFactor(800, 1200, 1170)).toBeCloseTo(1.4625);
    expect(upscaleFactor(400, 600, 1170)).toBe(2);
    expect(upscaleFactor(1600, 2400, 1170)).toBe(1);
    expect(upscaleFactor(800, 12000, 1600)).toBe(1);
  });

  it("Leggero non tocca la grana, Forte sì", () => {
    const w = 40;
    const h = 40;
    const vals = Array.from({ length: w * h }, (_, p) => (p % w < 4 ? 30 : 230 + ((p * 7919) % 7) - 3));
    const spread = (x: Uint8ClampedArray) => {
      const v = Array.from({ length: 100 }, (_, k) => at(x, (20 + Math.floor(k / 10)) * w + 20 + (k % 10)));
      return Math.max(...v) - Math.min(...v);
    };
    const light = gray(vals);
    const strong = gray(vals);
    enhancePage(light, w, h, { scale: 1, strong: false });
    enhancePage(strong, w, h, { scale: 1, strong: true });
    expect(spread(strong)).toBeLessThan(spread(light));
  });
});
