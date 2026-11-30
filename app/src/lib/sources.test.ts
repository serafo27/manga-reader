import { describe, expect, it } from "vitest";
import type { MdChapter, MdManga } from "./mangadex";
import type { Series } from "./mangaworld";
import { allChapters } from "./mangaworld";
import { combine, normTitle, sameSeries, slugify } from "./sources";

const mw: Series = {
  id: "2144",
  slug: "solo-leveling",
  title: "Solo Leveling",
  cover: "c",
  plot: "",
  altTitles: "Na Honjaman Level Up, I Alone Level Up",
  genres: ["Azione"],
  year: "2018",
  volumes: [
    { name: "Volume 01", chapters: [1, 2, 3].map((n) => ({ id: `w${n}`, title: `Capitolo ${n}`, number: n })) },
    { name: "Volume 02", chapters: [5].map((n) => ({ id: `w${n}`, title: `Capitolo ${n}`, number: n })) },
  ],
};
const manga: MdManga = { id: "u1", title: "Solo Leveling", altTitles: ["Na Honjaman Level-Up"], description: "", genres: [], cover: "", languages: [], year: 2018 };
const ch = (id: string, number: number | null, lang: string, date = 1, volume: string | null = null): MdChapter => ({
  id,
  number,
  title: number === null ? "Oneshot" : `Capitolo ${number}`,
  volume,
  lang,
  date,
  pages: 10,
});
// MangaDex: il 3 in inglese e in italiano, il 4 solo in inglese (manca su MangaWorld), il 6 in italiano
const mdChapters = [ch("a3", 3, "en"), ch("b3", 3, "it"), ch("a4", 4, "en", 1, "1"), ch("a6", 6, "it", 1, "2"), ch("a6b", 6, "it", 5, "2")];

const pick = (s: Series) => allChapters(s).map((c) => `${c.number}:${c.lang}:${c.source}`);

describe("abbinamento", () => {
  it("normalizza i titoli e riconosce la stessa serie (titolo alternativo, anno ±1)", () => {
    expect(normTitle("Na Honjaman Level-Up!")).toBe(normTitle("NA HONJAMAN LEVEL UP"));
    expect(sameSeries(mw, manga)).toBe(true);
    expect(sameSeries(mw, { ...manga, year: 2024 })).toBe(false);
    expect(sameSeries(mw, { ...manga, title: "Solo Max-Level Newbie", altTitles: [] })).toBe(false);
  });

  it("fa slug leggibili", () => {
    expect(slugify("Omniscient Reader's Viewpoint!")).toBe("omniscient-reader-s-viewpoint");
  });
});

describe("unione dei capitoli", () => {
  const ids = { id: "2144", slug: "solo-leveling" };

  it("automatica: lingua preferita per numero, a parità MangaWorld, i buchi riempiti da MangaDex nel volume giusto", () => {
    const s = combine(mw, { manga, chapters: mdChapters }, "auto", ["it", "en"], ids);
    expect(pick(s)).toEqual(["1:it:mw", "2:it:mw", "3:it:mw", "4:en:md", "5:it:mw", "6:it:md"]);
    expect(s.volumes.map((v) => v.name)).toEqual(["Volume 01", "Volume 02"]);
    expect(s.langCounts).toEqual({ it: 5, en: 1 });
    expect(s.sources).toEqual({ mw: true, md: "u1" });
    // Del 6 si prende la versione più recente
    expect(allChapters(s).find((c) => c.number === 6)?.id).toBe("md-a6b");
  });

  it("solo MangaWorld o solo MangaDex", () => {
    expect(pick(combine(mw, { manga, chapters: mdChapters }, "mw", ["it", "en"], ids))).toEqual(["1:it:mw", "2:it:mw", "3:it:mw", "5:it:mw"]);
    expect(pick(combine(mw, { manga, chapters: mdChapters }, "md", ["it", "en"], ids))).toEqual(["3:it:md", "4:en:md", "6:it:md"]);
  });

  it("solo italiano: niente capitoli inglesi", () => {
    expect(pick(combine(mw, { manga, chapters: mdChapters }, "auto", ["it"], ids))).toEqual(["1:it:mw", "2:it:mw", "3:it:mw", "5:it:mw", "6:it:md"]);
  });

  it("serie solo su MangaDex: dati e capitoli da lì", () => {
    const s = combine(undefined, { manga, chapters: mdChapters }, "md", ["it", "en"], { id: "md-u1", slug: "solo-leveling" });
    expect([s.id, s.title, s.year]).toEqual(["md-u1", "Solo Leveling", "2018"]);
    expect(s.volumes.map((v) => v.name)).toEqual(["Volume 01", "Volume 02", "Capitoli"]);
    expect(allChapters(s)[0].date).toMatch(/^1 Gennaio 1970$/);
  });
});

describe("ricerca unica", () => {
  const md = (id: string, title: string, langs: string[], alt: string[] = []): MdManga => ({ id, title, altTitles: alt, description: "", genres: [], cover: "", languages: langs });
  it("una serie su entrambe compare una volta; quelle solo su MangaDex in fondo, se c'entrano col testo cercato", async () => {
    const { mergeResults } = await import("./sources");
    const out = mergeResults(
      [{ id: "1", slug: "berserk", title: "Berserk", cover: "" }],
      [md("a", "Berserk", ["en", "it"]), md("b", "Berserk Gaiden", ["en"]), md("c", "I Violently Level Up", ["en"]), md("d", "Solo", ["fr"])],
      ["it", "en"],
      "berserk",
    );
    expect(out.map((r) => [r.id, r.langs.join(","), r.sources.join(",")])).toEqual([
      ["1", "it,en", "mw,md"],
      ["md-b", "en", "md"],
    ]);
  });

  it("nei generi le serie solo di MangaDex si intercalano, i doppioni no", async () => {
    const { interleaveResults } = await import("./sources");
    const mw = (id: string, title: string) => ({ id, slug: id, title, cover: "" });
    const out = interleaveResults(
      [
        { mw: [mw("1", "Berserk"), mw("2", "Vagabond"), mw("3", "Monster")], md: [md("a", "Solo Leveling", ["en"]), md("b", "Berserk", ["it", "en"])] },
        { mw: [mw("4", "Kingdom")], md: [md("c", "Mob Psycho", ["it"]), md("d", "Vagabond", ["en"]), md("a", "Solo Leveling", ["en"])] },
      ],
      ["it", "en"],
      new Map([["a", 8.456]]),
    );
    expect(out.map((r) => [r.id, r.sources.join(","), r.rating ?? ""])).toEqual([
      ["1", "mw,md", ""],
      ["2", "mw,md", ""],
      ["md-a", "md", "8.46"],
      ["3", "mw", ""],
      ["4", "mw", ""],
      ["md-c", "md", ""],
    ]);
  });
});
