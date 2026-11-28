import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { getPrefs, savePrefs, type Preferences } from "../lib/config";
import { getDownload, getProgress, getSeriesRecord, saveProgress, storeSeries } from "../lib/db";
import { pageSource } from "../lib/downloads";
import { useAsync } from "../lib/hooks";
import { allChapters, fetchChapterPages, fetchSeries, type Series } from "../lib/mangaworld";

interface Loaded {
  series?: Series;
  pages: string[];
  offline: boolean;
  startPage: number;
}

async function load(id: string, slug: string, chapterId: string, signal: AbortSignal): Promise<Loaded> {
  const [download, record, progress] = await Promise.all([getDownload(chapterId), getSeriesRecord(id), getProgress(id)]);
  const startPage = progress?.chapterId === chapterId ? progress.page : 0;

  let series = record?.series;
  if (!series) {
    // Serve per titolo e capitolo successivo; se fallisce si legge lo stesso
    series = await fetchSeries(id, slug, signal).catch(() => undefined);
    if (series) await storeSeries(series);
  }

  if (download) {
    const pages = await Promise.all(download.pages.map((p) => pageSource(p, true)));
    return { series, pages, offline: true, startPage };
  }
  const pages = await fetchChapterPages(id, slug, chapterId, signal);
  return { series, pages, offline: false, startPage };
}

export function Reader() {
  const { id = "", slug = "", chapterId = "" } = useParams();
  const navigate = useNavigate();
  const state = useAsync((signal) => load(id, slug, chapterId, signal), [id, slug, chapterId]);
  const [prefs, setPrefs] = useState<Preferences>(getPrefs);
  const [chrome, setChrome] = useState(true);
  const [page, setPage] = useState(0);

  const data = state.status === "ok" ? state.data : undefined;
  const pages = data?.pages ?? [];

  // Libera gli URL blob delle pagine offline quando si esce dal capitolo
  useEffect(() => {
    const blobs = pages.filter((p) => p.startsWith("blob:"));
    return () => blobs.forEach((b) => URL.revokeObjectURL(b));
  }, [pages]);

  useEffect(() => {
    if (data) setPage(Math.min(data.startPage, data.pages.length - 1));
  }, [data]);

  const { prev, next, title } = useMemo(() => {
    const list = data?.series ? allChapters(data.series) : [];
    const i = list.findIndex((c) => c.id === chapterId);
    return { prev: i > 0 ? list[i - 1] : undefined, next: i >= 0 ? list[i + 1] : undefined, title: list[i]?.title ?? "" };
  }, [data?.series, chapterId]);

  // Salva il punto a cui sei arrivato
  useEffect(() => {
    if (!pages.length) return;
    const t = setTimeout(() => void saveProgress(id, chapterId, page, pages.length), 400);
    return () => clearTimeout(t);
  }, [id, chapterId, page, pages.length]);

  const goChapter = useCallback(
    (target?: { id: string }) => target && navigate(`/read/${id}/${slug}/${target.id}`, { replace: true }),
    [navigate, id, slug],
  );

  const updatePrefs = (p: Partial<Preferences>) => {
    const nextPrefs = { ...prefs, ...p };
    setPrefs(nextPrefs);
    savePrefs(nextPrefs);
  };

  const exit = () => navigate(`/series/${id}/${slug}`, { replace: true });

  return (
    <div className={`reader${chrome ? " show-chrome" : ""}`}>
      <header className="reader-top">
        <button className="icon-btn" onClick={exit} aria-label="Chiudi il reader">
          <Icon name="close" />
        </button>
        <div className="reader-heading">
          <strong>{data?.series?.title ?? ""}</strong>
          <span>
            {title}
            {data?.offline ? ", offline" : ""}
          </span>
        </div>
        <button
          className="chip"
          aria-label="Cambia modalità di lettura"
          onClick={() =>
            // Verticale → pagine da destra a sinistra → pagine da sinistra a destra → verticale
            updatePrefs(
              prefs.readerMode === "vertical"
                ? { readerMode: "paged", rtl: true }
                : prefs.rtl
                  ? { rtl: false }
                  : { readerMode: "vertical", rtl: true },
            )
          }
        >
          {prefs.readerMode === "vertical" ? "Verticale" : prefs.rtl ? "Pagine ←" : "Pagine →"}
        </button>
      </header>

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
            pages={pages}
            startPage={data.startPage}
            onPage={setPage}
            onTap={() => setChrome((c) => !c)}
            next={next}
            onNext={() => goChapter(next)}
          />
        ) : (
          <PagedView
            pages={pages}
            page={page}
            rtl={prefs.rtl}
            onPage={setPage}
            onTapCenter={() => setChrome((c) => !c)}
            onEnd={() => (next ? goChapter(next) : setChrome(true))}
            onStart={() => goChapter(prev)}
          />
        ))}

      {data && (
        <footer className="reader-bottom">
          <button className="icon-btn" disabled={!prev} onClick={() => goChapter(prev)} aria-label="Capitolo precedente">
            <Icon name="prev" />
          </button>
          <div className="reader-progress">
            <input
              type="range"
              min={0}
              max={Math.max(0, pages.length - 1)}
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
              {page + 1} / {pages.length}
            </span>
          </div>
          <button className="icon-btn" disabled={!next} onClick={() => goChapter(next)} aria-label="Capitolo successivo">
            <Icon name="next" />
          </button>
        </footer>
      )}
    </div>
  );
}

function VerticalView({
  pages,
  startPage,
  onPage,
  onTap,
  next,
  onNext,
}: {
  pages: string[];
  startPage: number;
  onPage: (p: number) => void;
  onTap: () => void;
  next?: { title: string };
  onNext: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (startPage > 0) document.getElementById(`p${startPage}`)?.scrollIntoView();
    else root.scrollTo(0, 0);
    // La pagina corrente è quella che occupa il centro dello schermo
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) onPage(Number((e.target as HTMLElement).dataset.index));
      },
      { root, rootMargin: "-50% 0px -50% 0px" },
    );
    root.querySelectorAll("img").forEach((img) => io.observe(img));
    return () => io.disconnect();
  }, [pages, startPage, onPage]);

  return (
    <div className="vertical" ref={ref} onClick={onTap}>
      {pages.map((src, i) => (
        <img
          key={src}
          id={`p${i}`}
          data-index={i}
          src={src}
          alt={`Pagina ${i + 1}`}
          loading={Math.abs(i - startPage) < 3 ? "eager" : "lazy"}
          decoding="async"
        />
      ))}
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
  page,
  rtl,
  onPage,
  onTapCenter,
  onEnd,
  onStart,
}: {
  pages: string[];
  page: number;
  rtl: boolean;
  onPage: (p: number) => void;
  onTapCenter: () => void;
  onEnd: () => void;
  onStart: () => void;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  const forward = useCallback(() => (page < pages.length - 1 ? onPage(page + 1) : onEnd()), [page, pages.length, onPage, onEnd]);
  const backward = useCallback(() => (page > 0 ? onPage(page - 1) : onStart()), [page, onPage, onStart]);

  // Precarica le pagine successive
  useEffect(() => {
    pages.slice(page + 1, page + 4).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [page, pages]);

  // Tastiera, utile da desktop
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") (rtl ? forward : backward)();
      if (e.key === "ArrowRight") (rtl ? backward : forward)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rtl, forward, backward]);

  function tap(e: React.MouseEvent) {
    // il click sintetico che segue uno swipe non deve girare un'altra pagina
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    const x = e.clientX / window.innerWidth;
    if (x < 0.33) (rtl ? forward : backward)();
    else if (x > 0.67) (rtl ? backward : forward)();
    else onTapCenter();
  }

  return (
    <div
      className="paged"
      onClick={tap}
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
        swiped.current = true;
        setTimeout(() => (swiped.current = false), 400);
        // Swipe verso sinistra: in un manga (destra→sinistra) torni indietro
        if (dx < 0) (rtl ? backward : forward)();
        else (rtl ? forward : backward)();
      }}
    >
      {pages[page] && <img key={pages[page]} src={pages[page]} alt={`Pagina ${page + 1}`} />}
    </div>
  );
}
