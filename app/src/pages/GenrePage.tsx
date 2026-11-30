// Pagina di un genere: tutte le sue serie, per tipo e ordine, con voto e serie già in libreria
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { thousands } from "../components/AzList";
import { Icon } from "../components/Icon";
import { OptionsSheet } from "../components/OptionsSheet";
import { librarySeries } from "../lib/db";
import { useDb } from "../lib/hooks";
import { genreLabel, searchArchive, type SeriesSummary } from "../lib/mangaworld";
import { oneOf, readSession, writeSession } from "../lib/session";
import { imageSrc } from "../lib/mangadex";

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

const cache = new Map<string, ReturnType<typeof searchArchive>>();
function load(genre: string, type: string, sort: string, page: number) {
  const key = `${genre}|${type}|${sort}|${page}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = searchArchive({ genre, sort, ...(type ? { type } : {}) }, page);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

export function GenrePage() {
  const { slug = "" } = useParams();
  // Tipo e ordine restano anche aggiornando la pagina
  const [type, setTypeState] = useState<TypeId>(() => readSession("genreType", "", oneOf(TYPES.map((t) => t.id))));
  const [sort, setSortState] = useState<SortId>(() => readSession("genreSort", "most_read", oneOf(SORTS.map((s) => s.id))));
  const setType = (t: TypeId) => (writeSession("genreType", t), setTypeState(t));
  const setSort = (s: SortId) => (writeSession("genreSort", s), setSortState(s));
  const [sortOpen, setSortOpen] = useState(false);

  const [items, setItems] = useState<SeriesSummary[]>([]);
  const [pages, setPages] = useState(1);
  const [info, setInfo] = useState<{ total?: number; totalPages: number }>();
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
  }, [slug, type, sort]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(undefined);
    Promise.all(Array.from({ length: pages }, (_, i) => load(slug, type, sort, i + 1))).then(
      (rs) => {
        if (!alive) return;
        const seen = new Set<string>();
        setItems(rs.flatMap((r) => r.items).filter((s) => !seen.has(s.id) && !!seen.add(s.id)));
        setInfo({ total: rs[0].total, totalPages: rs[0].totalPages });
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
  }, [slug, type, sort, pages]);

  // Scorrendo verso il fondo arriva la pagina successiva
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = !!info && pages < info.totalPages;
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
        {info?.total !== undefined ? `${thousands(info.total)} serie` : "Carico…"}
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
          <Link key={s.id} className="series-card" to={`/series/${s.id}/${s.slug}`}>
            <div className="cover">
              {s.cover && <img src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" />}
              {s.rating && (
                <span className="genre-rating" aria-label={`Voto ${s.rating}`}>
                  <Icon name="star" size={10} filled />
                  {s.rating}
                </span>
              )}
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
