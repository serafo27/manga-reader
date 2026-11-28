import { expect, it } from "vitest";
import { addedChapters } from "./db";
import type { Series } from "./mangaworld";

const series = (...ids: string[]): Series => ({
  id: "1",
  slug: "s",
  title: "S",
  cover: "",
  plot: "",
  altTitles: "",
  genres: [],
  volumes: [{ name: "Volume 01", chapters: ids.map((id) => ({ id, title: id, number: null })) }],
});

it("trova i capitoli comparsi rispetto alla copia salvata", () => {
  expect(addedChapters(series("a", "b"), series("a", "b", "c", "d"))).toEqual(["c", "d"]);
  expect(addedChapters(series("a", "b"), series("a", "b"))).toEqual([]);
});

it("la prima volta che si salva una serie non c'è niente di nuovo", () => {
  expect(addedChapters(undefined, series("a", "b"))).toEqual([]);
});
