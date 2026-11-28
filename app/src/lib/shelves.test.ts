import { describe, expect, it } from "vitest";
import type { ProgressRecord, SeriesRecord } from "./db";
import { matchesQuery, shelfOf, sortSeries } from "./shelves";

const rec = (over: Partial<SeriesRecord> & { title?: string } = {}): SeriesRecord => ({
  id: over.id ?? "1",
  inLibrary: true,
  fetchedAt: 0,
  series: {
    id: over.id ?? "1",
    slug: "s",
    title: over.title ?? "Serie",
    cover: "",
    plot: "",
    altTitles: "",
    genres: [],
    volumes: [{ name: "V", chapters: ["a", "b"].map((id) => ({ id, title: id, number: null })) }],
  },
  ...over,
});
const prog = (read: string[], pageCount = 0): ProgressRecord => ({ seriesId: "1", chapterId: "a", page: 0, pageCount, updatedAt: 0, read });

describe("shelfOf", () => {
  it("decide lo scaffale dall'avanzamento", () => {
    expect(shelfOf(rec())).toBe("toStart");
    expect(shelfOf(rec(), prog([], 10))).toBe("reading");
    expect(shelfOf(rec(), prog(["a"]))).toBe("reading");
    expect(shelfOf(rec(), prog(["a", "b"]))).toBe("completed");
  });
  it("In pausa vince su tutto", () => {
    expect(shelfOf(rec({ paused: true }), prog(["a", "b"]))).toBe("paused");
  });
});

it("ordina per titolo senza badare a maiuscole", () => {
  const items = [rec({ id: "1", title: "berserk" }), rec({ id: "2", title: "Akira" }), rec({ id: "3", title: "Chainsaw" })];
  expect(sortSeries(items, "title").map((r) => r.series.title)).toEqual(["Akira", "berserk", "Chainsaw"]);
});

it("ordina per aggiornamento, le serie mai aggiornate in fondo", () => {
  const items = [rec({ id: "1", updatedAt: 5 }), rec({ id: "2" }), rec({ id: "3", updatedAt: 9 })];
  expect(sortSeries(items, "updated").map((r) => r.id)).toEqual(["3", "1", "2"]);
});

it("cerca senza accenti e maiuscole", () => {
  expect(matchesQuery(rec({ title: "Pokémon Adventures" }), "pokemon")).toBe(true);
  expect(matchesQuery(rec({ title: "Berserk" }), "one")).toBe(false);
});
