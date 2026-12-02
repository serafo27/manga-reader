// Raccolte di MangaWorld: l'elenco di tutte e la pagina di una raccolta
import { Link, useParams } from "react-router-dom";
import { CollectionTile } from "../components/Rankings";
import { Icon } from "../components/Icon";
import { librarySeries } from "../lib/db";
import { useAsync, useDb } from "../lib/hooks";
import { fetchCollection, fetchCollections, type Collection, type CollectionCard } from "../lib/mangaworld";
import { imageSrc } from "../lib/mangadex";

// Le raccolte cambiano di rado: una richiesta per pagina finché l'app è aperta
const listCache: { promise?: Promise<CollectionCard[]> } = {};
const pageCache = new Map<string, Promise<Collection>>();
function cached<T>(get: () => Promise<T> | undefined, set: (p: Promise<T> | undefined) => void, load: () => Promise<T>) {
  let p = get();
  if (!p) {
    p = load();
    set(p);
    p.catch(() => set(undefined));
  }
  return p;
}

function BackBar({ to, label }: { to: string; label: string }) {
  return (
    <header className="topbar">
      <Link className="icon-btn" to={to} aria-label="Indietro">
        <Icon name="back" />
      </Link>
      <span className="topbar-crumb">{label}</span>
    </header>
  );
}

export function CollectionsPage() {
  const list = useAsync(
    () =>
      cached(
        () => listCache.promise,
        (p) => (listCache.promise = p),
        () => fetchCollections(),
      ),
    [],
  );
  return (
    <div className="page">
      <BackBar to="/catalog" label="Catalogo" />
      <h1 className="coll-page-title">Raccolte</h1>
      <p className="coll-lead">Liste a tema per trovare la prossima lettura.</p>
      {list.status === "error" ? (
        <p className="notice notice-error">{list.error.message}</p>
      ) : !list.data ? (
        <p className="notice">Carico le raccolte…</p>
      ) : (
        <div className="coll-grid">
          {list.data.map((c) => (
            <CollectionTile key={c.slug} c={c} />
          ))}
        </div>
      )}
    </div>
  );
}

export function CollectionPage() {
  const { slug = "" } = useParams();
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  const data = useAsync(
    () =>
      cached(
        () => pageCache.get(slug),
        (p) => (p ? pageCache.set(slug, p) : pageCache.delete(slug)),
        () => fetchCollection(slug),
      ),
    [slug],
  );

  const c = data.data;
  const mine = c && library ? c.items.filter((s) => library.has(s.id)).length : 0;
  return (
    <div className="page">
      <BackBar to="/catalog/collections" label="Raccolte" />
      {data.status === "error" ? (
        <p className="notice notice-error">{data.error.message}</p>
      ) : !c ? (
        <p className="notice">Carico la raccolta…</p>
      ) : (
        <>
          <h1 className="coll-page-title">{c.title}</h1>
          {c.lead && <p className="coll-lead">{c.lead}</p>}
          <p className="coll-count">
            {c.items.length} manga{mine ? ` · ${mine === 1 ? "1 già nella tua libreria" : `${mine} già nella tua libreria`}` : ""}
          </p>
          {c.intro && <p className="coll-intro">{c.intro}</p>}
          <div className="grid coll-items">
            {c.items.map((s, i) => (
              <Link key={s.id} className="series-card" to={`/series/${s.id}/${s.slug}`} state={{ title: s.title, cover: s.cover }}>
                <div className="cover">
                  {s.cover && <img src={imageSrc(s.cover)} alt="" loading="lazy" decoding="async" />}
                  <span className="coll-num">{i + 1}</span>
                  {library?.has(s.id) && (
                    <span className="coll-mine" role="img" aria-label="Nella tua libreria">
                      <Icon name="check" size={13} />
                    </span>
                  )}
                </div>
                <h3 className="series-card-title">{s.title}</h3>
                <p className="series-card-meta">{[s.type, s.year].filter(Boolean).join(", ")}</p>
              </Link>
            ))}
          </div>
          {c.more.length > 0 && (
            <section className="coll-more" aria-labelledby="more-title">
              <h2 className="rank-title" id="more-title">
                Altre raccolte
              </h2>
              <div className="coll-rail">
                {c.more.map((m) => (
                  <CollectionTile key={m.slug} c={m} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
