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
