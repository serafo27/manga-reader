// Scheda di un anime di AnimeSaturn: dettagli, lista episodi e "visti".
// Toccando un episodio si apre il player sul sito (in una nuova scheda) e l'episodio diventa visto.
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import {
  getAnimeRecord,
  getWatch,
  markEpisodeOpened,
  nextEpisode,
  setEpisodeWatched,
  setInList,
  storeAnime,
} from "../lib/animeDb";
import { animeUrl, episodeWatchUrl, fetchAnime, type Anime, type Episode } from "../lib/animesaturn";
import { useAsync, useDb } from "../lib/hooks";

/** Oltre questo numero gli episodi si mostrano a gruppi, come fa il sito */
const RANGE = 100;

/** La scheda dal sito; senza rete, la copia salvata */
async function loadAnime(id: string, signal: AbortSignal): Promise<{ anime: Anime; stale: boolean }> {
  try {
    const anime = await fetchAnime(id, signal);
    void storeAnime(anime);
    return { anime, stale: false };
  } catch (e) {
    const saved = await getAnimeRecord(id);
    if (saved && (e as Error).name !== "AbortError") return { anime: saved.anime, stale: true };
    throw e;
  }
}

function openOnSite(animeId: string, ep: Episode) {
  window.open(episodeWatchUrl(animeId, ep.id), "_blank", "noopener");
  void markEpisodeOpened(animeId, ep.id);
}

export function AnimeDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const state = useAsync((signal) => loadAnime(id, signal), [id]);
  const rec = useDb(() => getAnimeRecord(id), [id]);
  const watch = useDb(() => getWatch(id), [id]);
  const [marking, setMarking] = useState(false);
  const [range, setRange] = useState<number | null>(null);

  const anime = state.data?.anime;
  const watched = useMemo(() => new Set(watch?.watched ?? []), [watch]);
  const next = anime ? nextEpisode(anime, watch) : undefined;
  const eps = anime?.episodes ?? [];
  const ranges = Math.ceil(eps.length / RANGE);
  // Il gruppo di partenza è quello del prossimo episodio
  const nextIdx = next ? eps.findIndex((e) => e.id === next.id) : 0;
  const shownRange = range ?? Math.max(0, Math.floor(nextIdx / RANGE));
  const shown = ranges > 1 ? eps.slice(shownRange * RANGE, (shownRange + 1) * RANGE) : eps;

  const back = (
    <button className="sd-top-back" onClick={() => (history.length > 1 ? navigate(-1) : navigate("/anime"))} aria-label="Indietro">
      <Icon name="back" />
    </button>
  );

  if (!anime) {
    return (
      <div className="page sd">
        <header className="sd-top">{back}</header>
        {state.status === "error" ? (
          <p className="notice notice-error">{state.error.message}</p>
        ) : (
          <p className="notice">Carico…</p>
        )}
      </div>
    );
  }

  const inList = !!rec?.inList;
  const seenCount = eps.filter((e) => watched.has(e.id)).length;

  return (
    <div className="page sd">
      <header className="sd-top">
        {back}
        <span className="sd-top-title" />
        <button
          className={`sd-top-btn${inList ? " is-on" : ""}`}
          onClick={() => void setInList(anime, !inList)}
          aria-label={inList ? "Togli dalla lista" : "Aggiungi alla lista"}
          aria-pressed={inList}
        >
          <Icon name={inList ? "check" : "plus"} />
        </button>
        <a className="sd-top-btn" href={animeUrl(anime.id)} target="_blank" rel="noopener" aria-label="Apri su AnimeSaturn">
          <Icon name="link" />
        </a>
      </header>

      <section className="sd-head">
        {anime.cover ? <img className="sd-cover" src={anime.cover} alt="" referrerPolicy="no-referrer" /> : <div className="sd-cover" />}
        <div className="sd-info">
          <h1 className="sd-title">{anime.title}</h1>
          {anime.altTitle && <span className="sd-meta">{anime.altTitle}</span>}
          <span className="sd-meta">{[anime.type, anime.status, anime.year, anime.dub ? "Doppiato" : "Sottotitolato"].filter(Boolean).join(" · ")}</span>
          <span className="sd-meta">
            {anime.rating && <>★ {anime.rating} · </>}
            {eps.length} {eps.length === 1 ? "episodio" : "episodi"}
          </span>
        </div>
      </section>

      {state.data?.stale && <p className="notice">Sei offline: questa è la copia salvata sul telefono.</p>}

      {next && (
        <div className="sd-cta-row">
          <button className="sd-cta" onClick={() => openOnSite(anime.id, next)}>
            <Icon name="play" />
            <b>{watch ? "Continua" : "Guarda"}: episodio {next.label}</b>
            <span>su AnimeSaturn</span>
          </button>
        </div>
      )}

      {eps.length > 0 && (
        <div className="sd-progress">
          <div className="sd-progress-bar" aria-hidden="true">
            <i style={{ width: `${(seenCount / eps.length) * 100}%` }} />
          </div>
          <span>
            {seenCount}/{eps.length} visti
          </span>
        </div>
      )}

      {anime.plot && <p className="sd-plot">{anime.plot}</p>}

      {anime.genres.length > 0 && (
        <div className="sd-genres">
          {anime.genres.map((g) => (
            <span key={g} className="sd-genre">
              {g}
            </span>
          ))}
        </div>
      )}

      <div className="anime-eps-head">
        <h2 className="section-title">Episodi</h2>
        <button className={`btn btn-small${marking ? " is-on" : ""}`} onClick={() => setMarking(!marking)} aria-pressed={marking}>
          <Icon name="check" size={16} />
          {marking ? "Fatto" : "Segna visti"}
        </button>
      </div>
      <p className="anime-hint muted">
        {marking
          ? "Tocca un episodio per segnarlo come visto o da vedere."
          : "Gli episodi si aprono sul sito di AnimeSaturn, in una nuova scheda."}
      </p>

      {ranges > 1 && (
        <div className="anime-ranges" role="tablist" aria-label="Gruppi di episodi">
          {Array.from({ length: ranges }, (_, i) => {
            const from = eps[i * RANGE].label;
            const to = eps[Math.min(eps.length, (i + 1) * RANGE) - 1].label;
            return (
              <button key={i} role="tab" className="chip" aria-selected={i === shownRange} onClick={() => setRange(i)}>
                {from}–{to}
              </button>
            );
          })}
        </div>
      )}

      {eps.length === 0 ? (
        <p className="notice">Non ci sono ancora episodi.</p>
      ) : (
        <div className="anime-eps">
          {shown.map((ep) => {
            const seen = watched.has(ep.id);
            const classes = ["anime-ep", seen && "is-seen", ep.id === next?.id && "is-next"].filter(Boolean).join(" ");
            return (
              <button
                key={ep.id}
                className={classes}
                onClick={() => (marking ? void setEpisodeWatched(anime.id, ep.id, !seen) : openOnSite(anime.id, ep))}
                aria-label={`Episodio ${ep.label}${seen ? ", visto" : ""}`}
              >
                {ep.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
