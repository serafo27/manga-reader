import { Link } from "react-router-dom";

interface Props {
  id: string;
  slug: string;
  title: string;
  cover: string;
  /** Riga sotto il titolo: stato, ultimo capitolo letto… */
  meta?: string;
  /** Avanzamento da 0 a 1, mostrato come barra retinata */
  progress?: number;
}

export function SeriesCard({ id, slug, title, cover, meta, progress }: Props) {
  return (
    <Link className="series-card" to={`/series/${id}/${slug}`}>
      <div className="series-card-cover">
        {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : <div className="cover-fallback tone" />}
      </div>
      <h3 className="series-card-title">{title}</h3>
      {meta && <p className="series-card-meta">{meta}</p>}
      {progress !== undefined && (
        <div className="tone-bar" aria-label={`Letto al ${Math.round(progress * 100)}%`}>
          <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
        </div>
      )}
    </Link>
  );
}
