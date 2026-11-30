// Download: spazio usato, download in corso e una riga per serie; il dettaglio di una serie è in DownloadSeries
import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { OptionsSheet } from "../components/OptionsSheet";
import { Sheet } from "../components/Sheet";
import { allDownloads, allProgress, allSeriesRecords, type DownloadRecord } from "../lib/db";
import { cancel, clearErrors, formatBytes, storageEstimate } from "../lib/downloads";
import { useAsync, useDb, useQueue } from "../lib/hooks";
import { imageSrc } from "../lib/mangadex";

type DownloadSort = "recent" | "size" | "title";
const SORTS: { id: DownloadSort; label: string }[] = [
  { id: "recent", label: "Scaricate di recente" },
  { id: "size", label: "Più spazio" },
  { id: "title", label: "Titolo A–Z" },
];

export interface DownloadGroup {
  seriesId: string;
  slug: string;
  title: string;
  cover?: string;
  chapters: DownloadRecord[];
  bytes: number;
  read: number;
  latest: number;
}

/** Raggruppa i capitoli scaricati per serie, con copertina, spazio e quanti sono già letti */
export async function downloadGroups(): Promise<DownloadGroup[]> {
  const [downloads, records, progress] = await Promise.all([allDownloads(), allSeriesRecords(), allProgress()]);
  const covers = new Map(records.map((r) => [r.id, r.series.cover]));
  const readBy = new Map(progress.map((p) => [p.seriesId, new Set(p.read)]));
  const groups = new Map<string, DownloadGroup>();
  for (const d of downloads) {
    const g = groups.get(d.seriesId) ?? {
      seriesId: d.seriesId,
      slug: d.slug,
      title: d.seriesTitle,
      cover: covers.get(d.seriesId),
      chapters: [],
      bytes: 0,
      read: 0,
      latest: 0,
    };
    g.chapters.push(d);
    g.bytes += d.bytes;
    if (readBy.get(d.seriesId)?.has(d.chapterId)) g.read++;
    g.latest = Math.max(g.latest, d.downloadedAt);
    groups.set(d.seriesId, g);
  }
  return [...groups.values()];
}

function sortGroups(groups: DownloadGroup[], sort: DownloadSort): DownloadGroup[] {
  const by: Record<DownloadSort, (a: DownloadGroup, b: DownloadGroup) => number> = {
    recent: (a, b) => b.latest - a.latest,
    size: (a, b) => b.bytes - a.bytes,
    title: (a, b) => a.title.localeCompare(b.title, "it"),
  };
  return [...groups].sort(by[sort]);
}

const chaptersLabel = (n: number) => (n === 1 ? "1 capitolo" : `${n} capitoli`);

export function Downloads() {
  const queue = useQueue();
  const groups = useDb(downloadGroups, []);
  const total = (groups ?? []).reduce((n, g) => n + g.bytes, 0);
  const estimate = useAsync(() => storageEstimate(), [total]);
  const [sort, setSort] = useState<DownloadSort>("recent");
  const [sortOpen, setSortOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  if (!groups) return null;
  const free = estimate.data ? Math.max(0, estimate.data.quota - estimate.data.usage) : undefined;
  const errors = queue.filter((j) => j.status === "error");
  const pending = queue.length - errors.length;
  const running = queue.find((j) => j.status === "running") ?? queue[0];
  const runningRatio = running && running.total ? running.done / running.total : 0;
  const queueSeries = new Set(queue.map((j) => j.seriesTitle));

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title">Download</h1>
        {groups.length > 1 && (
          <button className="icon-btn" onClick={() => setSortOpen(true)} aria-label="Ordina">
            <Icon name="sort" size={20} />
          </button>
        )}
      </header>

      {groups.length > 0 && (
        <div className="dl-space">
          <span>
            <strong>{formatBytes(total)}</strong> usati{free !== undefined ? ` · ${formatBytes(free)} liberi` : ""}
          </span>
          {free !== undefined && (
            <div className="bar" role="img" aria-label={`${formatBytes(total)} usati, ${formatBytes(free)} liberi`}>
              <i style={{ width: `${Math.max(1, (total / (total + free)) * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {queue.length > 0 && (
        <div className={`dl-progress${errors.length && !pending ? " is-error" : ""}`}>
          <Icon name="download" size={20} />
          <div className="dl-progress-body">
            <span>
              {pending > 0
                ? `Scarico ${chaptersLabel(pending)} · ${queueSeries.size === 1 ? running.seriesTitle : `${queueSeries.size} serie`}`
                : `${errors.length === 1 ? "1 download non riuscito" : `${errors.length} download non riusciti`}`}
            </span>
            {pending > 0 && (
              <div className="bar">
                <i style={{ width: `${Math.max(2, runningRatio * 100)}%` }} />
              </div>
            )}
          </div>
          <button className="dl-progress-more" onClick={() => setQueueOpen(true)}>
            Dettagli
          </button>
        </div>
      )}

      {groups.length === 0 && queue.length === 0 ? (
        <div className="empty">
          <p>Nessun capitolo scaricato. Nella pagina di una serie tocca l'icona di download di un capitolo o di un volume.</p>
        </div>
      ) : (
        <ul className="dl-series">
          {sortGroups(groups, sort).map((g) => (
            <li key={g.seriesId}>
              <Link className="dl-series-row" to={`/downloads/${g.seriesId}`}>
                {g.cover ? <img className="dl-cover" src={imageSrc(g.cover)} alt="" loading="lazy" /> : <span className="dl-cover" />}
                <span className="dl-series-body">
                  <strong>{g.title}</strong>
                  <span>
                    {chaptersLabel(g.chapters.length)}
                    {g.read ? ` · ${g.read === 1 ? "1 già letto" : `${g.read} già letti`}` : ""}
                  </span>
                </span>
                <span className="dl-size">{formatBytes(g.bytes)}</span>
                <Icon name="chevron" size={16} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {sortOpen && (
        <OptionsSheet
          title="Download"
          onClose={() => setSortOpen(false)}
          groups={[{ title: "Ordina per", value: sort, choices: SORTS, onPick: (id) => setSort(id as DownloadSort) }]}
        />
      )}

      {queueOpen && (
        <Sheet label="Download in corso" onClose={() => setQueueOpen(false)}>
          <h2 className="sheet-title">Download in corso</h2>
          {queue.length === 0 ? (
            <p className="notice">Tutti i download sono finiti.</p>
          ) : (
            <ul className="rows">
              {queue.map((j) => (
                <li key={j.chapterId} className="row">
                  <div className="row-body">
                    <strong>
                      {j.seriesTitle}, {j.chapterTitle.toLowerCase()}
                    </strong>
                    {j.status === "error" ? (
                      <span className="row-error">{j.error}</span>
                    ) : j.status === "queued" ? (
                      <span>In attesa</span>
                    ) : (
                      <div className="bar">
                        <i style={{ width: `${j.total ? (j.done / j.total) * 100 : 2}%` }} />
                      </div>
                    )}
                  </div>
                  {j.status !== "running" && (
                    <button className="icon-btn" onClick={() => cancel(j.chapterId)} aria-label={`Annulla ${j.chapterTitle}`}>
                      <Icon name="close" size={18} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {errors.length > 0 && (
            <button className="btn" onClick={clearErrors}>
              Togli gli errori
            </button>
          )}
          <button className="btn btn-primary" onClick={() => setQueueOpen(false)}>
            Fatto
          </button>
        </Sheet>
      )}
    </div>
  );
}
