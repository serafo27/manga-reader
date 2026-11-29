import { describe, expect, it } from "vitest";
import { cardsToReleases, mergeReleases, pageCoverage } from "./releases";
import type { LatestCard, Release } from "./mangaworld";

const card = (id: string, dates: (number | undefined)[]): LatestCard => ({
  seriesId: id,
  slug: `s${id}`,
  title: `Serie ${id}`,
  cover: "",
  type: "Manga",
  chapters: dates.map((date, i) => ({ id: `${id}-${i}`, title: `Capitolo ${10 - i}`, date })),
});

describe("uscite del mese", () => {
  it("prende solo i capitoli datati delle schede", () => {
    const r = cardsToReleases([card("1", [undefined, 200, 100])]);
    expect(r.map((x) => [x.chapterId, x.date])).toEqual([
      ["1-1", 200],
      ["1-2", 100],
    ]);
  });

  it("la copertura conta solo le schede con l'ultimo capitolo datato", () => {
    // La prima scheda è "Nuovo": il suo capitolo precedente (molto vecchio) non deve contare
    expect(pageCoverage([card("1", [undefined, 5]), card("2", [900, 800]), card("3", [700])])).toBe(700);
    expect(pageCoverage([card("1", [undefined, 5])])).toBeUndefined();
  });

  it("unisce senza doppioni, il feed vince, dal più recente", () => {
    const rss: Release = { seriesId: "1", slug: "s1", seriesTitle: "A", chapterId: "c1", chapterTitle: "Capitolo 1", date: 500, cover: "", genres: ["Azione"] };
    const page: Release = { ...rss, date: 499, genres: [] };
    const older: Release = { ...rss, chapterId: "c0", date: 100, genres: [] };
    expect(mergeReleases([rss], [page, older]).map((r) => [r.chapterId, r.date])).toEqual([
      ["c1", 500],
      ["c0", 100],
    ]);
  });
});
