// Dati locali in IndexedDB: libreria, progresso di lettura e capitoli scaricati.
// Le immagini dei capitoli scaricati stanno invece nella Cache API (vedi downloads.ts).

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Series } from "./mangaworld";

export interface SeriesRecord {
  id: string;
  series: Series;
  inLibrary: boolean;
  /** Quando è stata aggiunta alla libreria */
  addedAt?: number;
  /** Ultimo aggiornamento della copia locale dal sito */
  fetchedAt: number;
}

export interface ProgressRecord {
  seriesId: string;
  chapterId: string;
  /** Pagina corrente, da 0 */
  page: number;
  pageCount: number;
  updatedAt: number;
  /** Capitoli finiti */
  read: string[];
}

export interface DownloadRecord {
  chapterId: string;
  seriesId: string;
  slug: string;
  seriesTitle: string;
  chapterTitle: string;
  volumeName: string;
  pages: string[];
  bytes: number;
  downloadedAt: number;
}

interface ReaderDB extends DBSchema {
  series: { key: string; value: SeriesRecord };
  progress: { key: string; value: ProgressRecord };
  downloads: { key: string; value: DownloadRecord; indexes: { bySeries: string } };
}

let dbPromise: Promise<IDBPDatabase<ReaderDB>> | null = null;

export function db(): Promise<IDBPDatabase<ReaderDB>> {
  dbPromise ??= openDB<ReaderDB>("tankobon", 1, {
    upgrade(d) {
      d.createObjectStore("series", { keyPath: "id" });
      d.createObjectStore("progress", { keyPath: "seriesId" });
      d.createObjectStore("downloads", { keyPath: "chapterId" }).createIndex("bySeries", "seriesId");
    },
  });
  return dbPromise;
}

// ---------- Avvisi di modifica, così le schermate si aggiornano da sole ----------

type Listener = () => void;
const listeners = new Set<Listener>();
export function onDbChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
function changed() {
  listeners.forEach((l) => l());
}

// ---------- Serie ----------

export async function getSeriesRecord(id: string): Promise<SeriesRecord | undefined> {
  return (await db()).get("series", id);
}

/** Salva l'ultima versione della serie, mantenendo lo stato "in libreria" */
export async function storeSeries(series: Series): Promise<SeriesRecord> {
  const d = await db();
  const prev = await d.get("series", series.id);
  const rec: SeriesRecord = { ...prev, id: series.id, series, inLibrary: prev?.inLibrary ?? false, fetchedAt: Date.now() };
  await d.put("series", rec);
  changed();
  return rec;
}

export async function setInLibrary(series: Series, inLibrary: boolean): Promise<void> {
  const d = await db();
  const prev = await d.get("series", series.id);
  await d.put("series", {
    id: series.id,
    series,
    fetchedAt: prev?.fetchedAt ?? Date.now(),
    inLibrary,
    addedAt: inLibrary ? (prev?.addedAt ?? Date.now()) : undefined,
  });
  changed();
}

export async function librarySeries(): Promise<SeriesRecord[]> {
  return (await (await db()).getAll("series")).filter((s) => s.inLibrary);
}

// ---------- Progresso ----------

export async function getProgress(seriesId: string): Promise<ProgressRecord | undefined> {
  return (await db()).get("progress", seriesId);
}

export async function allProgress(): Promise<ProgressRecord[]> {
  return (await db()).getAll("progress");
}

export async function saveProgress(
  seriesId: string,
  chapterId: string,
  page: number,
  pageCount: number,
): Promise<void> {
  const d = await db();
  const prev = await d.get("progress", seriesId);
  const read = new Set(prev?.read ?? []);
  if (pageCount > 0 && page >= pageCount - 1) read.add(chapterId);
  await d.put("progress", { seriesId, chapterId, page, pageCount, updatedAt: Date.now(), read: [...read] });
  changed();
}

export async function setChapterRead(seriesId: string, chapterId: string, isRead: boolean): Promise<void> {
  const d = await db();
  const prev = await d.get("progress", seriesId);
  const read = new Set(prev?.read ?? []);
  if (isRead) read.add(chapterId);
  else read.delete(chapterId);
  await d.put("progress", {
    seriesId,
    chapterId: prev?.chapterId ?? chapterId,
    page: prev?.page ?? 0,
    pageCount: prev?.pageCount ?? 0,
    updatedAt: prev?.updatedAt ?? Date.now(),
    read: [...read],
  });
  changed();
}

// ---------- Download ----------

export async function getDownload(chapterId: string): Promise<DownloadRecord | undefined> {
  return (await db()).get("downloads", chapterId);
}

export async function allDownloads(): Promise<DownloadRecord[]> {
  return (await db()).getAll("downloads");
}

export async function downloadsForSeries(seriesId: string): Promise<DownloadRecord[]> {
  return (await db()).getAllFromIndex("downloads", "bySeries", seriesId);
}

export async function putDownload(rec: DownloadRecord): Promise<void> {
  await (await db()).put("downloads", rec);
  changed();
}

export async function removeDownloadRecord(chapterId: string): Promise<void> {
  await (await db()).delete("downloads", chapterId);
  changed();
}
