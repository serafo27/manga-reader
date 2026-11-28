import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { allProgress, librarySeries, type ProgressRecord } from "../lib/db";
import { useDb } from "../lib/hooks";
import { allChapters, type Series } from "../lib/mangaworld";

function readingInfo(series: Series, progress?: ProgressRecord) {
  const chapters = allChapters(series);
  if (!progress) return { meta: `${chapters.length} capitoli`, ratio: undefined, current: undefined };
  const current = chapters.find((c) => c.id === progress.chapterId);
  const ratio = chapters.length ? progress.read.length / chapters.length : 0;
  return { meta: current ? `Sei al ${current.title.toLowerCase()}` : `${chapters.length} capitoli`, ratio, current };
}

export function Library() {
  const data = useDb(async () => {
    const [series, progress] = await Promise.all([librarySeries(), allProgress()]);
    const byId = new Map(progress.map((p) => [p.seriesId, p]));
    return series
      .map((s) => ({ ...s, progress: byId.get(s.id) }))
      .sort((a, b) => (b.progress?.updatedAt ?? b.addedAt ?? 0) - (a.progress?.updatedAt ?? a.addedAt ?? 0));
  }, []);

  if (!data) return null;

  const [latest] = data.filter((s) => s.progress);
  const latestInfo = latest && readingInfo(latest.series, latest.progress);

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="display page-title">Libreria</h1>
        <Link className="icon-btn" to="/settings" aria-label="Impostazioni">
          <Icon name="settings" />
        </Link>
      </header>

      {latest && latestInfo?.current && (
        <Link className="resume tone" to={`/read/${latest.id}/${latest.series.slug}/${latest.progress!.chapterId}`}>
          <img className="resume-cover" src={latest.series.cover} alt="" />
          <div className="resume-body">
            <span className="resume-kicker">Riprendi</span>
            <strong className="display resume-title">{latest.series.title}</strong>
            <span className="resume-meta">
              {latestInfo.current.title}, pagina {latest.progress!.page + 1}
            </span>
          </div>
          <Icon name="next" />
        </Link>
      )}

      {data.length === 0 ? (
        <div className="empty">
          <p>La libreria è vuota. Cerca una serie e aggiungila per ritrovarla qui.</p>
          <Link className="btn btn-primary" to="/search">
            Cerca una serie
          </Link>
        </div>
      ) : (
        <div className="grid">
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
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
