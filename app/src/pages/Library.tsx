import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { getLibraryView, saveLibraryView, type LibraryView } from "../lib/config";
import { allBookmarks, allProgress, librarySeries, type ProgressRecord } from "../lib/db";
import { useDb } from "../lib/hooks";
import { allChapters, type Series } from "../lib/mangaworld";
import { BookmarkList } from "./Series";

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

  if (!data) return null;

  const latest = data.find((s) => s.progress && s.progress.pageCount > 0);
  const latestInfo = latest && readingInfo(latest.series, latest.progress);

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand">Tankōbon</span>
        <Link className="icon-btn" to="/settings" aria-label="Impostazioni">
          <Icon name="settings" size={20} />
        </Link>
      </header>

      {latest && latestInfo?.current && (
        <Link className="resume" to={`/read/${latest.id}/${latest.series.slug}/${latest.progress!.chapterId}`}>
          {latest.series.cover ? <img className="resume-cover" src={latest.series.cover} alt="" /> : <span className="resume-cover" />}
          <span className="resume-body">
            <span className="resume-kicker">Riprendi</span>
            <span className="resume-title">{latest.series.title}</span>
            <span className="resume-meta">
              {latestInfo.current.title}, pagina {latest.progress!.page + 1}
            </span>
          </span>
          <Icon name="chevron" size={18} />
        </Link>
      )}

      <div className="list-head" style={{ marginTop: 0, marginBottom: 14 }}>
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

      {tab === "bookmarks" ? (
        <BookmarkList bookmarks={bookmarks ?? []} showSeries />
      ) : data.length === 0 ? (
        <div className="empty">
          <p>La libreria è vuota. Cerca una serie e aggiungila per ritrovarla qui.</p>
          <Link className="btn btn-primary" to="/search">
            Cerca una serie
          </Link>
        </div>
      ) : (
        <div className={view === "list" ? "series-list" : `grid${view === "small" ? " grid-small" : ""}`}>
          {data.map((s) => {
            const info = readingInfo(s.series, s.progress);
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
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
