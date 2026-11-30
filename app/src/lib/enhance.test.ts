import { describe, expect, it } from "vitest";
import { autoLevels, sharpen, upscaleFactor } from "./enhance";

const gray = (values: number[]) => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]));

describe("migliora le pagine", () => {
  it("porta la carta grigia al bianco e l'inchiostro sbiadito al nero", () => {
    // Una scansione sbiadita: carta a 200, inchiostro a 60
    const d = gray([...Array(90).fill(200), ...Array(10).fill(60)]);
    autoLevels(d);
    expect(d[0]).toBe(255);
    expect(d[90 * 4]).toBe(0);
  });

  it("lascia stare le pagine quasi uniformi", () => {
    const d = gray(Array(100).fill(240));
    autoLevels(d);
    expect(d[0]).toBe(240);
  });

  it("rende più netto un bordo", () => {
    // Riga di 6 pixel: 3 chiari e 3 scuri
    const d = gray([180, 180, 180, 80, 80, 80]);
    sharpen(d, 6, 1, 1);
    expect(d[2 * 4]).toBeGreaterThan(180);
    expect(d[3 * 4]).toBeLessThan(80);
    expect(d[3]).toBe(255);
  });

  it("ingrandisce fino allo schermo, al massimo il doppio e non oltre i 12 megapixel", () => {
    expect(upscaleFactor(800, 1200, 1170)).toBeCloseTo(1.4625);
    expect(upscaleFactor(400, 600, 1170)).toBe(2);
    expect(upscaleFactor(1600, 2400, 1170)).toBe(1);
    expect(upscaleFactor(800, 12000, 1600)).toBeCloseTo(Math.sqrt(12e6 / 9.6e6));
  });
});
