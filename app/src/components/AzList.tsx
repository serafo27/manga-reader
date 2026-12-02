// Catalogo dalla A alla Z: un solo elenco da scorrere, alfabeto laterale per saltare, pagine caricate quando servono
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { librarySeries } from "../lib/db";
import { useDb } from "../lib/hooks";
import { searchArchive, type SearchResult, type SeriesSummary } from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

export const LETTERS = "#ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Lettera sotto cui va un titolo: A–Z senza accenti, tutto il resto (numeri, simboli) sotto # */
export function letterOf(title: string): string {
  const c = title.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}
const rank = (letter: string) => LETTERS.indexOf(letter);

/** 1087 → "1.087" (Intl in italiano non separa le migliaia sotto 10.000) */
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// Pagine dell'archivio già chieste, per filtro e numero
const pageCache = new Map<string, Promise<SearchResult>>();
function loadPage(type: string, status: string, page: number): Promise<SearchResult> {
  const key = `${type}|${status}|${page}`;
  let hit = pageCache.get(key);
  if (!hit) {
    hit = searchArchive({ sort: "a-z", ...(type ? { type } : {}), ...(status ? { status } : {}) }, page);
    hit.catch(() => pageCache.delete(key));
    pageCache.set(key, hit);
  }
  return hit;
}

// Ultima lettera di ogni pagina già vista, per filtro: restringe la ricerca dei salti successivi
const lastLetters = new Map<string, Map<number, string>>();
function notePage(type: string, status: string, page: number, items: SeriesSummary[]) {
  const key = `${type}|${status}`;
  const last = items[items.length - 1];
  if (!last) return;
  if (!lastLetters.has(key)) lastLetters.set(key, new Map());
  lastLetters.get(key)!.set(page, letterOf(last.title));
}

// Pagina da cui parte ogni lettera, ricordata per un giorno: il secondo salto non cerca più
const JUMPS_KEY = "tankobon.azJumps";
const JUMPS_TTL = 24 * 60 * 60 * 1000;
function savedJump(filter: string, letter: string): number | undefined {
  try {
    const all = JSON.parse(localStorage.getItem(JUMPS_KEY) ?? "{}") as Record<string, { at: number; pages: Record<string, number> }>;
    const f = all[filter];
    return f && Date.now() - f.at < JUMPS_TTL ? f.pages[letter] : undefined;
  } catch {
    return undefined;
  }
}
function saveJump(filter: string, letter: string, page: number) {
  try {
    const all = JSON.parse(localStorage.getItem(JUMPS_KEY) ?? "{}") as Record<string, { at: number; pages: Record<string, number> }>;
    const f = all[filter] && Date.now() - all[filter].at < JUMPS_TTL ? all[filter] : { at: Date.now(), pages: {} };
    f.pages[letter] = page;
    all[filter] = f;
    localStorage.setItem(JUMPS_KEY, JSON.stringify(all));
  } catch {
    // Senza memoria del browser si cerca ogni volta
  }
}

/** Pagina dove probabilmente sta la lettera, senza chiedere niente al sito: per mostrare subito quel punto */
function estimatePage(type: string, status: string, letter: string, totalPages: number): number {
  const filter = `${type}|${status}`;
  const saved = savedJump(filter, letter);
  if (saved && saved <= totalPages) return saved;
  let lo = 1;
  let hi = totalPages;
  for (const [page, last] of lastLetters.get(filter) ?? []) {
    if (rank(last) < rank(letter)) lo = Math.max(lo, page + 1);
    else hi = Math.min(hi, page);
  }
  // In proporzione alla posizione della lettera nell'alfabeto, dentro i limiti già noti
  const guess = Math.round(1 + (totalPages - 1) * (rank(letter) / (LETTERS.length - 1)));
  return Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), guess));
}

/** Prima pagina che arriva alla lettera cercata: ricerca binaria sulle pagine ordinate */
async function pageForLetter(type: string, status: string, letter: string, totalPages: number): Promise<number> {
  const filter = `${type}|${status}`;
  const saved = savedJump(filter, letter);
  if (saved && saved <= totalPages) return saved;
  let lo = 1;
  let hi = totalPages;
  // Le pagine già viste stringono i limiti prima di chiedere al sito
  for (const [page, last] of lastLetters.get(filter) ?? []) {
    if (rank(last) < rank(letter)) lo = Math.max(lo, page + 1);
    else hi = Math.min(hi, page);
  }
  if (lo > hi) lo = hi;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const { items } = await loadPage(type, status, mid);
    notePage(type, status, mid, items);
    const last = items[items.length - 1];
    if (last && rank(letterOf(last.title)) < rank(letter)) lo = mid + 1;
    else hi = mid;
  }
  saveJump(filter, letter, lo);
  return lo;
}

function rowMeta(s: SeriesSummary): string {
  const what = s.genres?.length ? s.genres.slice(0, 3).join(", ") : s.type;
  return [what, s.status].filter(Boolean).join(" · ");
}

/** Lente sull'alfabeto: la lettera premuta e le vicine crescono e si spostano verso il centro dello schermo */
const LENS: { scale: number; dx: number; weight: number; color: string }[] = [
  { scale: 4.4, dx: -80, weight: 800, color: "var(--accent)" },
  { scale: 2.4, dx: -46, weight: 800, color: "var(--text)" },
  { scale: 1.7, dx: -24, weight: 800, color: "var(--text)" },
  { scale: 1.25, dx: -9, weight: 700, color: "var(--dim)" },
  { scale: 1.08, dx: -2, weight: 700, color: "var(--dim)" },
];
function lensStyle(distance: number) {
  const lens = LENS[distance];
  if (!lens) return undefined;
  // scale invece di font-size: le lettere crescono senza spostare le altre
  return { transform: `translateX(${lens.dx}px) scale(${lens.scale})`, fontWeight: lens.weight, color: lens.color };
}

// Elenco "virtuale": tutte le serie hanno il loro posto, ma si disegnano solo quelle vicine allo schermo
const ROW_H = 64;
const HEAD_H = 30;
const OVERSCAN = 900;

/** Altezza della riga delle schede che resta fissa in alto: un salto mette la lettera subito sotto */
function stickyBottom(): number {
  const row = document.querySelector<HTMLElement>(".catalog-row");
  return row ? row.getBoundingClientRect().height + (parseFloat(getComputedStyle(row).top) || 0) + 8 : 0;
}

/** Primo indice i con tops[i + 1] > y (la riga che contiene y) */
function rowAt(tops: Float64Array, n: number, y: number): number {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid + 1] <= y) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo);
}

export function AzList({
  type,
  status,
  onTotal,
}: {
  type: string;
  status: string;
  /** Numero di serie con i filtri attuali, da mostrare altrove */
  onTotal?: (total: number | undefined) => void;
}) {
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  const [pages, setPages] = useState<Map<number, SeriesSummary[]>>(new Map());
  const [meta, setMeta] = useState<{ total: number; totalPages: number; per: number }>();
  const [error, setError] = useState<string>();
  const [view, setView] = useState({ start: 0, end: 900 });
  const [active, setActive] = useState("#");
  const [scrub, setScrub] = useState<string>();
  const [jumping, setJumping] = useState<string>();
  const loading = useRef(new Set<number>());
  const listRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef<HTMLElement>(null);
  const pendingJump = useRef<number | null>(null);
  const filterKey = `${type}|${status}`;

  const fetchPage = useCallback(
    (page: number) => {
      if (loading.current.has(page)) return;
      loading.current.add(page);
      loadPage(type, status, page).then(
        (r) => {
          loading.current.delete(page);
          notePage(type, status, page, r.items);
          setPages((prev) => new Map(prev).set(page, r.items));
          if (page === 1 || !meta) {
            const per = page === 1 ? r.items.length : (meta?.per ?? 20);
            setMeta((m) => m ?? { total: r.total ?? r.totalPages * per, totalPages: r.totalPages, per: per || 20 });
          }
        },
        (e: Error) => {
          loading.current.delete(page);
          setError(e.message);
        },
      );
    },
    [type, status, meta],
  );

  // Filtri cambiati (non alla prima apertura): si riparte dall'inizio
  const shownFilter = useRef(filterKey);
  useEffect(() => {
    if (shownFilter.current === filterKey) return;
    shownFilter.current = filterKey;
    loading.current.clear();
    setPages(new Map());
    setMeta(undefined);
    setError(undefined);
    window.scrollTo(0, 0);
  }, [filterKey]);

  // La prima pagina dice quante serie ci sono e quante per pagina
  useEffect(() => {
    if (!meta && !pages.has(1) && !error) fetchPage(1);
  }, [meta, pages, error, fetchPage]);

  useEffect(() => onTotal?.(meta?.total), [meta?.total, onTotal]);

  // Posizione di ogni riga: 64 px, più l'intestazione quando cambia la lettera
  const n = meta?.total ?? 0;
  const per = meta?.per ?? 20;
  const itemAt = useCallback((i: number) => pages.get(Math.floor(i / per) + 1)?.[i % per], [pages, per]);
  const { tops, heads } = useMemo(() => {
    const tops = new Float64Array(n + 1);
    const heads = new Uint8Array(n);
    let prev: string | undefined;
    for (let i = 0; i < n; i++) {
      const it = itemAt(i);
      const letter = it ? letterOf(it.title) : undefined;
      // Si sa che la lettera cambia solo se la riga prima è già arrivata (o è la prima)
      if (letter && (i === 0 || (prev !== undefined && prev !== letter))) heads[i] = 1;
      prev = letter;
      tops[i + 1] = tops[i] + ROW_H + (heads[i] ? HEAD_H : 0);
    }
    return { tops, heads };
  }, [n, itemAt]);

  // Quale tratto dell'elenco è sullo schermo
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = listRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      setView((v) => {
        const start = Math.max(0, -top - OVERSCAN);
        const end = window.innerHeight - top + OVERSCAN;
        return Math.abs(v.start - start) < 40 && Math.abs(v.end - end) < 40 ? v : { start, end };
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [n]);

  const first = n ? rowAt(tops, n, view.start) : 0;
  const last = n ? rowAt(tops, n, view.end) : -1;

  // Carica le pagine delle righe vicine allo schermo che mancano
  useEffect(() => {
    // Durante un salto il punto stimato mostra solo segnaposto: niente richieste inutili
    if (!meta || error || jumping) return;
    const from = Math.floor(first / per) + 1;
    const to = Math.min(meta.totalPages, Math.floor(last / per) + 1);
    for (let p = from; p <= to; p++) if (!pages.has(p)) fetchPage(p);
  }, [first, last, meta, per, pages, error, fetchPage, jumping]);

  // Le righe sopra lo schermo che cambiano altezza (intestazioni arrivate dopo) non devono far saltare la vista
  const anchor = useRef<{ index: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const a = anchor.current;
    const el = listRef.current;
    if (a && el && pendingJump.current === null && a.index < n) {
      const diff = tops[a.index] - a.top;
      if (diff !== 0 && el.getBoundingClientRect().top + a.top < 0) window.scrollBy(0, diff);
    }
    // Riga in cima allo schermo, per la prossima volta
    if (el && n) {
      const y = Math.max(0, -el.getBoundingClientRect().top + stickyBottom());
      const i = rowAt(tops, n, y);
      anchor.current = { index: i, top: tops[i] };
      const it = itemAt(i);
      if (it && !jumping) setActive(letterOf(it.title));
    }
  }, [tops, n, view, itemAt, jumping]);

  // Salto: quando la pagina della lettera è arrivata, si scorre lì
  useLayoutEffect(() => {
    const idx = pendingJump.current;
    const el = listRef.current;
    if (idx === null || !el || !itemAt(idx)) return;
    pendingJump.current = null;
    const y = window.scrollY + el.getBoundingClientRect().top + tops[idx] - stickyBottom();
    window.scrollTo(0, Math.max(0, y));
    anchor.current = null;
    setJumping(undefined);
  });

  const jump = async (letter: string) => {
    if (!meta) return;
    setJumping(letter);
    setActive(letter);
    // Subito nel punto stimato, con le righe segnaposto; poi si corregge quando la pagina arriva
    const el = listRef.current;
    const estimate = estimatePage(type, status, letter, meta.totalPages);
    if (el && !pages.has(estimate)) {
      const idx = Math.min(n - 1, (estimate - 1) * per);
      window.scrollTo(0, Math.max(0, window.scrollY + el.getBoundingClientRect().top + tops[idx] - stickyBottom()));
      anchor.current = null;
    }
    try {
      const page = await pageForLetter(type, status, letter, meta.totalPages);
      const { items } = await loadPage(type, status, page);
      notePage(type, status, page, items);
      const offset = items.findIndex((s) => rank(letterOf(s.title)) >= rank(letter));
      pendingJump.current = (page - 1) * per + (offset < 0 ? Math.max(0, items.length - 1) : offset);
      setPages((prev) => (prev.has(page) ? new Map(prev) : new Map(prev).set(page, items)));
    } catch (e) {
      setError((e as Error).message);
      setJumping(undefined);
    }
  };

  // Alfabeto: si tocca una lettera o si fa scorrere il dito, il salto parte al rilascio
  const letterAt = (y: number) => {
    const r = indexRef.current?.getBoundingClientRect();
    if (!r) return undefined;
    const i = Math.floor(((y - r.top) / r.height) * LETTERS.length);
    return LETTERS[Math.max(0, Math.min(LETTERS.length - 1, i))];
  };
  const onIndexDown = (e: PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setScrub(letterAt(e.clientY));
  };
  const onIndexMove = (e: PointerEvent) => {
    if (scrub) setScrub(letterAt(e.clientY));
  };
  const onIndexUp = () => {
    if (scrub) void jump(scrub);
    setScrub(undefined);
  };

  const shown = scrub ?? jumping ?? active;
  // Lettera sotto il dito (o del salto in corso): l'alfabeto le fa da lente
  const focus = scrub ?? jumping;
  const focusIndex = focus ? LETTERS.indexOf(focus) : -1;

  const rows = [];
  for (let i = first; i <= last && i < n; i++) {
    const it = itemAt(i);
    rows.push(
      <div key={i} className="az-slot" style={{ transform: `translateY(${tops[i]}px)` }}>
        {heads[i] === 1 && it && <h2 className="az-letter">{letterOf(it.title)}</h2>}
        {it ? (
          <Link className="az-row" to={`/series/${it.id}/${it.slug}`} state={{ title: it.title, cover: it.cover }}>
            {it.cover ? <img className="az-cover" src={imageSrc(it.cover)} alt="" loading="lazy" decoding="async" /> : <span className="az-cover" />}
            <span className="az-body">
              <strong>{it.title}</strong>
              <span>{rowMeta(it)}</span>
            </span>
            {library?.has(it.id) && <span className="az-mine">In libreria</span>}
          </Link>
        ) : (
          <div className="az-row is-placeholder" aria-hidden="true">
            <span className="az-cover" />
            <span className="az-body">
              <i />
              <i />
            </span>
          </div>
        )}
      </div>,
    );
  }

  return (
    <div className="az">
      {error && (
        <div className="az-error">
          <p className="notice notice-error">{error}</p>
          <button
            className="btn"
            onClick={() => {
              setError(undefined);
              setPages((prev) => new Map(prev));
            }}
          >
            Riprova
          </button>
        </div>
      )}
      {!meta && !error && <p className="notice">Carico il catalogo…</p>}

      <div className="az-list" ref={listRef} style={{ height: n ? tops[n] : 0 }}>
        {rows}
      </div>

      {jumping && !scrub && (
        <div className="az-seeking" role="status">
          <span className="az-spinner" aria-hidden="true" />
          Cerco la {jumping}…
        </div>
      )}

      <nav
        className={`az-index${focus ? " is-pressed" : ""}`}
        aria-label="Vai alla lettera"
        ref={indexRef}
        onPointerDown={onIndexDown}
        onPointerMove={onIndexMove}
        onPointerUp={onIndexUp}
        onPointerCancel={() => setScrub(undefined)}
      >
        {LETTERS.map((l, i) => (
          <button
            key={l}
            className={l === shown ? "is-active" : undefined}
            style={focus ? lensStyle(Math.abs(i - focusIndex)) : undefined}
            aria-current={l === active ? "true" : undefined}
            onClick={(e) => e.detail === 0 && void jump(l)}
          >
            {l}
          </button>
        ))}
      </nav>
    </div>
  );
}
