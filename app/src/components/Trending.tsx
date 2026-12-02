// "Più letti" nella pagina Cerca: le classifiche di MangaWorld di oggi, del mese e di sempre
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAsync } from "../lib/hooks";
import { loadHome } from "../lib/home";
import { type Trending, type TrendPeriod } from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

const PERIODS: { id: TrendPeriod; label: string }[] = [
  { id: "day", label: "Oggi" },
  { id: "month", label: "Mese" },
  { id: "total", label: "Sempre" },
];

// La homepage si scarica una volta per classifiche, tendenza e raccolte (lib/home)
export function loadTrending(): Promise<Trending> {
  return loadHome().then((h) => h.trending);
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
              <Link className="trending-card" to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }}>
                <span className="cover">
                  {s.cover && <img src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" />}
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
