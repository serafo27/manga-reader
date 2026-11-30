import { describe, expect, it } from "vitest";
import { CardDater, cardsToReleases, mergeReleases, pageCoverage, preferredRelease } from "./releases";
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

  it("le schede solo 'Nuovo' fuori dal feed prendono la data della scheda successiva, anche nella pagina dopo", () => {
    const known = new Map([["a-0", 1000]]);
    const dater = new CardDater(known);
    // a: nel feed; b: solo "Nuovo"; c: solo "Nuovo", la data arriva con la pagina successiva
    const first = dater.add([card("a", [undefined]), card("b", [undefined, 50]), card("c", [undefined])]);
    expect(first.map((r) => [r.chapterId, r.date, !!r.approx])).toEqual([["a-0", 1000, false]]);
    const second = dater.add([card("d", [800, 700])]);
    expect(second.map((r) => [r.chapterId, r.date, !!r.approx])).toEqual([
      ["b-0", 800, true],
      ["b-1", 50, false],
      ["c-0", 800, true],
      ["d-0", 800, false],
      ["d-1", 700, false],
    ]);
  });

  it("le schede 'Nuovo' usano l'ora scritta nell'id, se sta tra le schede vicine", () => {
    const id = (t: number) => Math.floor(t / 1000).toString(16).padStart(8, "0") + "0".repeat(16);
    const T = Date.parse("2026-11-29T12:00:00Z");
    const dater = new CardDater(new Map([["a-0", T]]));
    const nuovo = (sid: string, t: number): LatestCard => ({ ...card(sid, [undefined]), chapters: [{ id: id(t), title: "Capitolo 5" }] });
    const out = dater.add([
      card("a", [undefined]),
      nuovo("b", T - 3600_000), // un'ora prima: dentro i limiti, ora vera
      nuovo("c", T + 3600_000), // dopo la scheda precedente: impossibile, si tiene al limite e non si mostra l'ora
      card("d", [T - 7200_000]),
    ]);
    const b = out.find((r) => r.seriesId === "b")!;
    const c = out.find((r) => r.seriesId === "c")!;
    expect([b.date, !!b.approx]).toEqual([T - 3600_000, false]);
    expect([c.date, !!c.approx]).toEqual([T, true]);
  });

  it("un capitolo inglese compare solo se la serie non ha l'italiano", () => {
    expect(preferredRelease("it", ["it", "en"], ["it", "en"])).toBe(true);
    expect(preferredRelease("en", ["it", "en"], ["it", "en"])).toBe(false);
    expect(preferredRelease("en", ["en", "fr"], ["it", "en"])).toBe(true);
    expect(preferredRelease("en", undefined, ["it", "en"])).toBe(true);
    expect(preferredRelease("es", ["en", "es"], ["it", "en", "es"])).toBe(false);
  });
});
