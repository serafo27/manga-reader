// Pagina di un genere: tutte le sue serie, per tipo e ordine, con voto e serie già in libreria
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { thousands } from "../components/AzList";
import { Icon } from "../components/Icon";
import { OptionsSheet } from "../components/OptionsSheet";
import { librarySeries } from "../lib/db";
import { CoverTags } from "../components/SeriesCard";
import { getMdEnabled, contentLangs } from "../lib/config";
import { useContentLangs, useDb } from "../lib/hooks";
import { fetchMdRatings, imageSrc, keepReadableMd, listMdGenre, MD_GENRES, type MdManga } from "../lib/mangadex";
import { genreLabel, searchArchive } from "../lib/mangaworld";
import { oneOf, readSession, writeSession } from "../lib/session";
import { interleaveResults, type UnifiedResult } from "../lib/sources";

const TYPES = [
  { id: "", label: "Tutti" },
  { id: "manga", label: "Manga" },
  { id: "manhwa", label: "Manhwa" },
  { id: "manhua", label: "Manhua" },
] as const;
const SORTS = [
  { id: "most_read", label: "Più letti" },
  { id: "top_rated", label: "Più votati" },
  { id: "newest", label: "Più recenti" },
  { id: "a-z", label: "Titolo A–Z" },
] as const;
type TypeId = (typeof TYPES)[number]["id"];
type SortId = (typeof SORTS)[number]["id"];

function cached<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let hit = cache.get(key);
  if (!hit) {
    hit = make();
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

const mwCache = new Map<string, ReturnType<typeof searchArchive>>();
const loadMw = (genre: string, type: string, sort: string, page: number) =>
  cached(mwCache, `${genre}|${type}|${sort}|${page}`, () => searchArchive({ genre, sort, ...(type ? { type } : {}) }, page));

/** Serie di MangaDex per pagina: meno di quelle di MangaWorld, così si intercalano senza prendere il sopravvento */
const MD_PER_PAGE = 8;
type MdPage = { items: MdManga[]; total: number; ratings: Map<string, number> };
const mdCache = new Map<string, Promise<MdPage>>();
const loadMd = (genre: string, type: string, sort: string, langs: string[], page: number) =>
  cached(mdCache, `${genre}|${type}|${sort}|${langs.join(",")}|${page}`, async () => {
    const r = await listMdGenre(MD_GENRES[genre], { type, sort, langs, offset: (page - 1) * MD_PER_PAGE, limit: MD_PER_PAGE });
    const items = await keepReadableMd(r.items, contentLangs());
    const ratings = await fetchMdRatings(items.map((m) => m.id)).catch(() => new Map<string, number>());
    return { ...r, items, ratings };
  });

/** Una pagina di tutte e due le fonti; MangaDex che non risponde non ferma MangaWorld */
async function loadPage(genre: string, type: string, sort: string, langs: string[], page: number) {
  const first = await loadMw(genre, type, sort, 1);
  const useMd = getMdEnabled() && !!MD_GENRES[genre];
  const mdFirst = useMd ? await loadMd(genre, type, sort, langs, 1).catch(() => null) : null;
  const [mw, md] = await Promise.all([
    page === 1 ? first : page <= first.totalPages ? loadMw(genre, type, sort, page) : null,
    page === 1 ? mdFirst : mdFirst && (page - 1) * MD_PER_PAGE < mdFirst.total ? loadMd(genre, type, sort, langs, page).catch(() => null) : null,
  ]);
  return { mw: mw?.items ?? [], md: md?.items ?? [], ratings: md?.ratings, mwTotal: first.total, mwPages: first.totalPages, mdTotal: mdFirst?.total ?? 0 };
}

export function GenrePage() {
  const { slug = "" } = useParams();
  // Tipo e ordine restano anche aggiornando la pagina
  const [type, setTypeState] = useState<TypeId>(() => readSession("genreType", "", oneOf(TYPES.map((t) => t.id))));
  const [sort, setSortState] = useState<SortId>(() => readSession("genreSort", "most_read", oneOf(SORTS.map((s) => s.id))));
  const setType = (t: TypeId) => (writeSession("genreType", t), setTypeState(t));
  const setSort = (s: SortId) => (writeSession("genreSort", s), setSortState(s));
  const [sortOpen, setSortOpen] = useState(false);

  const { langs } = useContentLangs();
  const langsKey = langs.join(",");
  const [items, setItems] = useState<UnifiedResult[]>([]);
  const [pages, setPages] = useState(1);
  const [info, setInfo] = useState<{ mwTotal?: number; mdTotal: number; more: boolean }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const label = genreLabel(slug);

  const library = useDb(async () => {
    const all = await librarySeries();
    return { ids: new Set(all.map((s) => s.id)), inGenre: all.filter((s) => s.series.genres.some((g) => g.toLowerCase() === label.toLowerCase())).length };
  }, [label]);

  useEffect(() => {
    setItems([]);
    setPages(1);
    setInfo(undefined);
  }, [slug, type, sort, langsKey]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(undefined);
    const list = langsKey.split(",");
    Promise.all(Array.from({ length: pages }, (_, i) => loadPage(slug, type, sort, list, i + 1))).then(
      (rs) => {
        if (!alive) return;
        const ratings = new Map<string, number>();
        for (const r of rs) r.ratings?.forEach((v, k) => ratings.set(k, v));
        setItems(interleaveResults(rs, list, ratings));
        const { mwTotal, mwPages, mdTotal } = rs[0];
        setInfo({ mwTotal, mdTotal, more: pages < mwPages || pages * MD_PER_PAGE < mdTotal });
        setLoading(false);
      },
      (e: Error) => {
        if (!alive) return;
        setError(e.message);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [slug, type, sort, pages, langsKey]);

  // Scorrendo verso il fondo arriva la pagina successiva
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = !!info?.more;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || loading || error) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setPages((p) => p + 1), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, error]);

  const sortLabel = SORTS.find((s) => s.id === sort)?.label;

  return (
    <div className="page">
      <header className="topbar">
        <Link className="icon-btn" to="/catalog" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <span className="topbar-crumb">Generi</span>
      </header>
      <h1 className="coll-page-title">{label}</h1>
      <p className="coll-count">
        {info?.mwTotal !== undefined
          ? `${thousands(info.mwTotal)} serie${info.mdTotal ? ` · ${thousands(info.mdTotal)} su MangaDex` : ""}`
          : "Carico…"}
        {library?.inGenre ? ` · ${library.inGenre} nella tua libreria` : ""}
      </p>

      <div className="genre-controls">
        <div className="segmented" role="tablist" aria-label="Tipo">
          {TYPES.map((t) => (
            <button key={t.id} role="tab" aria-selected={type === t.id} onClick={() => setType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button className="genre-sort" onClick={() => setSortOpen(true)} aria-haspopup="dialog">
          {sortLabel}
          <Icon name="chevron" size={13} />
        </button>
      </div>

      <div className="grid">
        {items.map((s) => (
          <Link key={s.id} className="series-card" to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }}>
            <div className="cover">
              {s.cover && <img src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" />}
              {s.rating && (
                <span className="genre-rating" aria-label={`Voto ${s.rating}`}>
                  <Icon name="star" size={10} filled />
                  {s.rating}
                </span>
              )}
              <CoverTags langs={s.langs} sources={s.sources} />
              {library?.ids.has(s.id) && (
                <span className="coll-mine" role="img" aria-label="Nella tua libreria">
                  <Icon name="check" size={13} />
                </span>
              )}
            </div>
            <h3 className="series-card-title">{s.title}</h3>
            <p className="series-card-meta">{[s.type, s.status?.toLowerCase()].filter(Boolean).join(", ")}</p>
          </Link>
        ))}
      </div>

      {error ? (
        <div className="az-error">
          <p className="notice notice-error">{error}</p>
          <button className="btn" onClick={() => setPages((p) => p)}>
            Riprova
          </button>
        </div>
      ) : loading ? (
        <p className="notice">Carico…</p>
      ) : info && items.length === 0 ? (
        <p className="notice">Nessuna serie con questi filtri.</p>
      ) : null}
      <div ref={sentinel} aria-hidden="true" />

      {sortOpen && (
        <OptionsSheet
          title={label}
          onClose={() => setSortOpen(false)}
          groups={[{ title: "Ordina per", value: sort, choices: [...SORTS], onPick: (id) => setSort(id as SortId) }]}
        />
      )}
    </div>
  );
}
