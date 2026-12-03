import { SyncBadge } from "../components/SyncBadge";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { Welcome } from "../components/Welcome";
import { Resume, type ResumeItem } from "../components/Resume";
import { History } from "../components/History";
import { OptionsSheet } from "../components/OptionsSheet";
import { SwipePager } from "../components/SwipePager";
import { getLibrarySort, getLibraryView, getResumeStyle, saveLibrarySort, saveLibraryView, type LibraryView } from "../lib/config";
import { matchesQuery, SHELVES, shelfOf, SORTS, sortSeries, type LibrarySort, type Shelf } from "../lib/shelves";
import { allBookmarks, allProgress, librarySeries, type ProgressRecord, type SeriesRecord } from "../lib/db";
import { checkForUpdates } from "../lib/updates";
import { useDb } from "../lib/hooks";
import { oneOf, readSession, writeSession } from "../lib/session";
import { allChapters, type Series } from "../lib/mangaworld";
import { BookmarkList } from "./Series";
import { CoverMenu, type CoverMenuTarget } from "../components/CoverMenu";
import { markChapterUnread, restoreChapter, restoreSeriesRecord, setInLibrary } from "../lib/db";
import { useLongPress } from "../lib/longPress";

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

const VIEWS: { id: LibraryView; label: string }[] = [
  { id: "large", label: "Griglia grande" },
  { id: "small", label: "Griglia piccola" },
  { id: "list", label: "Lista" },
];

/** Spazio tra la riga delle schede e il contenuto (margine sotto .library-row) */
const ROW_GAP = 14;

/** Da quante serie in su compare la ricerca nella libreria */
const SEARCH_FROM = 6;

export function Library() {
  // La scheda resta anche aggiornando la pagina
  const [tab, setTabState] = useState<Tab>(() => readSession("libraryTab", "series", oneOf(TABS)));
  const setTab = (t: Tab) => {
    writeSession("libraryTab", t);
    setTabState(t);
  };
  const [shelf, setShelf] = useState<Shelf | "all">("all");
  const [sort, setSort] = useState<LibrarySort>(getLibrarySort);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  // La riga delle schede resta fissa in alto: cambiando sezione, quella nuova parte dal suo inizio sotto la riga
  const rowRef = useRef<HTMLDivElement>(null);
  const paneTop = () => (rowRef.current ? rowRef.current.getBoundingClientRect().bottom + ROW_GAP : 0);
  const pagerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const pager = pagerRef.current;
    if (!pager) return;
    const over = paneTop() - pager.getBoundingClientRect().top;
    if (over > 1) window.scrollBy(0, -over);
  }, [tab]);
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };
  const [options, setOptions] = useState(false);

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

  // Tenendo premuta una copertina si apre il suo menu; dopo un'azione, un messaggio con "Annulla"
  const [menu, setMenu] = useState<CoverMenuTarget | null>(null);
  const [undo, setUndo] = useState<{ message: string; run: () => Promise<void> } | null>(null);
  const press = useLongPress((id: string) => openMenu(id));
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  if (!data) return null;
  const byId = new Map(data.map((s) => [s.id, s]));

  /** Cosa mostra il menu di una serie: il punto di lettura, se c'è */
  const targetOf = (id: string): CoverMenuTarget | undefined => {
    const s = byId.get(id);
    if (!s) return undefined;
    const p = s.progress;
    const current = p && p.pageCount > 0 ? readingInfo(s.series, p).current : undefined;
    return {
      id: s.id,
      slug: s.series.slug,
      title: s.series.title,
      cover: s.series.cover,
      chapterId: current?.id,
      chapterTitle: current?.title,
      page: current ? p?.page : undefined,
      pageCount: current ? p?.pageCount : undefined,
    };
  };
  const openMenu = (id: string) => setMenu(targetOf(id) ?? null);

  const unread = async (t: CoverMenuTarget) => {
    if (!t.chapterId) return;
    const snap = await markChapterUnread(t.id, t.chapterId);
    setUndo({ message: `${t.chapterTitle ?? "Capitolo"} segnato come non letto`, run: () => restoreChapter(t.id, snap) });
  };
  const remove = async (t: CoverMenuTarget) => {
    const s = byId.get(t.id);
    if (!s) return;
    const { progress: _progress, ...rec } = s;
    await setInLibrary(s.series, false);
    setUndo({ message: "Tolta dalla libreria", run: () => restoreSeriesRecord(rec) });
  };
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
      pageCount: p.pageCount,
      ratio: info.ratio ?? 0,
      updatedAt: p.updatedAt,
    });
  }

  return (
    <div className="page">
      <header className="topbar">
        <img className="brand-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        <span className="brand">Tankōbon</span>
        <SyncBadge />
        <Link className="icon-btn" to="/settings" aria-label="Impostazioni">
          <Icon name="settings" size={20} />
        </Link>
      </header>

      {recent.length > 0 && <Resume items={recent} style={getResumeStyle()} press={(r) => press(r.id)} />}

      {showWelcome && <Welcome libraryIds={libraryIds} />}

      {(data.length > 0 || (bookmarks?.length ?? 0) > 0) && (
        <div ref={rowRef} className={`library-row${searching && tab === "series" ? " is-searching" : ""}`} style={showWelcome ? { marginTop: 24 } : undefined}>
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

      <div ref={pagerRef}>
        <SwipePager
          topInset={paneTop}
          index={TABS.indexOf(tab)}
          count={TABS.length}
          onChange={(i) => setTab(TABS[i])}
          disabled={searching || !(data.length > 0 || (bookmarks?.length ?? 0) > 0)}
          renderPage={(i) => {
            const t = TABS[i];
            return (
              <div className="library-pane">
                {t === "series" && shelfInfo && (
                  <button className="shelf-chip" onClick={() => setShelf("all")} aria-label={`Togli il filtro ${shelfInfo.label}`}>
                    {shelfInfo.label} · {counts.get(shelfInfo.id) ?? 0}
                    <Icon name="close" size={14} />
                  </button>
                )}

                {t === "series" && query && visible.length > 0 && (
                  <span className="library-count">
                    {visible.length} {visible.length === 1 ? "risultato" : "risultati"} in Serie
                  </span>
                )}

                {t === "bookmarks" ? (
                  <BookmarkList bookmarks={bookmarks ?? []} showSeries />
                ) : t === "history" ? (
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
                          press={press(s.id)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }}
        />
      </div>

      {menu && <CoverMenu target={menu} onClose={() => setMenu(null)} onUnread={unread} onRemove={remove} />}

      {undo && (
        <div className="toast toast-action" role="status">
          <span>{undo.message}</span>
          <button
            onClick={() => {
              void undo.run();
              setUndo(null);
            }}
          >
            Annulla
          </button>
        </div>
      )}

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
