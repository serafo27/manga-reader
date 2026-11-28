import { expect, it } from "vitest";
import { chaptersAhead } from "./autoDownload";
import type { Series } from "./mangaworld";

const series: Series = {
  id: "1",
  slug: "s",
  title: "S",
  cover: "",
  plot: "",
  altTitles: "",
  genres: [],
  volumes: [
    { name: "V1", chapters: ["a", "b", "c"].map((id) => ({ id, title: id, number: null })) },
    { name: "V2", chapters: ["d", "e", "f"].map((id) => ({ id, title: id, number: null })) },
  ],
};

it("prende i prossimi capitoli non letti, anche dal volume dopo", () => {
  expect(chaptersAhead(series, "b", new Set(["d"]), 3).map((c) => c.id)).toEqual(["c", "e", "f"]);
});

it("spento o alla fine della serie non prende nulla", () => {
  expect(chaptersAhead(series, "b", new Set(), 0)).toEqual([]);
  expect(chaptersAhead(series, "f", new Set(), 5)).toEqual([]);
});
