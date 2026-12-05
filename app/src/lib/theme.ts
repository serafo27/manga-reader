// Aspetto dell'app: tema scuro (quello di sempre), chiaro o e-reader (carta e inchiostro).
// Si sceglie per dispositivo e non si sincronizza: un tablet e-ink e il telefono possono differire.
import { useEffect, useState } from "react";

export type Theme = "dark" | "light" | "eink";
export type InkContrast = "soft" | "normal" | "sharp";

export interface Appearance {
  theme: Theme;
  /** E-reader: copertine e pagine in toni di grigio */
  gray: boolean;
  /** E-reader: lampo nero-bianco al cambio pagina, come il refresh dell'inchiostro */
  flash: boolean;
  /** E-reader: grana leggera sullo sfondo */
  grain: boolean;
  /** E-reader: pannelli e menu compaiono senza scorrere */
  noAnim: boolean;
  contrast: InkContrast;
}

const KEY = "tankobon.appearance";
export const DEFAULT_APPEARANCE: Appearance = { theme: "dark", gray: true, flash: true, grain: true, noAnim: false, contrast: "normal" };

const THEME_COLOR: Record<Theme, string> = { dark: "#141518", light: "#ffffff", eink: "#ecebe4" };

export function getAppearance(): Appearance {
  try {
    return { ...DEFAULT_APPEARANCE, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Appearance>) };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

const listeners = new Set<() => void>();

export function saveAppearance(next: Partial<Appearance>): void {
  const value = { ...getAppearance(), ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* memoria piena: vale fino alla chiusura */
  }
  applyAppearance(value);
  listeners.forEach((l) => l());
}

/** Mette tema e opzioni sull'elemento <html>: gli stili fanno il resto (styles.css, "Modalità e-reader") */
export function applyAppearance(a: Appearance = getAppearance()): void {
  const root = document.documentElement;
  root.dataset.theme = a.theme;
  root.dataset.contrast = a.contrast;
  root.classList.toggle("ink-gray", a.theme === "eink" && a.gray);
  root.classList.toggle("ink-grain", a.theme === "eink" && a.grain);
  root.classList.toggle("ink-still", a.theme === "eink" && a.noAnim);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[a.theme]);
}

export function useAppearance(): Appearance {
  const [value, setValue] = useState(getAppearance);
  useEffect(() => {
    const l = () => setValue(getAppearance());
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return value;
}
