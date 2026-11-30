// Numero di serie e copertine dei più letti di un genere, ricordati per un giorno (cambiano di rado)
import { searchArchive } from "./mangaworld";

export interface GenreStats {
  total?: number;
  covers: string[];
}

const KEY = "tankobon.genreStats";
const TTL = 24 * 60 * 60 * 1000;
const inFlight = new Map<string, Promise<GenreStats>>();

type Stored = Record<string, { at: number; stats: GenreStats }>;
function readAll(): Stored {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Stored;
  } catch {
    return {};
  }
}

export function cachedGenreStats(slug: string): GenreStats | undefined {
  const hit = readAll()[slug];
  return hit && Date.now() - hit.at < TTL ? hit.stats : undefined;
}

export function loadGenreStats(slug: string): Promise<GenreStats> {
  const hit = cachedGenreStats(slug);
  if (hit) return Promise.resolve(hit);
  let p = inFlight.get(slug);
  if (!p) {
    p = searchArchive({ genre: slug, sort: "most_read" }).then((r) => {
      const stats: GenreStats = { total: r.total, covers: r.items.slice(0, 3).map((s) => s.cover).filter(Boolean) };
      try {
        const all = readAll();
        all[slug] = { at: Date.now(), stats };
        localStorage.setItem(KEY, JSON.stringify(all));
      } catch {
        // Senza memoria del browser si richiede la prossima volta
      }
      return stats;
    });
    p.finally(() => inFlight.delete(slug)).catch(() => {});
    inFlight.set(slug, p);
  }
  return p;
}
