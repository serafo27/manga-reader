// Backup su file: libreria, progressi, pagine raggiunte, segnalibri, lista anime con episodi visti e preferenze.
// Restano fuori il token del proxy (resta solo sul telefono) e i capitoli scaricati
// (le immagini stanno nella Cache API e sono troppo pesanti per un file).
// L'importazione unisce i dati a quelli già presenti, non li cancella.

import {
  db,
  notifyDbChange,
  type BookmarkRecord,
  type PositionRecord,
  type ProgressRecord,
  type SeriesRecord,
} from "./db";
import { animeDb, type AnimeRecord, type WatchRecord } from "./animeDb";

export const BACKUP_APP = "tankobon";
export const BACKUP_VERSION = 1;

/** Preferenze in localStorage che viaggiano col backup (non la configurazione del proxy) */
const SETTING_KEYS = [
  "tankobon.prefs",
  "tankobon.libraryView",
  "tankobon.resumeStyle",
  "tankobon.chapterList",
  "tankobon.recent",
  "tankobon.keepAwake",
  "tankobon.readerLight",
  "tankobon.spread",
  "tankobon.enhance",
  "tankobon.arcs",
  "tankobon.groupBy",
  "tankobon.librarySort",
  "tankobon.downloadAhead",
  "tankobon.autoDeleteRead",
  "tankobon.langMode",
  "tankobon.langOrder",
  "tankobon.seriesSource",
  "tankobon.mdLinks",
];

export interface Backup {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  series: SeriesRecord[];
  progress: ProgressRecord[];
  positions: PositionRecord[];
  bookmarks: BookmarkRecord[];
  /** Sezione Anime (assente nei backup di prima) */
  anime?: AnimeRecord[];
  animeWatch?: WatchRecord[];
  settings: Record<string, string>;
}

export interface ImportSummary {
  series: number;
  progress: number;
  bookmarks: number;
}

// ---------- Esportazione ----------

export async function createBackup(now = new Date()): Promise<Backup> {
  const d = await db();
  const [series, progress, positions, bookmarks] = await Promise.all([
    d.getAll("series"),
    d.getAll("progress"),
    d.getAll("positions"),
    d.getAll("bookmarks"),
  ]);
  const a = await animeDb();
  const [anime, animeWatch] = await Promise.all([a.getAll("anime"), a.getAll("watch")]);
  const settings: Record<string, string> = {};
  for (const key of SETTING_KEYS) {
    try {
      const v = localStorage.getItem(key);
      if (v !== null) settings[key] = v;
    } catch {
      // Spazio locale non disponibile: si esportano solo i dati del database
    }
  }
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    series,
    progress,
    positions,
    bookmarks,
    anime,
    animeWatch,
    settings,
  };
}

export const backupFileName = (now = new Date()) => `tankobon-backup-${now.toISOString().slice(0, 10)}.json`;

/** Fa scaricare il backup come file .json */
export async function downloadBackup(): Promise<void> {
  const now = new Date();
  const backup = await createBackup(now);
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = backupFileName(now);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Lettura e controllo del file ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Tiene solo le voci con la forma giusta: un file ritoccato a mano non deve rompere il database */
function validItems<T>(v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] {
  return Array.isArray(v) ? (v.filter((x) => isObj(x) && ok(x)) as T[]) : [];
}

export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Il file non è un backup di Tankōbon: non riesco a leggerlo.");
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new Error("Il file non è un backup di Tankōbon.");
  if (!isNum(raw.version) || raw.version > BACKUP_VERSION) {
    throw new Error("Questo backup viene da una versione più nuova dell'app: aggiornala e riprova.");
  }
  const settings: Record<string, string> = {};
  if (isObj(raw.settings)) {
    for (const key of SETTING_KEYS) {
      const v = raw.settings[key];
      if (typeof v === "string") settings[key] = v;
    }
  }
  return {
    app: BACKUP_APP,
    version: raw.version,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    series: validItems<SeriesRecord>(
      raw.series,
      (x) => isStr(x.id) && isObj(x.series) && Array.isArray((x.series as Record<string, unknown>).volumes),
    ),
    progress: validItems<ProgressRecord>(
      raw.progress,
      (x) => isStr(x.seriesId) && isStr(x.chapterId) && isNum(x.page) && isNum(x.updatedAt) && Array.isArray(x.read),
    ),
    positions: validItems<PositionRecord>(
      raw.positions,
      (x) => isStr(x.chapterId) && isStr(x.seriesId) && isNum(x.page) && isNum(x.updatedAt),
    ),
    bookmarks: validItems<BookmarkRecord>(
      raw.bookmarks,
      (x) => isStr(x.id) && isStr(x.seriesId) && isStr(x.chapterId) && isNum(x.page) && isNum(x.createdAt),
    ),
    anime: validItems<AnimeRecord>(
      raw.anime,
      (x) => isStr(x.id) && isObj(x.anime) && Array.isArray((x.anime as Record<string, unknown>).episodes) && isNum(x.fetchedAt),
    ),
    animeWatch: validItems<WatchRecord>(
      raw.animeWatch,
      (x) => isStr(x.animeId) && Array.isArray(x.watched) && isStr(x.lastEpisode) && isNum(x.updatedAt),
    ),
    settings,
  };
}

// ---------- Unione con i dati presenti ----------

/** La serie resta in libreria se lo è in almeno una delle due copie; i dati del sito più recenti vincono */
export function mergeSeries(local: SeriesRecord | undefined, incoming: SeriesRecord): SeriesRecord {
  if (!local) return incoming;
  const newer = incoming.fetchedAt > local.fetchedAt ? incoming : local;
  const inLibrary = local.inLibrary || incoming.inLibrary;
  const added = [local.addedAt, incoming.addedAt].filter(isNum);
  return {
    ...newer,
    inLibrary,
    addedAt: inLibrary && added.length ? Math.min(...added) : undefined,
  };
}

/** Il punto di lettura più recente vince; i capitoli letti si sommano */
export function mergeProgress(local: ProgressRecord | undefined, incoming: ProgressRecord): ProgressRecord {
  if (!local) return incoming;
  const newer = incoming.updatedAt > local.updatedAt ? incoming : local;
  return { ...newer, read: [...new Set([...local.read, ...incoming.read])] };
}

/** L'anime resta in lista se lo è in almeno una delle due copie; la scheda più recente vince */
export function mergeAnime(local: AnimeRecord | undefined, incoming: AnimeRecord): AnimeRecord {
  if (!local) return incoming;
  const newer = incoming.fetchedAt > local.fetchedAt ? incoming : local;
  const inList = local.inList || incoming.inList;
  const added = [local.addedAt, incoming.addedAt].filter(isNum);
  return { ...newer, inList, addedAt: inList && added.length ? Math.min(...added) : undefined };
}

/** Gli episodi visti si sommano; l'ultimo episodio aperto più di recente vince */
export function mergeWatch(local: WatchRecord | undefined, incoming: WatchRecord): WatchRecord {
  if (!local) return incoming;
  const newer = incoming.updatedAt > local.updatedAt ? incoming : local;
  return { ...newer, watched: [...new Set([...local.watched, ...incoming.watched])] };
}

/** Vince la pagina raggiunta più di recente */
export function mergePosition(local: PositionRecord | undefined, incoming: PositionRecord): PositionRecord {
  return !local || incoming.updatedAt > local.updatedAt ? incoming : local;
}

export async function importBackup(backup: Backup): Promise<ImportSummary> {
  const d = await db();
  const tx = d.transaction(["series", "progress", "positions", "bookmarks"], "readwrite");
  const series = tx.objectStore("series");
  const progress = tx.objectStore("progress");
  const positions = tx.objectStore("positions");
  const bookmarks = tx.objectStore("bookmarks");

  for (const s of backup.series) await series.put(mergeSeries(await series.get(s.id), s));
  for (const p of backup.progress) await progress.put(mergeProgress(await progress.get(p.seriesId), p));
  for (const p of backup.positions) await positions.put(mergePosition(await positions.get(p.chapterId), p));
  // Un segnalibro già presente resta com'è
  for (const b of backup.bookmarks) if (!(await bookmarks.get(b.id))) await bookmarks.put(b);
  await tx.done;

  if (backup.anime?.length || backup.animeWatch?.length) {
    const atx = (await animeDb()).transaction(["anime", "watch"], "readwrite");
    const anime = atx.objectStore("anime");
    const watch = atx.objectStore("watch");
    for (const a of backup.anime ?? []) await anime.put(mergeAnime(await anime.get(a.id), a));
    for (const w of backup.animeWatch ?? []) await watch.put(mergeWatch(await watch.get(w.animeId), w));
    await atx.done;
  }

  for (const [key, value] of Object.entries(backup.settings)) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Le preferenze sono un di più: i dati sono già al sicuro nel database
    }
  }
  notifyDbChange();
  return {
    series: backup.series.filter((s) => s.inLibrary).length,
    progress: backup.progress.length,
    bookmarks: backup.bookmarks.length,
  };
}
