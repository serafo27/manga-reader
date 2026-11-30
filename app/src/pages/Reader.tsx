import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { useScrollLock } from "../lib/scrollLock";
import {
  getEnhanceLevel,
  getLastEnhanceLevel,
  getKeepAwake,
  getReaderLight,
  getReadingPrefs,
  getSpread,
  saveEnhanceLevel,
  saveKeepAwake,
  saveReaderLight,
  saveReadingPrefs,
  saveSpread,
  type EnhanceLevel,
  type ReaderLight,
  type ReadingPrefs,
} from "../lib/config";
import {
  addBookmark,
  bookmarkId,
  bookmarksForSeries,
  getDownload,
  getPosition,
  getProgress,
  getSeriesRecord,
  removeBookmark,
  saveProgress,
  storeSeries,
} from "../lib/db";
import { pageSource } from "../lib/downloads";
import { imageSrc } from "../lib/mangadex";
import { useAsync, useDb, useMediaQuery } from "../lib/hooks";
import { allChapters, type Chapter, type Series } from "../lib/mangaworld";
import { fetchChapterPages, fetchSeries } from "../lib/sources";
import { cleanupFinished, keepAhead } from "../lib/autoDownload";
import { useWakeLock, wakeLockSupported } from "../lib/wakeLock";
import { useZoom } from "../lib/zoom";
import { useEnhancedPages } from "../lib/enhance";

interface Loaded {
  series?: Series;
  /** URL originali delle pagine (CDN) */
  originals: string[];
  /** Cosa mostrare: le copie offline se il capitolo è scaricato, altrimenti il CDN */
  sources: string[];
  offline: boolean;
  startPage: number;
}

// Pagine dei capitoli già chieste al sito, così il capitolo successivo si può precaricare
const pagesCache = new Map<string, Promise<string[]>>();
function chapterPages(id: string, slug: string, chapterId: string): Promise<string[]> {
  let hit = pagesCache.get(chapterId);
  if (!hit) {
    hit = fetchChapterPages(id, slug, chapterId);
    hit.catch(() => pagesCache.delete(chapterId));
    pagesCache.set(chapterId, hit);
  }
  return hit;
}

/** Prepara il capitolo successivo: elenco delle pagine e prime immagini, se non è già scaricato */
async function prefetchChapter(id: string, slug: string, chapterId: string): Promise<void> {
  if (await getDownload(chapterId)) return;
  const pages = await chapterPages(id, slug, chapterId);
  pages.slice(0, 3).forEach((src) => {
    const img = new Image();
    img.src = src;
  });
}

async function load(id: string, slug: string, chapterId: string, askedPage: number | null, signal: AbortSignal): Promise<Loaded> {
  const [download, record, saved, progress] = await Promise.all([
    getDownload(chapterId),
    getSeriesRecord(id),
    getPosition(chapterId),
    getProgress(id),
  ]);
  // Capitoli letti prima che si ricordasse la pagina di ogni capitolo: vale il punto della serie
  const position = saved ?? (progress?.chapterId === chapterId ? progress : undefined);

  let series = record?.series;
  if (!series) {
    // Serve per titolo e capitoli vicini; se non arriva si legge lo stesso
    series = await fetchSeries(id, slug, signal).catch(() => undefined);
    if (series) await storeSeries(series);
  }

  const originals = download?.pages ?? (await chapterPages(id, slug, chapterId));
  signal.throwIfAborted();
  const sources = download ? await Promise.all(originals.map((p) => pageSource(p, true))) : originals.map(imageSrc);

  // Da dove ripartire: la pagina chiesta (un segnalibro), poi quella raggiunta l'ultima volta.
  // Un capitolo finito riparte dall'inizio.
  let startPage = askedPage ?? 0;
  if (askedPage === null && position && position.page < originals.length - 1) startPage = position.page;
  startPage = Math.max(0, Math.min(startPage, originals.length - 1));

  return { series, originals, sources, offline: !!download, startPage };
}

export function Reader() {
  const { id = "", slug = "", chapterId = "" } = useParams();
  const [params] = useSearchParams();
  const askedPage = params.get("page") ? Math.max(0, Number(params.get("page")) - 1) : null;
  const navigate = useNavigate();
  const state = useAsync((signal) => load(id, slug, chapterId, askedPage, signal), [id, slug, chapterId, askedPage]);

  const [prefs, setPrefs] = useState(() => getReadingPrefs(id));
  const [light, setLight] = useState(getReaderLight);
  const [spread, setSpread] = useState(getSpread);
  // Scansioni più nitide e contrastate (pulsante accanto al segnalibro)
  const [enhance, setEnhanceState] = useState<EnhanceLevel>(getEnhanceLevel);
  const setEnhance = (l: EnhanceLevel) => {
    setEnhanceState(l);
    saveEnhanceLevel(l);
  };
  // Tenendo premute le scintille si vede per un attimo la pagina originale
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<number>(undefined);
  const peekFired = useRef(false);
  // Lo schermo resta acceso finché il lettore è aperto (si sceglie nelle Impostazioni)
  const [keepAwake, setKeepAwake] = useState(getKeepAwake);
  useWakeLock(keepAwake);
  const [sheet, setSheet] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [page, setPage] = useState(0);
  const [toast, setToast] = useState<string>();
  // Arrivati oltre la prima o l'ultima pagina: si chiede prima di cambiare capitolo
  const [edge, setEdge] = useState<"prev" | "next" | null>(null);
  const bookmarks = useDb(() => bookmarksForSeries(id), [id]);

  const data = state.status === "ok" ? state.data : undefined;
  const sources = data?.sources ?? [];

  const enhancedPages = useEnhancedPages(sources, enhance, page);
  const enhanced = peek ? NO_PAGES : enhancedPages;

  // Libera gli URL blob delle pagine offline quando si esce dal capitolo
  useEffect(() => {
    const blobs = sources.filter((p) => p.startsWith("blob:"));
    return () => blobs.forEach((b) => URL.revokeObjectURL(b));
  }, [sources]);

  useEffect(() => {
    if (data) setPage(data.startPage);
  }, [data]);

  const { prev, next, chapterTitle } = useMemo(() => {
    const list = data?.series ? allChapters(data.series) : [];
    const i = list.findIndex((c) => c.id === chapterId);
    return {
      prev: i > 0 ? list[i - 1] : undefined,
      next: i >= 0 ? list[i + 1] : undefined,
      chapterTitle: list[i]?.title ?? "",
    };
  }, [data?.series, chapterId]);

  // Tiene pronti i prossimi capitoli scaricati, se richiesto nelle Impostazioni
  const loadedSeries = data?.series;
  useEffect(() => {
    if (loadedSeries) keepAhead(loadedSeries, chapterId).catch(() => {});
  }, [loadedSeries, chapterId]);

  // Verso la fine del capitolo si prepara il successivo, così il passaggio è immediato
  const nearEnd = sources.length > 0 && page >= sources.length - 3;
  useEffect(() => {
    if (nearEnd && next && navigator.onLine) prefetchChapter(id, slug, next.id).catch(() => {});
  }, [nearEnd, next, id, slug]);

  // Ricorda sempre la pagina raggiunta: poco dopo ogni cambio, e subito quando esci o chiudi l'app
  const latest = useRef({ page, total: sources.length });
  latest.current = { page, total: sources.length };
  const flush = useCallback(() => {
    const { page: p, total } = latest.current;
    if (total > 0) void saveProgress(id, chapterId, p, total);
  }, [id, chapterId]);
  useEffect(() => {
    if (!sources.length) return;
    const t = setTimeout(flush, 300);
    return () => clearTimeout(t);
  }, [page, sources.length, flush]);
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  // Lasciando un capitolo finito, la sua copia offline si può eliminare (vedi Impostazioni)
  useEffect(
    () => () => {
      const { page: p, total } = latest.current;
      void cleanupFinished(chapterId, total > 0 && p >= total - 1);
    },
    [chapterId],
  );

  const goChapter = useCallback(
    (target?: { id: string }) => {
      setEdge(null);
      if (target) navigate(`/read/${id}/${slug}/${target.id}`, { replace: true });
    },
    [navigate, id, slug],
  );

  const currentBookmark = bookmarks?.find((b) => b.id === bookmarkId(chapterId, page));

  async function toggleBookmark() {
    if (!data) return;
    if (currentBookmark) {
      await removeBookmark(currentBookmark.id);
      setToast("Segnalibro tolto");
    } else {
      await addBookmark({
        seriesId: id,
        slug,
        seriesTitle: data.series?.title ?? "",
        chapterId,
        chapterTitle,
        page,
        image: data.originals[page],
      });
      setToast(`Segnalibro a pagina ${page + 1}`);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const exit = () => navigate(`/series/${id}/${slug}`, { replace: true });
  const title = data?.series?.title ?? "";

  return (
    <div className={`reader light-${light}${chrome ? " show-chrome" : ""}`}>
      <header className="reader-top">
        <button className="icon-btn" onClick={exit} aria-label="Chiudi il reader">
          <Icon name="close" size={20} />
        </button>
        <div className="reader-heading">
          <strong>{title}</strong>
          <span>
            {chapterTitle}
            {data?.offline ? ", offline" : ""}
          </span>
        </div>
        <button
          className={`icon-btn enhance-btn${enhance !== "off" ? " is-on" : ""}${peek ? " is-peeking" : ""}`}
          onPointerDown={() => {
            if (enhance === "off") return;
            peekFired.current = false;
            window.clearTimeout(peekTimer.current);
            peekTimer.current = window.setTimeout(() => {
              peekFired.current = true;
              navigator.vibrate?.(10);
              setPeek(true);
            }, 400);
          }}
          onPointerUp={() => {
            window.clearTimeout(peekTimer.current);
            setPeek(false);
          }}
          onPointerCancel={() => {
            window.clearTimeout(peekTimer.current);
            setPeek(false);
          }}
          onPointerLeave={() => {
            window.clearTimeout(peekTimer.current);
            setPeek(false);
          }}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            // Dopo aver tenuto premuto per vedere l'originale non si spegne
            if (peekFired.current) {
              peekFired.current = false;
              return;
            }
            const next = enhance === "off" ? getLastEnhanceLevel() : "off";
            setEnhance(next);
            setToast(next === "off" ? "Pagine originali" : "Pagine migliorate · tieni premuto per l'originale");
          }}
          disabled={!data}
          aria-pressed={enhance !== "off"}
          aria-label={enhance !== "off" ? "Mostra le pagine originali (tieni premuto per confrontare)" : "Migliora le pagine"}
        >
          <Icon name="enhance" size={20} />
        </button>
        <button
          className={`icon-btn${currentBookmark ? " is-on" : ""}`}
          onClick={toggleBookmark}
          disabled={!data}
          aria-pressed={!!currentBookmark}
          aria-label={currentBookmark ? "Togli il segnalibro da questa pagina" : "Metti un segnalibro su questa pagina"}
        >
          <Icon name="bookmark" size={20} filled={!!currentBookmark} />
        </button>
        <button
          className="icon-btn mode-btn"
          onClick={() => setSheet(true)}
          aria-label="Opzioni di lettura"
          aria-haspopup="dialog"
          aria-expanded={sheet}
        >
          <Icon name="settings" size={20} />
        </button>
      </header>

      {peek && (
        <div className="enhance-peek" role="status">
          <span aria-hidden="true" />
          Originale · rilascia per tornare
        </div>
      )}

      {state.status === "loading" && <p className="reader-status">Carico le pagine…</p>}
      {state.status === "error" && (
        <div className="reader-status">
          <p>{state.error.message}</p>
          <p>Questo capitolo non è scaricato: per leggerlo serve la connessione.</p>
          <button className="btn" onClick={exit}>
            Torna alla serie
          </button>
        </div>
      )}

      {data &&
        (prefs.readerMode === "vertical" ? (
          <VerticalView
            key={chapterId}
            pages={sources}
            enhanced={enhanced}
            startPage={data.startPage}
            onPage={setPage}
            onTap={() => setChrome((c) => !c)}
            next={next}
            onNext={() => goChapter(next)}
          />
        ) : (
          <PagedView
            pages={sources}
            enhanced={enhanced}
            page={page}
            rtl={prefs.rtl}
            onPage={setPage}
            onTapCenter={() => setChrome((c) => !c)}
            onEnd={() => setEdge("next")}
            onStart={() => prev && setEdge("prev")}
            spread={spread}
            blocked={edge !== null}
          />
        ))}

      {data && (
        <footer className="reader-bottom">
          <button className="icon-btn" disabled={!prev} onClick={() => goChapter(prev)} aria-label="Capitolo precedente">
            <Icon name="prev" size={20} />
          </button>
          <div className="reader-progress">
            <input
              type="range"
              min={0}
              max={Math.max(0, sources.length - 1)}
              value={page}
              onChange={(e) => {
                const p = Number(e.target.value);
                setPage(p);
                if (prefs.readerMode === "vertical") document.getElementById(`p${p}`)?.scrollIntoView();
              }}
              aria-label="Pagina"
              style={prefs.readerMode === "paged" && prefs.rtl ? { direction: "rtl" } : undefined}
            />
            <span>
              {page + 1} / {sources.length}
            </span>
          </div>
          <button className="icon-btn" disabled={!next} onClick={() => goChapter(next)} aria-label="Capitolo successivo">
            <Icon name="next" size={20} />
          </button>
        </footer>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {edge && (
        <EdgeDialog
          kind={edge}
          current={chapterTitle}
          target={edge === "next" ? next : prev}
          onGo={() => goChapter(edge === "next" ? next : prev)}
          onStay={() => setEdge(null)}
          onExit={exit}
        />
      )}

      {sheet && (
        <ModeSheet
          seriesTitle={title}
          prefs={prefs}
          onChange={(p, onlyThis) => {
            saveReadingPrefs(id, p, onlyThis);
            setPrefs(getReadingPrefs(id));
          }}
          light={light}
          onLight={(l) => {
            setLight(l);
            saveReaderLight(l);
          }}
          spread={spread}
          onSpread={(on) => {
            setSpread(on);
            saveSpread(on);
          }}
          enhance={enhance}
          onEnhance={setEnhance}
          keepAwake={keepAwake}
          onKeepAwake={(on) => {
            setKeepAwake(on);
            saveKeepAwake(on);
          }}
          onClose={() => setSheet(false)}
        />
      )}
    </div>
  );
}

function EdgeDialog({
  kind,
  current,
  target,
  onGo,
  onStay,
  onExit,
}: {
  kind: "prev" | "next";
  current: string;
  target?: Chapter;
  onGo: () => void;
  onStay: () => void;
  onExit: () => void;
}) {
  const goRef = useRef<HTMLButtonElement>(null);

  useScrollLock();
  useEffect(() => {
    goRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // Le frecce non devono girare pagina mentre la domanda è aperta
      e.stopImmediatePropagation();
      if (e.key === "Escape") onStay();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onStay]);

  const isNext = kind === "next";
  return (
    <>
      <button className="sheet-backdrop" aria-label="Resta su questo capitolo" onClick={onStay} />
      <section className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="edge-title" aria-describedby="edge-text">
        <h2 id="edge-title">{isNext ? `Fine del ${current.toLowerCase()}` : `Inizio del ${current.toLowerCase()}`}</h2>
        <p id="edge-text">
          {target
            ? isNext
              ? `Vuoi passare al ${target.title.toLowerCase()}?`
              : `Vuoi tornare al ${target.title.toLowerCase()}?`
            : "Hai finito l'ultimo capitolo disponibile."}
        </p>
        <div className="dialog-actions">
          <button className="btn" onClick={onStay}>
            Resta qui
          </button>
          {target ? (
            <button className="btn btn-primary" ref={goRef} onClick={onGo}>
              <Icon name={isNext ? "next" : "prev"} size={18} />
              {isNext ? "Prossimo" : "Precedente"}
            </button>
          ) : (
            <button className="btn btn-primary" ref={goRef} onClick={onExit}>
              Torna alla serie
            </button>
          )}
        </div>
      </section>
    </>
  );
}

const ENHANCE_LEVELS: { id: EnhanceLevel; label: string }[] = [
  { id: "off", label: "Spento" },
  { id: "light", label: "Leggero" },
  { id: "strong", label: "Forte" },
];

/** Nessuna pagina migliorata: mentre si tiene premuto per vedere l'originale */
const NO_PAGES = new Map<string, string>();

const LIGHTS: { id: ReaderLight; label: string }[] = [
  { id: "normal", label: "Normale" },
  { id: "dim", label: "Scura" },
  { id: "sepia", label: "Seppia" },
];

function ModeSheet({
  seriesTitle,
  prefs,
  onChange,
  onClose,
  light,
  onLight,
  spread,
  onSpread,
  enhance,
  onEnhance,
  keepAwake,
  onKeepAwake,
}: {
  seriesTitle: string;
  prefs: ReadingPrefs & { perSeries: boolean };
  onChange: (p: ReadingPrefs, onlyThisSeries: boolean) => void;
  onClose: () => void;
  light: ReaderLight;
  onLight: (l: ReaderLight) => void;
  spread: boolean;
  onSpread: (on: boolean) => void;
  enhance: EnhanceLevel;
  onEnhance: (l: EnhanceLevel) => void;
  keepAwake: boolean;
  onKeepAwake: (on: boolean) => void;
}) {
  const set = (p: Partial<ReadingPrefs>) => onChange({ ...prefs, ...p }, prefs.perSeries);
  const paged = prefs.readerMode === "paged";

  return (
    <Sheet labelledBy="sheet-title" onClose={onClose}>
      <h2 className="sheet-title" id="sheet-title">
        Opzioni di lettura
      </h2>

      <div className="mode-options" role="radiogroup" aria-label="Modalità di lettura">
        <button className="mode-option" role="radio" aria-checked={!paged} onClick={() => set({ readerMode: "vertical" })}>
          <svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="12" y="2" width="16" height="11" rx="1.5" />
            <rect x="12" y="15" width="16" height="11" rx="1.5" />
            <rect x="12" y="28" width="16" height="10" rx="1.5" />
          </svg>
          <strong>Scorrimento continuo</strong>
          <span>Le pagine scorrono una sotto l'altra</span>
        </button>
        <button className="mode-option" role="radio" aria-checked={paged} onClick={() => set({ readerMode: "paged" })}>
          <svg aria-hidden="true" width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
            <rect x="10" y="6" width="20" height="28" rx="1.5" />
            <path d="M5 20H2M38 20h-3M4 17l-2 3 2 3M36 17l2 3-2 3" />
          </svg>
          <strong>A pagine</strong>
          <span>Una pagina alla volta, con tocco o swipe</span>
        </button>
      </div>

      {paged && (
        <>
          <div>
            <span className="sheet-label">Verso di lettura</span>
            <div className="direction" role="radiogroup" aria-label="Verso di lettura">
              <button role="radio" aria-checked={prefs.rtl} onClick={() => set({ rtl: true })}>
                Da destra a sinistra
              </button>
              <button role="radio" aria-checked={!prefs.rtl} onClick={() => set({ rtl: false })}>
                Da sinistra a destra
              </button>
            </div>
          </div>
          <div className="hint">
            <Icon name="hand" size={22} />
            <span>
              {prefs.rtl
                ? "Tocca il lato sinistro o fai swipe verso destra per andare avanti."
                : "Tocca il lato destro o fai swipe verso sinistra per andare avanti."}{" "}
              Tocca al centro per i comandi.
            </span>
          </div>
          <label className="check">
            Due pagine affiancate con lo schermo in orizzontale
            <input type="checkbox" checked={spread} onChange={(e) => onSpread(e.target.checked)} />
          </label>
        </>
      )}

      {seriesTitle && (
        <label className="check">
          Modalità e verso solo per {seriesTitle}
          <input
            type="checkbox"
            checked={prefs.perSeries}
            onChange={(e) => onChange({ readerMode: prefs.readerMode, rtl: prefs.rtl }, e.target.checked)}
          />
        </label>
      )}

      <div>
        <span className="sheet-label">Luce delle pagine</span>
        <div className="direction" role="radiogroup" aria-label="Luce delle pagine">
          {LIGHTS.map((l) => (
            <button key={l.id} role="radio" aria-checked={light === l.id} onClick={() => onLight(l.id)}>
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <div className="enhance-box">
        <span className="enhance-label">
          <Icon name="enhance" size={16} />
          Migliora le pagine
        </span>
        <div className="direction" role="radiogroup" aria-label="Migliora le pagine">
          {ENHANCE_LEVELS.map((l) => (
            <button key={l.id} role="radio" aria-checked={enhance === l.id} onClick={() => onEnhance(l.id)}>
              {l.label}
            </button>
          ))}
        </div>
        <span className="enhance-hint">
          Carta più bianca e inchiostro più nero. <b>Forte</b> pulisce anche grana e sbavature delle scansioni peggiori.
        </span>
      </div>

      {wakeLockSupported() && (
        <label className="check">
          Schermo sempre acceso mentre leggi
          <input type="checkbox" checked={keepAwake} onChange={(e) => onKeepAwake(e.target.checked)} />
        </label>
      )}


      <button className="btn btn-primary" onClick={onClose}>
        Fatto
      </button>
    </Sheet>
  );
}

function VerticalView({
  pages,
  enhanced,
  startPage,
  onPage,
  onTap,
  next,
  onNext,
}: {
  pages: string[];
  /** Versioni migliorate pronte, per URL originale */
  enhanced: Map<string, string>;
  startPage: number;
  onPage: (p: number) => void;
  onTap: () => void;
  next?: { title: string };
  onNext: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { justPinched, tap } = useZoom(ref);
  // Finché non tocchi lo schermo, ogni immagine che si carica sopra la pagina di arrivo
  // sposterebbe la vista: la riportiamo sulla pagina giusta
  const restoring = useRef(startPage > 0);

  const scrollToStart = useCallback(() => {
    if (restoring.current) document.getElementById(`p${startPage}`)?.scrollIntoView({ block: "start" });
  }, [startPage]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (startPage > 0) scrollToStart();
    else root.scrollTo(0, 0);

    const stop = () => (restoring.current = false);
    root.addEventListener("touchstart", stop, { passive: true });
    root.addEventListener("wheel", stop, { passive: true });
    root.addEventListener("keydown", stop);

    // La pagina corrente è quella che occupa il centro dello schermo
    const io = new IntersectionObserver(
      (entries) => {
        if (restoring.current) return;
        for (const e of entries) if (e.isIntersecting) onPage(Number((e.target as HTMLElement).dataset.index));
      },
      { root, rootMargin: "-50% 0px -50% 0px" },
    );
    root.querySelectorAll("img").forEach((img) => io.observe(img));
    return () => {
      io.disconnect();
      root.removeEventListener("touchstart", stop);
      root.removeEventListener("wheel", stop);
      root.removeEventListener("keydown", stop);
    };
  }, [pages, startPage, onPage, scrollToStart]);

  return (
    <div className="vertical" ref={ref} onClick={(e) => !justPinched() && tap(e, onTap)}>
      <div className="vertical-pages">
        {pages.map((src, i) => (
          <img
            key={src}
            id={`p${i}`}
            data-index={i}
            src={enhanced.get(src) ?? src}
            alt={`Pagina ${i + 1}`}
            // Le pagine fino a quella di arrivo si caricano subito, così la posizione è esatta
            loading={i <= startPage + 2 ? "eager" : "lazy"}
            decoding="async"
            onLoad={(e) => {
              e.currentTarget.classList.add("is-loaded");
              if (i <= startPage) scrollToStart();
            }}
          />
        ))}
      </div>
      <div className="chapter-end">
        {next ? (
          <button
            className="btn btn-primary"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
          >
            Vai al {next.title.toLowerCase()}
          </button>
        ) : (
          <p>Hai finito l'ultimo capitolo disponibile.</p>
        )}
      </div>
    </div>
  );
}

function PagedView({
  pages,
  enhanced,
  page,
  rtl,
  onPage,
  onTapCenter,
  onEnd,
  onStart,
  blocked,
  spread: spreadPref,
}: {
  pages: string[];
  enhanced: Map<string, string>;
  page: number;
  rtl: boolean;
  onPage: (p: number) => void;
  onTapCenter: () => void;
  onEnd: () => void;
  onStart: () => void;
  /** Una finestra è aperta sopra: niente tasti */
  blocked: boolean;
  /** Due pagine affiancate quando lo schermo è largo */
  spread: boolean;
}) {
  // Due pagine affiancate solo con lo schermo in orizzontale e abbastanza largo
  const wide = useMediaQuery("(orientation: landscape) and (min-width: 700px)");
  const spread = spreadPref && wide;
  const step = spread ? 2 : 1;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  const { zoom, reset, justPinched, tap: zoomTap } = useZoom(ref);

  // Ogni pagina nuova parte senza zoom
  useEffect(() => reset(), [page, reset]);

  const forward = useCallback(
    () => (page + step < pages.length ? onPage(page + step) : onEnd()),
    [page, step, pages.length, onPage, onEnd],
  );
  const backward = useCallback(() => (page > 0 ? onPage(Math.max(0, page - step)) : onStart()), [page, step, onPage, onStart]);

  // Precarica le pagine successive
  useEffect(() => {
    pages.slice(page + step, page + step + 4).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [page, pages, step]);

  // Frecce della tastiera, utili da computer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked) return;
      if (e.key === "ArrowLeft") (rtl ? forward : backward)();
      if (e.key === "ArrowRight") (rtl ? backward : forward)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rtl, forward, backward, blocked]);

  /** Tocco singolo nel punto x (0–1 della larghezza) */
  const sideTap = useRef<(x: number) => void>(() => {});
  sideTap.current = (x) => {
    // Con lo zoom i lati servono a spostarsi, non a girare pagina
    if (zoom.current > 1) {
      if (x >= 0.33 && x <= 0.67) onTapCenter();
      return;
    }
    if (x < 0.33) (rtl ? forward : backward)();
    else if (x > 0.67) (rtl ? backward : forward)();
    else onTapCenter();
  };

  function tap(e: React.MouseEvent) {
    // il click che segue uno swipe non deve girare un'altra pagina
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    if (justPinched()) return;
    const x = e.clientX / window.innerWidth;
    // L'azione parte dopo l'attesa del doppio tocco: legge dal ref la pagina aggiornata
    zoomTap(e, () => sideTap.current(x));
  }

  return (
    <div
      className="paged"
      ref={ref}
      onClick={tap}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start || e.touches.length > 0 || zoom.current > 1) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
        swiped.current = true;
        setTimeout(() => (swiped.current = false), 400);
        // In un manga (destra→sinistra) lo swipe verso destra va avanti
        if (dx > 0) (rtl ? forward : backward)();
        else (rtl ? backward : forward)();
      }}
    >
      <div className={`paged-page${spread ? " is-spread" : ""}${spread && rtl ? " is-rtl" : ""}`}>
        {pages[page] && <img key={pages[page]} src={enhanced.get(pages[page]) ?? pages[page]} alt={`Pagina ${page + 1}`} />}
        {spread && pages[page + 1] && (
          <img key={pages[page + 1]} src={enhanced.get(pages[page + 1]) ?? pages[page + 1]} alt={`Pagina ${page + 2}`} />
        )}
      </div>
    </div>
  );
}
