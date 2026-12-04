// Tutto quello che sa di MangaDex: indirizzi delle API e lettura delle risposte JSON.
// Le richieste passano dal proxy come quelle di MangaWorld.

import { getConfig } from "./config";
import { proxyFetch } from "./proxy";

export const MD_API = "https://api.mangadex.org";
const MD_UPLOADS = "https://uploads.mangadex.org";

/**
 * Tutto tranne il pornografico. "erotica" serve: serie molto note come Berserk sono classificate così,
 * e su MangaWorld ci sono già.
 */
const RATINGS = "contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica";

export interface MdManga {
  id: string;
  title: string;
  /** Titoli alternativi (inglese, italiano, giapponese traslitterato…), per cercare e abbinare */
  altTitles: string[];
  description: string;
  /** Manga, Manhwa, Manhua (dalla lingua originale) */
  type?: string;
  /** In corso, Finito, In pausa, Interrotto */
  status?: string;
  year?: number;
  genres: string[];
  author?: string;
  cover: string;
  /** Lingue in cui MangaDex dice che ci sono capitoli (non sempre affidabile: si contano poi i capitoli veri) */
  languages: string[];
}

export interface MdChapter {
  id: string;
  /** Numero del capitolo, quando c'è ("12.5" → 12.5) */
  number: number | null;
  /** "Capitolo 12", "Oneshot" */
  title: string;
  volume: string | null;
  /** Codice della lingua di MangaDex: it, en, es-la… */
  lang: string;
  group?: string;
  /** Pubblicazione, in ms */
  date: number;
  pages: number;
}

// ---------- Lettura delle risposte ----------

type Rel = { id: string; type: string; attributes?: Record<string, unknown> };
type Entity<A> = { id: string; type: string; attributes: A; relationships?: Rel[] };

interface MangaAttrs {
  title: Record<string, string>;
  altTitles?: Record<string, string>[];
  description?: Record<string, string>;
  originalLanguage?: string;
  status?: string;
  year?: number | null;
  tags?: { attributes: { name: Record<string, string>; group: string } }[];
  availableTranslatedLanguages?: (string | null)[];
}

interface ChapterAttrs {
  chapter: string | null;
  volume: string | null;
  title?: string | null;
  translatedLanguage: string;
  externalUrl?: string | null;
  pages: number;
  publishAt?: string;
  readableAt?: string;
}

const TYPES: Record<string, string> = { ja: "Manga", ko: "Manhwa", zh: "Manhua", "zh-hk": "Manhua" };
const STATUS: Record<string, string> = { ongoing: "In corso", completed: "Finito", hiatus: "In pausa", cancelled: "Interrotto" };
/** Generi di MangaDex con il nome che usa già l'app (quelli di MangaWorld) */
const GENRES_IT: Record<string, string> = {
  Action: "Azione",
  Adventure: "Avventura",
  Comedy: "Commedia",
  Drama: "Drammatico",
  Fantasy: "Fantasy",
  Horror: "Horror",
  Mystery: "Mistero",
  Psychological: "Psicologico",
  Romance: "Romantico",
  "Sci-Fi": "Sci-fi",
  "Slice of Life": "Slice of Life",
  Sports: "Sport",
  Historical: "Storico",
  Tragedy: "Tragico",
  Mecha: "Mecha",
  "Martial Arts": "Arti Marziali",
  Isekai: "Isekai",
  "Magical Girls": "Majokko",
  Superhero: "Supereroi",
  Thriller: "Thriller",
  Crime: "Crimine",
  Medical: "Medico",
  Philosophical: "Filosofico",
  Wuxia: "Wuxia",
};

/** Il testo nella lingua migliore disponibile: italiano, inglese, poi la prima che c'è */
function pick(texts: Record<string, string> | undefined): string {
  if (!texts) return "";
  return texts.it ?? texts.en ?? Object.values(texts)[0] ?? "";
}

export function mdCover(mangaId: string, fileName: string, size: 256 | 512 = 256): string {
  return `${MD_UPLOADS}/covers/${mangaId}/${fileName}.${size}.jpg`;
}

export function parseMdManga(e: Entity<MangaAttrs>): MdManga {
  const a = e.attributes;
  const alt = (a.altTitles ?? []).flatMap((t) => Object.values(t));
  const main = pick(a.title);
  // Il titolo principale è spesso traslitterato ("Na Honjaman Level-Up"): se c'è un titolo inglese, si mostra quello
  const english = (a.altTitles ?? []).find((t) => t.en)?.en;
  const title = a.title.en ?? a.title.it ?? (english && !a.title.en ? english : main);
  const coverRel = e.relationships?.find((r) => r.type === "cover_art");
  const file = coverRel?.attributes?.fileName as string | undefined;
  const author = e.relationships?.find((r) => r.type === "author")?.attributes?.name as string | undefined;
  return {
    id: e.id,
    title,
    altTitles: [...new Set([main, ...alt].filter((t) => t && t !== title))],
    description: pick(a.description),
    type: a.originalLanguage ? TYPES[a.originalLanguage] : undefined,
    status: a.status ? STATUS[a.status] : undefined,
    year: a.year ?? undefined,
    genres: (a.tags ?? [])
      .filter((t) => t.attributes.group === "genre")
      .map((t) => GENRES_IT[t.attributes.name.en] ?? t.attributes.name.en)
      .filter(Boolean),
    author,
    cover: file ? mdCover(e.id, file) : "",
    languages: (a.availableTranslatedLanguages ?? []).filter((l): l is string => !!l),
  };
}

export function parseMdChapter(e: Entity<ChapterAttrs>): MdChapter | null {
  const a = e.attributes;
  // Capitoli che sono solo un link a un sito ufficiale, o senza pagine: non si possono leggere qui
  if (a.externalUrl || !a.pages) return null;
  const number = a.chapter != null && a.chapter !== "" ? Number(a.chapter) : null;
  const group = e.relationships?.find((r) => r.type === "scanlation_group")?.attributes?.name as string | undefined;
  return {
    id: e.id,
    number: Number.isFinite(number) ? number : null,
    title: a.chapter ? `Capitolo ${a.chapter}` : "Oneshot",
    volume: a.volume,
    lang: a.translatedLanguage,
    group,
    date: Date.parse(a.readableAt ?? a.publishAt ?? "") || 0,
    pages: a.pages,
  };
}

// ---------- Richieste ----------

async function mdJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await proxyFetch(`${MD_API}${path}`, undefined, signal);
  return (await res.json()) as T;
}

const langParams = (key: string, langs: string[]) => langs.map((l) => `${key}[]=${encodeURIComponent(l)}`).join("&");

export async function searchMd(title: string, langs: string[], signal?: AbortSignal, limit = 20): Promise<MdManga[]> {
  const q = [
    `title=${encodeURIComponent(title)}`,
    `limit=${limit}`,
    langParams("availableTranslatedLanguage", langs),
    "hasAvailableChapters=true",
    "includes[]=cover_art",
    "includes[]=author",
    "order[relevance]=desc",
    RATINGS,
  ].join("&");
  const r = await mdJson<{ data: Entity<MangaAttrs>[] }>(`/manga?${q}`, signal);
  return r.data.map(parseMdManga);
}

// MangaDex a volte dice che una serie ha capitoli in una lingua anche dopo che sono stati tolti:
// prima di mostrarla in un elenco si controlla che ne abbia davvero almeno uno leggibile
const EMPTY_KEY = "tankobon.mdEmpty";
const EMPTY_TTL = 3 * 24 * 3600 * 1000;
const readable = new Map<string, boolean>();

function emptyMarks(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(EMPTY_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

async function hasReadableChapters(id: string, langs: string[], signal?: AbortSignal): Promise<boolean> {
  const key = `${id}|${langs.join(",")}`;
  const known = readable.get(key);
  if (known !== undefined) return known;
  const marks = emptyMarks();
  if (marks[key] && Date.now() - marks[key] < EMPTY_TTL) return false;
  const q = [`manga=${id}`, "limit=1", langParams("translatedLanguage", langs), "includeExternalUrl=0", "includeEmptyPages=0", RATINGS].join("&");
  const r = await mdJson<{ total: number }>(`/chapter?${q}`, signal);
  const ok = r.total > 0;
  readable.set(key, ok);
  if (!ok) {
    marks[key] = Date.now();
    try {
      localStorage.setItem(EMPTY_KEY, JSON.stringify(marks));
    } catch {
      /* memoria piena: si ricontrolla la prossima volta */
    }
  }
  return ok;
}

/** Solo le serie con almeno un capitolo leggibile nelle lingue chieste; se il controllo fallisce la serie resta */
export async function keepReadableMd(items: MdManga[], langs: string[], signal?: AbortSignal): Promise<MdManga[]> {
  const keep = await Promise.all(items.map((m) => hasReadableChapters(m.id, langs, signal).catch(() => true)));
  return items.filter((_, i) => keep[i]);
}

export async function fetchMdManga(id: string, signal?: AbortSignal): Promise<MdManga> {
  const r = await mdJson<{ data: Entity<MangaAttrs> }>(`/manga/${id}?includes[]=cover_art&includes[]=author`, signal);
  return parseMdManga(r.data);
}

/** Tutti i capitoli leggibili nelle lingue chieste, in ordine (il feed dà al massimo 500 voci per volta) */
export async function fetchMdChapters(id: string, langs: string[], signal?: AbortSignal): Promise<MdChapter[]> {
  const out: MdChapter[] = [];
  for (let offset = 0; ; offset += 500) {
    const q = [
      langParams("translatedLanguage", langs),
      "order[volume]=asc",
      "order[chapter]=asc",
      "limit=500",
      `offset=${offset}`,
      "includes[]=scanlation_group",
      RATINGS,
    ].join("&");
    const r = await mdJson<{ data: Entity<ChapterAttrs>[]; total: number }>(`/manga/${id}/feed?${q}`, signal);
    for (const e of r.data) {
      const c = parseMdChapter(e);
      if (c) out.push(c);
    }
    if (offset + 500 >= r.total || r.data.length === 0) break;
  }
  return out;
}

/** Indirizzi delle pagine di un capitolo (il server delle immagini cambia: lo dice /at-home) */
export async function fetchMdPages(chapterId: string, signal?: AbortSignal): Promise<string[]> {
  const r = await mdJson<{ baseUrl: string; chapter: { hash: string; data: string[] } }>(`/at-home/server/${chapterId}`, signal);
  return r.chapter.data.map((f) => `${r.baseUrl}/data/${r.chapter.hash}/${f}`);
}

export interface MdRelease {
  chapter: MdChapter;
  manga: { id: string; title: string };
}

/** Ultimi capitoli usciti nelle lingue chieste, dal più recente */
export async function fetchMdLatest(langs: string[], offset = 0, signal?: AbortSignal): Promise<MdRelease[]> {
  const q = [
    langParams("translatedLanguage", langs),
    "order[readableAt]=desc",
    "limit=100",
    `offset=${offset}`,
    "includes[]=manga",
    "includes[]=scanlation_group",
    RATINGS,
  ].join("&");
  const r = await mdJson<{ data: Entity<ChapterAttrs>[] }>(`/chapter?${q}`, signal);
  return r.data.flatMap((e) => {
    const chapter = parseMdChapter(e);
    const m = e.relationships?.find((x) => x.type === "manga");
    if (!chapter || !m) return [];
    const attrs = m.attributes as MangaAttrs | undefined;
    return [{ chapter, manga: { id: m.id, title: attrs ? parseMdManga({ id: m.id, type: "manga", attributes: attrs }).title : "" } }];
  });
}

// ---------- Generi ----------

/** Come cercare su MangaDex un genere del Catalogo: tag, pubblico, oppure solo una classificazione */
export interface MdGenre {
  tags?: string[];
  demographic?: string;
  ratings?: string[];
}

/** Generi di MangaWorld → MangaDex (id dei tag da /manga/tag, stabili). Quelli senza equivalente mancano. */
export const MD_GENRES: Record<string, MdGenre> = {
  romantico: { tags: ["423e2eae-a7a2-4a8b-ac03-a8351462d71d"] },
  azione: { tags: ["391b0423-d847-456f-aff0-8b0cfc03066b"] },
  fantasy: { tags: ["cdc58593-87dd-415e-bbc0-2ec27bf404cc"] },
  commedia: { tags: ["4d32cc48-9f00-4cca-9b5a-a839f0764984"] },
  avventura: { tags: ["87cc87cd-a395-47af-b27a-93258283bbc6"] },
  drammatico: { tags: ["b9af3a63-f058-46de-a9a0-e0c13906197a"] },
  "slice-of-life": { tags: ["e5301a23-ebd9-49dd-a0cb-2add944c7fe9"] },
  mistero: { tags: ["ee968100-4191-4968-93d3-f82d72be7e46"] },
  psicologico: { tags: ["3b60b75c-a2d7-4860-ab56-05f391bb889c"] },
  soprannaturale: { tags: ["eabc5b4c-6aff-42f3-b657-3e90cbd00b75"] },
  horror: { tags: ["cdad7e68-1419-41dd-bdce-27753074a640"] },
  "sci-fi": { tags: ["256c8bd9-4904-4360-bf4f-508a76d67183"] },
  storico: { tags: ["33771934-028e-4cb3-8744-691e866a923e"] },
  sport: { tags: ["69964a64-2f90-4d33-beeb-f3ed2875eb4c"] },
  scolastico: { tags: ["caaa44eb-cd40-4177-b930-79d3ef2afe87"] },
  "arti-marziali": { tags: ["799c202e-7daa-44eb-9cf7-8a3c0441531e"] },
  mecha: { tags: ["50880a9d-5440-4732-9afb-8f457127e836"] },
  tragico: { tags: ["f8f62932-27da-4fe4-8ee1-6779a8c5edba"] },
  shounen: { demographic: "shounen" },
  seinen: { demographic: "seinen" },
  shoujo: { demographic: "shoujo" },
  josei: { demographic: "josei" },
  harem: { tags: ["aafb99c1-7f60-43fa-b75f-fc9502ce29c7"] },
  "gender-bender": { tags: ["2bd2e8d0-f146-434a-9b51-fc9ff2c5fe6a"] },
  "shoujo-ai": { tags: ["a3c67850-4684-404e-9b7f-c69850ee5da6"] },
  yuri: { tags: ["a3c67850-4684-404e-9b7f-c69850ee5da6"] },
  "shounen-ai": { tags: ["5920b825-4181-4a17-beeb-9918b0ff7a30"] },
  yaoi: { tags: ["5920b825-4181-4a17-beeb-9918b0ff7a30"] },
  maturo: { ratings: ["erotica"] },
  doujinshi: { tags: ["b13b2a48-c720-44a9-9c77-39c9979373fb"] },
};

/** Ordini del Catalogo → MangaDex */
const MD_ORDERS: Record<string, string> = {
  most_read: "order[followedCount]=desc",
  top_rated: "order[rating]=desc",
  newest: "order[createdAt]=desc",
  "a-z": "order[title]=asc",
};
/** Tipi del Catalogo → lingua originale */
const MD_ORIGINS: Record<string, string[]> = { manga: ["ja"], manhwa: ["ko"], manhua: ["zh", "zh-hk"] };

/** Una pagina delle serie di un genere, con il totale */
export async function listMdGenre(
  genre: MdGenre,
  opts: { type?: string; sort: string; langs: string[]; offset: number; limit: number },
  signal?: AbortSignal,
): Promise<{ items: MdManga[]; total: number }> {
  const q = [
    `limit=${opts.limit}`,
    `offset=${opts.offset}`,
    ...(genre.tags ?? []).map((t) => `includedTags[]=${t}`),
    genre.demographic ? `publicationDemographic[]=${genre.demographic}` : "",
    ...(opts.type ? (MD_ORIGINS[opts.type] ?? []).map((l) => `originalLanguage[]=${l}`) : []),
    langParams("availableTranslatedLanguage", opts.langs),
    "hasAvailableChapters=true",
    "includes[]=cover_art",
    MD_ORDERS[opts.sort] ?? MD_ORDERS.most_read,
    genre.ratings ? genre.ratings.map((r) => `contentRating[]=${r}`).join("&") : RATINGS,
  ].filter(Boolean);
  const r = await mdJson<{ data: Entity<MangaAttrs>[]; total: number }>(`/manga?${q.join("&")}`, signal);
  return { items: r.data.map(parseMdManga), total: r.total };
}

/** Voti medi (bayesiani, su 10) di più serie in una richiesta */
export async function fetchMdRatings(ids: string[], signal?: AbortSignal): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const r = await mdJson<{ statistics: Record<string, { rating?: { bayesian?: number | null } }> }>(
    `/statistics/manga?${ids.map((id) => `manga[]=${id}`).join("&")}`,
    signal,
  );
  for (const [id, st] of Object.entries(r.statistics ?? {})) {
    const v = st.rating?.bayesian;
    if (v) out.set(id, v);
  }
  return out;
}

/** Più serie in una richiesta, con copertina e lingue (le ultime uscite non le includono) */
export async function fetchMdMangas(ids: string[], signal?: AbortSignal): Promise<Map<string, MdManga>> {
  const out = new Map<string, MdManga>();
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100);
    const q = [...part.map((id) => `ids[]=${id}`), "limit=100", "includes[]=cover_art", RATINGS].join("&");
    const r = await mdJson<{ data: Entity<MangaAttrs>[] }>(`/manga?${q}`, signal);
    for (const e of r.data) out.set(e.id, parseMdManga(e));
  }
  return out;
}

// ---------- Immagini ----------

const MD_IMAGE_RE = /^https:\/\/(?:uploads\.mangadex\.org|[a-z0-9.-]+\.mangadex\.network)\//;

/**
 * Indirizzo da usare in <img> per un'immagine: quelle di MangaDex passano dal proxy, col token
 * nell'indirizzo (MangaDex non le serve ad altri siti); le altre restano come sono.
 */
export function imageSrc(url: string): string {
  if (!MD_IMAGE_RE.test(url)) return url;
  const cfg = getConfig();
  if (!cfg) return url;
  return `${cfg.proxyUrl}/fetch?url=${encodeURIComponent(url)}&t=${encodeURIComponent(cfg.token)}`;
}
