// Catalogo: nuove uscite (feed di MangaWorld), classifiche, generi e tutte le serie dalla A alla Z
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SeriesCard } from "../components/SeriesCard";
import { SwipePager } from "../components/SwipePager";
import { TrendingSection } from "../components/Trending";
import { librarySeries } from "../lib/db";
import { useAsync, useDb } from "../lib/hooks";
import { chapterNumber, fetchReleases, GENRES, searchArchive, TYPES, type Release, type SeriesSummary } from "../lib/mangaworld";

type Tab = "releases" | "trending" | "genres" | "az";
const TABS: { id: Tab; label: string }[] = [
  { id: "releases", label: "Nuove uscite" },
  { id: "trending", label: "Classifiche" },
  { id: "genres", label: "Generi" },
  { id: "az", label: "A–Z" },
];

// La scheda scelta resta finché l'app è aperta
let lastTab: Tab = "releases";

export function Catalog() {
  const [tab, setTabState] = useState<Tab>(lastTab);
  const setTab = (t: Tab) => {
    lastTab = t;
    setTabState(t);
  };
  const index = TABS.findIndex((t) => t.id === tab);

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title">Catalogo</h1>
      </header>

      <div className="library-row catalog-row">
        <div className="library-tabs" role="tablist" aria-label="Catalogo">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <SwipePager
        index={index}
        count={TABS.length}
        onChange={(i) => setTab(TABS[i].id)}
        renderPage={(i) => (
          <div className="library-pane">
            {TABS[i].id === "releases" ? (
              <Releases />
            ) : TABS[i].id === "trending" ? (
              <TrendingSection />
            ) : TABS[i].id === "genres" ? (
              <Genres />
            ) : (
              <AllSeries />
            )}
          </div>
        )}
      />
    </div>
  );
}

// ---------- Nuove uscite ----------

// Il feed si aggiorna ogni 15 minuti: una richiesta ogni 5 minuti basta
let releasesCache: { at: number; promise: Promise<Release[]> } | null = null;
function loadReleases(): Promise<Release[]> {
  if (!releasesCache || Date.now() - releasesCache.at > 5 * 60_000) {
    const promise = fetchReleases();
    releasesCache = { at: Date.now(), promise };
    promise.catch(() => (releasesCache = null));
  }
  return releasesCache.promise;
}

interface ReleaseRow {
  key: string;
  seriesId: string;
  slug: string;
  title: string;
  cover: string;
  chapters: Release[];
  /** Ora dell'uscita più recente del gruppo */
  date: number;
}

const dayKey = (t: number) => new Date(t).toDateString();

function dayLabel(t: number): string {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(t) === today.toDateString()) return "Oggi";
  if (dayKey(t) === yesterday.toDateString()) return "Ieri";
  return new Date(t).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
}

/** Uscite per giorno; più capitoli di fila della stessa serie diventano una riga sola */
function groupReleases(list: Release[]): { day: string; rows: ReleaseRow[] }[] {
  const days: { day: string; rows: ReleaseRow[] }[] = [];
  for (const r of list) {
    const day = dayLabel(r.date);
    let d = days[days.length - 1];
    if (!d || d.day !== day) days.push((d = { day, rows: [] }));
    const last = d.rows[d.rows.length - 1];
    if (last && last.seriesId === r.seriesId) last.chapters.push(r);
    else
      d.rows.push({
        key: r.chapterId,
        seriesId: r.seriesId,
        slug: r.slug,
        title: r.seriesTitle,
        cover: r.cover,
        chapters: [r],
        date: r.date,
      });
  }
  return days;
}

function chaptersText(chapters: Release[]): string {
  if (chapters.length === 1) return chapters[0].chapterTitle;
  const nums = chapters.map((c) => chapterNumber(c.chapterTitle));
  if (nums.every((n) => n !== null)) {
    const sorted = (nums as number[]).sort((a, b) => a - b);
    return `Capitoli ${sorted[0]}–${sorted[sorted.length - 1]}`;
  }
  return `${chapters.length} capitoli`;
}

const time = (t: number) => new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

function Releases() {
  const state = useAsync(() => loadReleases(), []);
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  const [onlyMine, setOnlyMine] = useState(false);

  if (state.status === "error") return <p className="notice notice-error">{state.error.message}</p>;
  if (!state.data || !library) return <p className="notice">Carico le ultime uscite…</p>;

  const list = onlyMine ? state.data.filter((r) => library.has(r.seriesId)) : state.data;
  const days = groupReleases(list);

  return (
    <>
      <label className="release-filter">
        <span>Solo le serie in libreria</span>
        <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
        <span className={`switch${onlyMine ? " is-on" : ""}`} aria-hidden="true" />
      </label>

      {days.length === 0 ? (
        <p className="notice">Nessun capitolo nuovo delle tue serie nelle ultime ore.</p>
      ) : (
        days.map((d) => (
          <section key={d.day} className="release-day">
            <h2 className="release-day-title">{d.day}</h2>
            <ul className="release-list">
              {d.rows.map((r) => {
                const mine = library.has(r.seriesId);
                // Più capitoli insieme: si parte dal primo uscito
                const first = r.chapters[r.chapters.length - 1];
                return (
                  <li key={r.key}>
                    <Link className="release-row" to={`/read/${r.seriesId}/${r.slug}/${first.chapterId}`}>
                      {r.cover ? <img className="release-cover" src={r.cover} alt="" loading="lazy" /> : <span className="release-cover" />}
                      <span className="release-body">
                        <span className="release-title">{r.title}</span>
                        <span className={`release-chapter${mine ? " is-mine" : ""}`}>
                          {chaptersText(r.chapters)}
                          {mine ? " · nella tua libreria" : ""}
                        </span>
                      </span>
                      <span className="release-time">{time(r.date)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      <p className="release-note">Qui trovi i capitoli usciti su MangaWorld nelle ultime ore.</p>
    </>
  );
}

// ---------- Generi ----------

function Genres() {
  return (
    <div className="genre-grid">
      {GENRES.map((g) => (
        <Link key={g.slug} className="genre-tile" to={`/search?genre=${g.slug}&sort=most_read`}>
          {g.label}
        </Link>
      ))}
    </div>
  );
}

// ---------- A–Z ----------

const azCache = new Map<string, Promise<{ items: SeriesSummary[]; totalPages: number; total?: number }>>();
function loadAz(type: string, page: number) {
  const key = `${type}|${page}`;
  let hit = azCache.get(key);
  if (!hit) {
    hit = searchArchive({ sort: "a-z", ...(type ? { type } : {}) }, page);
    hit.catch(() => azCache.delete(key));
    azCache.set(key, hit);
  }
  return hit;
}

function AllSeries() {
  const [type, setType] = useState("");
  const [pages, setPages] = useState(1);
  const [items, setItems] = useState<SeriesSummary[]>([]);
  const [info, setInfo] = useState<{ totalPages: number; total?: number }>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setItems([]);
    setPages(1);
    setInfo(undefined);
  }, [type]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(undefined);
    Promise.all(Array.from({ length: pages }, (_, i) => loadAz(type, i + 1))).then(
      (results) => {
        if (!alive) return;
        // Una serie può comparire in due pagine se il catalogo cambia nel frattempo
        const seen = new Set<string>();
        setItems(results.flatMap((r) => r.items).filter((s) => !seen.has(s.id) && !!seen.add(s.id)));
        setInfo({ totalPages: results[0].totalPages, total: results[0].total });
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
  }, [type, pages]);

  return (
    <>
      <div className="chip-row" role="radiogroup" aria-label="Tipo">
        {TYPES.map((t) => (
          <button key={t.id} className="chip" role="radio" aria-checked={type === t.id} onClick={() => setType(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {info?.total !== undefined && <p className="result-count">{info.total} serie</p>}
      <div className="grid">
        {items.map((s) => (
          <SeriesCard
            key={s.id}
            id={s.id}
            slug={s.slug}
            title={s.title}
            cover={s.cover}
            meta={[s.type, s.status?.toLowerCase()].filter(Boolean).join(", ")}
          />
        ))}
      </div>
      {error ? (
        <p className="notice notice-error">{error}</p>
      ) : loading ? (
        <p className="notice">Carico…</p>
      ) : (
        info &&
        pages < info.totalPages && (
          <button className="btn az-more" onClick={() => setPages((p) => p + 1)}>
            Carica altre serie
          </button>
        )
      )}
    </>
  );
}
