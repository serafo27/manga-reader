// Cronologia: gli ultimi capitoli aperti, dal più recente, con la pagina raggiunta
import { Link } from "react-router-dom";
import { allPositions, allSeriesRecords } from "../lib/db";
import { useDb } from "../lib/hooks";
import { allChapters } from "../lib/mangaworld";
import { whenRead } from "./Resume";

const LIMIT = 60;

export function History() {
  const items = useDb(async () => {
    const [positions, records] = await Promise.all([allPositions(), allSeriesRecords()]);
    const byId = new Map(records.map((r) => [r.id, r]));
    return positions.slice(0, LIMIT).flatMap((p) => {
      const rec = byId.get(p.seriesId);
      const chapter = rec && allChapters(rec.series).find((c) => c.id === p.chapterId);
      if (!rec || !chapter) return [];
      return [{ ...p, series: rec.series, chapterTitle: chapter.title }];
    });
  }, []);

  if (!items) return null;
  if (items.length === 0) {
    return (
      <div className="empty">
        <p>Qui trovi gli ultimi capitoli che hai aperto, con la pagina a cui eri arrivato.</p>
      </div>
    );
  }

  return (
    <ul className="history">
      {items.map((h) => {
        const finished = h.pageCount > 0 && h.page >= h.pageCount - 1;
        return (
          <li key={h.chapterId}>
            <Link className="history-row" to={`/read/${h.seriesId}/${h.series.slug}/${h.chapterId}`}>
              {h.series.cover ? <img className="history-cover" src={h.series.cover} alt="" loading="lazy" /> : <span className="history-cover" />}
              <span className="history-body">
                <span className="history-title">{h.series.title}</span>
                <span className="history-meta">
                  {h.chapterTitle} · {finished ? "finito" : `pag. ${h.page + 1} di ${h.pageCount}`}
                </span>
              </span>
              <span className="history-when">{whenRead(h.updatedAt)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
