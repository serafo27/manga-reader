import { Link } from "react-router-dom";

interface Props {
  id: string;
  title: string;
  cover: string;
  meta?: string;
  /** Etichetta sulla copertina, es. "Ep 12" */
  badge?: string;
  dub?: boolean;
  /** Avanzamento da 0 a 1 */
  progress?: number;
}

export const animePath = (id: string) => `/anime/${id}`;

export function AnimeCard({ id, title, cover, meta, badge, dub, progress }: Props) {
  return (
    <Link className="series-card" to={animePath(id)}>
      <div className="cover">
        {cover && <img src={cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />}
        {badge && <span className="cover-badge">{badge}</span>}
        <span className={`cover-tag cover-lang is-${dub ? "it" : "other"}`}>{dub ? "ITA" : "SUB"}</span>
      </div>
      <h3 className="series-card-title">{title}</h3>
      {meta && <p className="series-card-meta">{meta}</p>}
      {progress !== undefined && (
        <div className="bar" aria-label={`Visto al ${Math.round(progress * 100)}%`}>
          <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
        </div>
      )}
    </Link>
  );
}
