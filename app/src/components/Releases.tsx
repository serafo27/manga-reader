// Nuove uscite dell'ultimo mese: si sceglie un giorno nella striscia e si vedono le sue uscite
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { librarySeries } from "../lib/db";
import { useDb } from "../lib/hooks";
import { readSession, writeSession } from "../lib/session";
import { chapterNumber, type Release } from "../lib/mangaworld";
import { releaseFeed } from "../lib/releases";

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

/** Uscite per giorno; i capitoli della stessa serie nello stesso giorno diventano una riga */
function byDay(list: Release[]): { day: number; rows: Row[] }[] {
  const days = new Map<number, Map<string, Row>>();
  for (const r of list) {
    const day = startOfDay(r.date);
    if (!days.has(day)) days.set(day, new Map());
    const rows = days.get(day)!;
    const row = rows.get(r.seriesId);
    if (row) row.chapters.push(r);
    else rows.set(r.seriesId, { seriesId: r.seriesId, slug: r.slug, title: r.seriesTitle, cover: r.cover, chapters: [r], date: r.date });
  }
  return [...days.entries()].sort((a, b) => b[0] - a[0]).map(([day, rows]) => ({ day, rows: [...rows.values()] }));
}

export function Releases() {
  const feed = useSyncExternalStore(releaseFeed.subscribe, releaseFeed.get);
  const library = useDb(async () => new Set((await librarySeries()).map((s) => s.id)), []);
  const [onlyMine, setOnlyMine] = useState(false);
  const today = startOfDay(Date.now());
  const strip = Array.from({ length: DAYS_BACK + 1 }, (_, i) => today - i * DAY);
  // Giorno scelto: resta anche aggiornando la pagina, se è ancora nella striscia
  const [day, setDayState] = useState(() =>
    readSession("releasesDay", today, (v): v is number => typeof v === "number" && v <= today && v >= today - DAYS_BACK * DAY),
  );
  const setDay = (d: number) => {
    writeSession("releasesDay", d);
    setDayState(d);
  };
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void releaseFeed.start();
  }, []);

  // Il giorno è completo quando le pagine sono arrivate a prima del suo inizio
  const complete = feed.done || feed.complete <= day;
  const started = feed.items.length > 0 || !!feed.error;
  useEffect(() => {
    if (started && !complete && !feed.error) void releaseFeed.until(day);
  }, [day, started, complete, feed.error]);

  // Il giorno scelto resta visibile nella striscia (scorre solo la striscia, non la pagina)
  useEffect(() => {
    const el = stripRef.current;
    const chip = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !chip) return;
    const left = chip.offsetLeft - el.offsetLeft;
    if (left < el.scrollLeft || left + chip.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollTo({ left: left - 16 });
  }, [day]);

  const rows =
    byDay(feed.items.filter((r) => r.date >= day && r.date < day + DAY && (!onlyMine || library?.has(r.seriesId))))[0]?.rows ?? [];

  return (
    <div className="releases">
      <div className="day-strip" ref={stripRef} role="radiogroup" aria-label="Giorno">
        {strip.map((d) => {
          const date = new Date(d);
          const wd = d === today ? "Oggi" : d === today - DAY ? "Ieri" : date.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "");
          return (
            <button key={d} role="radio" aria-checked={d === day} className="day-chip" onClick={() => setDay(d)}>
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

      <section className="release-day" aria-busy={!complete || undefined}>
        <h2 className="release-day-title">
          {dayLabel(day)}{" "}
          <span>
            {!complete
              ? "Carico…"
              : rows.length === 1
                ? "1 serie aggiornata"
                : `${rows.length} serie aggiornate`}
          </span>
        </h2>

        {feed.error && !complete ? (
          <div className="az-error">
            <p className="notice notice-error">{feed.error}</p>
            <button className="btn" onClick={() => (feed.items.length ? void releaseFeed.more() : void releaseFeed.start())}>
              Riprova
            </button>
          </div>
        ) : !complete ? (
          <>
            <Skeleton />
            <Skeleton />
          </>
        ) : rows.length === 0 ? (
          <p className="notice">{onlyMine ? "Nessun capitolo nuovo delle tue serie in questo giorno." : "Nessuna uscita in questo giorno."}</p>
        ) : (
          <ul className="release-list">
            {rows.map((r) => {
              const mine = library?.has(r.seriesId);
              // Più capitoli insieme: si parte dal primo uscito
              const first = r.chapters[r.chapters.length - 1];
              return (
                <li key={r.seriesId}>
                  <Link className="release-row" to={`/read/${r.seriesId}/${r.slug}/${first.chapterId}`}>
                    {r.cover ? <img className="release-cover" src={r.cover} alt="" loading="lazy" /> : <span className="release-cover" />}
                    <span className="release-body">
                      <span className="release-title">{r.title}</span>
                      <span className={`release-chapter${mine ? " is-mine" : ""}`}>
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
        )}
      </section>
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
