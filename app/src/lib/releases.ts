// Uscite dell'ultimo mese: il feed RSS (orari esatti delle ultime ore) più le pagine "Ultimi capitoli aggiunti",
// caricate una alla volta finché servono. Ogni serie compare nelle pagine alla data del suo ultimo capitolo,
// quindi un giorno è completo solo quando le pagine sono arrivate a un giorno precedente.
import { loadHome } from "./home";
import { fetchLatestPage, fetchReleases, idTime, type LatestCard, type Release } from "./mangaworld";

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
  return cards.flatMap((c) => cardReleases(c));
}

/** Uscite di una scheda; i capitoli senza data prendono quella del feed, o la stima data */
function cardReleases(c: LatestCard, known?: Map<string, number>, estimate?: { date: number; exact: boolean }): Release[] {
  return c.chapters.flatMap((ch) => {
    const fromFeed = ch.date ?? known?.get(ch.id);
    const exact = fromFeed ?? (estimate?.exact ? estimate.date : undefined);
    const date = fromFeed ?? estimate?.date;
    if (date === undefined) return [];
    return [
      {
        seriesId: c.seriesId,
        slug: c.slug,
        seriesTitle: c.title,
        chapterId: ch.id,
        chapterTitle: ch.title,
        date,
        cover: c.cover,
        type: c.type,
        genres: [],
        ...(exact === undefined ? { approx: true } : {}),
      },
    ];
  });
}

/**
 * Le schede sono in ordine di ultimo aggiornamento. Per quelle segnate solo "Nuovo" e assenti dal feed
 * si usa l'ora scritta nell'id del capitolo, tenuta tra la scheda precedente e la successiva di cui si
 * conosce la data (l'id a volte è più recente della pubblicazione). Senza id utile si prende la data della
 * successiva, senza mostrare l'ora. Le schede in attesa di una data passano da una pagina all'altra.
 */
export class CardDater {
  private waiting: LatestCard[] = [];
  private upper = Date.now();
  constructor(private known: Map<string, number>) {}

  add(cards: LatestCard[]): Release[] {
    const out: Release[] = [];
    for (const c of cards) {
      const first = c.chapters[0];
      const date = first ? (first.date ?? this.known.get(first.id)) : undefined;
      if (date === undefined) {
        this.waiting.push(c);
        continue;
      }
      for (const w of this.waiting) {
        const fromId = w.chapters[0] && idTime(w.chapters[0].id);
        const inRange = fromId !== undefined && fromId >= date && fromId <= this.upper;
        out.push(...cardReleases(w, this.known, inRange ? { date: fromId, exact: true } : { date: fromId !== undefined ? Math.min(Math.max(fromId, date), this.upper) : date, exact: false }));
      }
      this.waiting = [];
      this.upper = date;
      out.push(...cardReleases(c, this.known));
    }
    return out;
  }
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
  private dater = new CardDater(new Map());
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
      this.dater = new CardDater(new Map(rss.map((r) => [r.chapterId, r.date])));
      const fromPage = this.dater.add(home.latest);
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
        items: mergeReleases(this.state.items, this.dater.add(cards)).filter((r) => r.date >= cutoff),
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
