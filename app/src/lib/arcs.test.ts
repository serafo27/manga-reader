import { describe, expect, it } from "vitest";
import { builtinArcs, groupByArcs } from "./arcs";
import type { Series } from "./mangaworld";

const ch = (n: number | null, id = String(n)) => ({ id, title: n === null ? "Extra" : `Capitolo ${n}`, number: n });
const series = (nums: (number | null)[]): Series =>
  ({ id: "1", slug: "x", title: "Hunter x Hunter", cover: "", plot: "", altTitles: "", genres: [], volumes: [{ name: "Volume 01", chapters: nums.map((n, i) => ch(n, `c${i}`)) }] }) as Series;

describe("saghe", () => {
  it("trova l'elenco pronto dal titolo, anche scritto diverso", () => {
    expect(builtinArcs({ title: "Hunter x Hunter", altTitles: "" })?.[0].name).toBe("Esame per Hunter");
    expect(builtinArcs({ title: "Qualcosa", altTitles: "One Piece, ワンピース" })?.length).toBeGreaterThan(30);
  });

  it("divide i capitoli: i senza numero restano col precedente, i vuoti spariscono", () => {
    const g = groupByArcs(series([1, 2, null, 5, 6, 9]), [
      { name: "A", start: 1 },
      { name: "Vuota", start: 3 },
      { name: "B", start: 5 },
      { name: "C", start: 9 },
    ]);
    expect(g.map((x) => [x.name, x.chapters.map((c) => c.id).join(","), x.from, x.to, x.last])).toEqual([
      ["A", "c0,c1,c2", 1, 2, false],
      ["B", "c3,c4", 5, 6, false],
      ["C", "c5", 9, 9, true],
    ]);
  });
});

describe("elenco pronto delle saghe", () => {
  it("riconosce i titoli di MangaWorld e quelli inglesi", () => {
    for (const t of ["Naruto", "Dragon Ball", "Boku no Hero Academia", "My Hero Academia", "Jujutsu Kaisen", "Kimetsu no Yaiba", "Shingeki no Kyojin", "Attack on Titan", "Chainsaw Man", "Berserk", "Fairy Tail", "Black Clover", "Hagane no Renkinjutsushi", "One Punch-Man", "One Punch Man"]) {
      expect(builtinArcs({ title: t, altTitles: "" }), t).toBeDefined();
    }
    expect(builtinArcs({ title: "Fairy Tail Zero", altTitles: "" })).toBeUndefined();
  });

  it("ogni elenco parte dall'inizio e sale sempre", () => {
    for (const t of ["Naruto", "Dragon Ball", "Boku no Hero Academia", "Jujutsu Kaisen", "Kimetsu no Yaiba", "Shingeki no Kyojin", "Chainsaw Man", "Berserk", "Fairy Tail", "Black Clover", "Hagane no Renkinjutsushi", "One Piece", "Hunter x Hunter", "One Punch Man"]) {
      const a = builtinArcs({ title: t, altTitles: "" })!;
      expect(a[0].start, t).toBeLessThanOrEqual(1);
      for (let i = 1; i < a.length; i++) expect(a[i].start, `${t}: ${a[i].name}`).toBeGreaterThan(a[i - 1].start);
    }
  });

  it("Berserk: il prologo 00.01–00.08 è il Guerriero nero, da 00.09 l'Epoca d'oro", () => {
    const g = groupByArcs(
      { id: "b", slug: "b", title: "Berserk", cover: "", plot: "", altTitles: "", genres: [], volumes: [{ name: "Volume 01", chapters: [0.01, 0.08, 0.09, 0.16, 1, 95].map((n) => ({ id: String(n), title: `Capitolo ${n}`, number: n })) }] } as Series,
      builtinArcs({ title: "Berserk", altTitles: "" })!,
    );
    expect(g.map((x) => [x.name, x.chapters.length])).toEqual([
      ["Il guerriero nero", 2],
      ["L'epoca d'oro", 3],
      ["La condanna", 1],
    ]);
  });
});
