// Homepage con la libreria vuota: spunti per aggiungere le prime serie
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { importBackup, parseBackup } from "../lib/backup";
import { setInLibrary, storeSeries } from "../lib/db";
import { useAsync } from "../lib/hooks";
import { GENRES, type TrendingItem } from "../lib/mangaworld";
import { fetchSeries } from "../lib/sources";
import { Icon } from "./Icon";
import { loadTrending } from "./Trending";
import { imageSrc } from "../lib/mangadex";

type AddState = "adding" | "error";

export function Welcome({ libraryIds }: { libraryIds: Set<string> }) {
  const trending = useAsync(() => loadTrending(), []);
  const [adding, setAdding] = useState<Record<string, AddState>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<{ text: string; error?: boolean }>();

  /** Il + su una copertina: scarica la scheda della serie e la mette in libreria */
  async function add(s: TrendingItem) {
    setAdding((a) => ({ ...a, [s.id]: "adding" }));
    try {
      const series = await fetchSeries(s.id, s.slug);
      await storeSeries(series);
      await setInLibrary(series, true);
      setAdding(({ [s.id]: _, ...rest }) => rest);
    } catch {
      setAdding((a) => ({ ...a, [s.id]: "error" }));
    }
  }

  async function onImport(file: File) {
    try {
      const n = await importBackup(parseBackup(await file.text()));
      setImportMsg({ text: `Importate ${n.series} serie.` });
    } catch (e) {
      setImportMsg({ text: (e as Error).message, error: true });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const top = trending.data?.day ?? [];

  return (
    <div className="welcome">
      <section>
        <h1 className="welcome-title">Cosa leggiamo?</h1>
        <p className="welcome-text">Aggiungi le serie che segui: le ritrovi qui, con il punto in cui sei arrivato.</p>
        <Link className="welcome-search" to="/search">
          <Icon name="search" size={18} />
          Titolo o link di MangaWorld
        </Link>
      </section>

      {trending.status !== "error" && (
        <section>
          <div className="welcome-head">
            <h2 className="section-title">Più letti oggi</h2>
            <Link className="welcome-more" to="/search">
              Tutti
            </Link>
          </div>
          {top.length === 0 ? (
            <p className="notice">Carico la classifica…</p>
          ) : (
            <ol className="trending-list">
              {top.map((s) => {
                const inLib = libraryIds.has(s.id);
                const state = adding[s.id];
                return (
                  <li key={s.id}>
                    <div className="trending-card">
                      <span className="cover">
                        <Link to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }} aria-label={s.title} className="welcome-cover-link">
                          {s.cover && <img src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" />}
                        </Link>
                        <span className="trending-rank" aria-hidden="true">
                          {s.rank}
                        </span>
                        <button
                          className={`welcome-add${inLib ? " is-added" : ""}`}
                          onClick={() => !inLib && state !== "adding" && add(s)}
                          disabled={state === "adding"}
                          aria-pressed={inLib}
                          aria-label={inLib ? `${s.title} è in libreria` : `Aggiungi ${s.title} alla libreria`}
                        >
                          {state === "adding" ? (
                            <span className="welcome-spinner" aria-hidden="true" />
                          ) : (
                            <Icon name={inLib ? "check" : state === "error" ? "close" : "plus"} size={16} />
                          )}
                        </button>
                      </span>
                      <Link to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }} className="series-card-title">
                        {s.title}
                      </Link>
                      <span className="series-card-meta">
                        {state === "error" ? "Non riuscito, riprova" : s.type}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      <section>
        <h2 className="section-title welcome-head">Per genere</h2>
        <div className="welcome-genres">
          {GENRES.map((g) => (
            <Link key={g.slug} className="chip" to={`/search?genre=${g.slug}`}>
              {g.label}
            </Link>
          ))}
        </div>
      </section>

      <div className="welcome-import">
        <span>Hai già una libreria?</span>
        <button onClick={() => fileRef.current?.click()}>Importa da file</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImport(f);
          }}
        />
      </div>
      {importMsg && (
        <p className={`notice${importMsg.error ? " notice-error" : ""}`} role="status">
          {importMsg.text}
        </p>
      )}
    </div>
  );
}
