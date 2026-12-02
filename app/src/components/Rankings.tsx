// Classifiche del Catalogo (mockup A): capitoli di tendenza, più letti, raccolte
import { useState, type UIEvent } from "react";
import { Link } from "react-router-dom";
import { loadHome } from "../lib/home";
import { useAsync } from "../lib/hooks";
import type { CollectionCard, TrendPeriod } from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

const PERIODS: { id: TrendPeriod; label: string }[] = [
  { id: "day", label: "Oggi" },
  { id: "month", label: "Mese" },
  { id: "total", label: "Sempre" },
];

export function Rankings() {
  const home = useAsync(() => loadHome(), []);
  const [period, setPeriod] = useState<TrendPeriod>("day");
  const [slide, setSlide] = useState(0);

  if (home.status === "error") return <p className="notice notice-error">{home.error.message}</p>;
  if (!home.data) return <p className="notice">Carico le classifiche…</p>;
  const { hot, trending, collections } = home.data;
  const top = trending[period];

  // Pallino attivo: la scheda più vicina al bordo sinistro del carosello
  const onHotScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const card = el.firstElementChild as HTMLElement | null;
    if (!card) return;
    setSlide(Math.round(el.scrollLeft / (card.offsetWidth + 10)));
  };

  return (
    <div className="rankings">
      {hot.length > 0 && (
        <section aria-labelledby="hot-title">
          <h2 className="rank-title" id="hot-title">
            Capitoli di tendenza
          </h2>
          <div className="hot-rail" onScroll={onHotScroll}>
            {hot.map((h) => (
              <Link key={`${h.id}-${h.rank}`} className="hot-card" to={`/series/${h.id}/${h.slug}`} state={{ title: h.title, cover: h.cover }}>
                {h.cover ? <img className="hot-cover" src={imageSrc(h.cover)} alt="" loading="lazy" decoding="async" /> : <span className="hot-cover" />}
                <span className="hot-body">
                  <span className="hot-rank">#{h.rank} di tendenza</span>
                  <strong>{h.title}</strong>
                  <span>{[h.chapterTitle, h.type].filter(Boolean).join(" · ")}</span>
                  <span>{h.genres.slice(0, 4).join(", ")}</span>
                  <span className="hot-read">Leggi</span>
                </span>
              </Link>
            ))}
          </div>
          <div className="hot-dots" aria-hidden="true">
            {hot.map((h, i) => (
              <span key={`${h.id}-${h.rank}`} className={i === slide ? "is-on" : undefined} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="top-title">
        <div className="rank-head">
          <h2 className="rank-title" id="top-title">
            Più letti
          </h2>
          <div className="segmented rank-periods" role="tablist" aria-label="Periodo">
            {PERIODS.map((p) => (
              <button key={p.id} role="tab" aria-selected={period === p.id} onClick={() => setPeriod(p.id)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <ol className="rank-list">
          {top.map((s) => (
            <li key={s.id}>
              <Link className="rank-row" to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }}>
                <span className={`rank-num${s.rank === 1 ? " is-first" : ""}`}>{s.rank}</span>
                {s.cover ? <img className="rank-cover" src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" /> : <span className="rank-cover" />}
                <span className="rank-body">
                  <strong>{s.title}</strong>
                  <span>{[s.type, s.views && `${s.views} letture`].filter(Boolean).join(" · ")}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {collections.length > 0 && (
        <section aria-labelledby="coll-title">
          <div className="rank-head">
            <h2 className="rank-title" id="coll-title">
              Raccolte
            </h2>
            <Link className="rank-more" to="/catalog/collections">
              Vedi tutte
            </Link>
          </div>
          <div className="coll-rail">
            {collections.map((c) => (
              <CollectionTile key={c.slug} c={c} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Scheda di una raccolta: tre copertine a ventaglio, titolo, quante serie */
export function CollectionTile({ c }: { c: CollectionCard }) {
  return (
    <Link className="coll-tile" to={`/catalog/collections/${c.slug}`}>
      <span className="coll-covers" aria-hidden="true">
        {c.covers.slice(0, 3).map((src) => (
          <img key={src} src={imageSrc(src)} alt="" loading="lazy" decoding="async" />
        ))}
      </span>
      <strong>{c.title}</strong>
      <span>{c.count ? `${c.count} manga` : c.description}</span>
    </Link>
  );
}
