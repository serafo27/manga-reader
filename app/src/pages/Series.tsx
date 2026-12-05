// Dettaglio della serie (mockup B · Schede, capitoli nella versione "B1 lite 1"): testata, Continua,
// e quattro schede: Capitoli, Info, Segnalibri, Simili
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { ArcEditSheet, ArcsSheet, FiltersSheet } from "../components/ArcSheets";
import { builtinArcs, getGroupBy, getUserArcs, groupByArcs, saveGroupBy, saveUserArcs, type Arc, type GroupBy } from "../lib/arcs";
import { SeriesCard } from "../components/SeriesCard";
import {
  bookmarksForSeries,
  downloadsForSeries,
  getProgress,
  getSeriesRecord,
  markSeen,
  positionsForSeries,
  removeBookmark,
  restoreChapter,
  setPaused,
  setChaptersRead,
  setInLibrary,
  storeSeries,
  type BookmarkRecord,
  type PositionRecord,
} from "../lib/db";
import { takeRemoteProgress, type RemoteProgress } from "../lib/sync";
import { getChapterListMode, getSeriesSource, languageName, saveSeriesSource } from "../lib/config";
import { cancel, enqueue } from "../lib/downloads";
import { previewBase, shareSeries } from "../lib/share";
import { useAsync, useDb, useQueue } from "../lib/hooks";
import { ALL_GENRES, allChapters, searchArchive, type Chapter, type Series, type SeriesSummary, type Volume } from "../lib/mangaworld";
import { fetchSeries, isMdId, unlinkMd } from "../lib/sources";
import { SourceSheet } from "../components/SourceSheet";
import { Sheet } from "../components/Sheet";
import { CoverViewer } from "../components/CoverViewer";
import { useAppearance } from "../lib/theme";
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

type Tab = "chapters" | "info" | "bookmarks" | "similar";
const TABS: { id: Tab; label: string }[] = [
  { id: "chapters", label: "Capitoli" },
  { id: "info", label: "Info" },
  { id: "bookmarks", label: "Segnalibri" },
  { id: "similar", label: "Simili" },
];
type Filter = "all" | "unread" | "downloaded";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tutti" },
  { id: "unread", label: "Da leggere" },
  { id: "downloaded", label: "Scaricati" },
];

// ---------- Icone del mockup (stesse misure e tratti) ----------

const Svg = ({ size, children, ...rest }: { size: number; children: React.ReactNode } & React.SVGProps<SVGSVGElement>) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" {...rest}>
    {children}
  </svg>
);
const stroke = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;
const BackIcon = () => (
  <Svg size={22} {...stroke} strokeWidth={1.8}>
    <path d="M15 5l-7 7 7 7" />
  </Svg>
);
const ShareIcon = () => (
  <Svg size={20} {...stroke} strokeWidth={1.8}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </Svg>
);
const LibraryIcon = () => (
  <Svg size={21} {...stroke} strokeWidth={1.8}>
    <path d="M5 4h3v16H5zM10 4h3v16h-3zM15.2 4.6l2.9-.8 3.9 15.5-2.9.8z" />
  </Svg>
);
const StarIcon = () => (
  <Svg size={12} fill="currentColor">
    <path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 17l-5.4 3 1.2-6L3.3 9.8l6.1-.7z" />
  </Svg>
);
const PlayIcon = () => (
  <Svg size={15} fill="currentColor">
    <path d="M7 4.5v15l12-7.5z" />
  </Svg>
);
const SelectIcon = () => (
  <Svg size={18} {...stroke} strokeWidth={1.8}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M8.5 12l2.5 2.5 4.5-5" />
  </Svg>
);
const ChevronIcon = ({ open }: { open: boolean }) => (
  <Svg size={14} {...stroke} strokeWidth={2}>
    <path d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} />
  </Svg>
);
/** Cerchio "letto": pieno con la spunta, o vuoto */
const ReadCircle = ({ on }: { on: boolean }) =>
  on ? (
    <Svg size={20}>
      <circle cx="12" cy="12" r="9" fill="#3d5a80" />
      <path d="M8 12.3l2.8 2.8L16.2 9.7" fill="none" stroke="#f1f2f4" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  ) : (
    <Svg size={20} fill="none" stroke="#6e7380" strokeWidth={1.8}>
      <circle cx="12" cy="12" r="8.5" />
    </Svg>
  );
const DownloadIcon = ({ done }: { done: boolean }) => (
  <Svg size={18} {...stroke} strokeWidth={1.9}>
    <path d={done ? "M5 12.5l4.5 4.5L19 7.5" : "M12 4v11M7 10.5l5 5 5-5M5 20h14"} />
  </Svg>
);

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function SeriesPage() {
  const { id = "", slug = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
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
  const [tab, setTab] = useState<Tab>("chapters");
  const [filter, setFilter] = useState<Filter>("all");
  const [newestFirst, setNewestFirst] = useState(false);
  const [openVolumes, setOpenVolumes] = useState<Set<string>>();
  // "Capitoli letti in fondo" nelle Impostazioni: i letti stanno in una riga chiusa in cima
  const [listMode] = useState(getChapterListMode);
  const [readOpen, setReadOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Saghe: quelle create a mano per questa serie, altrimenti l'elenco dell'app
  const [userArcs, setUserArcs] = useState<Arc[] | undefined>(() => getUserArcs(id));
  const [groupBy, setGroupByState] = useState<GroupBy>(getGroupBy);
  const [arcsOpen, setArcsOpen] = useState(false);
  /** Saga in modifica: indice, null per una nuova, undefined se il pannello è chiuso */
  const [arcEdit, setArcEdit] = useState<number | null | undefined>(undefined);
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
  // Punto di lettura arrivato da un altro dispositivo: si avvisa, con la possibilità di tornare a quello di qui
  const [remote, setRemote] = useState<RemoteProgress>();
  const [authorsOpen, setAuthorsOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const ink = useAppearance().theme === "eink";
  // Si chiede subito al proxy se fa le anteprime, così il tocco su Condividi non aspetta la rete
  useEffect(() => {
    void previewBase();
  }, []);
  useEffect(() => {
    const r = takeRemoteProgress(id);
    if (r) setRemote(r);
  }, [id, progress]);
  useEffect(() => {
    if (!remote) return;
    const t = setTimeout(() => setRemote(undefined), 10000);
    return () => clearTimeout(t);
  }, [remote]);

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

  // Quando la testata esce dallo schermo, il titolo compare nella barra in alto
  const headRef = useRef<HTMLElement>(null);
  // Segnaposto subito sopra le schede: dice dove iniziano quando non sono fisse in alto
  const tabsAnchor = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLElement>(null);
  const [showTitle, setShowTitle] = useState(false);
  const hasHead = !!(state.data?.series ?? record?.series);
  useEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShowTitle(!e.isIntersecting), { rootMargin: "-60px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasHead]);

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
  const appArcs = useMemo(() => (series ? builtinArcs(series) : undefined), [series]);
  const arcs = useMemo(() => [...(userArcs ?? appArcs ?? [])].sort((a, b) => a.start - b.start), [userArcs, appArcs]);
  const arcGroups = useMemo(() => (series && arcs.length ? groupByArcs(series, arcs) : []), [series, arcs]);
  const byArcs = groupBy === "arcs" && arcGroups.length > 0;
  /** I gruppi della lista: le saghe, o i volumi */
  const groups: Volume[] = useMemo(() => (byArcs ? arcGroups : (series?.volumes ?? [])), [byArcs, arcGroups, series]);
  const read = useMemo(() => new Set(progress?.read ?? []), [progress]);
  const pos = useMemo(() => new Map((positions ?? []).map((p) => [p.chapterId, p])), [positions]);
  const downloaded = useMemo(() => new Map((downloads ?? []).map((d) => [d.chapterId, d])), [downloads]);
  const jobs = useMemo(() => new Map(queue.filter((j) => j.seriesId === id).map((j) => [j.chapterId, j])), [queue, id]);

  // All'inizio è aperto il volume del capitolo a cui sei arrivato, o il primo da leggere
  const currentVolume = useMemo(() => {
    if (!series) return undefined;
    const target = progress?.pageCount ? progress.chapterId : allChapters(series).find((c) => !read.has(c.id))?.id;
    return groups.find((v) => v.chapters.some((c) => c.id === target))?.name ?? groups[0]?.name;
  }, [series, groups, progress?.chapterId, progress?.pageCount, read]);
  // Le chiavi hanno la sezione davanti: un volume a metà compare sia tra i letti sia tra i da leggere
  const open = openVolumes ?? new Set(currentVolume ? [`a:${currentVolume}`, `u:${currentVolume}`] : []);

  if (!series) {
    const preview = location.state as SeriesPreview | null;
    return (
      <div className="page sd">
        <header className="sd-top">
          <BackButton />
        </header>
        {state.status === "error" ? (
          <p className="notice notice-error">{state.error.message}</p>
        ) : (
          <SeriesSkeleton preview={preview} />
        )}
      </div>
    );
  }

  const authors = series.author ? series.author.split(/\s*,\s*/).filter(Boolean) : [];

  // Un progresso senza pagine viene solo dall'aver segnato capitoli come letti: non è un punto di lettura
  const resume = progress && progress.pageCount > 0 ? chapters.find((c) => c.id === progress.chapterId) : undefined;
  const resumePage = resume ? pos.get(resume.id)?.page ?? progress?.page ?? 0 : 0;
  const firstUnread = chapters.find((c) => !read.has(c.id));
  const startChapter = resume ?? firstUnread ?? chapters[0];
  const inLibrary = record?.inLibrary ?? false;
  const readCount = chapters.filter((c) => read.has(c.id)).length;
  const startVolume = startChapter && series.volumes.find((v) => v.chapters.some((c) => c.id === startChapter.id));
  // I prossimi 5 da leggere (dal capitolo di partenza) non ancora scaricati
  const startIndex = startChapter ? chapters.indexOf(startChapter) : 0;
  const nextToDownload = chapters
    .slice(Math.max(0, startIndex))
    .filter((c) => !read.has(c.id) || c === startChapter)
    .slice(0, 5)
    .filter((c) => !downloaded.has(c.id) && !jobs.has(c.id));
  const ctaVerb = resume ? "Continua" : readCount > 0 ? "Prossimo" : "Inizia";
  /** Letti e totali del volume intero, anche quando il filtro ne mostra solo una parte */
  const volumeStats = new Map(
    groups.map((v) => [v.name, { read: v.chapters.filter((c) => read.has(c.id)).length, total: v.chapters.length }]),
  );
  const keep = (c: Chapter) => filter === "all" || (filter === "unread" ? !read.has(c.id) : downloaded.has(c.id));
  const shown = groups.map((v) => ({ ...v, chapters: v.chapters.filter(keep) })).filter((v) => v.chapters.length > 0);
  const ordered = (vs: Volume[]) => (newestFirst ? [...vs].reverse() : vs);
  const split = listMode === "split" && filter === "all";
  const part = (keepIt: (c: Chapter) => boolean) =>
    groups.map((v) => ({ ...v, chapters: v.chapters.filter(keepIt) })).filter((v) => v.chapters.length > 0);
  const doneVolumes = split ? part((c) => read.has(c.id)) : [];
  const unreadVolumes = split ? part((c) => !read.has(c.id)) : [];

  const selecting = selected !== null;

  /** Segna i capitoli e offre di tornare indietro, cambiando solo quelli che cambiano davvero */
  async function markRead(ids: string[], isRead: boolean, message: string) {
    const changedIds = ids.filter((cid) => read.has(cid) !== isRead);
    if (changedIds.length === 0) return;
    await setChaptersRead(id, changedIds, isRead);
    setUndo({ message, run: () => void setChaptersRead(id, changedIds, !isRead) });
  }

  function startSelection(chapterIds: string[] = []) {
    anchor.current = chapterIds[chapterIds.length - 1];
    setSelected(new Set(chapterIds));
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

  /** Un volume della lista; `key` ha davanti la sezione (a: tutti, u: da leggere, r: letti) */
  const renderVolume = (v: Volume, key: string) => {
    const stats = volumeStats.get(v.name) ?? { read: 0, total: v.chapters.length };
    // Per le saghe: quali capitoli coprono, e "in corso" per l'ultima di una serie che continua
    const arc = byArcs ? arcGroups.find((g) => g.name === v.name) : undefined;
    const ongoing = !!arc?.last && /corso/i.test(series.status ?? "");
    const sub = arc && arc.from !== null ? (ongoing ? `Dal capitolo ${arc.from}` : `Capitoli ${arc.from}–${arc.to}`) : undefined;
    return (
      <VolumeBlock
        key={key}
        volume={v}
        stats={stats}
        sub={sub}
        metaText={ongoing && stats.read === 0 ? "in corso" : undefined}
        newestFirst={newestFirst}
        open={filter === "downloaded" || open.has(key)}
        onToggle={() => toggleVolume(key)}
        read={read}
        positions={pos}
        currentId={resume?.id}
        fresh={fresh}
        downloaded={downloaded}
        jobs={jobs}
        onDownload={(ids) => enqueue(series, ids)}
        onRead={(c) => navigate(`/read/${id}/${slug}/${c.id}`)}
        onToggleRead={(c) => setChaptersRead(id, [c.id], !read.has(c.id))}
        onToggleVolumeRead={() => {
          const full = groups.find((x) => x.name === v.name) ?? v;
          const all = full.chapters.every((c) => read.has(c.id));
          void markRead(
            full.chapters.map((c) => c.id),
            !all,
            byArcs ? `${v.name} segnata ${all ? "da leggere" : "come letta"}` : `${v.name} segnato ${all ? "da leggere" : "come letto"}`,
          );
        }}
        selected={selected}
        onLongPress={(c) => (selecting ? pickChapter(c.id, true) : startSelection([c.id]))}
        onLongPressVolume={() => startSelection(v.chapters.map((c) => c.id))}
        onPick={(c, range) => pickChapter(c.id, range)}
        onPickVolume={() => pickVolume(v)}
      />
    );
  };

  return (
    <div className="page sd">
      <header className="sd-top" ref={topRef}>
        <BackButton />
        <span className="sd-top-title">{showTitle ? series.title : ""}</span>
        {inLibrary && (
          <button
            className={`sd-top-btn${record?.paused ? " is-on" : ""}`}
            aria-pressed={!!record?.paused}
            aria-label={record?.paused ? "Togli dalla pausa" : "Metti in pausa"}
            onClick={async () => {
              const paused = !record?.paused;
              await setPaused(id, paused);
              setFlash(paused ? "Messa in pausa: la trovi nello scaffale In pausa" : "Tolta dalla pausa");
            }}
          >
            <Icon name="pause" size={21} />
          </button>
        )}
        <button
          className="sd-top-btn"
          aria-label={`Condividi ${series.title}`}
          onClick={async () => {
            try {
              if ((await shareSeries(series)) === "copied") setFlash("Link copiato: incollalo dove vuoi");
            } catch {
              setFlash("Non riesco a condividere da qui");
            }
          }}
        >
          <ShareIcon />
        </button>
        <button
          className={`sd-top-btn${inLibrary ? " is-on" : ""}`}
          aria-pressed={inLibrary}
          aria-label={inLibrary ? "Togli dalla libreria" : "Aggiungi alla libreria"}
          onClick={() => setInLibrary(series, !inLibrary)}
        >
          {ink ? <span className="sd-lib-text">{inLibrary ? "In libreria ✓" : "Aggiungi"}</span> : <LibraryIcon />}
        </button>
      </header>

      <section className="sd-head" ref={headRef}>
        {series.cover ? (
          <button className="sd-cover-btn" onClick={() => setCoverOpen(true)} aria-label="Apri la copertina a tutto schermo">
            <img className="sd-cover" src={imageSrc(series.cover)} alt="" />
          </button>
        ) : (
          <div className="sd-cover" />
        )}
        <div className="sd-info">
          <h1 className="sd-title">{series.title}</h1>
          {authors.length === 1 && (
            <Link className="sd-author" to={`/search?author=${encodeURIComponent(authors[0])}`}>
              di {authors[0]}
            </Link>
          )}
          {authors.length > 1 && (
            <button className="sd-author" onClick={() => setAuthorsOpen(true)} aria-label={`Autori: ${authors.join(", ")}`}>
              di {authors[0]} <span className="sd-author-more">+{authors.length - 1}</span>
            </button>
          )}
          {ink ? (
            <>
              <span className="sd-meta">{[series.type, series.status, series.year, series.rating && `★ ${series.rating}`].filter(Boolean).join(" · ")}</span>
              <span className="sd-meta">
                {series.volumes.length} {series.volumes.length === 1 ? "volume" : "volumi"} · {chapters.length} {chapters.length === 1 ? "capitolo" : "capitoli"}
              </span>
            </>
          ) : (
            <>
          <span className="sd-meta">{[series.type, series.status, series.year].filter(Boolean).join(" · ")}</span>
          <span className="sd-meta sd-rating">
            {series.rating && (
              <>
                <StarIcon />
                <b>{series.rating}</b>
                {" · "}
              </>
            )}
            {series.volumes.length} {series.volumes.length === 1 ? "volume" : "volumi"} · {chapters.length} cap.
          </span>
            </>
          )}
          {chapters.length > 0 && (
            <div className="sd-head-progress" aria-label={`Letti ${readCount} capitoli su ${chapters.length}`}>
              <ProgressText read={readCount} total={chapters.length} />
            </div>
          )}
        </div>
      </section>

      {state.data?.stale && <p className="notice">Sei offline: questa è la copia salvata sul telefono.</p>}

      {startChapter && (
        <>
          <div className="sd-cta-row">
            <button className="sd-cta" onClick={() => navigate(`/read/${id}/${slug}/${startChapter.id}`)}>
              <PlayIcon />
              <b>
                {ctaVerb}
                {ink ? " · " : ": "}
                {lowerFirst(startChapter.title)}
              </b>
              <span>
                {resume && resumePage > 0
                  ? `pag. ${resumePage + 1}`
                  : startVolume && startVolume.name !== "Capitoli"
                    ? startVolume.name.replace("Volume", "Vol.")
                    : ""}
              </span>
            </button>
            <button
              className="sd-cta-dl"
              disabled={nextToDownload.length === 0}
              onClick={() => setConfirmDownload(true)}
              aria-label={nextToDownload.length ? `Scarica i prossimi ${nextToDownload.length} capitoli` : "Prossimi capitoli già scaricati"}
            >
              <DownloadIcon done={nextToDownload.length === 0} />
            </button>
          </div>
        </>
      )}

      <div ref={tabsAnchor} aria-hidden="true" />
      <div className="sd-tabs">
        <div className="sd-tabs-scroll" role="tablist" aria-label="Sezioni della serie">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              if (t.id !== "chapters") setSelected(null);
              // Con la pagina già scorsa oltre la testata, la nuova scheda parte dall'inizio sotto le schede
              const anchorEl = tabsAnchor.current;
              const bar = topRef.current?.offsetHeight ?? 0;
              if (anchorEl && anchorEl.getBoundingClientRect().top < bar) {
                const target = anchorEl.getBoundingClientRect().top + window.scrollY - bar;
                requestAnimationFrame(() => window.scrollTo({ top: target }));
              }
            }}
          >
            {t.label}
          </button>
        ))}
        </div>
        {tab === "chapters" && (
          <div className="sd-tabs-tools">
              <button
                className={`sd-square${filter !== "all" || newestFirst ? " is-on" : ""}`}
                onClick={() => setFiltersOpen(true)}
                aria-haspopup="dialog"
                aria-label={
                  filter === "all" && !newestFirst
                    ? "Filtri"
                    : `Filtri: ${FILTERS.find((f) => f.id === filter)?.label}${newestFirst ? ", dall'ultimo" : ""}`
                }
              >
                <Icon name="filter" size={18} />
              </button>
              <button
                className={`sd-square${selecting ? " is-on" : ""}`}
                onClick={() => (selecting ? setSelected(null) : startSelection())}
                aria-pressed={selecting}
                aria-label={selecting ? "Chiudi la selezione" : "Seleziona più capitoli"}
              >
                <SelectIcon />
              </button>
          </div>
        )}
      </div>

      {tab === "chapters" && (
        <div className={selecting ? "is-selecting" : undefined}>
          {split ? (
            <>
              {unreadVolumes.length > 0 ? (
                ordered(unreadVolumes).map((v) => renderVolume(v, `u:${v.name}`))
              ) : chapters.length === 0 ? (
                <p className="notice">Nessun capitolo disponibile nelle lingue scelte.</p>
              ) : (
                <p className="notice">Hai letto tutti i capitoli disponibili.</p>
              )}
              {/* I già letti stanno in fondo, dietro una riga chiusa all'inizio */}
              {doneVolumes.length > 0 && (
                <section className="sd-read">
                  <button className="sd-read-toggle" onClick={() => setReadOpen(!readOpen)} aria-expanded={readOpen}>
                    <ChevronIcon open={readOpen} />
                    <span>{byArcs ? `${doneVolumes.length} ${doneVolumes.length === 1 ? "saga letta" : "saghe lette"}` : readLabel(doneVolumes, volumeStats)}</span>
                    <b>{readOpen ? "Nascondi" : "Mostra"}</b>
                  </button>
                  {readOpen && ordered(doneVolumes).map((v) => renderVolume(v, `r:${v.name}`))}
                </section>
              )}
            </>
          ) : shown.length === 0 ? (
            <p className="notice">
              {filter === "unread" ? "Hai letto tutti i capitoli disponibili." : "Nessun capitolo scaricato di questa serie."}
            </p>
          ) : (
            ordered(shown).map((v) => renderVolume(v, `a:${v.name}`))
          )}

          {series.sources?.md && (
            <p className="source-credits">
              {series.sources.mw ? "Capitoli da MangaWorld e MangaDex." : "Dati e capitoli da MangaDex."} I capitoli di MangaDex sono
              tradotti dai gruppi indicati.
            </p>
          )}
        </div>
      )}

      {tab === "info" && <InfoTab series={series} chapterCount={chapters.length} onSource={() => setSourceOpen(true)} />}

      {tab === "bookmarks" && (
        <div className="sd-pane">
          <BookmarkList bookmarks={bookmarks ?? []} />
        </div>
      )}

      {tab === "similar" && <SimilarTab series={series} />}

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

      {filtersOpen && (
        <FiltersSheet
          groupBy={byArcs ? "arcs" : "volumes"}
          arcCount={arcs.length}
          arcsFromApp={!userArcs && !!appArcs}
          filter={filter}
          newestFirst={newestFirst}
          onGroupBy={(g) => {
            setGroupByState(g);
            saveGroupBy(g);
            setOpenVolumes(undefined);
          }}
          onFilter={setFilter}
          onOrder={setNewestFirst}
          onEditArcs={() => {
            setFiltersOpen(false);
            if (arcs.length) setArcsOpen(true);
            else setArcEdit(null);
          }}
          onClose={() => setFiltersOpen(false)}
        />
      )}

      {arcsOpen && arcEdit === undefined && (
        <ArcsSheet
          arcs={arcs}
          custom={!!userArcs}
          hasBuiltin={!!appArcs}
          onEdit={(i) => setArcEdit(i)}
          onReset={() => {
            saveUserArcs(id, null);
            setUserArcs(undefined);
            setOpenVolumes(undefined);
          }}
          onClose={() => setArcsOpen(false)}
        />
      )}

      {arcEdit !== undefined && (
        <ArcEditSheet
          arcs={arcs}
          index={arcEdit}
          chapters={chapters}
          suggestedStart={(resume ?? firstUnread)?.number ?? undefined}
          onSave={(next) => {
            saveUserArcs(id, next);
            setUserArcs(getUserArcs(id));
            setOpenVolumes(undefined);
            setArcEdit(undefined);
            // Con le prime saghe create, la lista passa a mostrarle
            if (next.length && groupBy !== "arcs") {
              setGroupByState("arcs");
              saveGroupBy("arcs");
            }
            if (!next.length) setArcsOpen(false);
          }}
          onClose={() => setArcEdit(undefined)}
        />
      )}

      {coverOpen && series.cover && <CoverViewer src={imageSrc(series.cover)} alt={series.title} onClose={() => setCoverOpen(false)} />}
      {authorsOpen && (
        <Sheet label="Autori" onClose={() => setAuthorsOpen(false)} className="authors-sheet">
          <h2 className="arc-title">Autori</h2>
          <ul className="authors-list">
            {authors.map((name) => (
              <li key={name}>
                <Link to={`/search?author=${encodeURIComponent(name)}`} onClick={() => setAuthorsOpen(false)}>
                  <span>{name}</span>
                  <Icon name="chevron" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>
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

      {remote && !undo && !selected && (
        <div className="toast toast-action" role="status">
          <span>Aggiornato da: {remote.device}</span>
          <button
            onClick={() => {
              void restoreChapter(id, { progress: remote.previous });
              setRemote(undefined);
            }}
          >
            Torna al {lowerFirst(chapters.find((c) => c.id === remote.previous.chapterId)?.title ?? "capitolo di prima")}
          </button>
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
  );
}

/** "137 di 424 letti", un collegamento facoltativo e la barra sotto */
/** Percentuale intera: 100% solo a lettura finita, almeno 1% appena iniziata */
function percent(read: number, total: number): string {
  if (!total) return "0%";
  if (read >= total) return "100%";
  return `${Math.min(99, Math.max(read > 0 ? 1 : 0, Math.round((read / total) * 100)))}%`;
}

function ProgressText({ read, total, more }: { read: number; total: number; more?: string }) {
  return (
    <>
      <span className="sd-bar-line">
        <b>
          {read} di {total} letti
        </b>
        {more && <span>{more}</span>}
      </span>
      <span className="sd-bar-row">
        <span className="sd-progress-bar" aria-hidden="true">
          <i style={{ width: `${total ? (read / total) * 100 : 0}%` }} />
        </span>
        <span className="sd-pct">{percent(read, total)}</span>
      </span>
    </>
  );
}

/** "Volumi 00–02 già letti" se i letti sono volumi interi e consecutivi, altrimenti il numero di capitoli */
function readLabel(done: Volume[], stats: Map<string, { read: number; total: number }>): string {
  const whole = done.every((v) => {
    const st = stats.get(v.name);
    return st && st.read === st.total;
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

function BackButton() {
  const navigate = useNavigate();
  return (
    <button className="sd-top-back" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/"))} aria-label="Indietro">
      <BackIcon />
    </button>
  );
}

// ---------- Info ----------

/** Lunghezza oltre la quale la trama si accorcia con "Altro" */
const PLOT_SHORT = 170;

function InfoTab({ series, chapterCount, onSource }: { series: Series; chapterCount: number; onSource: () => void }) {
  const [plotOpen, setPlotOpen] = useState(false);
  const long = series.plot.length > PLOT_SHORT;
  const plot = long && !plotOpen ? `${series.plot.slice(0, PLOT_SHORT).trimEnd()}… ` : `${series.plot} `;
  const counts = (c: Record<string, number> | undefined) =>
    Object.entries(c ?? {})
      .map(([l, n]) => `${languageName(l).toLowerCase()} ${n}`)
      .join(", ");
  const mwText = counts(series.sourceCounts?.mw) || (series.sources?.md ? "" : `italiano ${chapterCount}`);
  const mdText = counts(series.sourceCounts?.md) || counts(series.sources?.mw ? undefined : series.langCounts);
  const pref = getSeriesSource(series.id);
  const rows: [string, React.ReactNode][] = [];
  if (series.author)
    rows.push([
      "Autore",
      <Link key="a" to={`/search?author=${encodeURIComponent(series.author)}`}>
        {series.author}
      </Link>,
    ]);
  if (series.type) rows.push(["Tipo", series.year ? `${series.type}, dal ${series.year}` : series.type]);
  if (series.status) rows.push(["Stato", `${series.status} · ${series.volumes.length} ${series.volumes.length === 1 ? "volume" : "volumi"}`]);
  if (series.rating) rows.push(["Voto", `${series.rating} su ${isMdId(series.id) ? "MangaDex" : "MangaWorld"}`]);
  if (series.altTitles) rows.push(["Altri titoli", series.altTitles]);

  return (
    <div className="sd-pane">
      {series.plot && (
        <>
          <h2 className="sd-h2">Trama</h2>
          <p className="sd-plot">
            {plot}
            {long && (
              <button className="sd-more" onClick={() => setPlotOpen(!plotOpen)} aria-expanded={plotOpen}>
                {plotOpen ? "Meno" : "Altro"}
              </button>
            )}
          </p>
        </>
      )}

      {rows.length > 0 && (
        <dl className="sd-facts">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <h2 className="sd-h2">Dove si legge</h2>
      <div className="sd-where">
        {series.sources?.mw !== false && !isMdId(series.id) && (
          <div className="sd-where-row">
            <span className="sd-tag is-mw">MW</span>
            <span className="sd-where-name">MangaWorld</span>
            <span className="sd-where-count">{mwText}</span>
          </div>
        )}
        {series.sources?.md && (
          <div className="sd-where-row">
            <span className="sd-tag is-md">MD</span>
            <span className="sd-where-name">MangaDex</span>
            <span className="sd-where-count">{mdText}</span>
          </div>
        )}
        {series.sources?.mw && series.sources.md && (
          <button className="sd-where-row sd-where-source" onClick={onSource} aria-haspopup="dialog">
            <span>
              Fonte <b>{{ auto: "automatica", mw: "solo MangaWorld", md: "solo MangaDex" }[pref]}</b>
              {pref === "auto" ? " · per ogni capitolo la lingua preferita" : ""}
            </span>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6e7380" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        )}
      </div>

      {series.genres.length > 0 && (
        <>
          <h2 className="sd-h2 sd-h2-genres">Generi</h2>
          <div className="sd-genres">
            {series.genres.map((g) => {
              const slug = ALL_GENRES.find((x) => x.label.toLowerCase() === g.toLowerCase())?.slug;
              return slug ? (
                <Link key={g} className="sd-genre" to={`/catalog/genre/${slug}`}>
                  {g}
                </Link>
              ) : (
                <span key={g} className="sd-genre">
                  {g}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Simili ----------

/** Dello stesso autore e dello stesso genere, dall'archivio di MangaWorld */
function SimilarTab({ series }: { series: Series }) {
  const genre = series.genres.map((g) => ALL_GENRES.find((x) => x.label.toLowerCase() === g.toLowerCase())).find(Boolean);
  const data = useAsync(
    async (signal) => {
      const notThis = (s: SeriesSummary) => s.id !== series.id;
      const [byAuthor, byGenre] = await Promise.all([
        series.author ? searchArchive({ author: series.author }, 1, signal).then((r) => r.items.filter(notThis)).catch(() => []) : [],
        genre ? searchArchive({ genre: genre.slug, sort: "most_read" }, 1, signal).then((r) => r.items.filter(notThis)).catch(() => []) : [],
      ]);
      return { byAuthor, byGenre: byGenre.filter((s) => !byAuthor.some((a) => a.id === s.id)).slice(0, 12) };
    },
    [series.id],
  );
  if (!data.data) return <p className="notice">{data.status === "error" ? data.error.message : "Carico…"}</p>;
  const { byAuthor, byGenre } = data.data;
  if (byAuthor.length === 0 && byGenre.length === 0) return <p className="notice">Nessuna serie simile trovata.</p>;
  const grid = (items: SeriesSummary[]) => (
    <div className="grid">
      {items.map((s) => (
        <SeriesCard key={s.id} id={s.id} slug={s.slug} title={s.title} cover={s.cover} meta={[s.type, s.status?.toLowerCase()].filter(Boolean).join(", ")} />
      ))}
    </div>
  );
  return (
    <div className="sd-pane">
      {byAuthor.length > 0 && (
        <>
          <h2 className="sd-h2">Di {series.author}</h2>
          {grid(byAuthor)}
        </>
      )}
      {byGenre.length > 0 && genre && (
        <>
          <h2 className="sd-h2 sd-h2-genres">Altre serie {genre.label.toLowerCase()} più lette</h2>
          {grid(byGenre)}
        </>
      )}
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
  /** Riga sotto il nome (per le saghe: i capitoli che coprono) */
  sub?: string;
  /** Al posto di "x di y" (es. "in corso") */
  metaText?: string;
  /** Letti e totali del volume intero */
  stats: { read: number; total: number };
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
  onLongPressVolume: () => void;
  onPick: (c: Chapter, range: boolean) => void;
  onPickVolume: () => void;
}

function VolumeBlock(p: VolumeProps) {
  const { volume, read, downloaded, jobs, selected, stats } = p;
  const chapters = p.newestFirst ? [...volume.chapters].reverse() : volume.chapters;
  const allRead = stats.read === stats.total && stats.total > 0;
  const pickedCount = selected ? volume.chapters.filter((c) => selected.has(c.id)).length : 0;
  const pickState = pickedCount === 0 ? "none" : pickedCount === volume.chapters.length ? "all" : "some";
  const press = useLongPress(p.onLongPressVolume);

  return (
    <section className={`sd-volume${p.open ? " is-open" : ""}${allRead ? " is-done" : ""}${p.sub ? " has-sub" : ""}`}>
      <div className="sd-volume-head">
        <button
          className="sd-volume-toggle"
          {...press.handlers}
          onClick={() => {
            if (press.fired.current) {
              press.fired.current = false;
              return;
            }
            p.onToggle();
          }}
          aria-expanded={p.open}
        >
          <ChevronIcon open={p.open} />
          <span className="sd-volume-text">
            <span className="sd-volume-line">
              <span className="sd-volume-name">{volume.name}</span>
              <span className="sd-volume-meta">
                {selected && pickedCount > 0
                  ? `${pickedCount} selezionati`
                  : allRead
                    ? p.sub
                      ? "letta"
                      : "letto"
                    : (p.metaText ?? `${stats.read} di ${stats.total}`)}
              </span>
            </span>
            {p.sub && <span className="sd-volume-sub">{p.sub}</span>}
            <span className="sd-bar-row">
              <span className="sd-volume-bar" aria-hidden="true">
                <i style={{ width: `${stats.total ? (stats.read / stats.total) * 100 : 0}%` }} />
              </span>
              <span className="sd-pct">{percent(stats.read, stats.total)}</span>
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
          <button
            className="sd-circle sd-circle-end"
            onClick={p.onToggleVolumeRead}
            aria-pressed={allRead}
            aria-label={allRead ? `Segna ${volume.name} come da leggere` : `Segna ${volume.name} come letto`}
          >
            <ReadCircle on={allRead} />
          </button>
        )}
      </div>
      {p.open && (
        <ul className="sd-chapters">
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
  const selecting = picked !== null;
  const press = useLongPress(p.onLongPress);
  // La pagina raggiunta si mostra per i capitoli iniziati e non finiti
  const showPage = position && !isRead && position.page > 0;
  // La lingua si indica solo quando non è l'italiano
  const lang = c.lang && c.lang !== "it" ? c.lang : undefined;

  return (
    <li className={`sd-chapter${isRead ? " is-read" : ""}${isCurrent ? " is-current" : ""}${picked ? " is-picked" : ""}`}>
      {selecting ? (
        <span className={`pick sd-pick${picked ? " is-all" : ""}`} aria-hidden="true" onClick={() => p.onPick(false)} />
      ) : (
        <button
          className="sd-circle sd-circle-start"
          onClick={p.onToggleRead}
          aria-label={isRead ? `Segna ${c.title} come da leggere` : `Segna ${c.title} come letto`}
          aria-pressed={isRead}
        >
          <ReadCircle on={isRead} />
        </button>
      )}
      <button
        className="sd-chapter-main"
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
        <span className="sd-chapter-title">{c.title}</span>
        {p.isNew && <span className="new-badge">Nuovo</span>}
        {lang && (
          <span className="sd-lang" aria-label={languageName(lang)}>
            {lang.toUpperCase()}
          </span>
        )}
        {showPage && <span className="sd-page">pag. {position.page + 1}</span>}
      </button>
      {selecting ? null : job ? (
        <button className="sd-dl" onClick={() => cancel(c.id)} aria-label={`Download di ${c.title}: ${job.done} di ${job.total || "?"} pagine`}>
          <DownloadRing error={job.status === "error"} value={job.total ? job.done / job.total : 0} />
        </button>
      ) : (
        <button
          className={`sd-dl${isDown ? " is-done" : ""}`}
          disabled={isDown}
          onClick={p.onDownload}
          aria-label={isDown ? `${c.title} scaricato` : `Scarica ${c.title}`}
        >
          <DownloadIcon done={isDown} />
        </button>
      )}
    </li>
  );
}

// Anello di avanzamento del download di un capitolo: si tocca per annullare
function DownloadRing({ value, error }: { value: number; error: boolean }) {
  const r = 9;
  const len = 2 * Math.PI * r;
  return (
    <svg className={`sd-dl-ring${error ? " is-error" : ""}`} width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.2" />
      {error ? (
        <path d="M12 7.5v5.5M12 16.2h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <>
          <circle
            cx="12"
            cy="12"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(value, 0.04) * len} ${len}`}
            transform="rotate(-90 12 12)"
          />
          <rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

/** Titolo e copertina che chi apre la serie conosce già: si mostrano subito mentre il resto carica */
export interface SeriesPreview {
  title?: string;
  cover?: string;
}

// Segnaposto della pagina serie: stessa forma della pagina vera, così niente salta quando arriva
function SeriesSkeleton({ preview }: { preview: SeriesPreview | null }) {
  return (
    <div className="sd-skel" role="status" aria-label="Carico la serie">
      <section className="sd-head">
        {preview?.cover ? <img className="sd-cover" src={imageSrc(preview.cover)} alt="" /> : <div className="sd-cover sk" />}
        <div className="sd-info">
          {preview?.title ? <h1 className="sd-title">{preview.title}</h1> : <span className="sk sk-line" style={{ width: "70%", height: 22 }} />}
          <span className="sk sk-line" style={{ width: "55%" }} />
          <span className="sk sk-line" style={{ width: "45%" }} />
          <span className="sk sk-line" style={{ width: "62%" }} />
          <span className="sk sk-line sd-skel-bar" style={{ width: "100%", height: 4 }} />
        </div>
      </section>
      <div className="sd-cta-row">
        <span className="sk sd-skel-cta" />
        <span className="sk sd-skel-dl" />
      </div>
      <div className="sd-skel-tabs">
        {[64, 36, 78, 44].map((w, i) => (
          <span key={i} className="sk sk-line" style={{ width: w }} />
        ))}
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="sd-skel-vol">
          <span className="sk sk-line" style={{ width: `${38 + ((i * 17) % 30)}%`, height: 16 }} />
          <span className="sk sd-skel-dot" />
        </div>
      ))}
    </div>
  );
}
