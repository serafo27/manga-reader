// Sezione Anime: ricerca nel catalogo di AnimeSaturn, "Continua a guardare" e la tua lista.
// Gli episodi si guardano sul sito; il player dell'app è per i video tuoi (pagina Player).
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnimeCard } from "../components/AnimeCard";
import { Icon } from "../components/Icon";
import { allAnimeRecords, allWatch, nextEpisode } from "../lib/animeDb";
import { parseAnimeLink, searchAnime, type AnimeSummary } from "../lib/animesaturn";
import { useAsync, useDb } from "../lib/hooks";

// Le risposte per ogni testo cercato restano in memoria finché l'app è aperta
const cache = new Map<string, Promise<AnimeSummary[]>>();
function cachedSearch(q: string): Promise<AnimeSummary[]> {
  const key = q.toLowerCase();
  let hit = cache.get(key);
  if (!hit) {
    hit = searchAnime(q);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
  }
  return hit;
}

export function AnimePage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [input, setInput] = useState(q);
  useEffect(() => setInput(q), [q]);

  const results = useAsync(() => (q ? cachedSearch(q) : Promise.resolve(null)), [q]);

  const mine = useDb(async () => {
    const [records, watch] = await Promise.all([allAnimeRecords(), allWatch()]);
    const byId = new Map(records.map((r) => [r.id, r]));
    const watching = watch
      .map((w) => ({ w, rec: byId.get(w.animeId) }))
      .filter((x) => x.rec && nextEpisode(x.rec.anime, x.w))
      .map((x) => ({ ...x, rec: x.rec! }));
    const list = records.filter((r) => r.inList).sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
    return { watching, list };
  }, []);

  const run = (text: string) => {
    const t = text.trim();
    const link = parseAnimeLink(t);
    if (link) return navigate(`/anime/${link}`);
    setParams(t ? { q: t } : {});
  };

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title">Anime</h1>
        <Link className="icon-btn" to="/anime/player" aria-label="Player dei tuoi video">
          <Icon name="play" size={20} />
        </Link>
      </header>

      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          run(input);
        }}
      >
        <div className="search-field">
          <Icon name="search" size={18} />
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Titolo o link di AnimeSaturn"
            aria-label="Cerca un anime"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          {input && (
            <button type="button" className="clear-btn" aria-label="Cancella" onClick={() => run("")}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      </form>

      {q ? (
        <>
          {results.status === "error" && <p className="notice notice-error">{results.error.message}</p>}
          {results.status === "loading" && !results.data && <p className="notice">Cerco…</p>}
          {results.data && results.data.length === 0 && <p className="notice">Nessun anime con “{q}”.</p>}
          {results.data && results.data.length > 0 && (
            <div className={`grid${results.status === "loading" ? " is-stale" : ""}`}>
              {results.data.map((a) => (
                <AnimeCard key={a.id} id={a.id} title={a.title} cover={a.cover} meta={a.meta} dub={a.dub} badge={a.type} />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {mine && mine.watching.length > 0 && (
            <section className="anime-section">
              <h2 className="section-title">Continua a guardare</h2>
              <div className="grid">
                {mine.watching.map(({ w, rec }) => {
                  const next = nextEpisode(rec.anime, w)!;
                  const total = rec.anime.episodes.length;
                  return (
                    <AnimeCard
                      key={rec.id}
                      id={rec.id}
                      title={rec.anime.title}
                      cover={rec.anime.cover}
                      dub={rec.anime.dub}
                      badge={`Ep ${next.label}`}
                      progress={total ? w.watched.length / total : undefined}
                    />
                  );
                })}
              </div>
            </section>
          )}

          <section className="anime-section">
            <h2 className="section-title">La mia lista</h2>
            {mine && mine.list.length > 0 ? (
              <div className="grid">
                {mine.list.map((r) => (
                  <AnimeCard
                    key={r.id}
                    id={r.id}
                    title={r.anime.title}
                    cover={r.anime.cover}
                    dub={r.anime.dub}
                    meta={[r.anime.status, `${r.anime.episodes.length} ep`].filter(Boolean).join(" · ")}
                  />
                ))}
              </div>
            ) : (
              mine && (
                <p className="notice">
                  Cerca un anime e aggiungilo alla lista. Gli episodi si aprono su AnimeSaturn; qui l'app ricorda quelli
                  visti e da dove riprendere.
                </p>
              )
            )}
          </section>
        </>
      )}
    </div>
  );
}
