// Tutto quello che sa di MangaWorld: indirizzi e lettura dell'HTML.
// Se il sito cambia markup o dominio, si corregge solo questo file.

import { fetchDocument, proxyFetch } from "./proxy";

export const MW_BASE = "https://www.mangaworld.me";

export interface SeriesSummary {
  id: string;
  slug: string;
  title: string;
  cover: string;
  type?: string;
  status?: string;
  rating?: string;
  /** Generi, quando la pagina li elenca (le schede dell'archivio sì) */
  genres?: string[];
}

export interface SearchResult {
  items: SeriesSummary[];
  page: number;
  totalPages: number;
  total?: number;
}

export interface Chapter {
  id: string;
  title: string;
  /** Numero del capitolo, quando il titolo lo dice ("Capitolo 12.5" → 12.5) */
  number: number | null;
  date?: string;
  /** Lingua del capitolo (it, en…): i capitoli di MangaWorld sono in italiano */
  lang?: string;
  /** Fonte da cui arriva: MangaWorld o MangaDex */
  source?: SourceId;
  /** Gruppo di traduzione (MangaDex lo chiede nei crediti) */
  group?: string;
}

export type SourceId = "mw" | "md";

export interface Volume {
  name: string;
  chapters: Chapter[];
}

export interface Series {
  id: string;
  slug: string;
  title: string;
  cover: string;
  plot: string;
  altTitles: string;
  genres: string[];
  /** Manga, Manhwa, Manhua… (le serie salvate prima di questi campi non li hanno) */
  type?: string;
  /** In corso, Finito, In pausa… */
  status?: string;
  /** Voto medio del sito, es. "9.26" */
  rating?: string;
  author?: string;
  year?: string;
  /** In ordine di lettura: dal primo volume all'ultimo */
  volumes: Volume[];
  /** Fonti della serie: MangaWorld e/o l'id della serie su MangaDex (assente per le serie salvate prima) */
  sources?: { mw?: boolean; md?: string };
  /** Capitoli per lingua tra quelli mostrati, es. { it: 179, en: 21 } */
  langCounts?: Record<string, number>;
  /** Capitoli disponibili per fonte, per il pannello "Fonte" */
  sourceCounts?: { mw?: Record<string, number>; md?: Record<string, number> };
}

export const seriesUrl = (id: string, slug: string) => `${MW_BASE}/manga/${id}/${slug}`;
export const chapterUrl = (id: string, slug: string, chapterId: string) =>
  `${seriesUrl(id, slug)}/read/${chapterId}`;

/** Tutti i capitoli della serie in ordine di lettura */
export function allChapters(series: Series): Chapter[] {
  return series.volumes.flatMap((v) => v.chapters);
}

const SERIES_PATH_RE = /\/manga\/(\d+)\/([^/?#]+)/;

/** Ricava id e slug da un link a una serie o a un capitolo di MangaWorld */
export function parseSeriesLink(href: string): { id: string; slug: string } | null {
  const m = SERIES_PATH_RE.exec(href);
  return m ? { id: m[1], slug: m[2] } : null;
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

function absolute(src: string | null | undefined): string {
  if (!src) return "";
  try {
    return new URL(src, MW_BASE).toString();
  } catch {
    return "";
  }
}

export function chapterNumber(title: string): number | null {
  const m = /capitolo\s*(\d+(?:[.,]\d+)?)/i.exec(title) ?? /(\d+(?:[.,]\d+)?)/.exec(title);
  return m ? Number(m[1].replace(",", ".")) : null;
}

// ---------- Ricerca ----------

/** Le voci di una riga "Generi:" (o simile) nell'elenco dei dati di una scheda */
function factLinks(card: Element, label: string): string[] | undefined {
  for (const row of card.querySelectorAll(".fact-list > div")) {
    if (!clean(row.querySelector("dt")?.textContent).startsWith(label)) continue;
    const values = [...row.querySelectorAll("dd a")].map((a) => clean(a.textContent)).filter(Boolean);
    return values.length ? values : undefined;
  }
  return undefined;
}

export function parseSearch(doc: Document, page: number): SearchResult {
  const items: SeriesSummary[] = [];
  doc.querySelectorAll("article.archive-card").forEach((card) => {
    const link = card.querySelector<HTMLAnchorElement>(".card-title a");
    const ids = parseSeriesLink(link?.getAttribute("href") ?? "");
    if (!link || !ids) return;
    items.push({
      ...ids,
      title: clean(link.textContent),
      cover: absolute(card.querySelector(".card-cover img")?.getAttribute("src")),
      type: clean(card.querySelector(".card-tags .tag")?.textContent) || undefined,
      status: clean(card.querySelector(".card-tags .status")?.textContent) || undefined,
      rating: clean(card.querySelector(".rating-chip strong")?.textContent) || undefined,
      genres: factLinks(card, "Generi"),
    });
  });

  let totalPages = page;
  doc.querySelectorAll<HTMLAnchorElement>('a[href*="page="]').forEach((a) => {
    const n = Number(/[?&]page=(\d+)/.exec(a.getAttribute("href") ?? "")?.[1]);
    if (n > totalPages) totalPages = n;
  });

  const countText = clean(doc.querySelector(".filters-count")?.textContent);
  const total = /(\d+)/.exec(countText)?.[1];
  return { items, page, totalPages, total: total ? Number(total) : undefined };
}

export async function search(keyword: string, page = 1, signal?: AbortSignal): Promise<SearchResult> {
  return searchArchive({ keyword }, page, signal);
}

/** Filtri dell'archivio del sito: hanno gli stessi nomi dei parametri dell'indirizzo */
export interface ArchiveFilter {
  keyword?: string;
  genre?: string;
  type?: string;
  status?: string;
  sort?: string;
  author?: string;
}
export const ARCHIVE_FILTERS = ["genre", "type", "status", "sort", "author"] as const;

/** L'archivio del sito, filtrato per testo, genere, tipo, stato, autore e ordinato */
export async function searchArchive(filter: ArchiveFilter, page = 1, signal?: AbortSignal): Promise<SearchResult> {
  const params = new URLSearchParams();
  for (const key of ["keyword", ...ARCHIVE_FILTERS] as const) {
    const v = filter[key];
    if (v) params.set(key, v);
  }
  if (page > 1) params.set("page", String(page));
  const doc = await fetchDocument(`${MW_BASE}/archive?${params}`, signal);
  return parseSearch(doc, page);
}

/** Generi dell'archivio (valori del parametro genre= del sito), i più comuni per primi */
export const GENRES: { slug: string; label: string }[] = [
  { slug: "azione", label: "Azione" },
  { slug: "avventura", label: "Avventura" },
  { slug: "romantico", label: "Romantico" },
  { slug: "commedia", label: "Commedia" },
  { slug: "fantasy", label: "Fantasy" },
  { slug: "drammatico", label: "Drammatico" },
  { slug: "horror", label: "Horror" },
  { slug: "mistero", label: "Mistero" },
  { slug: "slice-of-life", label: "Slice of life" },
  { slug: "sport", label: "Sport" },
  { slug: "sci-fi", label: "Sci-fi" },
  { slug: "psicologico", label: "Psicologico" },
];

/**
 * Tutti i generi del sito mostrati nel Catalogo, per gruppo. Esclusi quelli espliciti
 * (hentai, lolicon, shotacon, smut, adulti).
 */
export type GenreGroup = "tema" | "pubblico" | "altro";
export const ALL_GENRES: { slug: string; label: string; group: GenreGroup; hint?: string }[] = [
  { slug: "romantico", label: "Romantico", group: "tema" },
  { slug: "azione", label: "Azione", group: "tema" },
  { slug: "fantasy", label: "Fantasy", group: "tema" },
  { slug: "commedia", label: "Commedia", group: "tema" },
  { slug: "avventura", label: "Avventura", group: "tema" },
  { slug: "drammatico", label: "Drammatico", group: "tema" },
  { slug: "slice-of-life", label: "Slice of Life", group: "tema" },
  { slug: "mistero", label: "Mistero", group: "tema" },
  { slug: "psicologico", label: "Psicologico", group: "tema" },
  { slug: "soprannaturale", label: "Soprannaturale", group: "tema" },
  { slug: "horror", label: "Horror", group: "tema" },
  { slug: "sci-fi", label: "Sci-fi", group: "tema" },
  { slug: "storico", label: "Storico", group: "tema" },
  { slug: "sport", label: "Sport", group: "tema" },
  { slug: "scolastico", label: "Scolastico", group: "tema" },
  { slug: "arti-marziali", label: "Arti Marziali", group: "tema" },
  { slug: "mecha", label: "Mecha", group: "tema" },
  { slug: "tragico", label: "Tragico", group: "tema" },
  { slug: "shounen", label: "Shounen", group: "pubblico", hint: "Ragazzi, azione e crescita" },
  { slug: "seinen", label: "Seinen", group: "pubblico", hint: "Adulti, storie mature" },
  { slug: "shoujo", label: "Shoujo", group: "pubblico", hint: "Ragazze, sentimenti" },
  { slug: "josei", label: "Josei", group: "pubblico", hint: "Donne adulte, vita reale" },
  { slug: "harem", label: "Harem", group: "altro" },
  { slug: "gender-bender", label: "Gender Bender", group: "altro" },
  { slug: "shoujo-ai", label: "Shoujo Ai", group: "altro" },
  { slug: "shounen-ai", label: "Shounen Ai", group: "altro" },
  { slug: "yuri", label: "Yuri", group: "altro" },
  { slug: "yaoi", label: "Yaoi", group: "altro" },
  { slug: "ecchi", label: "Ecchi", group: "altro" },
  { slug: "maturo", label: "Maturo", group: "altro" },
  { slug: "doujinshi", label: "Doujinshi", group: "altro" },
];

export const genreLabel = (slug: string) =>
  ALL_GENRES.find((g) => g.slug === slug)?.label ?? GENRES.find((g) => g.slug === slug)?.label ?? slug;

/** Scelte dei filtri, con i valori del sito ("" = nessun filtro) */
export const TYPES = [
  { id: "", label: "Tutti" },
  { id: "manga", label: "Manga" },
  { id: "manhwa", label: "Manhwa" },
  { id: "manhua", label: "Manhua" },
  { id: "oneshot", label: "Oneshot" },
];
export const STATUSES = [
  { id: "", label: "Tutti" },
  { id: "ongoing", label: "In corso" },
  { id: "completed", label: "Finiti" },
  { id: "paused", label: "In pausa" },
];
export const SORTS = [
  { id: "", label: "Pertinenza" },
  { id: "most_read", label: "Più letti" },
  { id: "top_rated", label: "Più votati" },
  { id: "newest", label: "Più recenti" },
  { id: "a-z", label: "Titolo A–Z" },
];

// ---------- Più letti (classifiche della homepage) ----------

export type TrendPeriod = "day" | "month" | "total";
export const TREND_PERIODS: TrendPeriod[] = ["day", "month", "total"];

export interface TrendingItem extends SeriesSummary {
  /** Posizione in classifica, da 1 */
  rank: number;
  /** Letture come le scrive il sito, es. "37,7 mila" */
  views?: string;
}

export type Trending = Record<TrendPeriod, TrendingItem[]>;

/** Le tre classifiche "Più letti" (oggi, mese, sempre) che la homepage tiene in tre pannelli */
export function parseTrending(doc: Document): Trending {
  const read = (period: TrendPeriod): TrendingItem[] => {
    const items: TrendingItem[] = [];
    doc.querySelectorAll<HTMLAnchorElement>(`#top-panel-${period} a.top-item`).forEach((a) => {
      const ids = parseSeriesLink(a.getAttribute("href") ?? "");
      const title = clean(a.querySelector(".top-name")?.textContent);
      if (!ids || !title) return;
      items.push({
        ...ids,
        title,
        rank: Number(clean(a.querySelector(".top-rank")?.textContent)) || items.length + 1,
        cover: absolute(a.querySelector(".top-cover img")?.getAttribute("src")),
        type: clean(a.querySelector(".top-meta")?.textContent) || undefined,
        views: clean(a.querySelector(".top-views > strong")?.textContent) || undefined,
        rating: clean(a.querySelector(".rating-chip strong")?.textContent) || undefined,
      });
    });
    return items;
  };
  const trending = { day: read("day"), month: read("month"), total: read("total") };
  if (TREND_PERIODS.every((p) => trending[p].length === 0)) {
    throw new Error("Non ho trovato le classifiche sulla homepage di MangaWorld.");
  }
  return trending;
}

export async function fetchTrending(signal?: AbortSignal): Promise<Trending> {
  return parseTrending(await fetchDocument(`${MW_BASE}/`, signal));
}

// ---------- Capitoli di tendenza (carosello della homepage) ----------

export interface HotChapter {
  id: string;
  slug: string;
  title: string;
  cover: string;
  /** Posizione nel carosello, da 1 */
  rank: number;
  /** "Capitolo 29" */
  chapterTitle: string;
  type?: string;
  genres: string[];
  /** Letture di oggi come le scrive il sito, es. "4,2 mila" */
  views?: string;
  rating?: string;
}

/** I capitoli di tendenza, uno per serie, numerati di nuovo dall'1 */
export function parseHotChapters(doc: Document): HotChapter[] {
  const out: HotChapter[] = [];
  doc.querySelectorAll("article.slide").forEach((slide) => {
    const link = slide.querySelector<HTMLAnchorElement>(".slide-title a");
    const ids = parseSeriesLink(link?.getAttribute("href") ?? "");
    // Il sito mette spesso più capitoli della stessa serie: ne resta uno per serie, il più in alto
    if (!link || !ids || out.some((h) => h.id === ids.id)) return;
    const rank = out.length + 1;
    out.push({
      ...ids,
      title: clean(link.textContent),
      cover: absolute(slide.querySelector(".slide-cover img")?.getAttribute("src")),
      rank,
      chapterTitle: clean(slide.querySelector(".slide-chapter")?.textContent),
      type: clean(slide.querySelector(".slide-meta span")?.textContent) || undefined,
      genres: [...slide.querySelectorAll(".hero-chips a")].map((a) => clean(a.textContent)).filter(Boolean),
      views: clean(slide.querySelector(".views strong")?.textContent) || undefined,
      rating: clean(slide.querySelector(".rating-chip strong")?.textContent) || undefined,
    });
  });
  return out;
}

// ---------- Raccolte (liste a tema del sito) ----------

export interface CollectionCard {
  slug: string;
  title: string;
  /** Quante serie contiene, quando il sito lo dice */
  count?: number;
  description: string;
  covers: string[];
}

export interface Collection {
  slug: string;
  title: string;
  lead: string;
  intro: string;
  items: (SeriesSummary & { year?: string })[];
  more: CollectionCard[];
}

const COLLECTION_RE = /\/collections\/([^/?#]+)/;

/** Le schede delle raccolte in un pezzo di pagina (homepage, elenco delle raccolte, "Altre raccolte") */
export function parseCollectionCards(root: ParentNode): CollectionCard[] {
  const out: CollectionCard[] = [];
  root.querySelectorAll<HTMLAnchorElement>("a.collection-card").forEach((a) => {
    const slug = COLLECTION_RE.exec(a.getAttribute("href") ?? "")?.[1];
    const title = clean(a.querySelector(".poster-title")?.textContent);
    if (!slug || !title || out.some((c) => c.slug === slug)) return;
    // "12 manga · I titoli da cui partire…"
    const meta = clean(a.querySelector(".poster-meta")?.textContent);
    const m = /^(\d+)\s+\S+\s*·\s*(.*)$/.exec(meta);
    out.push({
      slug,
      title,
      count: m ? Number(m[1]) : undefined,
      description: m ? m[2] : meta,
      covers: [...a.querySelectorAll(".collection-covers img")].map((img) => absolute(img.getAttribute("src"))).filter(Boolean),
    });
  });
  return out;
}

export function parseCollection(doc: Document, slug: string): Collection {
  const title = clean(doc.querySelector("h1")?.textContent);
  if (!title) throw new Error("Non ho trovato la raccolta su MangaWorld.");
  const items: Collection["items"] = [];
  doc.querySelectorAll<HTMLAnchorElement>(".collection-list a.poster").forEach((a) => {
    const ids = parseSeriesLink(a.getAttribute("href") ?? "");
    const name = clean(a.querySelector(".poster-title")?.textContent);
    if (!ids || !name) return;
    const [type, year] = clean(a.querySelector(".poster-meta")?.textContent).split(" · ");
    items.push({
      ...ids,
      title: name,
      cover: absolute(a.querySelector("img")?.getAttribute("src")),
      type: type || undefined,
      year: year || undefined,
      rating: clean(a.querySelector(".rating-chip strong")?.textContent) || undefined,
    });
  });
  const more = doc.querySelector(".collection-more");
  return {
    slug,
    title,
    lead: clean(doc.querySelector(".page-lead")?.textContent),
    intro: clean(doc.querySelector(".collection-intro")?.textContent),
    items,
    more: more ? parseCollectionCards(more) : [],
  };
}

export async function fetchCollections(signal?: AbortSignal): Promise<CollectionCard[]> {
  const cards = parseCollectionCards(await fetchDocument(`${MW_BASE}/collections`, signal));
  if (cards.length === 0) throw new Error("Non ho trovato le raccolte su MangaWorld.");
  return cards;
}

export async function fetchCollection(slug: string, signal?: AbortSignal): Promise<Collection> {
  return parseCollection(await fetchDocument(`${MW_BASE}/collections/${encodeURIComponent(slug)}`, signal), slug);
}

// ---------- Homepage: tutto quello che serve al Catalogo, in una richiesta ----------

export interface Home {
  trending: Trending;
  hot: HotChapter[];
  collections: CollectionCard[];
  /** Serie aggiornate di recente (pagina 1 degli ultimi capitoli) */
  latest: LatestCard[];
}

export function parseHome(doc: Document): Home {
  const rail = doc.querySelector(".collection-row");
  return {
    trending: parseTrending(doc),
    hot: parseHotChapters(doc),
    collections: rail ? parseCollectionCards(rail) : [],
    latest: parseLatest(doc),
  };
}

export async function fetchHome(signal?: AbortSignal): Promise<Home> {
  return parseHome(await fetchDocument(`${MW_BASE}/`, signal));
}

// ---------- Ultimi capitoli aggiunti (homepage, pagine ?page=N) ----------

export interface LatestCard {
  seriesId: string;
  slug: string;
  title: string;
  cover: string;
  type?: string;
  /** Dal più recente; date in ms, assente per i capitoli segnati solo "Nuovo" */
  chapters: { id: string; title: string; date?: number }[];
}

/** Una pagina dell'elenco "Ultimi capitoli aggiunti": ogni scheda è una serie con i suoi ultimi capitoli */
export function parseLatest(doc: Document): LatestCard[] {
  const out: LatestCard[] = [];
  doc.querySelectorAll("#latest-grid article.card").forEach((card) => {
    const link = card.querySelector<HTMLAnchorElement>(".card-title a");
    const ids = parseSeriesLink(link?.getAttribute("href") ?? "");
    if (!link || !ids) return;
    const chapters: LatestCard["chapters"] = [];
    card.querySelectorAll<HTMLAnchorElement>(".ch-list a.ch").forEach((a) => {
      const id = READ_PATH_RE.exec(a.getAttribute("href") ?? "")?.[3];
      if (!id) return;
      const when = Date.parse(a.querySelector("time")?.getAttribute("datetime") ?? "");
      chapters.push({ id, title: clean(a.getAttribute("title")) || clean(a.querySelector(".ch-name")?.textContent), date: Number.isNaN(when) ? undefined : when });
    });
    out.push({
      seriesId: ids.id,
      slug: ids.slug,
      title: clean(link.textContent),
      cover: absolute(card.querySelector(".card-cover img")?.getAttribute("src")),
      type: clean(card.querySelector(".card-tags .tag")?.textContent) || undefined,
      chapters,
    });
  });
  return out;
}

export async function fetchLatestPage(page: number, signal?: AbortSignal): Promise<LatestCard[]> {
  return parseLatest(await fetchDocument(`${MW_BASE}/${page > 1 ? `?page=${page}` : ""}`, signal));
}

// ---------- Nuove uscite (feed RSS degli ultimi capitoli) ----------

export interface Release {
  seriesId: string;
  slug: string;
  seriesTitle: string;
  chapterId: string;
  /** "Capitolo 20", "Vol. 11 - Capitolo 94"… */
  chapterTitle: string;
  /** Millisecondi dall'epoca */
  date: number;
  cover: string;
  /** Manga, Manhwa, Manhua… (la prima categoria del feed) */
  type?: string;
  genres: string[];
  /** Data stimata (il sito scrive solo "Nuovo"): il giorno è giusto, l'ora no */
  approx?: boolean;
  /** Lingua del capitolo (MangaWorld: it) */
  lang?: string;
}

/** Momento di creazione scritto nell'id di un capitolo (id in stile MongoDB: i primi 8 caratteri sono i secondi) */
export function idTime(id: string): number | undefined {
  return /^[0-9a-f]{24}$/.test(id) ? parseInt(id.slice(0, 8), 16) * 1000 : undefined;
}

const READ_PATH_RE = /\/manga\/(\d+)\/([^/?#]+)\/read\/([^/?#]+)/;

/** I capitoli più recenti dal feed RSS di MangaWorld, dal più nuovo */
export function parseReleases(xml: Document): Release[] {
  const out: Release[] = [];
  xml.querySelectorAll("item").forEach((item) => {
    const link = clean(item.querySelector("link")?.textContent);
    const m = READ_PATH_RE.exec(link);
    const title = clean(item.querySelector("title")?.textContent);
    const date = Date.parse(clean(item.querySelector("pubDate")?.textContent));
    if (!m || !title || Number.isNaN(date)) return;
    // "Titolo della serie - Capitolo 20": il titolo può contenere a sua volta " - "
    const cut = title.search(/ - (?:Vol\.|Capitolo|Cap\.|Extra|Oneshot)/i);
    const seriesTitle = cut > 0 ? title.slice(0, cut) : title;
    const chapterTitle = cut > 0 ? title.slice(cut + 3) : title;
    const categories = [...item.querySelectorAll("category")].map((c) => clean(c.textContent)).filter(Boolean);
    const thumb = [...item.children].find((c) => c.localName === "thumbnail")?.getAttribute("url");
    out.push({
      seriesId: m[1],
      slug: m[2],
      seriesTitle,
      chapterId: m[3],
      chapterTitle,
      date,
      cover: absolute(thumb),
      type: categories[0],
      genres: categories.slice(1),
    });
  });
  return out;
}

export async function fetchReleases(signal?: AbortSignal): Promise<Release[]> {
  const res = await proxyFetch(`${MW_BASE}/rss/chapters.xml`, undefined, signal);
  const xml = new DOMParser().parseFromString(await res.text(), "application/xml");
  const releases = parseReleases(xml);
  if (releases.length === 0) throw new Error("Non ho trovato le ultime uscite di MangaWorld.");
  return releases;
}

// ---------- Serie ----------

export function parseSeries(doc: Document, id: string, slug: string): Series {
  const title = clean(doc.querySelector("h1.manga-title")?.textContent);
  if (!title) throw new Error("Questa pagina non sembra una serie di MangaWorld.");

  const altTitles = clean(doc.querySelector(".manga-alt")?.textContent).replace(/^Titoli alternativi:\s*/i, "");
  const genres = Array.from(doc.querySelectorAll('.manga-info a[href*="genre="]'), (a) => clean(a.textContent));

  // Il sito elenca dal volume più recente al primo, e dentro ogni volume dal capitolo più recente:
  // li rigiriamo in ordine di lettura. I capitoli fuori da un volume finiscono in un gruppo a sé.
  const byVolume = new Map<Element | null, Volume>();
  doc.querySelectorAll("li.ch-row").forEach((row) => {
    const a = row.querySelector<HTMLAnchorElement>("a.ch");
    const chapterId = row.getAttribute("data-chapter") ?? /\/read\/([^/?#]+)/.exec(a?.getAttribute("href") ?? "")?.[1];
    if (!a || !chapterId) return;
    const volumeEl = row.closest(".volume");
    let volume = byVolume.get(volumeEl);
    if (!volume) {
      volume = { name: clean(volumeEl?.querySelector(".volume-name")?.textContent) || "Capitoli", chapters: [] };
      byVolume.set(volumeEl, volume);
    }
    const chTitle = clean(row.querySelector(".ch-name")?.textContent) || clean(a.textContent);
    volume.chapters.push({
      id: chapterId,
      title: chTitle,
      number: chapterNumber(chTitle),
      date: clean(row.querySelector(".ch-date")?.textContent) || undefined,
    });
  });

  const volumes = Array.from(byVolume.values())
    .reverse()
    .map((v) => ({ ...v, chapters: v.chapters.reverse() }));

  // Scheda "Autore / Tipo / Stato / Anno" come coppie dt/dd
  const facts = new Map<string, string>();
  doc.querySelectorAll(".manga-facts dt").forEach((dt) => {
    const key = clean(dt.textContent).replace(/:$/, "").toLowerCase();
    const value = clean(dt.nextElementSibling?.textContent);
    if (key && value) facts.set(key, value);
  });

  return {
    id,
    slug,
    title,
    type: facts.get("tipo"),
    status: facts.get("stato"),
    // "Autore" con uno solo, "Autori" con più nomi; in mancanza l'artista
    author: facts.get("autore") ?? facts.get("autori") ?? facts.get("artista") ?? facts.get("artisti"),
    year: facts.get("anno di uscita"),
    rating: clean(doc.querySelector(".rating-score strong")?.textContent) || undefined,
    cover: absolute(doc.querySelector(".manga-cover img")?.getAttribute("src")),
    plot: clean(doc.querySelector(".manga-plot")?.textContent),
    altTitles,
    genres: Array.from(new Set(genres)),
    volumes,
  };
}

export async function fetchSeries(id: string, slug: string, signal?: AbortSignal): Promise<Series> {
  const doc = await fetchDocument(seriesUrl(id, slug), signal);
  return parseSeries(doc, id, slug);
}

// ---------- Capitolo ----------

export function parseChapterPages(doc: Document): string[] {
  const pages = Array.from(doc.querySelectorAll("img.reader-page"), (img) => absolute(img.getAttribute("src")));
  const unique = Array.from(new Set(pages.filter(Boolean)));
  if (!unique.length) throw new Error("Non ho trovato le pagine di questo capitolo.");
  return unique;
}

export async function fetchChapterPages(
  id: string,
  slug: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const doc = await fetchDocument(chapterUrl(id, slug, chapterId), signal);
  return parseChapterPages(doc);
}
