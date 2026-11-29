import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { Welcome } from "../components/Welcome";
import { Resume, type ResumeItem } from "../components/Resume";
import { History } from "../components/History";
import { OptionsSheet } from "../components/OptionsSheet";
import { getLibrarySort, getLibraryView, getResumeStyle, saveLibrarySort, saveLibraryView, type LibraryView } from "../lib/config";
import { matchesQuery, SHELVES, shelfOf, SORTS, sortSeries, type LibrarySort, type Shelf } from "../lib/shelves";
import { allBookmarks, allProgress, librarySeries, type ProgressRecord, type SeriesRecord } from "../lib/db";
import { checkForUpdates } from "../lib/updates";
import { useDb } from "../lib/hooks";
import { allChapters, type Series } from "../lib/mangaworld";
import { BookmarkList } from "./Series";

/** Capitoli nuovi ancora da leggere */
function newCount(rec: SeriesRecord, progress?: ProgressRecord): number {
  const read = new Set(progress?.read ?? []);
  return (rec.newChapters ?? []).filter((id) => !read.has(id)).length;
}

function readingInfo(series: Series, progress?: ProgressRecord) {
  const chapters = allChapters(series);
  if (!progress) return { meta: `${chapters.length} capitoli`, ratio: undefined, current: undefined };
  // Senza pagine il progresso viene solo da capitoli segnati come letti: non c'è un punto di lettura
  const current = progress.pageCount > 0 ? chapters.find((c) => c.id === progress.chapterId) : undefined;
  const read = new Set(progress.read);
  const ratio = chapters.length ? chapters.filter((c) => read.has(c.id)).length / chapters.length : 0;
  return { meta: current ? current.title : `${chapters.length} capitoli`, ratio, current };
}

type Tab = "series" | "bookmarks" | "history";
const TABS: Tab[] = ["series", "bookmarks", "history"];

/** Un elemento sotto il dito che scorre già di lato (es. un carosello) tiene lo swipe per sé */
function scrollsSideways(el: Element | null): boolean {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const ox = getComputedStyle(e).overflowX;
    if ((ox === "auto" || ox === "scroll") && e.scrollWidth > e.clientWidth) return true;
  }
  return false;
}

const VIEWS: { id: LibraryView; label: string }[] = [
  { id: "large", label: "Griglia grande" },
  { id: "small", label: "Griglia piccola" },
  { id: "list", label: "Lista" },
];

/** Da quante serie in su compare la ricerca nella libreria */
const SEARCH_FROM = 6;

export function Library() {
  const [tab, setTabState] = useState<Tab>("series");
  const [shelf, setShelf] = useState<Shelf | "all">("all");
  const [sort, setSort] = useState<LibrarySort>(getLibrarySort);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };
  const [options, setOptions] = useState(false);

  // Da che lato entra la sezione nuova, per l'animazione
  const [enterFrom, setEnterFrom] = useState<"left" | "right">();
  const setTab = (next: Tab) => {
    if (next === tab) return;
    setEnterFrom(TABS.indexOf(next) > TABS.indexOf(tab) ? "right" : "left");
    setTabState(next);
  };
  // Swipe orizzontale sul contenuto: sezione successiva o precedente
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    const edge = 24; // i bordi dello schermo restano al gesto "indietro" del telefono
    const ok = e.touches.length === 1 && t.clientX > edge && t.clientX < window.innerWidth - edge;
    touch.current = ok && !scrollsSideways(e.target as Element) ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || searching) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const next = TABS[TABS.indexOf(tab) + (dx < 0 ? 1 : -1)];
    if (next) setTab(next);
  };
  const [view, setView] = useState<LibraryView>(getLibraryView);
  const chooseView = (v: LibraryView) => {
    setView(v);
    saveLibraryView(v);
  };
  const bookmarks = useDb(allBookmarks, []);
  const data = useDb(async () => {
    const [series, progress] = await Promise.all([librarySeries(), allProgress()]);
    const byId = new Map(progress.map((p) => [p.seriesId, p]));
    return series
      .map((s) => ({ ...s, progress: byId.get(s.id) }))
      .sort((a, b) => (b.progress?.updatedAt ?? b.addedAt ?? 0) - (a.progress?.updatedAt ?? a.addedAt ?? 0));
  }, []);

  // All'apertura controlla i capitoli nuovi (al massimo ogni qualche ora)
  useEffect(() => {
    void checkForUpdates();
  }, []);

  // Il benvenuto resta finché si è sulla pagina, anche dopo le prime serie aggiunte col +
  const [welcome, setWelcome] = useState<boolean>();
  useEffect(() => {
    if (data) setWelcome((w) => w ?? data.length === 0);
  }, [data]);
  const libraryIds = useMemo(() => new Set((data ?? []).map((s) => s.id)), [data]);

  if (!data) return null;
  const showWelcome = welcome || data.length === 0;

  // Scaffale di ogni serie, quante per scaffale, e cosa mostrare con filtro, ricerca e ordine scelti
  const withShelf = data.map((s) => ({ ...s, shelf: shelfOf(s, s.progress) }));
  const counts = new Map<Shelf, number>();
  for (const s of withShelf) counts.set(s.shelf, (counts.get(s.shelf) ?? 0) + 1);
  // Da SEARCH_FROM serie in su compare la lente; scaffale, ordine e vista stanno sempre nel pannello
  const manyShelves = data.length >= SEARCH_FROM;
  const shelfInfo = shelf === "all" ? undefined : SHELVES.find((s) => s.id === shelf);
  const visible = sortSeries(
    withShelf.filter((s) => (shelf === "all" || s.shelf === shelf) && matchesQuery(s, query)),
    sort,
  );

  // Le ultime 3 serie con un vero punto di lettura (non solo capitoli segnati come letti)
  const recent: ResumeItem[] = [];
  for (const s of data) {
    if (recent.length === 3) break;
    const p = s.progress;
    if (!p || p.pageCount === 0) continue;
    const info = readingInfo(s.series, p);
    if (!info.current) continue;
    recent.push({
      id: s.id,
      slug: s.series.slug,
      title: s.series.title,
      cover: s.series.cover,
      chapterId: p.chapterId,
      chapterTitle: info.current.title,
      page: p.page,
      ratio: info.ratio ?? 0,
      updatedAt: p.updatedAt,
    });
  }

  return (
    <div className="page">
      <header className="topbar">
        <img className="brand-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        <span className="brand">Tankōbon</span>
        <Link className="icon-btn" to="/settings" aria-label="Impostazioni">
          <Icon name="settings" size={20} />
        </Link>
      </header>

      {recent.length > 0 && <Resume items={recent} style={getResumeStyle()} />}

      {showWelcome && <Welcome libraryIds={libraryIds} />}

      {(data.length > 0 || (bookmarks?.length ?? 0) > 0) && (
        <div className={`library-row${searching && tab === "series" ? " is-searching" : ""}`} style={showWelcome ? { marginTop: 24 } : undefined}>
          {searching && tab === "series" ? (
            <>
              <label className="library-search">
                <Icon name="search" size={16} />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && closeSearch()}
                  placeholder={`Cerca in ${data.length} serie`}
                  aria-label="Cerca nella libreria"
                />
              </label>
              <button className="library-cancel" onClick={closeSearch}>
                Annulla
              </button>
            </>
          ) : (
            <>
              <div className="library-tabs" role="tablist" aria-label="Libreria">
                <button role="tab" aria-selected={tab === "series"} onClick={() => setTab("series")}>
                  Serie{data.length ? ` (${data.length})` : ""}
                </button>
                <button role="tab" aria-selected={tab === "bookmarks"} onClick={() => setTab("bookmarks")}>
                  Segnalibri
                </button>
                <button role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>
                  Cronologia
                </button>
              </div>
              {tab === "series" && manyShelves && (
                <button className="library-row-btn" onClick={() => setSearching(true)} aria-label="Cerca nella libreria">
                  <Icon name="search" size={20} />
                </button>
              )}
              {tab === "series" && data.length > 0 && (
                <button
                  className={`library-row-btn${shelf !== "all" ? " is-on" : ""}`}
                  onClick={() => setOptions(true)}
                  aria-label="Scaffale, ordine e vista"
                >
                  <Icon name="filter" size={20} />
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div
        key={tab}
        className={`library-pane${enterFrom ? ` enter-${enterFrom}` : ""}`}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => (touch.current = null)}
      >
        {tab === "series" && shelfInfo && (
          <button className="filter-chip" onClick={() => setShelf("all")} aria-label={`Togli il filtro ${shelfInfo.label}`}>
            {shelfInfo.label} · {counts.get(shelfInfo.id) ?? 0}
            <Icon name="close" size={14} />
          </button>
        )}

        {tab === "series" && query && visible.length > 0 && (
          <span className="library-count">
            {visible.length} {visible.length === 1 ? "risultato" : "risultati"} in Serie
          </span>
        )}

        {tab === "bookmarks" ? (
          <BookmarkList bookmarks={bookmarks ?? []} showSeries />
        ) : tab === "history" ? (
          <History />
        ) : data.length === 0 ? null : visible.length === 0 ? (
          <p className="notice">{query ? `Nessuna serie con “${query}”.` : "Nessuna serie in questo scaffale."}</p>
        ) : (
          <div className={view === "list" ? "series-list" : `grid${view === "small" ? " grid-small" : ""}`}>
            {visible.map((s) => {
              const info = readingInfo(s.series, s.progress);
              const nuovi = newCount(s, s.progress);
              return (
                <SeriesCard
                  key={s.id}
                  id={s.id}
                  slug={s.series.slug}
                  title={s.series.title}
                  cover={s.series.cover}
                  meta={info.meta}
                  progress={info.ratio}
                  row={view === "list"}
                  badge={nuovi ? `${nuovi} ${nuovi === 1 ? "nuovo" : "nuovi"}` : undefined}
                />
              );
            })}
          </div>
        )}
      </div>

      {options && (
        <OptionsSheet
          title="Libreria"
          onClose={() => setOptions(false)}
          groups={[
            {
              title: "Mostra",
              value: shelf,
              choices: [
                { id: "all", label: `Tutte · ${data.length}` },
                ...SHELVES.filter((s) => counts.get(s.id) || s.id === shelf).map((s) => ({
                  id: s.id,
                  label: `${s.label} · ${counts.get(s.id) ?? 0}`,
                })),
              ],
              onPick: (id: string) => setShelf(id as Shelf | "all"),
            },
            {
              title: "Ordina per",
              value: sort,
              choices: SORTS,
              onPick: (id) => {
                setSort(id as LibrarySort);
                saveLibrarySort(id as LibrarySort);
              },
            },
            {
              title: "Vista",
              value: view,
              choices: VIEWS,
              onPick: (id) => chooseView(id as LibraryView),
            },
          ]}
        />
      )}
    </div>
  );
}
