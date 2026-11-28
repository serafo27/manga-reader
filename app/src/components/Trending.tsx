// "Più letti" nella pagina Cerca: le classifiche di MangaWorld di oggi, del mese e di sempre
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAsync } from "../lib/hooks";
import { fetchTrending, type Trending, type TrendPeriod } from "../lib/mangaworld";

const PERIODS: { id: TrendPeriod; label: string }[] = [
  { id: "day", label: "Oggi" },
  { id: "month", label: "Mese" },
  { id: "total", label: "Sempre" },
];

// Una sola richiesta finché l'app è aperta; se fallisce si riprova alla prossima apertura della pagina
let cached: Promise<Trending> | null = null;
export function loadTrending(): Promise<Trending> {
  cached ??= fetchTrending().catch((e: Error) => {
    cached = null;
    throw e;
  });
  return cached;
}

export function TrendingSection() {
  const [period, setPeriod] = useState<TrendPeriod>("day");
  const state = useAsync(() => loadTrending(), []);
  const items = state.data?.[period] ?? [];

  // Senza rete o se il sito cambia la sezione sparisce: la ricerca resta usabile
  if (state.status === "error") return null;

  return (
    <section className="trending" aria-labelledby="trending-title">
      <div className="trending-head">
        <h2 className="section-title" id="trending-title">
          Più letti
        </h2>
        <div className="segmented" role="tablist" aria-label="Periodo">
          {PERIODS.map((p) => (
            <button key={p.id} role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {state.status === "loading" && !state.data ? (
        <p className="notice">Carico la classifica…</p>
      ) : (
        <ol className="trending-list" key={period}>
          {items.map((s) => (
            <li key={s.id}>
              <Link className="trending-card" to={`/series/${s.id}/${s.slug}`}>
                <span className="cover">
                  {s.cover && <img src={s.cover} alt="" loading="lazy" decoding="async" />}
                  <span className="trending-rank" aria-label={`Posizione ${s.rank}`}>
                    {s.rank}
                  </span>
                </span>
                <span className="series-card-title">{s.title}</span>
                <span className="series-card-meta">
                  {[s.type, s.views && `${s.views} letture`].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
