// Catalogo dalla A alla Z: serie per lettera, alfabeto laterale per saltare, pagine caricate scorrendo
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { librarySeries } from "../lib/db";
import { useDb } from "../lib/hooks";
import { searchArchive, type SearchResult, type SeriesSummary } from "../lib/mangaworld";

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
  { scale: 5.6, dx: -110, weight: 800, color: "var(--accent)" },
  { scale: 3, dx: -64, weight: 800, color: "var(--text)" },
  { scale: 2, dx: -34, weight: 800, color: "var(--text)" },
  { scale: 1.4, dx: -14, weight: 700, color: "var(--dim)" },
  { scale: 1.15, dx: -4, weight: 700, color: "var(--dim)" },
];
function lensStyle(distance: number) {
  const lens = LENS[distance];
  if (!lens) return undefined;
  // scale invece di font-size: le lettere crescono senza spostare le altre
  return { transform: `translateX(${lens.dx}px) scale(${lens.scale})`, fontWeight: lens.weight, color: lens.color };
}

export function AzList({
  type,
  status,
  summary,
}: {
  type: string;
  status: string;
  /** Riga sopra l'elenco, es. "Manga · In corso"; il numero di serie si aggiunge in fondo */
  summary: string[];
}) {
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  // Pagine mostrate: da start a end comprese
  const [range, setRange] = useState({ start: 1, end: 1 });
  const [pages, setPages] = useState<Map<number, SeriesSummary[]>>(new Map());
  const [info, setInfo] = useState<{ totalPages: number; total?: number }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState("#");
  const [scrub, setScrub] = useState<string>();
  // Salto in corso: la lettera resta accesa e al centro c'è il riquadro con "Cerco…"
  const [jumping, setJumping] = useState<string>();
  const pendingJump = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef<HTMLElement>(null);

  // Filtri cambiati (non alla prima apertura): si riparte dalla prima pagina, in cima
  const filterKey = `${type}|${status}`;
  const shownFilter = useRef(filterKey);
  useEffect(() => {
    if (shownFilter.current === filterKey) return;
    shownFilter.current = filterKey;
    setRange({ start: 1, end: 1 });
    setPages(new Map());
    setInfo(undefined);
    window.scrollTo(0, 0);
  }, [filterKey]);

  // Carica le pagine dell'intervallo che mancano
  useEffect(() => {
    let alive = true;
    const missing: number[] = [];
    for (let p = range.start; p <= range.end; p++) if (!pages.has(p)) missing.push(p);
    if (missing.length === 0) return;
    setBusy(true);
    setError(undefined);
    Promise.all(missing.map((p) => loadPage(type, status, p).then((r) => [p, r] as const))).then(
      (loaded) => {
        if (!alive) return;
        setPages((prev) => {
          const next = new Map(prev);
          for (const [p, r] of loaded) next.set(p, r.items);
          return next;
        });
        for (const [p, r] of loaded) notePage(type, status, p, r.items);
        const totalPages = loaded[0][1].totalPages;
        setInfo({ totalPages, total: loaded[0][1].total });
        setBusy(false);
        // Si prepara già la pagina dopo, così scorrendo non si aspetta
        if (range.end < totalPages) loadPage(type, status, range.end + 1).catch(() => {});
      },
      (e: Error) => {
        if (!alive) return;
        setError(e.message);
        setBusy(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [range, pages, type, status]);

  // Serie in ordine, divise per lettera (una serie ripetuta tra due pagine compare una volta)
  const groups: { letter: string; items: SeriesSummary[] }[] = [];
  const seen = new Set<string>();
  for (let p = range.start; p <= range.end; p++) {
    for (const s of pages.get(p) ?? []) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const letter = letterOf(s.title);
      const last = groups[groups.length - 1];
      if (last && last.letter === letter) last.items.push(s);
      else groups.push({ letter, items: [s] });
    }
  }
  const hasMore = !!info && range.end < info.totalPages;

  // Scorrendo verso il fondo si carica la pagina successiva
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || busy || error) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setRange((r) => ({ ...r, end: r.end + 1 }));
    }, { rootMargin: "1500px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, busy, error, groups.length]);

  // Lettera attiva: l'ultima intestazione passata sotto la riga delle schede
  const jumpingRef = useRef<string | undefined>(undefined);
  jumpingRef.current = jumping;
  const updateActive = useCallback(() => {
    if (jumpingRef.current) return;
    const heads = listRef.current?.querySelectorAll<HTMLElement>(".az-letter");
    if (!heads?.length) return;
    const line = 120;
    let current = heads[0].dataset.letter ?? "#";
    for (const h of heads) {
      if (h.getBoundingClientRect().top <= line) current = h.dataset.letter ?? current;
      else break;
    }
    setActive(current);
  }, []);
  useEffect(() => {
    window.addEventListener("scroll", updateActive, { passive: true });
    return () => window.removeEventListener("scroll", updateActive);
  }, [updateActive]);
  useLayoutEffect(updateActive, [updateActive, groups.length]);

  // Dopo un salto: porta in vista la lettera chiesta (o la prima dopo, se non ce ne sono)
  useLayoutEffect(() => {
    const want = pendingJump.current;
    if (!want || busy) return;
    const heads = [...(listRef.current?.querySelectorAll<HTMLElement>(".az-letter") ?? [])];
    const target = heads.find((h) => rank(h.dataset.letter ?? "#") >= rank(want)) ?? heads[heads.length - 1];
    if (!target) return;
    pendingJump.current = null;
    target.scrollIntoView({ block: "start" });
    jumpingRef.current = undefined;
    setJumping(undefined);
    updateActive();
  });

  const jump = async (letter: string) => {
    if (!info) return;
    setActive(letter);
    // Già nell'elenco: basta scorrere
    const here = listRef.current?.querySelector<HTMLElement>(`.az-letter[data-letter="${letter}"]`);
    if (here) {
      here.scrollIntoView({ block: "start" });
      return;
    }
    setJumping(letter);
    try {
      const page = await pageForLetter(type, status, letter, info.totalPages);
      pendingJump.current = letter;
      setRange({ start: page, end: Math.min(page + 1, info.totalPages) });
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
  const line = [...summary, info?.total !== undefined ? `${thousands(info.total)} serie` : ""].filter(Boolean).join(" · ");

  return (
    <div className="az">
      <p className="az-summary">{line || (error ? "Catalogo non disponibile" : "Carico il catalogo…")}</p>

      {range.start > 1 && (
        <button
          className="az-prev"
          onClick={() => setRange((r) => ({ ...r, start: r.start - 1 }))}
          disabled={busy}
        >
          Mostra le serie precedenti
        </button>
      )}

      <div className="az-list" ref={listRef}>
        {groups.map((g, gi) => (
          <section key={`${g.letter}-${gi}`}>
            <h2 className="az-letter" data-letter={g.letter} id={gi === 0 || groups[gi - 1].letter !== g.letter ? `az-${g.letter}` : undefined}>
              {g.letter}
            </h2>
            <ul className="az-rows">
              {g.items.map((s) => (
                <li key={s.id}>
                  <Link className="az-row" to={`/series/${s.id}/${s.slug}`}>
                    {s.cover ? <img className="az-cover" src={s.cover} alt="" loading="lazy" decoding="async" /> : <span className="az-cover" />}
                    <span className="az-body">
                      <strong>{s.title}</strong>
                      <span>{rowMeta(s)}</span>
                    </span>
                    {library?.has(s.id) && <span className="az-mine">In libreria</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {error ? (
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
      ) : busy ? (
        <p className="notice">Carico…</p>
      ) : null}
      <div ref={sentinel} aria-hidden="true" />

      {jumping && !scrub && (
        <span className="visually-hidden" role="status">
          Cerco la lettera {jumping}
        </span>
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
