import { createContext, useContext, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import {
  bookmarksForSeries,
  downloadsForSeries,
  getProgress,
  getSeriesRecord,
  markSeen,
  positionsForSeries,
  setPaused,
  removeBookmark,
  setChaptersRead,
  setInLibrary,
  storeSeries,
  type BookmarkRecord,
  type PositionRecord,
} from "../lib/db";
import { getChapterListMode, getSeriesSource, saveSeriesSource } from "../lib/config";
import { cancel, enqueue } from "../lib/downloads";
import { shareSeries } from "../lib/share";
import { useAsync, useDb, useQueue } from "../lib/hooks";
import { allChapters, type Chapter, type Series, type Volume } from "../lib/mangaworld";
import { fetchSeries, unlinkMd } from "../lib/sources";
import { SourceSheet } from "../components/SourceSheet";
import { imageSrc } from "../lib/mangadex";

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

type Tab = "volumes" | "bookmarks";

export function SeriesPage() {
  const { id = "", slug = "" } = useParams();
  const navigate = useNavigate();
  // Si ricarica quando cambia la fonte scelta
  const [reloadKey, setReloadKey] = useState(0);
  const state = useAsync((signal) => loadSeries(id, slug, signal), [id, slug, reloadKey]);
  const [sourceOpen, setSourceOpen] = useState(false);
  const record = useDb(() => getSeriesRecord(id), [id]);
  const progress = useDb(() => getProgress(id), [id]);
  const positions = useDb(() => positionsForSeries(id), [id]);
  const bookmarks = useDb(() => bookmarksForSeries(id), [id]);
  const downloads = useDb(() => downloadsForSeries(id), [id]);
  const queue = useQueue();
  const [tab, setTab] = useState<Tab>("volumes");
  const [newestFirst, setNewestFirst] = useState(false);
  const [plotOpen, setPlotOpen] = useState(false);
  const [openVolumes, setOpenVolumes] = useState<Set<string>>();
  // Si sceglie nelle Impostazioni
  const [listMode] = useState(getChapterListMode);
  const [readOpen, setReadOpen] = useState(false);
  // Conferma prima di scaricare i prossimi capitoli
  const [confirmDownload, setConfirmDownload] = useState(false);
  // Messaggio breve in basso (es. "Link copiato")
  const [flash, setFlash] = useState<string>();
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(undefined), 2000);
    return () => clearTimeout(t);
  }, [flash]);
  // Multiselezione: null = modalità normale
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const anchor = useRef<string | undefined>(undefined);
  const [undo, setUndo] = useState<{ message: string; run: () => void } | null>(null);

  // Il messaggio con "Annulla" sparisce da solo
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  // Esc chiude la selezione
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Capitoli usciti dall'ultima visita: si evidenziano finché si resta sulla pagina, poi tornano normali
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const newIds = record?.newChapters;
  useEffect(() => {
    if (!newIds?.length) return;
    setFresh((f) => new Set([...f, ...newIds]));
    void markSeen(id);
  }, [newIds, id]);

  const series = state.data?.series ?? record?.series;
  const chapters = useMemo(() => (series ? allChapters(series) : []), [series]);
  const read = useMemo(() => new Set(progress?.read ?? []), [progress]);
  const pos = useMemo(() => new Map((positions ?? []).map((p) => [p.chapterId, p])), [positions]);
  const downloaded = useMemo(() => new Map((downloads ?? []).map((d) => [d.chapterId, d])), [downloads]);
  const jobs = useMemo(() => new Map(queue.filter((j) => j.seriesId === id).map((j) => [j.chapterId, j])), [queue, id]);

  // All'inizio è aperto il volume del capitolo a cui sei arrivato, o il primo
  const currentVolume = useMemo(() => {
    if (!series) return undefined;
    const target = progress?.pageCount ? progress.chapterId : undefined;
    return series.volumes.find((v) => v.chapters.some((c) => c.id === target))?.name ?? series.volumes[0]?.name;
  }, [series, progress?.chapterId]);
  // Divisi in "da leggere" e "letti": un volume a metà compare in entrambe le sezioni, ognuno coi suoi capitoli
  const split = useMemo(() => {
    if (!series) return { unread: [], done: [] };
    const pick = (keep: (c: Chapter) => boolean) =>
      series.volumes.map((v) => ({ ...v, chapters: v.chapters.filter(keep) })).filter((v) => v.chapters.length > 0);
    return { unread: pick((c) => !read.has(c.id)), done: pick((c) => read.has(c.id)) };
  }, [series, read]);

  // Le chiavi dei volumi aperti hanno la sezione davanti, così lo stesso volume si apre in una sola
  const defaultOpen =
    listMode === "split"
      ? split.unread[0] && `u:${split.unread[0].name}`
      : currentVolume && `a:${currentVolume}`;
  const open = openVolumes ?? new Set(defaultOpen ? [defaultOpen] : []);

  if (!series) {
    return (
      <div className="page">
        <BackBar />
        <p className={`notice${state.status === "error" ? " notice-error" : ""}`}>
          {state.status === "error" ? state.error.message : "Carico la serie…"}
        </p>
      </div>
    );
  }

  // Un progresso senza pagine viene solo dall'aver segnato capitoli come letti: non è un punto di lettura
  const resume = progress && progress.pageCount > 0 ? chapters.find((c) => c.id === progress.chapterId) : undefined;
  const resumePage = resume ? pos.get(resume.id)?.page ?? progress?.page ?? 0 : 0;
  const firstUnread = chapters.find((c) => !read.has(c.id));
  const startChapter = resume ?? firstUnread ?? chapters[0];
  const inLibrary = record?.inLibrary ?? false;
  const ordered = (vs: Volume[]) => (newestFirst ? [...vs].reverse() : vs);
  const readCount = chapters.filter((c) => read.has(c.id)).length;
  const startVolume = startChapter && series.volumes.find((v) => v.chapters.some((c) => c.id === startChapter.id));
  // I prossimi 5 da leggere (dal capitolo di partenza) non ancora scaricati
  const startIndex = startChapter ? chapters.indexOf(startChapter) : 0;
  const nextToDownload = chapters
    .slice(Math.max(0, startIndex))
    .filter((c) => !read.has(c.id) || c === startChapter)
    .slice(0, 5)
    .filter((c) => !downloaded.has(c.id) && !jobs.has(c.id));
  /** Letti e totali del volume intero, anche quando la lista ne mostra solo una parte */
  const volumeStats = new Map(
    series.volumes.map((v) => [v.name, { read: v.chapters.filter((c) => read.has(c.id)).length, total: v.chapters.length }]),
  );

  const selecting = selected !== null;

  /** Segna i capitoli e offre di tornare indietro, cambiando solo quelli che cambiano davvero */
  async function markRead(ids: string[], isRead: boolean, message: string) {
    const changedIds = ids.filter((cid) => read.has(cid) !== isRead);
    if (changedIds.length === 0) return;
    await setChaptersRead(id, changedIds, isRead);
    setUndo({ message, run: () => void setChaptersRead(id, changedIds, !isRead) });
  }

  function startSelection(chapterId?: string) {
    anchor.current = chapterId;
    setSelected(new Set(chapterId ? [chapterId] : []));
    setUndo(null);
  }

  /** Tocco su un capitolo in selezione; con range seleziona tutto dall'ultimo toccato */
  function pickChapter(chapterId: string, range: boolean) {
    const next = new Set(selected ?? []);
    if (range && anchor.current && anchor.current !== chapterId) {
      const a = chapters.findIndex((c) => c.id === anchor.current);
      const b = chapters.findIndex((c) => c.id === chapterId);
      if (a >= 0 && b >= 0) {
        for (const c of chapters.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(c.id);
        setSelected(next);
        anchor.current = chapterId;
        return;
      }
    }
    if (next.has(chapterId)) next.delete(chapterId);
    else next.add(chapterId);
    anchor.current = chapterId;
    setSelected(next);
  }

  function pickVolume(v: Volume) {
    const next = new Set(selected ?? []);
    const all = v.chapters.every((c) => next.has(c.id));
    for (const c of v.chapters) {
      if (all) next.delete(c.id);
      else next.add(c.id);
    }
    setSelected(next);
  }

  async function applyToSelection(action: "read" | "unread" | "download") {
    if (!selected || selected.size === 0) return;
    // In ordine di lettura, così i download partono dal primo
    const ids = chapters.filter((c) => selected.has(c.id)).map((c) => c.id);
    setSelected(null);
    if (action === "download") {
      const missing = ids.filter((cid) => !downloaded.has(cid) && !jobs.has(cid));
      if (missing.length) enqueue(series!, missing);
      return;
    }
    const isRead = action === "read";
    const what = ids.length === 1 ? "1 capitolo segnato" : `${ids.length} capitoli segnati`;
    const how = isRead ? (ids.length === 1 ? "come letto" : "come letti") : "da leggere";
    await markRead(ids, isRead, `${what} ${how}`);
  }

  function toggleVolume(name: string) {
    const next = new Set(open);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setOpenVolumes(next);
  }

  /** Un volume della lista; `key` distingue la sezione, `meta` è la scritta a destra del nome */
  const renderVolume = (v: Volume, key: string) => {
    const stats = volumeStats.get(v.name) ?? { read: 0, total: v.chapters.length };
    return (
    <VolumeBlock
      key={key}
      volume={v}
      newestFirst={newestFirst}
      open={open.has(key)}
      meta={`${stats.read} di ${stats.total}`}
      ratio={stats.total ? stats.read / stats.total : 0}
      onToggle={() => toggleVolume(key)}
      read={read}
      positions={pos}
      currentId={progress?.pageCount ? progress.chapterId : undefined}
      fresh={fresh}
      downloaded={downloaded}
      jobs={jobs}
      onDownload={(ids) => enqueue(series, ids)}
      onRead={(c) => navigate(`/read/${id}/${slug}/${c.id}`)}
      onToggleRead={(c) => setChaptersRead(id, [c.id], !read.has(c.id))}
      onToggleVolumeRead={() => {
        const all = v.chapters.every((c) => read.has(c.id));
        void markRead(
          v.chapters.map((c) => c.id),
          !all,
          `${v.name} segnato ${all ? "da leggere" : "come letto"}`,
        );
      }}
      selected={selected}
      onLongPress={(c) => (selecting ? pickChapter(c.id, true) : startSelection(c.id))}
      onPick={(c, range) => pickChapter(c.id, range)}
      onPickVolume={() => pickVolume(v)}
    />
    );
  };

  return (
    <ShowSources.Provider value={!!series.sources?.md}>
    <div className="page">
      <BackBar>
        {inLibrary && (
          <button
            className={`icon-btn${record?.paused ? " is-on" : ""}`}
            aria-pressed={!!record?.paused}
            aria-label={record?.paused ? "Togli dalla pausa" : "Metti in pausa"}
            title={record?.paused ? "Togli dalla pausa" : "Metti in pausa"}
            onClick={async () => {
              const paused = !record?.paused;
              await setPaused(id, paused);
              setFlash(paused ? "Messa in pausa: la trovi nello scaffale In pausa" : "Tolta dalla pausa");
            }}
          >
            <Icon name="pause" size={22} />
          </button>
        )}
        <button
          className="icon-btn"
          aria-label={`Condividi ${series.title}`}
          onClick={async () => {
            try {
              if ((await shareSeries(series)) === "copied") setFlash("Link copiato: incollalo dove vuoi");
            } catch {
              setFlash("Non riesco a condividere da qui");
            }
          }}
        >
          <Icon name="share" size={22} />
        </button>
        <button
          className={`icon-btn${inLibrary ? " is-on" : ""}`}
          aria-pressed={inLibrary}
          aria-label={inLibrary ? "Togli dalla libreria" : "Aggiungi alla libreria"}
          onClick={() => setInLibrary(series, !inLibrary)}
        >
          <Icon name="library" size={22} />
        </button>
      </BackBar>

      <section className="series-head">
        {series.cover ? <img className="series-cover" src={imageSrc(series.cover)} alt="" /> : <div className="series-cover" />}
        <div className="series-info">
          <h1 className="series-title">{series.title}</h1>
          {series.author && (
            <Link
              className="series-author"
              to={`/search?author=${encodeURIComponent(series.author)}`}
              aria-label={`Altre serie di ${series.author}`}
            >
              di {series.author}
            </Link>
          )}
          <p className="series-meta">
            {[series.type, series.status, `${series.volumes.length} ${series.volumes.length === 1 ? "volume" : "volumi"}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {(series.rating || series.genres.length > 0) && (
            <p className="series-meta series-rating">
              {series.rating && (
                <>
                  <Icon name="star" size={13} filled />
                  {series.rating}
                  {series.genres.length > 0 && " · "}
                </>
              )}
              {series.genres.slice(0, 3).join(", ")}
            </p>
          )}
          {series.sources?.md && series.langCounts && (
            <p className="lang-counts" aria-label="Capitoli per lingua">
              {Object.entries(series.langCounts).map(([l, n]) => (
                <span key={l} className={`lang-chip lang-${l === "it" ? "it" : "other"}`}>
                  {l.toUpperCase()} {n}
                </span>
              ))}
            </p>
          )}
          <div className="series-progress" aria-label={`Letti ${readCount} capitoli su ${chapters.length}`}>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${chapters.length ? (readCount / chapters.length) * 100 : 0}%` }} />
            </span>
            <span aria-hidden="true">
              {readCount}/{chapters.length}
            </span>
          </div>
          {series.plot && (
            <>
              <p className={`series-plot${plotOpen ? " is-open" : ""}`}>{series.plot}</p>
              <button className="link-btn" onClick={() => setPlotOpen(!plotOpen)} aria-expanded={plotOpen}>
                {plotOpen ? "Meno" : "Altro"}
              </button>
            </>
          )}
        </div>
      </section>

      {state.data?.stale && <p className="notice">Sei offline: questa è la copia salvata sul telefono.</p>}

      {startChapter && (
        <div className="next-bar">
          <button className="next-main" onClick={() => navigate(`/read/${id}/${slug}/${startChapter.id}`)}>
            <Icon name="play" size={14} filled />
            <strong>{startChapter.title}</strong>
            <span className="next-meta">
              {[
                resume && resumePage > 0 ? `pag. ${resumePage + 1}` : null,
                startVolume && startVolume.name !== "Capitoli" ? startVolume.name.replace("Volume", "Vol.") : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </button>
          <button
            className="next-download"
            disabled={nextToDownload.length === 0}
            onClick={() => setConfirmDownload(true)}
            aria-label={
              nextToDownload.length ? `Scarica i prossimi ${nextToDownload.length} capitoli` : "Prossimi capitoli già scaricati"
            }
          >
            <Icon name={nextToDownload.length ? "download" : "check"} size={18} />
          </button>
        </div>
      )}

      {series.sources?.mw && series.sources.md && (
        <button className="source-row" onClick={() => setSourceOpen(true)} aria-haspopup="dialog">
          <span className="source-row-label">Fonte</span>
          <span className="source-row-value">
            {{ auto: "Automatica", mw: "MangaWorld", md: "MangaDex" }[getSeriesSource(id)]}
            {getSeriesSource(id) === "auto" && <span> · MangaWorld e MangaDex</span>}
          </span>
          <Icon name="chevron" size={16} />
        </button>
      )}

      <div className="list-head">
        <div className="segmented" role="tablist" aria-label="Contenuto">
          <button role="tab" aria-selected={tab === "volumes"} onClick={() => setTab("volumes")}>
            Volumi
          </button>
          <button
            role="tab"
            aria-selected={tab === "bookmarks"}
            onClick={() => {
              setTab("bookmarks");
              setSelected(null);
            }}
          >
            Segnalibri{bookmarks && bookmarks.length > 0 ? ` (${bookmarks.length})` : ""}
          </button>
        </div>
        {tab === "volumes" && (
          <div className="list-tools">
            <button
              className={`icon-btn${selecting ? " is-on" : ""}`}
              onClick={() => (selecting ? setSelected(null) : startSelection())}
              aria-pressed={selecting}
              aria-label={selecting ? "Chiudi la selezione" : "Seleziona capitoli"}
            >
              <Icon name="select" size={20} />
            </button>
            <button className="icon-btn" onClick={() => setNewestFirst(!newestFirst)} aria-label="Inverti ordine">
              <Icon name="sort" size={20} />
            </button>
          </div>
        )}
      </div>

      {tab === "volumes" ? (
        <div className={selecting ? "is-selecting" : undefined}>
          {listMode === "all" ? (
            ordered(series.volumes).map((v) => renderVolume(v, `a:${v.name}`))
          ) : (
            <>
              {/* I capitoli già letti stanno in un'unica riga in alto, chiusa all'inizio */}
              {split.done.length > 0 && (
                <section className="read-section">
                  <button className="read-section-head" onClick={() => setReadOpen(!readOpen)} aria-expanded={readOpen}>
                    <Icon name="check" size={14} />
                    <span>{readLabel(split.done, volumeStats)}</span>
                    <span className="read-section-toggle">{readOpen ? "Nascondi" : "Mostra"}</span>
                  </button>
                  {readOpen && ordered(split.done).map((v) => renderVolume(v, `r:${v.name}`))}
                </section>
              )}
              {split.unread.length > 0 ? (
                ordered(split.unread).map((v) => renderVolume(v, `u:${v.name}`))
              ) : (
                <p className="notice">Hai letto tutti i capitoli disponibili.</p>
              )}
            </>
          )}
        </div>
      ) : (
        <BookmarkList bookmarks={bookmarks ?? []} />
      )}

      {series.sources?.md && tab === "volumes" && (
        <p className="source-credits">
          {series.sources.mw ? "Capitoli da MangaWorld e MangaDex." : "Dati e capitoli da MangaDex."} I capitoli di MangaDex sono tradotti
          dai gruppi indicati.
        </p>
      )}

      {sourceOpen && (
        <SourceSheet
          series={series}
          value={getSeriesSource(id)}
          onPick={(pref) => {
            saveSeriesSource(id, pref);
            setReloadKey((k) => k + 1);
          }}
          onUnlink={() => {
            unlinkMd(id);
            saveSeriesSource(id, "auto");
            setSourceOpen(false);
            setReloadKey((k) => k + 1);
          }}
          onClose={() => setSourceOpen(false)}
        />
      )}

      {confirmDownload && nextToDownload.length > 0 && (
        <ConfirmDialog
          title={nextToDownload.length === 1 ? "Scaricare il prossimo capitolo?" : `Scaricare i prossimi ${nextToDownload.length} capitoli?`}
          confirmLabel={nextToDownload.length === 1 ? "Scarica" : `Scarica ${nextToDownload.length}`}
          onConfirm={() => {
            enqueue(series, nextToDownload.map((c) => c.id));
            setConfirmDownload(false);
          }}
          onCancel={() => setConfirmDownload(false)}
        >
          <p>Li salvo sul telefono per leggerli anche senza connessione:</p>
          <ul>
            {nextToDownload.map((c) => (
              <li key={c.id}>{c.title}</li>
            ))}
          </ul>
          <p>Restano finché non li elimini dalla pagina Download. Puoi seguire lo scaricamento lì.</p>
        </ConfirmDialog>
      )}

      {selected && (
        <SelectionBar
          count={selected.size}
          allSelected={selected.size === chapters.length && chapters.length > 0}
          onAll={() => setSelected(selected.size === chapters.length ? new Set() : new Set(chapters.map((c) => c.id)))}
          onClose={() => setSelected(null)}
          onAction={applyToSelection}
        />
      )}

      {flash && !undo && !selected && (
        <div className="toast toast-flash" role="status">
          {flash}
        </div>
      )}

      {undo && !selected && (
        <div className="toast toast-action" role="status">
          <span>{undo.message}</span>
          <button
            onClick={() => {
              undo.run();
              setUndo(null);
            }}
          >
            Annulla
          </button>
        </div>
      )}
    </div>
    </ShowSources.Provider>
  );
}

/** "Volumi 00–02 già letti" se i letti sono volumi interi e consecutivi, altrimenti il numero di capitoli */
function readLabel(done: Volume[], stats: Map<string, { read: number; total: number }>): string {
  const whole = done.every((v) => {
    const s = stats.get(v.name);
    return s && s.read === s.total;
  });
  const n = done.reduce((sum, v) => sum + v.chapters.length, 0);
  const num = (name: string) => /(\d+)\s*$/.exec(name)?.[1];
  if (whole && done.length > 1) {
    const first = num(done[0].name);
    const last = num(done[done.length - 1].name);
    if (first && last) return `Volumi ${first}–${last} già letti`;
  }
  if (whole && done.length === 1) return `${done[0].name} già letto`;
  return `${n} ${n === 1 ? "capitolo già letto" : "capitoli già letti"}`;
}

function BackBar({ children }: { children?: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="topbar">
      <button className="icon-btn" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/"))} aria-label="Indietro">
        <Icon name="back" />
      </button>
      {children && <span className="topbar-end">{children}</span>}
    </div>
  );
}

export function BookmarkList({ bookmarks, showSeries = false }: { bookmarks: BookmarkRecord[]; showSeries?: boolean }) {
  if (bookmarks.length === 0) {
    return (
      <div className="empty">
        <p>Nessun segnalibro. Mentre leggi, tocca l'icona del segnalibro in alto per salvare la pagina.</p>
      </div>
    );
  }
  return (
    <ul className="bookmarks">
      {bookmarks.map((b) => (
        <li key={b.id} className="bookmark">
          <Link className="bookmark-link" to={`/read/${b.seriesId}/${b.slug}/${b.chapterId}?page=${b.page + 1}`}>
            <img className="bookmark-thumb" src={imageSrc(b.image)} alt="" loading="lazy" />
            <span className="bookmark-body">
              <span className="bookmark-title">{showSeries ? b.seriesTitle : b.chapterTitle}</span>
              <span className="bookmark-meta">
                {showSeries ? `${b.chapterTitle}, pagina ${b.page + 1}` : `Pagina ${b.page + 1}`}
              </span>
            </span>
          </Link>
          <button className="icon-btn" onClick={() => removeBookmark(b.id)} aria-label={`Elimina il segnalibro a pagina ${b.page + 1}`}>
            <Icon name="trash" size={18} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function SelectionBar(p: {
  count: number;
  allSelected: boolean;
  onAll: () => void;
  onClose: () => void;
  onAction: (a: "read" | "unread" | "download") => void;
}) {
  const none = p.count === 0;
  return (
    <div className="select-bar" role="toolbar" aria-label="Azioni sui capitoli selezionati">
      <div className="select-bar-row">
        <button className="icon-btn" onClick={p.onClose} aria-label="Chiudi la selezione">
          <Icon name="close" size={20} />
        </button>
        <span className="select-bar-count" aria-live="polite">
          {none ? "Tocca i capitoli" : p.count === 1 ? "1 selezionato" : `${p.count} selezionati`}
        </span>
        <button className="btn btn-small" onClick={p.onAll}>
          {p.allSelected ? "Nessuno" : "Tutti"}
        </button>
      </div>
      <div className="select-bar-actions">
        <button className="btn btn-small" disabled={none} onClick={() => p.onAction("read")}>
          <Icon name="check" size={16} />
          Letti
        </button>
        <button className="btn btn-small" disabled={none} onClick={() => p.onAction("unread")}>
          Da leggere
        </button>
        <button className="btn btn-small" disabled={none} onClick={() => p.onAction("download")}>
          <Icon name="download" size={16} />
          Scarica
        </button>
      </div>
    </div>
  );
}

/** Pressione prolungata (tocco o mouse); il click che segue viene ignorato */
function useLongPress(onLong: () => void, ms = 450) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number }>(undefined);
  const fired = useRef(false);
  const clear = () => {
    clearTimeout(timer.current);
    start.current = undefined;
  };
  return {
    fired,
    handlers: {
      onPointerDown(e: ReactPointerEvent) {
        if (e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => {
          fired.current = true;
          navigator.vibrate?.(15);
          onLong();
        }, ms);
      },
      onPointerMove(e: ReactPointerEvent) {
        // Se il dito scorre, è uno scroll e non una pressione
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu(e: React.MouseEvent) {
        e.preventDefault();
      },
    },
  };
}

interface VolumeProps {
  volume: Volume;
  /** Scritta a destra del nome, es. "3 di 9" */
  meta: string;
  /** Quota del volume letta, per la barra sotto il nome */
  ratio: number;
  newestFirst: boolean;
  open: boolean;
  onToggle: () => void;
  read: Set<string>;
  positions: Map<string, PositionRecord>;
  currentId?: string;
  /** Capitoli usciti dall'ultima visita */
  fresh: Set<string>;
  downloaded: Map<string, unknown>;
  jobs: Map<string, { status: string; done: number; total: number }>;
  onDownload: (chapterIds: string[]) => void;
  onRead: (c: Chapter) => void;
  onToggleRead: (c: Chapter) => void;
  onToggleVolumeRead: () => void;
  /** null fuori dalla modalità selezione */
  selected: Set<string> | null;
  onLongPress: (c: Chapter) => void;
  onPick: (c: Chapter, range: boolean) => void;
  onPickVolume: () => void;
}

function VolumeBlock(p: VolumeProps) {
  const { volume, read, downloaded, jobs, selected } = p;
  const chapters = p.newestFirst ? [...volume.chapters].reverse() : volume.chapters;
  const readCount = volume.chapters.filter((c) => read.has(c.id)).length;
  const missing = volume.chapters.filter((c) => !downloaded.has(c.id) && !jobs.has(c.id)).map((c) => c.id);
  const complete = volume.chapters.every((c) => downloaded.has(c.id));
  const allRead = readCount === volume.chapters.length && readCount > 0;
  const pickedCount = selected ? volume.chapters.filter((c) => selected.has(c.id)).length : 0;
  const pickState = pickedCount === 0 ? "none" : pickedCount === volume.chapters.length ? "all" : "some";

  return (
    <section className={`volume${p.open ? " is-open" : ""}`}>
      <div className="volume-head">
        <button className="volume-toggle" onClick={p.onToggle} aria-expanded={p.open}>
          <Icon name="chevron" size={16} />
          <span className="volume-text">
            <span className="volume-line">
              <span className="volume-name">{volume.name}</span>
              <span className="volume-meta">
                {selected && pickedCount > 0 ? `${pickedCount} selezionati` : p.meta}
              </span>
            </span>
            <span className="bar volume-bar" aria-hidden="true">
              <i style={{ width: `${p.ratio * 100}%` }} />
            </span>
          </span>
        </button>
        {selected ? (
          <button
            className={`pick pick-volume is-${pickState}`}
            role="checkbox"
            aria-checked={pickState === "all" ? true : pickState === "some" ? "mixed" : false}
            onClick={p.onPickVolume}
            aria-label={`Seleziona tutto ${volume.name}`}
          />
        ) : (
          <>
            <button
              className={`read-dot volume-read${allRead ? " is-on" : readCount > 0 ? " is-partial" : ""}`}
              onClick={p.onToggleVolumeRead}
              aria-pressed={allRead}
              aria-label={allRead ? `Segna ${volume.name} come da leggere` : `Segna tutto ${volume.name} come letto`}
            />
            <button
              className={`icon-btn dl-btn${complete ? " is-done" : ""}`}
              disabled={complete || missing.length === 0}
              onClick={() => p.onDownload(missing)}
              aria-label={complete ? `${volume.name} scaricato` : `Scarica ${volume.name}`}
            >
              <Icon name={complete ? "check" : "download"} size={18} />
            </button>
          </>
        )}
      </div>
      {p.open && (
        <ul className="chapter-list">
          {chapters.map((c) => (
            <ChapterRow
              key={c.id}
              chapter={c}
              isRead={read.has(c.id)}
              isDown={downloaded.has(c.id)}
              job={jobs.get(c.id)}
              position={p.positions.get(c.id)}
              isCurrent={c.id === p.currentId}
              isNew={p.fresh.has(c.id) && !read.has(c.id)}
              picked={selected ? selected.has(c.id) : null}
              onRead={() => p.onRead(c)}
              onToggleRead={() => p.onToggleRead(c)}
              onDownload={() => p.onDownload([c.id])}
              onLongPress={() => p.onLongPress(c)}
              onPick={(range) => p.onPick(c, range)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** "11 Novembre 2020" → "11 nov 2020", per stare sulla stessa riga del titolo */
/** Mostrare lingua e fonte su ogni capitolo: solo per le serie con capitoli di MangaDex */
const ShowSources = createContext(false);
const LANGS: Record<string, string> = { it: "Italiano", en: "Inglese" };

export function shortDate(date: string): string {
  const m = /^(\d{1,2})\s+([a-zà-ù]+)\s+(\d{4})$/i.exec(date.trim());
  if (!m || !MONTHS.includes(m[2].toLowerCase())) return date;
  return `${m[1]} ${m[2].slice(0, 3).toLowerCase()} ${m[3]}`;
}

function ChapterRow(p: {
  chapter: Chapter;
  isRead: boolean;
  isDown: boolean;
  job?: { status: string; done: number; total: number };
  position?: PositionRecord;
  isCurrent: boolean;
  /** Uscito dall'ultima visita alla serie */
  isNew: boolean;
  /** null fuori dalla modalità selezione */
  picked: boolean | null;
  onRead: () => void;
  onToggleRead: () => void;
  onDownload: () => void;
  onLongPress: () => void;
  onPick: (range: boolean) => void;
}) {
  const { chapter: c, isRead, isDown, job, position, isCurrent, picked } = p;
  const showSources = useContext(ShowSources);
  const selecting = picked !== null;
  const press = useLongPress(p.onLongPress);
  // La pagina raggiunta si mostra per i capitoli iniziati e non finiti
  const showPage = position && !isRead && position.page > 0;

  return (
    <li className={`chapter${isRead ? " is-read" : ""}${picked ? " is-picked" : ""}`}>
      {selecting ? (
        <span className={`pick${picked ? " is-all" : ""}`} aria-hidden="true" onClick={() => p.onPick(false)} />
      ) : (
        <button
          className={`read-dot${isRead ? " is-on" : isCurrent ? " is-current" : ""}`}
          onClick={p.onToggleRead}
          aria-label={isRead ? `Segna ${c.title} come da leggere` : `Segna ${c.title} come letto`}
          aria-pressed={isRead}
        />
      )}
      {c.source && showSources && (
        <span className="chapter-src" aria-label={`${LANGS[c.lang ?? "it"] ?? c.lang}, da ${c.source === "md" ? "MangaDex" : "MangaWorld"}`}>
          <span className={`lang-chip lang-${c.lang === "it" ? "it" : "other"}`}>{(c.lang ?? "it").toUpperCase()}</span>
          <span className="src-chip">{c.source === "md" ? "MD" : "MW"}</span>
        </span>
      )}
      <button
        className="chapter-main"
        {...press.handlers}
        role={selecting ? "checkbox" : undefined}
        aria-checked={selecting ? !!picked : undefined}
        onClick={(e) => {
          if (press.fired.current) {
            press.fired.current = false;
            return;
          }
          if (selecting) p.onPick(e.shiftKey);
          else p.onRead();
        }}
      >
        <span className="chapter-title">{c.title}</span>
        {p.isNew && <span className="new-badge">Nuovo</span>}
        {(c.date || c.group) && (
          <span className="chapter-date">{[c.group && `Tradotto da ${c.group}`, c.date && shortDate(c.date)].filter(Boolean).join(" · ")}</span>
        )}
      </button>
      {showPage && <span className={`page-badge${isCurrent ? "" : " is-soft"}`}>Pag. {position.page + 1}</span>}
      {selecting ? null : job ? (
        <button
          className="icon-btn dl-btn"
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
          onClick={p.onDownload}
          aria-label={isDown ? `${c.title} scaricato` : `Scarica ${c.title}`}
        >
          <Icon name={isDown ? "check" : "download"} size={18} />
        </button>
      )}
    </li>
  );
}
