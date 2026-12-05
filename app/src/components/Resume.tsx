// La sezione "Riprendi" della libreria: le ultime serie lette, in due stili a scelta nelle impostazioni
import { Link } from "react-router-dom";
import type { ResumeStyle } from "../lib/config";
import { useAppearance } from "../lib/theme";
import type { LongPressHandlers } from "../lib/longPress";
import { imageSrc } from "../lib/mangadex";

export interface ResumeItem {
  id: string;
  slug: string;
  title: string;
  cover: string;
  chapterId: string;
  chapterTitle: string;
  /** Pagina, da 0 */
  page: number;
  /** Quota della serie letta, da 0 a 1 */
  ratio: number;
  pageCount: number;
  updatedAt: number;
}

const readUrl = (r: ResumeItem) => `/read/${r.id}/${r.slug}/${r.chapterId}`;

/** "Oggi", "Ieri", "3 giorni fa", poi la data */
export function whenRead(ts: number, now = Date.now()): string {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((day(now) - day(ts)) / 86_400_000);
  if (days <= 0) return "Oggi";
  if (days === 1) return "Ieri";
  if (days < 7) return `${days} giorni fa`;
  return new Date(ts).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}

function Cover({ src, className }: { src: string; className: string }) {
  return src ? <img className={className} src={imageSrc(src)} alt="" /> : <span className={className} />;
}

function Progress({ ratio }: { ratio: number }) {
  const pct = Math.round(ratio * 100);
  return (
    <span className="resume-progress">
      <span className="bar" aria-hidden="true">
        <i style={{ width: `${Math.max(2, pct)}%` }} />
      </span>
      <span>{pct}%</span>
    </span>
  );
}

export function Resume({
  items,
  style,
  press = () => ({}),
}: {
  items: ResumeItem[];
  style: ResumeStyle;
  /** Pressione prolungata su una voce (menu della copertina) */
  press?: (r: ResumeItem) => LongPressHandlers | Record<string, never>;
}) {
  // Nel tema e-reader l'etichetta è quella del mockup
  const kicker = useAppearance().theme === "eink" ? "Continua a leggere" : "Riprendi";
  if (items.length === 0) return null;

  if (style === "carousel") {
    return (
      <section className="resume-section" aria-labelledby="resume-title">
        <h2 className="resume-kicker" id="resume-title">
          {kicker}
        </h2>
        <ul className="resume-carousel">
          {items.map((r) => (
            <li key={r.id}>
              <Link className="resume-card" to={readUrl(r)} {...press(r)}>
                <Cover className="resume-card-cover" src={r.cover} />
                <span className="resume-card-body">
                  <span className="resume-title">{r.title}</span>
                  <span className="resume-meta">
                    {r.chapterTitle}, pag. {r.page + 1}
                  </span>
                  <span className="resume-meta">{whenRead(r.updatedAt)}</span>
                  <Progress ratio={r.ratio} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const [first, ...others] = items;
  return (
    <section className="resume-section" aria-labelledby="resume-title">
      <h2 className="resume-kicker" id="resume-title">
        Riprendi
      </h2>
      <Link className="resume-featured" to={readUrl(first)} {...press(first)}>
        <Cover className="resume-featured-cover" src={first.cover} />
        <span className="resume-card-body">
          <span className="resume-title resume-title-big">{first.title}</span>
          <span className="resume-meta">
            {first.chapterTitle}, pagina {first.page + 1}
          </span>
          <Progress ratio={first.ratio} />
          <span className="resume-cta">Continua</span>
        </span>
      </Link>
      {others.length > 0 && (
        <div className="resume-others">
          {others.map((r) => (
            <Link key={r.id} className="resume-mini" to={readUrl(r)} {...press(r)}>
              <Cover className="resume-mini-cover" src={r.cover} />
              <span className="resume-mini-body">
                <span className="resume-mini-title">{r.title}</span>
                <span className="resume-mini-meta">
                  {r.chapterTitle} · {whenRead(r.updatedAt).toLowerCase()}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
