// Uscite dell'ultimo mese: il feed RSS (orari esatti delle ultime ore) più le pagine "Ultimi capitoli aggiunti",
// caricate una alla volta finché servono. Ogni serie compare nelle pagine alla data del suo ultimo capitolo,
// quindi un giorno è completo solo quando le pagine sono arrivate a un giorno precedente.
import { loadHome } from "./home";
import { fetchLatestPage, fetchReleases, type LatestCard, type Release } from "./mangaworld";

export const MONTH = 31 * 24 * 60 * 60 * 1000;
const TTL = 5 * 60_000;

export interface ReleaseState {
  items: Release[];
  /** Le uscite sono complete da questo momento in poi (ms) */
  complete: number;
  /** Si è arrivati a un mese fa (o il sito non ha altre pagine) */
  done: boolean;
  loading: boolean;
  error?: string;
}

/** Capitoli datati delle schede di una pagina, come uscite */
export function cardsToReleases(cards: LatestCard[]): Release[] {
  return cards.flatMap((c) =>
    c.chapters
      .filter((ch) => ch.date !== undefined)
      .map((ch) => ({
        seriesId: c.seriesId,
        slug: c.slug,
        seriesTitle: c.title,
        chapterId: ch.id,
        chapterTitle: ch.title,
        date: ch.date!,
        cover: c.cover,
        type: c.type,
        genres: [],
      })),
  );
}

/**
 * Fin dove una pagina rende complete le uscite: l'ultimo aggiornamento più vecchio tra le sue schede.
 * Contano solo le schede col capitolo più recente datato: quelle segnate "Nuovo" sono recentissime.
 */
export function pageCoverage(cards: LatestCard[]): number | undefined {
  const newest = cards.map((c) => c.chapters[0]?.date).filter((d): d is number => d !== undefined);
  return newest.length ? Math.min(...newest) : undefined;
}

export function mergeReleases(a: Release[], b: Release[]): Release[] {
  const byId = new Map(a.map((r) => [r.chapterId, r]));
  // Il feed ha l'orario esatto e i generi: vince su quello che arriva dalle pagine
  for (const r of b) if (!byId.has(r.chapterId)) byId.set(r.chapterId, r);
  return [...byId.values()].sort((x, y) => y.date - x.date);
}

class Feed {
  private state: ReleaseState = { items: [], complete: Date.now(), done: false, loading: false };
  private page = 0;
  private startedAt = 0;
  private listeners = new Set<() => void>();

  get = () => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(next: Partial<ReleaseState>) {
    this.state = { ...this.state, ...next };
    for (const fn of this.listeners) fn();
  }

  /** Prima apertura (o dati vecchi): feed + prima pagina della homepage */
  async start() {
    if (this.state.loading || (this.startedAt && Date.now() - this.startedAt < TTL && !this.state.error)) return;
    this.startedAt = Date.now();
    this.page = 1;
    this.set({ items: [], complete: Date.now(), done: false, loading: true, error: undefined });
    try {
      const [rss, home] = await Promise.all([fetchReleases(), loadHome()]);
      const fromPage = cardsToReleases(home.latest);
      const rssOldest = rss.length ? rss[rss.length - 1].date : Date.now();
      const covered = pageCoverage(home.latest);
      this.set({
        items: mergeReleases(rss, fromPage).filter((r) => r.date >= Date.now() - MONTH),
        // Il feed è completo fino al suo capitolo più vecchio; le pagine, fino al loro aggiornamento più vecchio
        complete: Math.min(rssOldest, covered ?? rssOldest),
        loading: false,
      });
    } catch (e) {
      this.startedAt = 0;
      this.set({ loading: false, error: (e as Error).message });
    }
  }

  private pending: Promise<void> | null = null;

  /** Pagina successiva degli ultimi capitoli (se ne sta già arrivando una, si aspetta quella) */
  more(): Promise<void> {
    if (this.pending) return this.pending;
    if (this.state.done || !this.page || this.state.loading) return Promise.resolve();
    this.pending = this.loadNext().finally(() => (this.pending = null));
    return this.pending;
  }

  private async loadNext() {
    this.set({ loading: true, error: undefined });
    try {
      const next = this.page + 1;
      const cards = await fetchLatestPage(next);
      this.page = next;
      const covered = pageCoverage(cards);
      const cutoff = Date.now() - MONTH;
      this.set({
        items: mergeReleases(this.state.items, cardsToReleases(cards)).filter((r) => r.date >= cutoff),
        complete: covered !== undefined ? Math.min(this.state.complete, covered) : this.state.complete,
        done: cards.length === 0 || (covered !== undefined && covered < cutoff),
        loading: false,
      });
    } catch (e) {
      this.set({ loading: false, error: (e as Error).message });
    }
  }

  /** Carica finché le uscite sono complete fino a quel momento (per saltare a un giorno) */
  async until(time: number) {
    while (!this.state.done && !this.state.error && this.state.complete > time) {
      if (this.state.loading && !this.pending) return;
      await this.more();
    }
  }
}

export const releaseFeed = new Feed();
