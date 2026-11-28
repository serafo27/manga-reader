// Controllo dei capitoli nuovi per le serie in libreria.
// Riscarica ogni serie (una richiesta al proxy a testa) al massimo ogni qualche ora:
// storeSeries confronta con la copia salvata e segna i capitoli comparsi.

import { librarySeries, storeSeries } from "./db";
import { fetchSeries } from "./mangaworld";

const LAST_CHECK_KEY = "tankobon.lastUpdateCheck";
/** Ogni quanto si ricontrolla da solo */
export const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;
/** Serie scaricate in parallelo */
const CONCURRENCY = 2;

function lastCheck(): number {
  try {
    return Number(localStorage.getItem(LAST_CHECK_KEY)) || 0;
  } catch {
    return 0;
  }
}

let running: Promise<number> | null = null;

/**
 * Riscarica le serie in libreria e restituisce quante hanno capitoli nuovi.
 * Senza `force` non fa nulla se l'ultimo controllo è recente o se si è offline.
 */
export function checkForUpdates({ force = false } = {}): Promise<number> {
  if (running) return running;
  if (!navigator.onLine) return Promise.resolve(0);
  if (!force && Date.now() - lastCheck() < CHECK_EVERY_MS) return Promise.resolve(0);

  running = (async () => {
    const series = await librarySeries();
    const queue = [...series];
    let updated = 0;
    const worker = async () => {
      for (let rec = queue.shift(); rec; rec = queue.shift()) {
        try {
          const before = rec.newChapters?.length ?? 0;
          const after = (await storeSeries(await fetchSeries(rec.id, rec.series.slug))).newChapters?.length ?? 0;
          if (after > before) updated++;
        } catch {
          // Una serie che non risponde non ferma le altre
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    try {
      localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
    } catch {
      // Senza spazio locale si ricontrollerà alla prossima apertura
    }
    return updated;
  })().finally(() => {
    running = null;
  });
  return running;
}
