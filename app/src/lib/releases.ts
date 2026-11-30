// Uscite dell'ultimo mese: il feed RSS (orari esatti delle ultime ore) più le pagine "Ultimi capitoli aggiunti",
// caricate una alla volta finché servono. Ogni serie compare nelle pagine alla data del suo ultimo capitolo,
// quindi un giorno è completo solo quando le pagine sono arrivate a un giorno precedente.
import { loadHome } from "./home";
import { contentLangs, getMdEnabled } from "./config";
import { fetchMdLatest, fetchMdMangas, type MdManga } from "./mangadex";
import { fetchLatestPage, fetchReleases, idTime, type LatestCard, type Release } from "./mangaworld";
import { MD_PREFIX, slugify } from "./sources";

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

/** Ultimi capitoli di MangaDex come uscite (copertine chieste a parte: l'elenco non le include) */
/**
 * Un capitolo si mostra solo se la serie non c'è in una lingua preferita prima della sua: con "italiano,
 * poi inglese" i capitoli inglesi compaiono solo per le serie che non hanno l'italiano.
 */
export function preferredRelease(chapterLang: string, seriesLangs: string[] | undefined, langs: string[]): boolean {
  const rank = langs.indexOf(chapterLang);
  if (rank <= 0 || !seriesLangs) return rank >= 0;
  return !langs.slice(0, rank).some((l) => seriesLangs.includes(l));
}

async function mdReleases(langs: string[], offset: number): Promise<{ items: Release[]; oldest?: number; full: boolean }> {
  const list = await fetchMdLatest(langs, offset);
  const mangas = await fetchMdMangas([...new Set(list.map((r) => r.manga.id))]).catch(() => new Map<string, MdManga>());
  const kept = list.filter(({ chapter, manga }) => preferredRelease(chapter.lang, mangas.get(manga.id)?.languages, langs));
  const items: Release[] = kept.map(({ chapter, manga }) => ({
    seriesId: `${MD_PREFIX}${manga.id}`,
    slug: slugify(manga.title),
    seriesTitle: manga.title,
    chapterId: `${MD_PREFIX}${chapter.id}`,
    chapterTitle: chapter.title,
    date: chapter.date,
    cover: mangas.get(manga.id)?.cover ?? "",
    genres: [],
    lang: chapter.lang,
  }));
  return { items, oldest: list.length ? Math.min(...list.map((r) => r.chapter.date)) : undefined, full: list.length >= 100 };
}

/**
 * Le uscite arrivano da due fonti che si leggono a pezzi: MangaWorld (feed e pagine della homepage) e
 * MangaDex (ultimi capitoli nelle lingue scelte). Un giorno è completo quando entrambe ci sono arrivate.
 */
class Feed {
  private state: ReleaseState = { items: [], complete: Date.now(), done: false, loading: false };
  private page = 0;
  private dater = new CardDater(new Map());
  private startedAt = 0;
  private langsKey = "";
  private mw = { items: [] as Release[], complete: Date.now(), done: false };
  private md = { items: [] as Release[], complete: Date.now(), done: true, offset: 0 };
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

  /** Stato visibile dalle due fonti: completo fin dove lo sono entrambe */
  private publish(extra: Partial<ReleaseState> = {}) {
    const cutoff = Date.now() - MONTH;
    const md = this.md.done ? 0 : this.md.complete;
    this.set({
      items: mergeReleases(this.mw.items, this.md.items).filter((r) => r.date >= cutoff),
      complete: Math.max(this.mw.complete, md),
      done: this.mw.done && this.md.done,
      ...extra,
    });
  }

  /** Prima apertura (o dati vecchi, o lingue cambiate): feed, prima pagina della homepage e MangaDex */
  async start() {
    const langs = contentLangs();
    const key = `${langs.join(",")}|${getMdEnabled()}`;
    const fresh = this.startedAt && Date.now() - this.startedAt < TTL && !this.state.error && key === this.langsKey;
    if (this.state.loading || fresh) return;
    this.startedAt = Date.now();
    this.langsKey = key;
    this.page = 1;
    this.mw = { items: [], complete: Date.now(), done: false };
    this.md = { items: [], complete: Date.now(), done: !getMdEnabled(), offset: 0 };
    this.set({ items: [], complete: Date.now(), done: false, loading: true, error: undefined });
    try {
      const [rss, home, md] = await Promise.all([
        fetchReleases(),
        loadHome(),
        this.md.done ? Promise.resolve(undefined) : mdReleases(langs, 0).catch(() => undefined),
      ]);
      this.dater = new CardDater(new Map(rss.map((r) => [r.chapterId, r.date])));
      const fromPage = this.dater.add(home.latest);
      const rssOldest = rss.length ? rss[rss.length - 1].date : Date.now();
      const covered = pageCoverage(home.latest);
      // Il feed è completo fino al suo capitolo più vecchio; le pagine, fino al loro aggiornamento più vecchio
      this.mw = { items: mergeReleases(rss.map((r) => ({ ...r, lang: "it" })), fromPage), complete: Math.min(rssOldest, covered ?? rssOldest), done: false };
      if (md) this.md = { items: md.items, complete: md.oldest ?? 0, done: !md.full, offset: 100 };
      else this.md.done = true;
      this.publish({ loading: false });
    } catch (e) {
      this.startedAt = 0;
      this.set({ loading: false, error: (e as Error).message });
    }
  }

  private pending: Promise<void> | null = null;

  /** Altre uscite, dalla fonte rimasta più indietro (se ne sta già arrivando una, si aspetta quella) */
  more(): Promise<void> {
    if (this.pending) return this.pending;
    if (this.state.done || !this.page || this.state.loading) return Promise.resolve();
    this.pending = this.loadNext().finally(() => (this.pending = null));
    return this.pending;
  }

  private async loadNext() {
    this.set({ loading: true, error: undefined });
    const cutoff = Date.now() - MONTH;
    try {
      if (!this.md.done && (this.mw.done || this.md.complete >= this.mw.complete)) {
        const md = await mdReleases(contentLangs(), this.md.offset);
        this.md = {
          items: mergeReleases(this.md.items, md.items),
          complete: md.oldest !== undefined ? Math.min(this.md.complete, md.oldest) : this.md.complete,
          done: !md.full || (md.oldest !== undefined && md.oldest < cutoff),
          offset: this.md.offset + 100,
        };
      } else {
        const next = this.page + 1;
        const cards = await fetchLatestPage(next);
        this.page = next;
        const covered = pageCoverage(cards);
        this.mw = {
          items: mergeReleases(this.mw.items, this.dater.add(cards)),
          complete: covered !== undefined ? Math.min(this.mw.complete, covered) : this.mw.complete,
          done: cards.length === 0 || (covered !== undefined && covered < cutoff),
        };
      }
      this.publish({ loading: false });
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
