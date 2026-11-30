// Nuove uscite dell'ultimo mese, per giorno, da scorrere; la striscia dei giorni resta in alto e segue lo scorrimento
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { librarySeries } from "../lib/db";
import { useContentLangs, useDb } from "../lib/hooks";
import { MD_PREFIX, normTitle } from "../lib/sources";
import { chapterNumber, type Release } from "../lib/mangaworld";
import { releaseFeed } from "../lib/releases";
import { imageSrc } from "../lib/mangadex";

const DAY = 24 * 60 * 60 * 1000;
const DAYS_BACK = 30;

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

function dayLabel(dayStart: number): string {
  const today = startOfDay(Date.now());
  if (dayStart === today) return "Oggi";
  if (dayStart === today - DAY) return "Ieri";
  const s = new Date(dayStart).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const time = (t: number) => new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

function chaptersText(chapters: Release[]): string {
  if (chapters.length === 1) return chapters[0].chapterTitle;
  const nums = chapters.map((c) => chapterNumber(c.chapterTitle));
  if (nums.every((n) => n !== null)) {
    const sorted = (nums as number[]).sort((a, b) => a - b);
    return `Capitoli ${sorted[0]}–${sorted[sorted.length - 1]}`;
  }
  return `${chapters.length} capitoli`;
}

interface Row {
  seriesId: string;
  slug: string;
  title: string;
  cover: string;
  chapters: Release[];
  date: number;
}

/**
 * Uscite per giorno; i capitoli della stessa serie nello stesso giorno diventano una riga. Una serie uscita
 * lo stesso giorno su MangaWorld e MangaDex resta una riga sola, quella di MangaWorld.
 */
function byDay(list: Release[]): { day: number; rows: Row[] }[] {
  const days = new Map<number, Map<string, Row>>();
  const fromMd = (id: string) => id.startsWith(MD_PREFIX);
  // Prima MangaWorld, così a parità di serie la riga è sua
  const ordered = [...list].sort((a, b) => Number(fromMd(a.seriesId)) - Number(fromMd(b.seriesId)));
  for (const r of ordered) {
    const day = startOfDay(r.date);
    if (!days.has(day)) days.set(day, new Map());
    const rows = days.get(day)!;
    const key = normTitle(r.seriesTitle);
    const row = rows.get(key);
    if (row) {
      if (fromMd(r.seriesId) && !fromMd(row.seriesId)) continue;
      row.chapters.push(r);
      row.date = Math.max(row.date, r.date);
    } else rows.set(key, { seriesId: r.seriesId, slug: r.slug, title: r.seriesTitle, cover: r.cover, chapters: [r], date: r.date });
  }
  for (const rows of days.values()) for (const row of rows.values()) row.chapters.sort((a, b) => b.date - a.date);
  return [...days.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([day, rows]) => ({ day, rows: [...rows.values()].sort((a, b) => b.date - a.date) }));
}

export function Releases() {
  const feed = useSyncExternalStore(releaseFeed.subscribe, releaseFeed.get);
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  const [onlyMine, setOnlyMine] = useState(false);
  const [visibleDay, setVisibleDay] = useState(() => startOfDay(Date.now()));
  const [seeking, setSeeking] = useState<number>();
  const listRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  // Si riparte quando cambiano le lingue (o MangaDex viene acceso o spento)
  const { langs } = useContentLangs();
  useEffect(() => {
    void releaseFeed.start();
  }, [langs.join(",")]);

  // Giorni completi: quelli fino al punto in cui le pagine sono arrivate
  const completeDay = startOfDay(feed.complete);
  const shown = feed.items.filter((r) => r.date >= (feed.done ? 0 : feed.complete) && (!onlyMine || library?.has(r.seriesId)));
  const days = byDay(shown);
  // L'ultimo giorno mostrato può essere ancora a metà: mostra segnaposto finché non è completo
  const partial = !feed.done && feed.items.length > 0;
  const partialInside = partial && days.length > 0 && days[days.length - 1].day === completeDay;

  // Scorrendo verso il fondo arrivano i giorni precedenti
  useEffect(() => {
    const el = sentinel.current;
    if (!el || feed.done || feed.error) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && void releaseFeed.more(), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [feed.done, feed.error, feed.items.length, feed.loading]);

  // Giorno in cima allo schermo: si accende nella striscia
  useEffect(() => {
    const onScroll = () => {
      if (seeking !== undefined) return;
      const heads = listRef.current?.querySelectorAll<HTMLElement>("[data-day]");
      if (!heads?.length) return;
      let current = Number(heads[0].dataset.day);
      const line = (stripRef.current?.getBoundingClientRect().bottom ?? 0) + 12;
      for (const h of heads) {
        if (h.getBoundingClientRect().top <= line) current = Number(h.dataset.day);
        else break;
      }
      setVisibleDay(current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [seeking]);

  // Il giorno acceso resta visibile nella striscia (scorre solo la striscia, non la pagina)
  useEffect(() => {
    const el = stripRef.current;
    const chip = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !chip) return;
    const left = chip.offsetLeft - el.offsetLeft;
    if (left < el.scrollLeft || left + chip.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollTo({ left: left - 16, behavior: "smooth" });
  }, [visibleDay]);

  const goToDay = async (day: number) => {
    setVisibleDay(day);
    setSeeking(day);
    await releaseFeed.until(day);
    setSeeking(undefined);
    // Il giorno chiesto, o il primo prima di lui con delle uscite
    requestAnimationFrame(() => {
      const heads = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])];
      const target = heads.find((h) => Number(h.dataset.day) <= day);
      if (!target) return;
      // Sotto la riga delle schede e la striscia dei giorni, che restano in alto
      const offset = (stripRef.current?.getBoundingClientRect().bottom ?? 0) + 4;
      window.scrollTo(0, window.scrollY + target.getBoundingClientRect().top - offset);
    });
  };

  const today = startOfDay(Date.now());
  const strip = Array.from({ length: DAYS_BACK + 1 }, (_, i) => today - i * DAY);

  return (
    <div className="releases" ref={listRef}>
      <div className="day-strip" ref={stripRef} role="radiogroup" aria-label="Vai al giorno">
        {strip.map((d) => {
          const date = new Date(d);
          const wd = d === today ? "Oggi" : d === today - DAY ? "Ieri" : date.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "");
          return (
            <button key={d} role="radio" aria-checked={d === visibleDay} className="day-chip" onClick={() => void goToDay(d)}>
              <span>{wd.charAt(0).toUpperCase() + wd.slice(1)}</span>
              <strong>{date.getDate()}</strong>
            </button>
          );
        })}
      </div>

      <label className="release-filter">
        <span>Solo le serie in libreria</span>
        <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
        <span className={`switch${onlyMine ? " is-on" : ""}`} aria-hidden="true" />
      </label>

      {feed.error && feed.items.length === 0 ? (
        <p className="notice notice-error">{feed.error}</p>
      ) : feed.items.length === 0 && feed.loading ? (
        <p className="notice">Carico le ultime uscite…</p>
      ) : null}

      {days.map((d, di) => {
        const loadingHere = partialInside && di === days.length - 1;
        return (
        <section key={d.day} className="release-day" aria-busy={loadingHere || undefined}>
          <h2 className="release-day-title" data-day={d.day}>
            {dayLabel(d.day)}{" "}
            <span>{loadingHere ? "Carico…" : d.rows.length === 1 ? "1 serie aggiornata" : `${d.rows.length} serie aggiornate`}</span>
          </h2>
          <ul className="release-list">
            {d.rows.map((r) => {
              const mine = library?.has(r.seriesId);
              // Più capitoli insieme: si parte dal primo uscito
              const first = r.chapters[r.chapters.length - 1];
              return (
                <li key={r.seriesId}>
                  <Link className="release-row" to={`/read/${r.seriesId}/${r.slug}/${first.chapterId}`}>
                    {r.cover ? <img className="release-cover" src={imageSrc(r.cover)} alt="" loading="lazy" /> : <span className="release-cover" />}
                    <span className="release-body">
                      <span className="release-title">{r.title}</span>
                      <span className={`release-chapter${mine ? " is-mine" : ""}`}>
                        <span className={`release-lang lang-chip lang-${(r.chapters[0].lang ?? "it") === "it" ? "it" : "other"}`}>
                          {(r.chapters[0].lang ?? "it").toUpperCase()}
                        </span>
                        {chaptersText(r.chapters)}
                        {mine ? " · nella tua libreria" : ""}
                      </span>
                    </span>
                    {/* Ora stimata: non si mostra */}
                    <span className="release-time">{r.chapters[0].approx ? "" : time(r.date)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {loadingHere && <Skeleton />}
        </section>
        );
      })}

      {partial && !partialInside && (
        <section className="release-day" aria-busy="true">
          <h2 className="release-day-title">
            {dayLabel(completeDay)} <span>Carico…</span>
          </h2>
          <Skeleton />
        </section>
      )}

      {feed.error && feed.items.length > 0 && (
        <div className="az-error">
          <p className="notice notice-error">{feed.error}</p>
          <button className="btn" onClick={() => void releaseFeed.more()}>
            Riprova
          </button>
        </div>
      )}
      {feed.done && <p className="release-note">Hai visto le uscite dell'ultimo mese.</p>}
      <div ref={sentinel} aria-hidden="true" />
    </div>
  );
}

function Skeleton() {
  return (
    <>
      {[0, 1].map((i) => (
        <div key={i} className="release-row is-placeholder" aria-hidden="true">
          <span className="release-cover" />
          <span className="release-body">
            <i />
            <i />
          </span>
        </div>
      ))}
    </>
  );
}
