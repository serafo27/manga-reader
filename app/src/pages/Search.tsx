import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { LanguagePicker } from "../components/LanguagePicker";
import { keepReadableMd, searchMd } from "../lib/mangadex";
import { getMdEnabled, getMdStrictLangs, contentLangs } from "../lib/config";
import { mergeResults } from "../lib/sources";
import { OptionsSheet } from "../components/OptionsSheet";
import { TrendingSection } from "../components/Trending";
import { addRecentSearch, clearRecentSearches, getRecentSearches } from "../lib/config";
import { useAsync, useContentLangs } from "../lib/hooks";
import {
  ARCHIVE_FILTERS,
  genreLabel,
  parseSeriesLink,
  searchArchive,
  SORTS,
  STATUSES,
  TYPES,
  type ArchiveFilter,
  type SearchResult,
  type SeriesSummary,
} from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

type FilterKey = (typeof ARCHIVE_FILTERS)[number];

/** Come si chiama un filtro attivo nell'etichetta sopra i risultati */
function filterLabel(key: FilterKey, value: string): string {
  const pick = (list: { id: string; label: string }[]) => list.find((c) => c.id === value)?.label ?? value;
  switch (key) {
    case "genre":
      return `Genere: ${genreLabel(value)}`;
    case "type":
      return `Tipo: ${pick(TYPES)}`;
    case "status":
      return `Stato: ${pick(STATUSES)}`;
    case "sort":
      return `Ordine: ${pick(SORTS)}`;
    case "author":
      return `Autore: ${value}`;
  }
}

// Le risposte di MangaWorld per ogni testo cercato restano in memoria finché l'app è aperta
const cache = new Map<string, Promise<SearchResult>>();
function cachedSearch(q: string, page = 1, filters: ArchiveFilter = {}): Promise<SearchResult> {
  const key = JSON.stringify([q.toLowerCase(), filters, page]);
  let hit = cache.get(key);
  if (!hit) {
    hit = searchArchive({ keyword: q, ...filters }, page);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

/** Il titolo con la parte che corrisponde al testo cercato evidenziata */
function Highlight({ text, query }: { text: string; query: string }) {
  const i = text.toLowerCase().indexOf(query.toLowerCase());
  if (!query || i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  );
}

const MIN_CHARS = 2;
const MAX_SUGGESTIONS = 6;

export function SearchPage() {
  const { langs } = useContentLangs();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? "1");
  // Filtri dell'archivio (genere dalla homepage, autore dalla pagina della serie, tipo/stato/ordine dai Filtri)
  const filters: ArchiveFilter = {};
  for (const k of ARCHIVE_FILTERS) {
    const v = params.get(k);
    if (v) filters[k] = v;
  }
  const activeFilters = ARCHIVE_FILTERS.filter((k) => filters[k]);
  const filtersKey = JSON.stringify(filters);
  const browsing = !!(q || activeFilters.length);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** Parametri dell'indirizzo con testo e filtri attuali, cambiando solo quelli indicati ("" toglie) */
  const withParams = (over: Record<string, string>) => {
    const next: Record<string, string> = { ...(q ? { q } : {}), ...(filters as Record<string, string>), ...over };
    return Object.fromEntries(Object.entries(next).filter(([, v]) => v));
  };
  const current = (p: number) => withParams({ page: String(p) });

  const [input, setInput] = useState(q);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [suggest, setSuggest] = useState<{ query: string; items: SeriesSummary[]; loading: boolean; error?: string }>({
    query: "",
    items: [],
    loading: false,
  });
  const [recent, setRecent] = useState(getRecentSearches);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setInput(q), [q]);

  // Autocompletamento: aspetta che smetti di scrivere per un attimo, poi chiede a MangaWorld
  const term = input.trim();
  useEffect(() => {
    setActive(-1);
    if (term.length < MIN_CHARS || parseSeriesLink(term)) {
      setSuggest({ query: term, items: [], loading: false });
      return;
    }
    let alive = true;
    setSuggest((s) => ({ ...s, query: term, loading: true, error: undefined }));
    const t = setTimeout(() => {
      cachedSearch(term).then(
        (r) => alive && setSuggest({ query: term, items: r.items.slice(0, MAX_SUGGESTIONS), loading: false }),
        (e: Error) => alive && setSuggest({ query: term, items: [], loading: false, error: e.message }),
      );
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [term]);

  const results = useAsync<SearchResult | null>(
    () => (browsing ? cachedSearch(q, page, filters) : Promise.resolve(null)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, page, filtersKey],
  );

  const showSuggestions = open && term.length >= MIN_CHARS && term !== q;
  const options = useMemo(() => suggest.items, [suggest.items]);

  function runSearch(value: string) {
    const v = value.trim();
    setOpen(false);
    inputRef.current?.blur();
    // Un link di MangaWorld incollato apre direttamente la serie
    const link = parseSeriesLink(v);
    if (link && /mangaworld\./.test(v)) {
      navigate(`/series/${link.id}/${link.slug}`);
      return;
    }
    if (v) {
      addRecentSearch(v);
      setRecent(getRecentSearches());
    }
    // Una nuova ricerca tiene i filtri e riparte dalla prima pagina
    setParams(withParams({ q: v, page: "" }));
  }

  function openSeries(s: SeriesSummary) {
    addRecentSearch(term);
    setOpen(false);
    navigate(`/series/${s.id}/${s.slug}`);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions || options.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      openSeries(options[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const result = results.data;
  // Su MangaDex si cerca solo per titolo (i filtri dell'archivio sono di MangaWorld), e solo nella prima pagina
  const mdResults = useAsync(
    (signal) =>
      q && page === 1 && activeFilters.length === 0 && getMdEnabled()
        ? searchMd(q, getMdStrictLangs() ? langs : [], signal)
            .then((items) => keepReadableMd(items, contentLangs(), signal))
            .catch(() => [])
        : Promise.resolve([]),
    [q, page, filtersKey, langs.join(",")],
  );
  // MangaWorld perdona gli errori di battitura ("bersek"), MangaDex no: per i primi risultati rimasti senza
  // abbinamento si cerca su MangaDex anche il titolo esatto, così la stessa serie si riconosce lo stesso
  const unmatched =
    result && mdResults.status === "ok"
      ? mergeResults(result.items.slice(0, 4), mdResults.data, langs, q)
          .filter((r) => r.sources.length === 1 && r.sources[0] === "mw")
          .map((r) => r.title)
      : [];
  const mdByTitle = useAsync(
    (signal) =>
      unmatched.length
        ? Promise.all(unmatched.map((t) => searchMd(t, getMdStrictLangs() ? langs : [], signal, 5).catch(() => [])))
            .then((a) => keepReadableMd(a.flat(), contentLangs(), signal))
            .catch(() => [])
        : Promise.resolve([]),
    [unmatched.join("|"), langs.join(",")],
  );
  const merged = result ? mergeResults(result.items, [...(mdResults.data ?? []), ...(mdByTitle.data ?? [])], langs, q) : [];
  const total = result ? (result.total ?? result.items.length) + (merged.length - result.items.length) : 0;

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title catalog-title">Cerca</h1>
        <LanguagePicker />
      </header>

      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          runSearch(input);
        }}
      >
        <div className="search-field">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Titolo o link di MangaWorld"
            aria-label="Cerca una serie"
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKeyDown}
            autoFocus={!browsing}
          />
          {input && (
            <button
              type="button"
              className="clear-btn"
              aria-label="Cancella"
              onClick={() => {
                setInput("");
                setOpen(true);
                inputRef.current?.focus();
              }}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        {showSuggestions && (
          <ul className="suggestions" id={listId} role="listbox" aria-label="Suggerimenti">
            {options.map((s, i) => (
              <li
                key={s.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="suggestion"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => openSeries(s)}
              >
                {s.cover ? <img className="suggestion-thumb" src={imageSrc(s.cover)} alt="" /> : <span className="suggestion-thumb" />}
                <span className="suggestion-body">
                  <span className="suggestion-title">
                    <Highlight text={s.title} query={suggest.query} />
                  </span>
                  <span className="suggestion-meta">{[s.type, s.status?.toLowerCase()].filter(Boolean).join(", ")}</span>
                </span>
              </li>
            ))}
            {options.length === 0 && (
              <li className="suggestion-status" role="presentation">
                {suggest.loading ? "Cerco…" : suggest.error ?? `Nessuna serie con “${term}”.`}
              </li>
            )}
            <li role="presentation">
              <button
                type="submit"
                className="suggestion-all"
                style={{ width: "100%", border: 0, background: "none" }}
                onMouseDown={(e) => e.preventDefault()}
              >
                Tutti i risultati per “{term}”
                <Icon name="chevron" size={16} />
              </button>
            </li>
          </ul>
        )}
      </form>

      <div className="search-filters">
        <button className="chip filters-btn" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
          <Icon name="sort" size={14} />
          Filtri
        </button>
        {activeFilters.map((k) => (
          <span key={k} className="chip filter-chip">
            {filterLabel(k, filters[k]!)}
            <button onClick={() => setParams(withParams({ [k]: "", page: "" }))} aria-label={`Togli ${filterLabel(k, filters[k]!)}`}>
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
      </div>

      {filtersOpen && (
        <OptionsSheet
          title="Filtri"
          onClose={() => setFiltersOpen(false)}
          groups={[
            { title: "Tipo", value: filters.type ?? "", choices: TYPES, onPick: (v) => setParams(withParams({ type: v, page: "" })) },
            { title: "Stato", value: filters.status ?? "", choices: STATUSES, onPick: (v) => setParams(withParams({ status: v, page: "" })) },
            { title: "Ordina per", value: filters.sort ?? "", choices: SORTS, onPick: (v) => setParams(withParams({ sort: v, page: "" })) },
          ]}
        />
      )}

      {!browsing && recent.length > 0 && (
        <section className="recent">
          <div className="recent-head">
            <h2 className="section-title">Ricerche recenti</h2>
            <button
              className="btn btn-small"
              style={{ border: 0, background: "none", color: "var(--dim)" }}
              onClick={() => {
                clearRecentSearches();
                setRecent([]);
              }}
            >
              Cancella
            </button>
          </div>
          <div className="recent-list">
            {recent.map((r) => (
              <button key={r} className="chip" onClick={() => runSearch(r)}>
                <Icon name="history" size={14} />
                {r}
              </button>
            ))}
          </div>
        </section>
      )}

      {!browsing && <TrendingSection />}

      {results.status === "error" && <p className="notice notice-error">{results.error.message}</p>}
      {results.status === "loading" && browsing && !result && <p className="notice">Cerco…</p>}

      {result && (
        <>
          <p className="result-count">
            {merged.length === 0
              ? q
                ? `Nessuna serie trovata per “${q}”. Prova con il titolo originale o in inglese.`
                : "Nessuna serie trovata."
              : `${total === 1 ? "1 serie" : `${total} serie`}`}
          </p>
          <div className={`grid${results.status === "loading" ? " is-stale" : ""}`}>
            {merged.map((s) => (
              <SeriesCard
                key={s.id}
                id={s.id}
                slug={s.slug}
                title={s.title}
                cover={s.cover}
                meta={[s.type, s.status?.toLowerCase()].filter(Boolean).join(", ")}
                langs={s.langs}
                sources={s.sources}
              />
            ))}
          </div>
          {result.totalPages > 1 && (
            <div className="pager">
              <button className="btn btn-small" disabled={page <= 1} onClick={() => setParams(current(page - 1))}>
                Precedente
              </button>
              <span>
                Pagina {page} di {result.totalPages}
              </span>
              <button
                className="btn btn-small"
                disabled={page >= result.totalPages}
                onClick={() => setParams(current(page + 1))}
              >
                Successiva
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
