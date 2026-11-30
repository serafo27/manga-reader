// Tutto quello che sa di AnimeSaturn: indirizzi e lettura dell'HTML (ricerca, scheda, episodi).
// L'app mostra il catalogo; gli episodi si guardano sul sito, che protegge i suoi video.
// Se il sito cambia markup o dominio, si corregge solo questo file.

import { fetchDocument } from "./proxy";

export const AS_BASE = "https://www.animesaturn.net";

export interface AnimeSummary {
  /** Lo slug del sito, con il codice finale: "frieren-beyond-journey-s-end-ita-JVrzc" */
  id: string;
  title: string;
  cover: string;
  /** TV, ONA, Movie… */
  type?: string;
  /** Doppiato in italiano (le versioni SUB e DUB sono schede separate) */
  dub?: boolean;
  rating?: string;
  /** "29 Settembre 2023 · 28 ep" */
  meta?: string;
}

export interface Episode {
  /** "ep-12": la parte finale dell'indirizzo dell'episodio */
  id: string;
  /** Come lo scrive il sito: "12", "12.5", "Special"… */
  label: string;
}

export interface Anime {
  id: string;
  title: string;
  altTitle?: string;
  cover: string;
  /** Immagine larga per la testata, quando c'è */
  banner?: string;
  plot: string;
  genres: string[];
  type?: string;
  status?: string;
  year?: string;
  rating?: string;
  dub?: boolean;
  /** In ordine: dal primo all'ultimo */
  episodes: Episode[];
}

export const animeUrl = (id: string) => `${AS_BASE}/anime/${id}`;
/** La pagina del sito con il player dell'episodio */
export const episodeWatchUrl = (animeId: string, episodeId: string) => `${AS_BASE}/anime/${animeId}/${episodeId}`;
export const searchUrl = (q: string) => `${AS_BASE}/filter?key=${encodeURIComponent(q.trim())}`;

const ID_RE = /^[a-z0-9-]+-[A-Za-z0-9]{5}$/;
const isDub = (title: string) => /\(ITA\)\s*$/i.test(title);
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Lo slug di un anime da un suo indirizzo (scheda, episodio o player), su qualunque dominio del sito */
export function parseAnimeLink(input: string): string | null {
  const m = /animesaturn\.[a-z]{2,}\/(?:anime|episode)\/([a-z0-9-]+-[A-Za-z0-9]{5})(?:[/?#]|$)/.exec(input.trim());
  return m ? m[1] : null;
}

/** Lo slug dall'attributo href di un link interno ("/anime/<slug>") */
function idFromHref(href: string | null): string | null {
  const m = /\/anime\/([^/?#]+)/.exec(href ?? "");
  return m && ID_RE.test(m[1]) ? m[1] : null;
}

// ---------- Ricerca ----------

export function parseAnimeSearch(doc: Document): AnimeSummary[] {
  const seen = new Set<string>();
  const out: AnimeSummary[] = [];
  for (const a of doc.querySelectorAll<HTMLAnchorElement>("a.ac")) {
    const id = idFromHref(a.getAttribute("href"));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const title = clean(a.querySelector(".ac__title")?.textContent) || clean(a.querySelector("img")?.getAttribute("alt"));
    out.push({
      id,
      title,
      cover: a.querySelector("img")?.getAttribute("src") ?? "",
      type: clean(a.querySelector(".ac__type-badge")?.textContent) || undefined,
      dub: !!a.querySelector(".ac__dub-badge") || isDub(title),
      rating: clean(a.querySelector(".ac__score")?.textContent) || undefined,
      meta: clean(a.querySelector(".ac__sub")?.textContent).replace(/\s*·\s*/g, " · ") || undefined,
    });
  }
  return out;
}

export async function searchAnime(q: string, signal?: AbortSignal): Promise<AnimeSummary[]> {
  return parseAnimeSearch(await fetchDocument(searchUrl(q), signal));
}

// ---------- Scheda ----------

interface LdSeries {
  "@type"?: string;
  name?: string;
  alternateName?: string;
  image?: string;
  description?: string;
  genre?: string[] | string;
  datePublished?: string;
  aggregateRating?: { ratingValue?: number | string };
}

function readLd(doc: Document): LdSeries {
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent ?? "") as LdSeries;
      if (data["@type"] === "TVSeries" || data["@type"] === "Movie") return data;
    } catch {
      // un blocco rotto non deve fermare la lettura della pagina
    }
  }
  return {};
}

/** Il valore di una riga "Stato"/"Tipo" della scheda: è un link ai filtri del sito */
function factLink(doc: Document, param: string): string | undefined {
  const a = doc.querySelector(`a[href^="/filter?${param}="]`);
  return clean(a?.querySelector(".text-brand")?.textContent) || undefined;
}

export function parseEpisodes(doc: Document, id: string): Episode[] {
  const seen = new Set<string>();
  const out: Episode[] = [];
  for (const a of doc.querySelectorAll<HTMLAnchorElement>("a.ep-tile")) {
    const m = /\/episode\/([^/]+)\/(ep-[^/?#]+)/.exec(a.getAttribute("href") ?? "");
    if (!m || m[1] !== id || seen.has(m[2])) continue;
    seen.add(m[2]);
    out.push({ id: m[2], label: clean(a.textContent) || m[2].slice(3) });
  }
  return out;
}

export function parseAnime(doc: Document, id: string): Anime {
  const ld = readLd(doc);
  const title = clean(doc.querySelector(".ag-head h1")?.textContent) || clean(ld.name);
  const genres = Array.isArray(ld.genre) ? ld.genre : ld.genre ? [ld.genre] : [];
  // La trama completa sta nella pagina; quella dei metadati è tagliata
  const plot = clean(doc.querySelector(".ag-story .story-clip")?.textContent) || clean(ld.description);
  const rating = ld.aggregateRating?.ratingValue;
  return {
    id,
    title,
    altTitle: clean(doc.querySelector(".ag-head h1 + p")?.textContent) || ld.alternateName || undefined,
    cover: doc.querySelector(".ag-poster img")?.getAttribute("src") ?? ld.image ?? "",
    banner: doc.querySelector(".anime-hero__bg")?.getAttribute("src") ?? undefined,
    plot,
    genres: genres.map(clean).filter(Boolean),
    type: factLink(doc, "types"),
    status: factLink(doc, "states"),
    year: ld.datePublished || undefined,
    rating: rating !== undefined && rating !== "" ? String(rating) : undefined,
    dub: isDub(title),
    episodes: parseEpisodes(doc, id),
  };
}

export async function fetchAnime(id: string, signal?: AbortSignal): Promise<Anime> {
  const anime = parseAnime(await fetchDocument(animeUrl(id), signal), id);
  if (!anime.title) throw new Error("AnimeSaturn non ha restituito la scheda di questo anime.");
  return anime;
}
