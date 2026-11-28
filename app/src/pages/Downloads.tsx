import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { allDownloads, type DownloadRecord } from "../lib/db";
import { cancel, clearErrors, deleteDownload, deleteSeriesDownloads, formatBytes, storageEstimate } from "../lib/downloads";
import { useAsync, useDb, useQueue } from "../lib/hooks";

export function Downloads() {
  const queue = useQueue();
  const downloads = useDb(allDownloads, []);
  const estimate = useAsync(() => storageEstimate(), [downloads?.length]);

  const bySeries = new Map<string, DownloadRecord[]>();
  for (const d of downloads ?? []) {
    const list = bySeries.get(d.seriesId) ?? [];
    list.push(d);
    bySeries.set(d.seriesId, list);
  }
  const total = (downloads ?? []).reduce((n, d) => n + d.bytes, 0);
  const errors = queue.filter((j) => j.status === "error");

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="display page-title">Download</h1>
      </header>

      <div className="storage tone">
        <strong className="display">{formatBytes(total)}</strong>
        <span>
          {downloads?.length === 1 ? "1 capitolo" : `${downloads?.length ?? 0} capitoli`} sul telefono
          {estimate.data ? `, spazio libero circa ${formatBytes(Math.max(0, estimate.data.quota - estimate.data.usage))}` : ""}
        </span>
      </div>

      {queue.length > 0 && (
        <section className="block">
          <div className="block-head">
            <h2 className="section-title">In corso</h2>
            {errors.length > 0 && (
              <button className="btn btn-small" onClick={clearErrors}>
                Togli gli errori
              </button>
            )}
          </div>
          <ul className="rows">
            {queue.map((j) => (
              <li key={j.chapterId} className="row">
                <div className="row-body">
                  <strong>
                    {j.seriesTitle}, {j.chapterTitle.toLowerCase()}
                  </strong>
                  {j.status === "error" ? (
                    <span className="row-error">{j.error}</span>
                  ) : (
                    <div className="tone-bar">
                      <i style={{ width: `${j.total ? (j.done / j.total) * 100 : 2}%` }} />
                    </div>
                  )}
                </div>
                {j.status !== "running" && (
                  <button className="icon-btn" onClick={() => cancel(j.chapterId)} aria-label="Annulla">
                    <Icon name="close" size={20} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {bySeries.size === 0 && queue.length === 0 && (
        <div className="empty">
          <p>Nessun capitolo scaricato. Dalla pagina di una serie tocca l'icona di download su un capitolo o su un volume intero.</p>
        </div>
      )}

      {[...bySeries.entries()].map(([seriesId, list]) => {
        const first = list[0];
        const sorted = [...list].sort((a, b) => a.chapterTitle.localeCompare(b.chapterTitle, "it", { numeric: true }));
        return (
          <section key={seriesId} className="block">
            <div className="block-head">
              <Link className="section-title" to={`/series/${seriesId}/${first.slug}`}>
                {first.seriesTitle}
              </Link>
              <button className="btn btn-small" onClick={() => deleteSeriesDownloads(seriesId)}>
                Elimina tutti
              </button>
            </div>
            <ul className="rows">
              {sorted.map((d) => (
                <li key={d.chapterId} className="row">
                  <Link className="row-body" to={`/read/${seriesId}/${d.slug}/${d.chapterId}`}>
                    <strong>{d.chapterTitle}</strong>
                    <span>
                      {d.volumeName}, {d.pages.length} pagine, {formatBytes(d.bytes)}
                    </span>
                  </Link>
                  <button className="icon-btn" onClick={() => deleteDownload(d.chapterId)} aria-label={`Elimina ${d.chapterTitle}`}>
                    <Icon name="trash" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
