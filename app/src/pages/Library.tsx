import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { Welcome } from "../components/Welcome";
import { Resume, type ResumeItem } from "../components/Resume";
import { getLibraryView, getResumeStyle, saveLibraryView, type LibraryView } from "../lib/config";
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

const VIEWS = [
  { id: "large", label: "Griglia grande", icon: "gridLarge" },
  { id: "small", label: "Griglia piccola", icon: "gridSmall" },
  { id: "list", label: "Lista", icon: "list" },
] as const;

export function Library() {
  const [tab, setTab] = useState<"series" | "bookmarks">("series");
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
        <div className="list-head" style={{ marginTop: showWelcome ? 24 : 0, marginBottom: 14 }}>
          <div className="segmented" role="tablist" aria-label="Libreria">
            <button role="tab" aria-selected={tab === "series"} onClick={() => setTab("series")}>
              Serie{data.length ? ` (${data.length})` : ""}
            </button>
            <button role="tab" aria-selected={tab === "bookmarks"} onClick={() => setTab("bookmarks")}>
              Segnalibri{bookmarks?.length ? ` (${bookmarks.length})` : ""}
            </button>
          </div>
          {tab === "series" && data.length > 0 && (
            <div className="segmented view-switch" role="radiogroup" aria-label="Visualizzazione">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  role="radio"
                  aria-checked={view === v.id}
                  aria-label={v.label}
                  title={v.label}
                  onClick={() => chooseView(v.id)}
                >
                  <Icon name={v.icon} size={16} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "bookmarks" ? (
        <BookmarkList bookmarks={bookmarks ?? []} showSeries />
      ) : data.length === 0 ? null : (
        <div className={view === "list" ? "series-list" : `grid${view === "small" ? " grid-small" : ""}`}>
          {data.map((s) => {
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
  );
}
