import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import {
  downloadsForSeries,
  getProgress,
  getSeriesRecord,
  setChapterRead,
  setInLibrary,
  storeSeries,
} from "../lib/db";
import { cancel, enqueue, formatBytes } from "../lib/downloads";
import { useAsync, useDb, useQueue } from "../lib/hooks";
import { allChapters, fetchSeries, type Chapter, type Series, type Volume } from "../lib/mangaworld";

/** Scarica la serie dal sito e la salva; senza rete usa la copia locale */
async function loadSeries(id: string, slug: string, signal: AbortSignal): Promise<{ series: Series; stale: boolean }> {
  try {
    const series = await fetchSeries(id, slug, signal);
    await storeSeries(series);
    return { series, stale: false };
  } catch (e) {
    const local = await getSeriesRecord(id);
    if (local && (e as Error).name !== "AbortError") return { series: local.series, stale: true };
    throw e;
  }
}

export function SeriesPage() {
  const { id = "", slug = "" } = useParams();
  const navigate = useNavigate();
  const state = useAsync((signal) => loadSeries(id, slug, signal), [id, slug]);
  const record = useDb(() => getSeriesRecord(id), [id]);
  const progress = useDb(() => getProgress(id), [id]);
  const downloads = useDb(() => downloadsForSeries(id), [id]);
  const queue = useQueue();
  const [newestFirst, setNewestFirst] = useState(false);
  const [plotOpen, setPlotOpen] = useState(false);

  const series = state.data?.series ?? record?.series;
  const chapters = useMemo(() => (series ? allChapters(series) : []), [series]);
  const read = useMemo(() => new Set(progress?.read ?? []), [progress]);
  const downloaded = useMemo(() => new Map((downloads ?? []).map((d) => [d.chapterId, d])), [downloads]);
  const jobs = useMemo(() => new Map(queue.filter((j) => j.seriesId === id).map((j) => [j.chapterId, j])), [queue, id]);

  // Il volume aperto all'inizio è quello del capitolo a cui sei arrivato, o il primo
  const currentVolume = useMemo(() => {
    if (!series) return undefined;
    const target = progress?.chapterId;
    return series.volumes.find((v) => v.chapters.some((c) => c.id === target))?.name ?? series.volumes[0]?.name;
  }, [series, progress?.chapterId]);
  const [openVolumes, setOpenVolumes] = useState<Set<string>>();
  const open = openVolumes ?? new Set(currentVolume ? [currentVolume] : []);

  if (!series) {
    if (state.status === "error")
      return (
        <div className="page">
          <BackBar />
          <p className="notice notice-error">{state.error.message}</p>
        </div>
      );
    return (
      <div className="page">
        <BackBar />
        <p className="notice">Carico la serie…</p>
      </div>
    );
  }

  const resume = progress && chapters.find((c) => c.id === progress.chapterId);
  const firstUnread = chapters.find((c) => !read.has(c.id));
  const startChapter = resume ?? firstUnread ?? chapters[0];
  const inLibrary = record?.inLibrary ?? false;
  const volumes = newestFirst ? [...series.volumes].reverse() : series.volumes;
  const downloadedBytes = (downloads ?? []).reduce((n, d) => n + d.bytes, 0);

  function toggleVolume(name: string) {
    const next = new Set(open);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setOpenVolumes(next);
  }

  return (
    <div className="page page-series">
      <BackBar />
      <section className="hero">
        <div className="hero-backdrop" style={{ backgroundImage: `url("${series.cover}")` }} aria-hidden="true" />
        <div className="hero-tone tone" aria-hidden="true" />
        <img className="hero-cover" src={series.cover} alt="" />
        <h1 className="display hero-title">{series.title}</h1>
        {series.genres.length > 0 && <p className="hero-genres">{series.genres.join(", ")}</p>}
      </section>

      {state.data?.stale && <p className="notice">Sei offline: questa è la copia salvata sul telefono.</p>}

      <div className="actions">
        {startChapter && (
          <button
            className="btn btn-primary btn-wide"
            onClick={() => navigate(`/read/${id}/${slug}/${startChapter.id}`)}
          >
            {resume ? `Continua: ${resume.title}` : `Inizia: ${startChapter.title}`}
          </button>
        )}
        <button
          className={`btn${inLibrary ? " is-on" : ""}`}
          aria-pressed={inLibrary}
          onClick={() => setInLibrary(series, !inLibrary)}
        >
          <Icon name={inLibrary ? "check" : "plus"} size={18} />
          {inLibrary ? "In libreria" : "Aggiungi"}
        </button>
      </div>

      {series.plot && (
        <button className={`plot${plotOpen ? " is-open" : ""}`} onClick={() => setPlotOpen(!plotOpen)}>
          {series.plot}
        </button>
      )}

      <div className="chapters-head">
        <h2 className="section-title">
          {chapters.length} capitoli
          {downloads && downloads.length > 0 && (
            <span className="section-sub">
              {downloads.length} offline, {formatBytes(downloadedBytes)}
            </span>
          )}
        </h2>
        <button className="icon-btn" onClick={() => setNewestFirst(!newestFirst)} aria-label="Inverti ordine">
          <Icon name="sort" />
        </button>
      </div>

      <div className="volumes">
        {volumes.map((v) => (
          <VolumeBlock
            key={v.name}
            volume={v}
            newestFirst={newestFirst}
            open={open.has(v.name)}
            onToggle={() => toggleVolume(v.name)}
            read={read}
            downloaded={downloaded}
            jobs={jobs}
            onDownload={(ids) => enqueue(series, ids)}
            onRead={(c) => navigate(`/read/${id}/${slug}/${c.id}`)}
            onToggleRead={(c) => setChapterRead(id, c.id, !read.has(c.id))}
          />
        ))}
      </div>
    </div>
  );
}

function BackBar() {
  const navigate = useNavigate();
  return (
    <div className="backbar">
      <button className="icon-btn" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/"))} aria-label="Indietro">
        <Icon name="back" />
      </button>
      <Link className="icon-btn" to="/downloads" aria-label="Download">
        <Icon name="download" />
      </Link>
    </div>
  );
}

interface VolumeProps {
  volume: Volume;
  newestFirst: boolean;
  open: boolean;
  onToggle: () => void;
  read: Set<string>;
  downloaded: Map<string, unknown>;
  jobs: Map<string, { status: string; done: number; total: number }>;
  onDownload: (chapterIds: string[]) => void;
  onRead: (c: Chapter) => void;
  onToggleRead: (c: Chapter) => void;
}

function VolumeBlock({ volume, newestFirst, open, onToggle, read, downloaded, jobs, onDownload, onRead, onToggleRead }: VolumeProps) {
  const chapters = newestFirst ? [...volume.chapters].reverse() : volume.chapters;
  const readCount = volume.chapters.filter((c) => read.has(c.id)).length;
  const offlineCount = volume.chapters.filter((c) => downloaded.has(c.id)).length;
  const missing = volume.chapters.filter((c) => !downloaded.has(c.id) && !jobs.has(c.id)).map((c) => c.id);
  const complete = offlineCount === volume.chapters.length;

  return (
    <section className={`volume${open ? " is-open" : ""}`}>
      <div className="volume-head">
        <button className="volume-toggle" onClick={onToggle} aria-expanded={open}>
          <Icon name="chevron" size={18} />
          <span className="volume-name">{volume.name}</span>
          <span className="volume-meta">
            {readCount}/{volume.chapters.length} letti
          </span>
        </button>
        <button
          className={`icon-btn dl-btn${complete ? " is-done" : ""}`}
          disabled={complete || missing.length === 0}
          onClick={() => onDownload(missing)}
          aria-label={complete ? `${volume.name} scaricato` : `Scarica ${volume.name}`}
        >
          <Icon name={complete ? "check" : "download"} size={20} />
        </button>
      </div>
      {open && (
        <ul className="chapter-list">
          {chapters.map((c) => {
            const job = jobs.get(c.id);
            const isRead = read.has(c.id);
            const isDown = downloaded.has(c.id);
            return (
              <li key={c.id} className={`chapter${isRead ? " is-read" : ""}`}>
                <button className="chapter-main" onClick={() => onRead(c)}>
                  <span className="chapter-title">{c.title}</span>
                  {c.date && <span className="chapter-date">{c.date}</span>}
                </button>
                <button
                  className={`read-dot${isRead ? " is-on" : ""}`}
                  onClick={() => onToggleRead(c)}
                  aria-label={isRead ? `Segna ${c.title} come da leggere` : `Segna ${c.title} come letto`}
                  aria-pressed={isRead}
                />
                {job ? (
                  <button
                    className="icon-btn dl-btn is-busy"
                    onClick={() => cancel(c.id)}
                    aria-label={`Download di ${c.title}: ${job.done} di ${job.total || "?"} pagine`}
                  >
                    <span className="dl-progress">
                      {job.status === "error" ? "!" : job.total ? `${Math.round((job.done / job.total) * 100)}%` : "…"}
                    </span>
                  </button>
                ) : (
                  <button
                    className={`icon-btn dl-btn${isDown ? " is-done" : ""}`}
                    disabled={isDown}
                    onClick={() => onDownload([c.id])}
                    aria-label={isDown ? `${c.title} scaricato` : `Scarica ${c.title}`}
                  >
                    <Icon name={isDown ? "check" : "download"} size={20} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
