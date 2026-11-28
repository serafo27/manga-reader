// Scaffali e ordinamenti della libreria.
// Gli scaffali si calcolano dall'avanzamento; "In pausa" è l'unico che si sceglie a mano.

import type { ProgressRecord, SeriesRecord } from "./db";
import { allChapters } from "./mangaworld";

export type Shelf = "reading" | "toStart" | "completed" | "paused";

export const SHELVES: { id: Shelf; label: string }[] = [
  { id: "reading", label: "In lettura" },
  { id: "toStart", label: "Da iniziare" },
  { id: "completed", label: "Completate" },
  { id: "paused", label: "In pausa" },
];

export function shelfOf(rec: SeriesRecord, progress?: ProgressRecord): Shelf {
  if (rec.paused) return "paused";
  const chapters = allChapters(rec.series);
  const read = new Set(progress?.read ?? []);
  const readCount = chapters.filter((c) => read.has(c.id)).length;
  if (chapters.length > 0 && readCount === chapters.length) return "completed";
  if (readCount > 0 || (progress?.pageCount ?? 0) > 0) return "reading";
  return "toStart";
}

export type LibrarySort = "recent" | "updated" | "title" | "added";

export const SORTS: { id: LibrarySort; label: string; hint?: string }[] = [
  { id: "recent", label: "Lette di recente" },
  { id: "updated", label: "Aggiornate di recente", hint: "Con capitoli nuovi in cima" },
  { id: "title", label: "Titolo A–Z" },
  { id: "added", label: "Aggiunte di recente" },
];

type Item = SeriesRecord & { progress?: ProgressRecord };

export function sortSeries<T extends Item>(items: T[], sort: LibrarySort): T[] {
  const by = {
    recent: (a: T, b: T) => (b.progress?.updatedAt ?? b.addedAt ?? 0) - (a.progress?.updatedAt ?? a.addedAt ?? 0),
    updated: (a: T, b: T) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
    title: (a: T, b: T) => a.series.title.localeCompare(b.series.title, "it", { sensitivity: "base" }),
    added: (a: T, b: T) => (b.addedAt ?? 0) - (a.addedAt ?? 0),
  }[sort];
  return [...items].sort(by);
}

/** Ricerca nella libreria: senza maiuscole e accenti, anche nei titoli alternativi */
export function matchesQuery(rec: SeriesRecord, query: string): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = norm(query.trim());
  return !q || norm(`${rec.series.title} ${rec.series.altTitles}`).includes(q);
}
