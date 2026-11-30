// Una serie da più fonti. L'app chiede qui serie e pagine; questo file sceglie da dove prenderle:
// MangaWorld (italiano) e MangaDex (tante lingue). Le serie presenti su entrambe diventano una sola,
// con, per ogni capitolo, la lingua preferita disponibile.

import { contentLangs, getMdEnabled, getMdLink, getMdStrictLangs, getSeriesSource, saveMdLink, type SourcePref } from "./config";
import { fetchMdChapters, fetchMdManga, fetchMdPages, searchMd, type MdChapter, type MdManga } from "./mangadex";
import {
  allChapters,
  type SeriesSummary,
  type SourceId,
  fetchChapterPages as fetchMwPages,
  fetchSeries as fetchMwSeries,
  type Chapter,
  type Series,
  type Volume,
} from "./mangaworld";

/** Serie e capitoli di MangaDex hanno id "md-<uuid>"; quelli di MangaWorld restano come sono */
export const MD_PREFIX = "md-";
export const isMdId = (id: string) => id.startsWith(MD_PREFIX);
const uuid = (id: string) => id.slice(MD_PREFIX.length);

export function slugify(title: string): string {
  return (
    title
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "serie"
  );
}

/** Pagina dell'app per una serie di MangaDex */
export const mdSeriesPath = (mdId: string, title: string) => `/series/${MD_PREFIX}${mdId}/${slugify(title)}`;

// ---------- Abbinamento MangaWorld ↔ MangaDex ----------

/** Titolo ridotto a lettere e cifre, per confrontare "Solo Leveling" e "SOLO LEVELING!" */
export const normTitle = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** La stessa serie? Un titolo in comune (anche alternativo) e, se si sa, lo stesso anno (±1) */
export function sameSeries(mw: Series, md: MdManga): boolean {
  const mwTitles = new Set([mw.title, ...mw.altTitles.split(/,\s*/)].map(normTitle).filter((t) => t.length > 1));
  const hit = [md.title, ...md.altTitles].some((t) => mwTitles.has(normTitle(t)));
  if (!hit) return false;
  const y = Number(mw.year);
  return !y || !md.year || Math.abs(y - md.year) <= 1;
}

const NOT_FOUND_TTL = 7 * 24 * 60 * 60 * 1000;

/** La serie di MangaDex che corrisponde a una di MangaWorld, se c'è (ricordata sul telefono) */
async function findMdMatch(mw: Series, signal?: AbortSignal): Promise<MdManga | undefined> {
  const link = getMdLink(mw.id);
  if (link?.md === "no") return undefined;
  if (link?.md) return fetchMdManga(link.md, signal);
  if (link && link.md === null && Date.now() - link.at < NOT_FOUND_TTL) return undefined;
  const found = (await searchMd(mw.title, contentLangs("all"), signal, 10)).find((m) => sameSeries(mw, m));
  saveMdLink(mw.id, found?.id ?? null);
  return found;
}

// ---------- Unione dei capitoli ----------

const pad2 = (v: string) => (/^\d$/.test(v) ? `0${v}` : v);
const volumeName = (v: string | null) => (v ? `Volume ${pad2(v)}` : "Capitoli");

const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
/** Data come la scrive MangaWorld ("3 Gennaio 2021"), così la pagina della serie le mostra tutte allo stesso modo */
const mwDate = (t: number) => {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

function mdToChapter(c: MdChapter): Chapter {
  return {
    id: `${MD_PREFIX}${c.id}`,
    title: c.title,
    number: c.number,
    date: c.date ? mwDate(c.date) : undefined,
    lang: c.lang,
    source: "md",
    group: c.group,
  };
}

/** Per ogni numero, il capitolo migliore di MangaDex: lingua preferita, poi il più recente */
function bestMd(chapters: MdChapter[], langs: string[]): MdChapter[] {
  const byNumber = new Map<string, MdChapter>();
  for (const c of chapters) {
    if (!langs.includes(c.lang)) continue;
    const key = c.number === null ? `id:${c.id}` : String(c.number);
    const cur = byNumber.get(key);
    const better = !cur || langs.indexOf(c.lang) < langs.indexOf(cur.lang) || (c.lang === cur.lang && c.date > cur.date);
    if (better) byNumber.set(key, c);
  }
  return [...byNumber.values()];
}

/** Capitoli per lingua, nell'ordine delle lingue preferite (l'italiano per primo) */
const count = (chs: { lang?: string }[], langs: string[] = ["it", "en"]) => {
  const tally: Record<string, number> = {};
  for (const c of chs) if (c.lang) tally[c.lang] = (tally[c.lang] ?? 0) + 1;
  const rank = (l: string) => (langs.indexOf(l) + 1 || 99);
  return Object.fromEntries(Object.entries(tally).sort(([a], [b]) => rank(a) - rank(b)));
};

/** Volumi dai capitoli scelti: quelli di MangaWorld tengono il loro volume, gli altri il volume di MangaDex */
function toVolumes(entries: { chapter: Chapter; volume: string }[]): Volume[] {
  const vols = new Map<string, Chapter[]>();
  for (const e of entries) {
    if (!vols.has(e.volume)) vols.set(e.volume, []);
    vols.get(e.volume)!.push(e.chapter);
  }
  const first = (chs: Chapter[]) => Math.min(...chs.map((c) => c.number ?? Infinity));
  return [...vols.entries()]
    .map(([name, chapters]) => ({ name, chapters: chapters.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity)) }))
    .sort((a, b) => {
      // "Capitoli" (senza volume) va in fondo, come su MangaWorld
      if (a.name === "Capitoli" && b.name !== "Capitoli") return 1;
      if (b.name === "Capitoli" && a.name !== "Capitoli") return -1;
      return first(a.chapters) - first(b.chapters);
    });
}

/**
 * Unisce MangaWorld e MangaDex secondo la fonte scelta:
 * - mw: solo MangaWorld; md: solo MangaDex (lingua preferita per ogni capitolo);
 * - auto: per ogni numero di capitolo la prima lingua preferita disponibile; a parità vince MangaWorld.
 */
export function combine(
  mw: Series | undefined,
  md: { manga: MdManga; chapters: MdChapter[] } | undefined,
  pref: SourcePref,
  langs: string[],
  ids: { id: string; slug: string },
): Series {
  const mwEntries = (mw?.volumes ?? []).flatMap((v) =>
    v.chapters.map((c) => ({ chapter: { ...c, lang: "it", source: "mw" as const }, volume: v.name })),
  );
  const mdBest = md ? bestMd(md.chapters, langs) : [];
  const mdEntries = mdBest.map((c) => {
    // Stesso numero già in un volume di MangaWorld? Si usa quel volume, così i volumi non si sdoppiano
    const sameVol = c.number !== null ? mwEntries.find((e) => e.chapter.number === c.number)?.volume : undefined;
    return { chapter: mdToChapter(c), volume: sameVol ?? volumeName(c.volume) };
  });

  let entries: { chapter: Chapter; volume: string }[];
  if (!md) entries = mwEntries;
  else if (!mw || pref === "md") entries = mdEntries;
  else if (pref === "mw") entries = mwEntries;
  else {
    // Automatica: lingua preferita per numero, a parità MangaWorld
    const byNumber = new Map<string, { chapter: Chapter; volume: string }>();
    const rank = (c: Chapter) => {
      const l = langs.indexOf(c.lang ?? "it");
      return (l < 0 ? 99 : l) * 2 + (c.source === "mw" ? 0 : 1);
    };
    const extra: { chapter: Chapter; volume: string }[] = [];
    for (const e of [...mwEntries, ...mdEntries]) {
      if (e.chapter.number === null) {
        // Senza numero (extra, oneshot): quelli di MangaWorld restano; quelli di MangaDex solo se MangaWorld non ha capitoli
        if (e.chapter.source === "mw" || mwEntries.length === 0) extra.push(e);
        continue;
      }
      const key = String(e.chapter.number);
      const cur = byNumber.get(key);
      if (!cur || rank(e.chapter) < rank(cur.chapter)) byNumber.set(key, e);
    }
    entries = [...byNumber.values(), ...extra];
  }

  const base = mw ?? {
    id: ids.id,
    slug: ids.slug,
    title: md!.manga.title,
    cover: md!.manga.cover,
    plot: md!.manga.description,
    altTitles: md!.manga.altTitles.join(", "),
    genres: md!.manga.genres,
    type: md!.manga.type,
    status: md!.manga.status,
    author: md!.manga.author,
    year: md!.manga.year ? String(md!.manga.year) : undefined,
    volumes: [],
  };
  const chosen = entries.map((e) => e.chapter);
  return {
    ...base,
    volumes: toVolumes(entries),
    sources: { mw: !!mw, md: md?.manga.id },
    langCounts: count(chosen, langs),
    sourceCounts: {
      ...(mw ? { mw: { it: allChapters(mw).length } } : {}),
      ...(md ? { md: count(mdBest, langs) } : {}),
    },
  };
}

// ---------- Quello che usa l'app ----------

/** Serie con i capitoli di tutte le sue fonti, secondo lingue e fonte scelte */
export async function fetchSeries(id: string, slug: string, signal?: AbortSignal): Promise<Series> {
  const langs = contentLangs();
  if (isMdId(id)) {
    const [manga, chapters] = await Promise.all([fetchMdManga(uuid(id), signal), fetchMdChapters(uuid(id), langs, signal)]);
    return combine(undefined, { manga, chapters }, "md", langs, { id, slug });
  }
  const mw = await fetchMwSeries(id, slug, signal);
  // MangaDex non deve mai impedire di aprire una serie di MangaWorld
  let md: { manga: MdManga; chapters: MdChapter[] } | undefined;
  if (getMdEnabled()) try {
    const manga = await findMdMatch(mw, signal);
    if (manga) md = { manga, chapters: await fetchMdChapters(manga.id, langs, signal) };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
  }
  return combine(mw, md, getSeriesSource(id), langs, { id, slug });
}

/** Pagine di un capitolo, dalla sua fonte */
export function fetchChapterPages(seriesId: string, slug: string, chapterId: string, signal?: AbortSignal): Promise<string[]> {
  if (isMdId(chapterId)) return fetchMdPages(uuid(chapterId), signal);
  return fetchMwPages(seriesId, slug, chapterId, signal);
}

/** Separa a mano una serie di MangaWorld da quella abbinata su MangaDex */
export function unlinkMd(mwId: string): void {
  saveMdLink(mwId, "no");
}

// ---------- Ricerca unica ----------

export interface UnifiedResult extends SeriesSummary {
  /** Lingue in cui si può leggere, in ordine di preferenza */
  langs: string[];
  /** Fonti dove si trova, MangaWorld per prima */
  sources: SourceId[];
}

/**
 * Unisce i risultati delle due fonti: una serie presente su entrambe compare una volta sola (pagina di
 * MangaWorld, che poi prende anche i capitoli di MangaDex); quelle solo su MangaDex vanno in fondo.
 */
export function mergeResults(mw: SeriesSummary[], md: MdManga[], langs: string[], query = ""): UnifiedResult[] {
  const used = new Set<string>();
  // La ricerca di MangaDex è molto larga: delle serie solo sue si tengono quelle col testo cercato nel titolo
  const q = normTitle(query);
  const relevant = (m: MdManga) => !q || [m.title, ...m.altTitles].some((t) => normTitle(t).includes(q));
  const inLangs = (available: string[]) => langs.filter((l) => available.includes(l));
  const out: UnifiedResult[] = mw.map((s) => {
    const key = normTitle(s.title);
    const twin = md.find((m) => !used.has(m.id) && [m.title, ...m.altTitles].some((t) => normTitle(t) === key));
    if (twin) used.add(twin.id);
    return {
      ...s,
      langs: twin ? [...new Set(["it", ...inLangs(twin.languages)])] : ["it"],
      sources: twin ? ["mw", "md"] : ["mw"],
    };
  });
  for (const m of md) {
    if (used.has(m.id) || !relevant(m)) continue;
    const r = mdResult(m, langs);
    if (r) out.push(r);
  }
  return out;
}

/** Una serie che c'è solo su MangaDex, come risultato; niente se non ha capitoli nelle lingue scelte */
function mdResult(m: MdManga, langs: string[], rating?: number): UnifiedResult | null {
  let available = langs.filter((l) => m.languages.includes(l));
  if (available.length === 0) {
    if (getMdStrictLangs()) return null;
    available = m.languages.slice(0, 1);
    if (available.length === 0) return null;
  }
  return {
    id: `${MD_PREFIX}${m.id}`,
    slug: slugify(m.title),
    title: m.title,
    cover: m.cover,
    type: m.type,
    status: m.status,
    genres: m.genres,
    rating: rating ? rating.toFixed(2) : undefined,
    langs: available,
    sources: ["md"],
  };
}

/**
 * Elenchi da sfogliare a pagine, come i generi. Una serie che è su tutte e due le fonti resta la scheda di
 * MangaWorld (con la sigla MD in più); quelle solo su MangaDex si intercalano nella stessa pagina, una
 * ogni `every` di MangaWorld, così l'ordine scelto (più lette, più votate…) resta più o meno quello.
 */
export function interleaveResults(
  pages: { mw: SeriesSummary[]; md: MdManga[] }[],
  langs: string[],
  ratings: Map<string, number> = new Map(),
  every = 2,
): UnifiedResult[] {
  const mwKeys = new Map<string, string>();
  for (const p of pages) for (const s of p.mw) if (!mwKeys.has(normTitle(s.title))) mwKeys.set(normTitle(s.title), s.id);
  const twins = new Map<string, MdManga>();
  const seen = new Set<string>();
  const out: UnifiedResult[] = [];
  const extra = pages.map((p) =>
    p.md.flatMap((m) => {
      if (seen.has(m.id)) return [];
      seen.add(m.id);
      const twin = [m.title, ...m.altTitles].map((t) => mwKeys.get(normTitle(t))).find(Boolean);
      if (twin) {
        if (!twins.has(twin)) twins.set(twin, m);
        return [];
      }
      const r = mdResult(m, langs, ratings.get(m.id));
      return r ? [r] : [];
    }),
  );
  const shown = new Set<string>();
  pages.forEach((p, i) => {
    const queue = extra[i];
    let n = 0;
    for (const s of p.mw) {
      if (shown.has(s.id)) continue;
      shown.add(s.id);
      const twin = twins.get(s.id);
      out.push({
        ...s,
        langs: twin ? [...new Set(["it", ...langs.filter((l) => twin.languages.includes(l))])] : ["it"],
        sources: twin ? ["mw", "md"] : ["mw"],
      });
      if (++n % every === 0 && queue.length) out.push(queue.shift()!);
    }
    out.push(...queue);
  });
  return out;
}
