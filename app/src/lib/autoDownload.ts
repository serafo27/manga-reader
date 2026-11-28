// Download automatici: tenere pronti i prossimi capitoli e liberare spazio da quelli letti.
// Entrambi si scelgono nelle Impostazioni e sono spenti di default, perché consumano
// richieste al proxy (una per pagina) e spazio sul telefono.

import { getAutoDeleteRead, getDownloadAhead } from "./config";
import { getProgress, getSeriesRecord } from "./db";
import { deleteDownload, enqueue } from "./downloads";
import { allChapters, type Chapter, type Series } from "./mangaworld";

/** I prossimi `n` capitoli non letti dopo quello indicato, in ordine di lettura */
export function chaptersAhead(series: Series, fromChapterId: string, read: Set<string>, n: number): Chapter[] {
  if (n <= 0) return [];
  const chapters = allChapters(series);
  const i = chapters.findIndex((c) => c.id === fromChapterId);
  return chapters
    .slice(i + 1)
    .filter((c) => !read.has(c.id))
    .slice(0, n);
}

/** Aperto un capitolo di una serie in libreria: mette in coda i prossimi da tenere pronti */
export async function keepAhead(series: Series, chapterId: string): Promise<number> {
  const n = getDownloadAhead();
  if (n <= 0 || !navigator.onLine) return 0;
  const [rec, progress] = await Promise.all([getSeriesRecord(series.id), getProgress(series.id)]);
  if (!rec?.inLibrary) return 0;
  const ahead = chaptersAhead(series, chapterId, new Set(progress?.read ?? []), n);
  return ahead.length ? enqueue(series, ahead.map((c) => c.id)) : 0;
}

/** Usciti da un capitolo finito: se richiesto, la sua copia offline si elimina */
export async function cleanupFinished(chapterId: string, finished: boolean): Promise<void> {
  if (finished && getAutoDeleteRead()) await deleteDownload(chapterId);
}
