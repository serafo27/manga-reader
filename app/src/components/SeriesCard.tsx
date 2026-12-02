import { Link } from "react-router-dom";
import { imageSrc } from "../lib/mangadex";
import type { LongPressHandlers } from "../lib/longPress";
import type { SourceId } from "../lib/mangaworld";

interface Props {
  id: string;
  slug: string;
  title: string;
  cover: string;
  /** Riga sotto il titolo: stato, capitolo a cui sei arrivato… */
  meta?: string;
  /** Avanzamento da 0 a 1 */
  progress?: number;
  /** Riga orizzontale con copertina piccola, per la vista a lista */
  row?: boolean;
  /** Etichetta sulla copertina, es. "3 nuovi" */
  badge?: string;
  /** Lingue e fonti (la preferita, poi "+N"): in basso sulla copertina */
  langs?: string[];
  sources?: SourceId[];
  /** Pressione prolungata (menu della copertina) */
  press?: LongPressHandlers;
}

const SRC = { mw: "MW", md: "MD" } as const;

/** Sigla della preferita in basso sulla copertina, con "+N" se ce ne sono altre */
export function CoverTags({ langs, sources }: { langs?: string[]; sources?: SourceId[] }) {
  if (!langs?.length && !sources?.length) return null;
  return (
    <>
      {langs?.length ? (
        <span className={`cover-tag cover-lang is-${langs[0] === "it" ? "it" : "other"}`} aria-label={`Lingue: ${langs.join(", ")}`}>
          {langs[0].toUpperCase()}
          {langs.length > 1 && <span>+{langs.length - 1}</span>}
        </span>
      ) : null}
      {sources?.length ? (
        <span className={`cover-tag cover-src is-${sources[0]}`} aria-label={`Fonti: ${sources.map((x) => SRC[x]).join(", ")}`}>
          {SRC[sources[0]]}
          {sources.length > 1 && <span>+{sources.length - 1}</span>}
        </span>
      ) : null}
    </>
  );
}

export function SeriesCard({ id, slug, title, cover, meta, progress, row = false, badge, langs, sources, press }: Props) {
  if (row) {
    return (
      <Link className="series-row" to={`/series/${id}/${slug}`} state={{ title, cover }} {...press}>
        <div className="cover">
          {cover && <img src={imageSrc(cover)} alt="" loading="lazy" decoding="async" />}
          {badge && <span className="cover-badge">{badge}</span>}
        </div>
        <div className="series-row-body">
          <h3 className="series-card-title">{title}</h3>
          {meta && <p className="series-card-meta">{meta}</p>}
          {progress !== undefined && (
            <div className="series-row-progress">
              <div className="bar" aria-hidden="true">
                <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
              </div>
              <span>{Math.round(progress * 100)}%</span>
            </div>
          )}
        </div>
      </Link>
    );
  }
  return (
    <Link className="series-card" to={`/series/${id}/${slug}`} state={{ title, cover }} {...press}>
      <div className="cover">
        {cover && <img src={imageSrc(cover)} alt="" loading="lazy" decoding="async" />}
        {badge && <span className="cover-badge">{badge}</span>}
        <CoverTags langs={langs} sources={sources} />
      </div>
      <h3 className="series-card-title">{title}</h3>
      {meta && <p className="series-card-meta">{meta}</p>}
      {progress !== undefined && (
        <div className="bar" aria-label={`Letto al ${Math.round(progress * 100)}%`}>
          <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
        </div>
      )}
    </Link>
  );
}
