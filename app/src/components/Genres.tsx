// Scheda Generi del Catalogo (mockup A): i più seguiti con copertine, per pubblico, tutti gli altri
import { Link } from "react-router-dom";
import { loadGenreStats } from "../lib/genres";
import { useAsync } from "../lib/hooks";
import { ALL_GENRES } from "../lib/mangaworld";
import { thousands } from "./AzList";
import { imageSrc } from "../lib/mangadex";

/** I quattro generi con il riquadro grande */
const FEATURED = ["romantico", "azione", "fantasy", "commedia"];

export const genrePath = (slug: string) => `/catalog/genre/${slug}`;

function FeaturedTile({ slug, label }: { slug: string; label: string }) {
  const stats = useAsync(() => loadGenreStats(slug), [slug]);
  const total = stats.data?.total;
  return (
    <Link className="genre-big" to={genrePath(slug)}>
      <strong>{label}</strong>
      <span>{total !== undefined ? `${thousands(total)} serie` : stats.status === "loading" ? " " : ""}</span>
      <span className="genre-fan" aria-hidden="true">
        {(stats.data?.covers ?? []).map((src) => (
          <img key={src} src={imageSrc(src)} alt="" loading="lazy" decoding="async" />
        ))}
      </span>
    </Link>
  );
}

export function Genres() {
  const featured = ALL_GENRES.filter((g) => FEATURED.includes(g.slug));
  const audience = ALL_GENRES.filter((g) => g.group === "pubblico");
  const others = ALL_GENRES.filter((g) => g.group !== "pubblico" && !FEATURED.includes(g.slug));

  return (
    <div className="genres">
      <h2 className="rank-title">I più seguiti</h2>
      <div className="genre-big-grid">
        {featured.map((g) => (
          <FeaturedTile key={g.slug} slug={g.slug} label={g.label} />
        ))}
      </div>

      <h2 className="rank-title genre-section">Per pubblico</h2>
      <p className="genre-sub">Il tipo di lettore a cui la rivista giapponese si rivolge</p>
      <div className="genre-audience">
        {audience.map((g) => (
          <Link key={g.slug} to={genrePath(g.slug)}>
            <strong>{g.label}</strong>
            <span>{g.hint}</span>
          </Link>
        ))}
      </div>

      <h2 className="rank-title genre-section">Tutti i temi</h2>
      <div className="genre-pills">
        {others.map((g) => (
          <Link key={g.slug} to={genrePath(g.slug)}>
            {g.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
