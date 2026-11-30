// Dati locali in IndexedDB: libreria, progresso di lettura, pagina raggiunta in ogni capitolo,
// segnalibri e capitoli scaricati. Le immagini scaricate stanno nella Cache API (downloads.ts).

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { track } from "./syncQueue";
import { allChapters, type Series } from "./mangaworld";

export interface SeriesRecord {
  id: string;
  series: Series;
  inLibrary: boolean;
  /** Quando è stata aggiunta alla libreria */
  addedAt?: number;
  /** Ultimo aggiornamento della copia locale dal sito */
  fetchedAt: number;
  /** Capitoli comparsi sul sito dall'ultima volta che si è aperta la serie */
  newChapters?: string[];
  /** Quando sono comparsi capitoli nuovi l'ultima volta */
  updatedAt?: number;
  /** Messa in pausa a mano: finisce nello scaffale "In pausa" */
  paused?: boolean;
}

/** Quello che viaggia tra i dispositivi di una serie: l'essenziale per mostrarla, il resto si riscarica */
export function seriesSyncData(rec: SeriesRecord) {
  return {
    slug: rec.series.slug,
    title: rec.series.title,
    cover: rec.series.cover,
    inLibrary: rec.inLibrary,
    paused: rec.paused ?? false,
    addedAt: rec.addedAt ?? null,
  };
}

/** Capitoli della serie nuova che la copia precedente non aveva */
export function addedChapters(prev: Series | undefined, next: Series): string[] {
  if (!prev) return [];
  const known = new Set(allChapters(prev).map((c) => c.id));
  return allChapters(next)
    .filter((c) => !known.has(c.id))
    .map((c) => c.id);
}

/** L'ultimo punto letto di una serie, e i capitoli finiti */
export interface ProgressRecord {
  seriesId: string;
  chapterId: string;
  /** Pagina corrente, da 0 */
  page: number;
  pageCount: number;
  updatedAt: number;
  read: string[];
}

/** La pagina raggiunta in un singolo capitolo */
export interface PositionRecord {
  chapterId: string;
  seriesId: string;
  page: number;
  pageCount: number;
  updatedAt: number;
  /** Tolta dalla cronologia: la pagina resta ricordata; torna visibile alla prossima lettura del capitolo */
  hidden?: boolean;
}

export interface BookmarkRecord {
  /** `${chapterId}:${page}` */
  id: string;
  seriesId: string;
  slug: string;
  seriesTitle: string;
  chapterId: string;
  chapterTitle: string;
  /** Pagina, da 0 */
  page: number;
  /** Immagine della pagina, per l'anteprima */
  image: string;
  createdAt: number;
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
  positions: { key: string; value: PositionRecord; indexes: { bySeries: string } };
  bookmarks: { key: string; value: BookmarkRecord; indexes: { bySeries: string } };
  downloads: { key: string; value: DownloadRecord; indexes: { bySeries: string } };
}

let dbPromise: Promise<IDBPDatabase<ReaderDB>> | null = null;

export function db(): Promise<IDBPDatabase<ReaderDB>> {
  dbPromise ??= openDB<ReaderDB>("tankobon", 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore("series", { keyPath: "id" });
        d.createObjectStore("progress", { keyPath: "seriesId" });
        d.createObjectStore("downloads", { keyPath: "chapterId" }).createIndex("bySeries", "seriesId");
      }
      if (oldVersion < 2) {
        d.createObjectStore("positions", { keyPath: "chapterId" }).createIndex("bySeries", "seriesId");
        d.createObjectStore("bookmarks", { keyPath: "id" }).createIndex("bySeries", "seriesId");
      }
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
/** Per chi scrive nel database da fuori (es. l'importazione di un backup) */
export const notifyDbChange = changed;

// ---------- Serie ----------

export async function getSeriesRecord(id: string): Promise<SeriesRecord | undefined> {
  return (await db()).get("series", id);
}

/** Salva l'ultima versione della serie, mantenendo lo stato "in libreria" */
export async function storeSeries(series: Series): Promise<SeriesRecord> {
  const d = await db();
  const prev = await d.get("series", series.id);
  const added = addedChapters(prev?.series, series);
  // Restano "nuovi" solo i capitoli che la serie ha ancora
  const existing = new Set(allChapters(series).map((c) => c.id));
  const newChapters = [...new Set([...(prev?.newChapters ?? []), ...added])].filter((id) => existing.has(id));
  const rec: SeriesRecord = {
    ...prev,
    id: series.id,
    series,
    inLibrary: prev?.inLibrary ?? false,
    fetchedAt: Date.now(),
    newChapters,
    updatedAt: added.length ? Date.now() : prev?.updatedAt,
  };
  await d.put("series", rec);
  changed();
  return rec;
}

export async function setInLibrary(series: Series, inLibrary: boolean): Promise<void> {
  const d = await db();
  const prev = await d.get("series", series.id);
  const rec: SeriesRecord = {
    ...prev,
    id: series.id,
    series,
    fetchedAt: prev?.fetchedAt ?? Date.now(),
    inLibrary,
    addedAt: inLibrary ? (prev?.addedAt ?? Date.now()) : undefined,
  };
  await d.put("series", rec);
  track("series", rec.id, seriesSyncData(rec));
  changed();
}

/** Rimette una serie com'era (per annullare "Togli dalla libreria" senza perdere la data di aggiunta) */
export async function restoreSeriesRecord(rec: SeriesRecord): Promise<void> {
  await (await db()).put("series", rec);
  track("series", rec.id, seriesSyncData(rec));
  changed();
}

export async function setPaused(id: string, paused: boolean): Promise<void> {
  const d = await db();
  const rec = await d.get("series", id);
  if (!rec) return;
  const next = { ...rec, paused: paused || undefined };
  await d.put("series", next);
  track("series", id, seriesSyncData(next));
  changed();
}

/** La serie è stata aperta: i capitoli nuovi diventano normali */
export async function markSeen(id: string): Promise<void> {
  const d = await db();
  const rec = await d.get("series", id);
  if (!rec?.newChapters?.length) return;
  await d.put("series", { ...rec, newChapters: [] });
  changed();
}

export async function librarySeries(): Promise<SeriesRecord[]> {
  return (await (await db()).getAll("series")).filter((s) => s.inLibrary);
}

// ---------- Progresso e pagina raggiunta ----------

export async function getProgress(seriesId: string): Promise<ProgressRecord | undefined> {
  return (await db()).get("progress", seriesId);
}

export async function allProgress(): Promise<ProgressRecord[]> {
  return (await db()).getAll("progress");
}

export async function getPosition(chapterId: string): Promise<PositionRecord | undefined> {
  return (await db()).get("positions", chapterId);
}

/** Tutte le pagine raggiunte, dalla più recente: la cronologia di lettura */
export async function allPositions(): Promise<PositionRecord[]> {
  return (await (await db()).getAll("positions")).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Toglie (o rimette) capitoli dalla cronologia senza dimenticare la pagina raggiunta */
export async function setHiddenInHistory(chapterIds: string[], hidden: boolean): Promise<void> {
  const tx = (await db()).transaction("positions", "readwrite");
  for (const id of chapterIds) {
    const p = await tx.store.get(id);
    if (p) {
      const next = { ...p, hidden: hidden || undefined };
      await tx.store.put(next);
      track("position", id, next);
    }
  }
  await tx.done;
  changed();
}

export async function allSeriesRecords(): Promise<SeriesRecord[]> {
  return (await db()).getAll("series");
}

export async function positionsForSeries(seriesId: string): Promise<PositionRecord[]> {
  return (await db()).getAllFromIndex("positions", "bySeries", seriesId);
}

/** Ricorda la pagina raggiunta nel capitolo e aggiorna il punto di lettura della serie */
export async function saveProgress(seriesId: string, chapterId: string, page: number, pageCount: number): Promise<void> {
  const d = await db();
  const tx = d.transaction(["progress", "positions"], "readwrite");
  const progress = tx.objectStore("progress");
  const prev = await progress.get(seriesId);
  const read = new Set(prev?.read ?? []);
  if (pageCount > 0 && page >= pageCount - 1) read.add(chapterId);
  const now = Date.now();
  const rec = { seriesId, chapterId, page, pageCount, updatedAt: now, read: [...read] };
  const pos = { chapterId, seriesId, page, pageCount, updatedAt: now };
  await progress.put(rec);
  await tx.objectStore("positions").put(pos);
  await tx.done;
  track("progress", seriesId, rec, now);
  track("position", chapterId, pos, now);
  changed();
}

export async function setChapterRead(seriesId: string, chapterId: string, isRead: boolean): Promise<void> {
  return setChaptersRead(seriesId, [chapterId], isRead);
}

/** Segna più capitoli come letti o da leggere con una sola scrittura (volumi, multiselezione) */
export async function setChaptersRead(seriesId: string, chapterIds: string[], isRead: boolean): Promise<void> {
  if (chapterIds.length === 0) return;
  const d = await db();
  const tx = d.transaction("progress", "readwrite");
  const prev = await tx.store.get(seriesId);
  const read = new Set(prev?.read ?? []);
  for (const id of chapterIds) {
    if (isRead) read.add(id);
    else read.delete(id);
  }
  const rec = {
    seriesId,
    chapterId: prev?.chapterId ?? chapterIds[0],
    page: prev?.page ?? 0,
    pageCount: prev?.pageCount ?? 0,
    updatedAt: prev?.updatedAt ?? Date.now(),
    read: [...read],
  };
  await tx.store.put(rec);
  await tx.done;
  track("progress", seriesId, rec);
  changed();
}

/** Com'erano progresso e pagina di un capitolo, per annullare "Segna come non letto" */
export interface ChapterSnapshot {
  progress?: ProgressRecord;
  position?: PositionRecord;
}

/**
 * Un capitolo aperto solo per curiosità: si dimentica la pagina raggiunta e torna da leggere. Se era il punto
 * di lettura della serie, il punto torna al capitolo letto prima; senza altri capitoli la serie esce da Riprendi.
 */
export async function markChapterUnread(seriesId: string, chapterId: string): Promise<ChapterSnapshot> {
  const d = await db();
  const tx = d.transaction(["progress", "positions"], "readwrite");
  const progress = tx.objectStore("progress");
  const positions = tx.objectStore("positions");
  const prev = await progress.get(seriesId);
  const position = await positions.get(chapterId);
  if (position) await positions.delete(chapterId);
  if (prev) {
    const read = prev.read.filter((id) => id !== chapterId);
    if (prev.chapterId !== chapterId) {
      await progress.put({ ...prev, read });
    } else {
      const others = (await positions.index("bySeries").getAll(seriesId)).sort((a, b) => b.updatedAt - a.updatedAt);
      const back = others[0];
      if (back) {
        await progress.put({ ...prev, chapterId: back.chapterId, page: back.page, pageCount: back.pageCount, updatedAt: back.updatedAt, read });
      } else if (read.length) {
        // Restano i capitoli segnati come letti, ma nessun punto di lettura
        await progress.put({ ...prev, page: 0, pageCount: 0, read });
      } else {
        await progress.delete(seriesId);
      }
    }
  }
  await tx.done;
  if (position) track("position", chapterId, null);
  if (prev) track("progress", seriesId, (await d.get("progress", seriesId)) ?? null);
  changed();
  return { progress: prev, position };
}

/** Rimette progresso e pagina com'erano prima di markChapterUnread */
export async function restoreChapter(seriesId: string, snap: ChapterSnapshot): Promise<void> {
  const d = await db();
  const tx = d.transaction(["progress", "positions"], "readwrite");
  if (snap.progress) await tx.objectStore("progress").put(snap.progress);
  else await tx.objectStore("progress").delete(seriesId);
  if (snap.position) await tx.objectStore("positions").put(snap.position);
  await tx.done;
  track("progress", seriesId, snap.progress ?? null);
  if (snap.position) track("position", snap.position.chapterId, snap.position);
  changed();
}

// ---------- Segnalibri ----------

export const bookmarkId = (chapterId: string, page: number) => `${chapterId}:${page}`;

export async function allBookmarks(): Promise<BookmarkRecord[]> {
  return (await (await db()).getAll("bookmarks")).sort((a, b) => b.createdAt - a.createdAt);
}

export async function bookmarksForSeries(seriesId: string): Promise<BookmarkRecord[]> {
  return (await (await db()).getAllFromIndex("bookmarks", "bySeries", seriesId)).sort(
    (a, b) => b.createdAt - a.createdAt,
  );
}

export async function addBookmark(rec: Omit<BookmarkRecord, "id" | "createdAt">): Promise<void> {
  const full = { ...rec, id: bookmarkId(rec.chapterId, rec.page), createdAt: Date.now() };
  await (await db()).put("bookmarks", full);
  track("bookmark", full.id, full, full.createdAt);
  changed();
}

export async function removeBookmark(id: string): Promise<void> {
  await (await db()).delete("bookmarks", id);
  track("bookmark", id, null);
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
