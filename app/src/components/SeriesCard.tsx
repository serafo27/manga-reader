import { Link } from "react-router-dom";
import { imageSrc } from "../lib/mangadex";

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
}

export function SeriesCard({ id, slug, title, cover, meta, progress, row = false, badge }: Props) {
  if (row) {
    return (
      <Link className="series-row" to={`/series/${id}/${slug}`}>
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
    <Link className="series-card" to={`/series/${id}/${slug}`}>
      <div className="cover">
        {cover && <img src={imageSrc(cover)} alt="" loading="lazy" decoding="async" />}
        {badge && <span className="cover-badge">{badge}</span>}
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
