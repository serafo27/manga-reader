import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { SeriesCard } from "../components/SeriesCard";
import { useAsync } from "../lib/hooks";
import { parseSeriesLink, search, type SearchResult } from "../lib/mangaworld";

export function SearchPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? "1");
  const [input, setInput] = useState(q);

  useEffect(() => setInput(q), [q]);

  const state = useAsync<SearchResult | null>((signal) => (q ? search(q, page, signal) : Promise.resolve(null)), [q, page]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = input.trim();
    // Un link di MangaWorld incollato apre direttamente la serie
    const link = parseSeriesLink(value);
    if (link && /mangaworld\./.test(value)) {
      navigate(`/series/${link.id}/${link.slug}`);
      return;
    }
    setParams(value ? { q: value } : {});
  }

  const result = state.data;

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="display page-title">Cerca</h1>
      </header>
      <form className="searchbar" onSubmit={submit} role="search">
        <Icon name="search" size={20} />
        <input
          type="search"
          enterKeyHint="search"
          placeholder="Titolo o link di MangaWorld"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          autoFocus={!q}
        />
      </form>

      {state.status === "error" && <p className="notice notice-error">{state.error.message}</p>}
      {state.status === "loading" && q && !result && <p className="notice">Cerco “{q}”…</p>}

      {result && (
        <>
          <p className="result-count">
            {result.items.length === 0
              ? `Nessuna serie trovata per “${q}”. Prova con il titolo originale o in inglese.`
              : `${result.total ?? result.items.length} risultati`}
          </p>
          <div className={`grid${state.status === "loading" ? " is-stale" : ""}`}>
            {result.items.map((s) => (
              <SeriesCard
                key={s.id}
                id={s.id}
                slug={s.slug}
                title={s.title}
                cover={s.cover}
                meta={[s.type, s.status].filter(Boolean).join(", ")}
              />
            ))}
          </div>
          {result.totalPages > 1 && (
            <div className="pager">
              <button
                className="btn"
                disabled={page <= 1}
                onClick={() => setParams({ q, page: String(page - 1) })}
              >
                Precedente
              </button>
              <span>
                {page} di {result.totalPages}
              </span>
              <button
                className="btn"
                disabled={page >= result.totalPages}
                onClick={() => setParams({ q, page: String(page + 1) })}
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
