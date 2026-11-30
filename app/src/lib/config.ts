// Impostazioni salvate sul dispositivo: proxy e token, preferenze di lettura, ricerche recenti.
// Il token non è mai nel codice: lo inserisci tu alla prima apertura.

export interface Config {
  proxyUrl: string;
  token: string;
}

const KEY = "tankobon.config";

export const DEFAULT_PROXY_URL: string = import.meta.env.VITE_PROXY_URL ?? "http://localhost:8787";

/** Indirizzi del proxy dismessi: chi li ha salvati passa da solo a quello attuale */
const RETIRED_PROXY_URLS = ["https://manga-reader-proxy.manadex-cloudflare-probe.workers.dev"];

export function getConfig(): Config | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw) as Config;
    if (!cfg.proxyUrl || !cfg.token) return null;
    if (RETIRED_PROXY_URLS.includes(cfg.proxyUrl) && DEFAULT_PROXY_URL.startsWith("https://")) {
      cfg.proxyUrl = DEFAULT_PROXY_URL;
      saveConfig(cfg);
    }
    return cfg;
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

// ---------- Modalità di lettura ----------

export type ReaderMode = "vertical" | "paged";

export interface ReadingPrefs {
  readerMode: ReaderMode;
  /** Lettura da destra a sinistra in modalità a pagine (manga giapponese) */
  rtl: boolean;
}

interface StoredPrefs extends ReadingPrefs {
  /** Scelte valide solo per una serie, per id */
  perSeries?: Record<string, ReadingPrefs>;
}

const PREFS_KEY = "tankobon.prefs";
const DEFAULT_PREFS: ReadingPrefs = { readerMode: "vertical", rtl: true };

function readPrefs(): StoredPrefs {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<StoredPrefs>) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Preferenze per una serie: la sua scelta, se c'è, altrimenti quella generale */
export function getReadingPrefs(seriesId: string): ReadingPrefs & { perSeries: boolean } {
  const stored = readPrefs();
  const own = stored.perSeries?.[seriesId];
  if (own) return { ...own, perSeries: true };
  return { readerMode: stored.readerMode, rtl: stored.rtl, perSeries: false };
}

/** Le preferenze di lettura valide per tutte le serie (quelle scelte nelle Impostazioni) */
export function getDefaultReadingPrefs(): ReadingPrefs {
  const { readerMode, rtl } = readPrefs();
  return { readerMode, rtl };
}

export function saveDefaultReadingPrefs(prefs: ReadingPrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), readerMode: prefs.readerMode, rtl: prefs.rtl }));
}

/** Salva la scelta per tutte le serie, oppure solo per questa */
export function saveReadingPrefs(seriesId: string, prefs: ReadingPrefs, onlyThisSeries: boolean): void {
  const stored = readPrefs();
  const perSeries = { ...(stored.perSeries ?? {}) };
  const next: StoredPrefs = { ...stored, perSeries };
  if (onlyThisSeries) {
    perSeries[seriesId] = { readerMode: prefs.readerMode, rtl: prefs.rtl };
  } else {
    delete perSeries[seriesId];
    next.readerMode = prefs.readerMode;
    next.rtl = prefs.rtl;
  }
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
}

// ---------- Visualizzazione della libreria ----------

export type LibraryView = "large" | "small" | "list";

const VIEW_KEY = "tankobon.libraryView";

export function getLibraryView(): LibraryView {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "small" || v === "list" ? v : "large";
  } catch {
    return "large";
  }
}

export function saveLibraryView(view: LibraryView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

const SORT_KEY = "tankobon.librarySort";

export function getLibrarySort(): LibrarySortId {
  try {
    const v = localStorage.getItem(SORT_KEY);
    return v === "updated" || v === "title" || v === "added" ? v : "recent";
  } catch {
    return "recent";
  }
}

export function saveLibrarySort(sort: LibrarySortId): void {
  try {
    localStorage.setItem(SORT_KEY, sort);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

/** Uguale a LibrarySort di lib/shelves.ts, ripetuto qui per non creare dipendenze circolari */
export type LibrarySortId = "recent" | "updated" | "title" | "added";

// ---------- Sezione "Riprendi" ----------

/** carousel (predefinito): tre schede da scorrere; featured: l'ultima in evidenza e le due prima in piccolo */
export type ResumeStyle = "featured" | "carousel";

const RESUME_KEY = "tankobon.resumeStyle";

export function getResumeStyle(): ResumeStyle {
  try {
    return localStorage.getItem(RESUME_KEY) === "featured" ? "featured" : "carousel";
  } catch {
    return "carousel";
  }
}

export function saveResumeStyle(style: ResumeStyle): void {
  try {
    localStorage.setItem(RESUME_KEY, style);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

// ---------- Capitoli nella pagina della serie ----------

/** split: da leggere sopra e letti in una sezione in fondo; all: tutti in ordine */
export type ChapterListMode = "split" | "all";

const CHAPTER_LIST_KEY = "tankobon.chapterList";

export function getChapterListMode(): ChapterListMode {
  try {
    return localStorage.getItem(CHAPTER_LIST_KEY) === "all" ? "all" : "split";
  } catch {
    return "split";
  }
}

export function saveChapterListMode(mode: ChapterListMode): void {
  try {
    localStorage.setItem(CHAPTER_LIST_KEY, mode);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

// ---------- Luce e doppia pagina nel lettore ----------

/** Filtro sulle pagine: normale, scurito per il buio, seppia */
export type ReaderLight = "normal" | "dim" | "sepia";

const LIGHT_KEY = "tankobon.readerLight";
const SPREAD_KEY = "tankobon.spread";

export function getReaderLight(): ReaderLight {
  try {
    const v = localStorage.getItem(LIGHT_KEY);
    return v === "dim" || v === "sepia" ? v : "normal";
  } catch {
    return "normal";
  }
}

export function saveReaderLight(light: ReaderLight): void {
  try {
    localStorage.setItem(LIGHT_KEY, light);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

const ENHANCE_KEY = "tankobon.enhance";
const ENHANCE_LAST_KEY = "tankobon.enhanceLast";

/** "Migliora le pagine" nel lettore: spento, leggero (livelli e nitidezza) o forte (anche pulizia della grana) */
export type EnhanceLevel = "off" | "light" | "strong";

export function getEnhanceLevel(): EnhanceLevel {
  try {
    const v = localStorage.getItem(ENHANCE_KEY);
    // "on" è la scelta salvata prima che ci fossero i livelli
    return v === "strong" ? "strong" : v === "light" || v === "on" ? "light" : "off";
  } catch {
    return "off";
  }
}

export function saveEnhanceLevel(level: EnhanceLevel): void {
  try {
    localStorage.setItem(ENHANCE_KEY, level);
    if (level !== "off") localStorage.setItem(ENHANCE_LAST_KEY, level);
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

/** L'ultimo livello acceso: il pulsante con le scintille torna a quello */
export function getLastEnhanceLevel(): Exclude<EnhanceLevel, "off"> {
  try {
    return localStorage.getItem(ENHANCE_LAST_KEY) === "strong" ? "strong" : "light";
  } catch {
    return "light";
  }
}

/** Due pagine affiancate nella modalità a pagine quando lo schermo è largo (predefinito: sì) */
export function getSpread(): boolean {
  try {
    return localStorage.getItem(SPREAD_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveSpread(on: boolean): void {
  try {
    localStorage.setItem(SPREAD_KEY, on ? "on" : "off");
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

// ---------- Download automatici ----------

const AHEAD_KEY = "tankobon.downloadAhead";
const AUTO_DELETE_KEY = "tankobon.autoDeleteRead";
export const AHEAD_OPTIONS = [0, 3, 5, 10] as const;

/** Quanti capitoli successivi tenere scaricati mentre si legge (0 = spento, predefinito) */
export function getDownloadAhead(): number {
  try {
    const n = Number(localStorage.getItem(AHEAD_KEY));
    return (AHEAD_OPTIONS as readonly number[]).includes(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function saveDownloadAhead(n: number): void {
  try {
    localStorage.setItem(AHEAD_KEY, String(n));
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

/** Elimina la copia offline di un capitolo appena finito (spento di default) */
export function getAutoDeleteRead(): boolean {
  try {
    return localStorage.getItem(AUTO_DELETE_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveAutoDeleteRead(on: boolean): void {
  try {
    localStorage.setItem(AUTO_DELETE_KEY, on ? "on" : "off");
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

// ---------- Schermo acceso durante la lettura ----------

const KEEP_AWAKE_KEY = "tankobon.keepAwake";

/** Predefinito: acceso, così lo schermo non si spegne a metà pagina */
export function getKeepAwake(): boolean {
  try {
    return localStorage.getItem(KEEP_AWAKE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveKeepAwake(on: boolean): void {
  try {
    localStorage.setItem(KEEP_AWAKE_KEY, on ? "on" : "off");
  } catch {
    // Senza spazio locale resta valida solo per questa sessione
  }
}

// ---------- Ricerche recenti ----------

const RECENT_KEY = "tankobon.recent";

export function getRecentSearches(): string[] {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]).slice(0, 8);
  } catch {
    return [];
  }
}

export function addRecentSearch(q: string): void {
  const value = q.trim();
  if (!value) return;
  const list = [value, ...getRecentSearches().filter((s) => s.toLowerCase() !== value.toLowerCase())].slice(0, 8);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

export function clearRecentSearches(): void {
  localStorage.removeItem(RECENT_KEY);
}

// ---------- Lingue e fonti ----------

/** Lingue dei contenuti: solo italiano, italiano poi inglese, o tutte quelle scelte nelle Impostazioni */
export type LangMode = "it" | "it-en" | "all";
const LANG_MODES: LangMode[] = ["it", "it-en", "all"];

export function getLangMode(): LangMode {
  try {
    const v = localStorage.getItem("tankobon.langMode") as LangMode | null;
    return v && LANG_MODES.includes(v) ? v : "it-en";
  } catch {
    return "it-en";
  }
}

export function saveLangMode(mode: LangMode): void {
  localStorage.setItem("tankobon.langMode", mode);
  window.dispatchEvent(new Event(LANGS_EVENT));
}

/** Avvisa le pagine aperte quando cambiano le lingue dei contenuti */
export const LANGS_EVENT = "tankobon:langs";

/** Ordine delle lingue preferite (codici di MangaDex: it, en, es…) */
export function getLangOrder(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem("tankobon.langOrder") ?? "null") as unknown;
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === "string")) return v as string[];
  } catch {
    // valore rovinato: si usa quello predefinito
  }
  return ["it", "en"];
}

export function saveLangOrder(order: string[]): void {
  localStorage.setItem("tankobon.langOrder", JSON.stringify(order));
  window.dispatchEvent(new Event(LANGS_EVENT));
}

/** Le lingue da mostrare adesso, in ordine di preferenza */
export function contentLangs(mode: LangMode = getLangMode(), order: string[] = getLangOrder()): string[] {
  if (mode === "it") return ["it"];
  if (mode === "it-en") return ["it", "en"];
  return order.includes("it") ? order : ["it", ...order];
}

/** Fonte scelta per una serie presente su più siti */
export type SourcePref = "auto" | "mw" | "md";

function readMap<T>(key: string): Record<string, T> {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, T>) ?? {};
  } catch {
    return {};
  }
}

export function getSeriesSource(seriesId: string): SourcePref {
  const v = readMap<SourcePref>("tankobon.seriesSource")[seriesId];
  return v === "mw" || v === "md" ? v : "auto";
}

export function saveSeriesSource(seriesId: string, pref: SourcePref): void {
  const all = readMap<SourcePref>("tankobon.seriesSource");
  if (pref === "auto") delete all[seriesId];
  else all[seriesId] = pref;
  localStorage.setItem("tankobon.seriesSource", JSON.stringify(all));
}

/** Abbinamento di una serie di MangaWorld con MangaDex: l'id trovato, null se non c'è, "no" se separate a mano */
export interface MdLink {
  md: string | null | "no";
  at: number;
}

export function getMdLink(mwId: string): MdLink | undefined {
  return readMap<MdLink>("tankobon.mdLinks")[mwId];
}

export function saveMdLink(mwId: string, md: MdLink["md"]): void {
  const all = readMap<MdLink>("tankobon.mdLinks");
  all[mwId] = { md, at: Date.now() };
  localStorage.setItem("tankobon.mdLinks", JSON.stringify(all));
}

/** MangaDex come seconda fonte (acceso di serie) */
export function getMdEnabled(): boolean {
  try {
    return localStorage.getItem("tankobon.mdEnabled") !== "0";
  } catch {
    return true;
  }
}

export function saveMdEnabled(on: boolean): void {
  localStorage.setItem("tankobon.mdEnabled", on ? "1" : "0");
  window.dispatchEvent(new Event(LANGS_EVENT));
}

/** Nella ricerca, solo le serie di MangaDex con capitoli nelle lingue scelte (acceso di serie) */
export function getMdStrictLangs(): boolean {
  try {
    return localStorage.getItem("tankobon.mdStrict") !== "0";
  } catch {
    return true;
  }
}

export function saveMdStrictLangs(on: boolean): void {
  localStorage.setItem("tankobon.mdStrict", on ? "1" : "0");
  window.dispatchEvent(new Event(LANGS_EVENT));
}

/** Lingue che si possono aggiungere, con il codice di MangaDex */
export const LANGUAGES: { code: string; name: string }[] = [
  { code: "it", name: "Italiano" },
  { code: "en", name: "Inglese" },
  { code: "es", name: "Spagnolo" },
  { code: "es-la", name: "Spagnolo (America Latina)" },
  { code: "fr", name: "Francese" },
  { code: "de", name: "Tedesco" },
  { code: "pt-br", name: "Portoghese (Brasile)" },
  { code: "pt", name: "Portoghese" },
  { code: "ru", name: "Russo" },
  { code: "pl", name: "Polacco" },
  { code: "tr", name: "Turco" },
  { code: "id", name: "Indonesiano" },
  { code: "vi", name: "Vietnamita" },
  { code: "ja", name: "Giapponese" },
];
export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
