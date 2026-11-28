// Indirizzo del proxy e token, salvati sul dispositivo. Il token non è mai nel codice:
// lo inserisci tu alla prima apertura.

export interface Config {
  proxyUrl: string;
  token: string;
}

const KEY = "tankobon.config";

export const DEFAULT_PROXY_URL: string = import.meta.env.VITE_PROXY_URL ?? "http://localhost:8787";

export function getConfig(): Config | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw) as Config;
    return cfg.proxyUrl && cfg.token ? cfg : null;
  } catch {
    return null;
  }
}

export function saveConfig(cfg: Config): void {
  localStorage.setItem(KEY, JSON.stringify({ ...cfg, proxyUrl: cfg.proxyUrl.replace(/\/+$/, "") }));
}

export function clearConfig(): void {
  localStorage.removeItem(KEY);
}

export type ReaderMode = "vertical" | "paged";

export interface Preferences {
  readerMode: ReaderMode;
  /** Lettura da destra a sinistra in modalità a pagine (manga giapponese) */
  rtl: boolean;
}

const PREFS_KEY = "tankobon.prefs";

export function getPrefs(): Preferences {
  const defaults: Preferences = { readerMode: "vertical", rtl: true };
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Preferences>) };
  } catch {
    return defaults;
  }
}

export function savePrefs(p: Preferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
}
