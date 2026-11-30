import { afterEach, describe, expect, it } from "vitest";
import { imageSrc, mdCover, parseMdChapter, parseMdManga } from "./mangadex";

// Risposte di MangaDex ridotte all'essenziale (novembre 2026)
const SOLO = {
  id: "32d76d19-8a05-4db0-9fc2-e0b0648fe9d0",
  type: "manga",
  attributes: {
    title: { "ko-ro": "Na Honjaman Level-Up" },
    altTitles: [{ en: "Solo Leveling" }, { en: "I Alone Level-Up" }, { ko: "나 혼자만 레벨업" }] as Record<string, string>[],
    description: { en: "E-class hunter Jinwoo Sung…" },
    originalLanguage: "ko",
    status: "completed",
    year: 2018,
    tags: [
      { attributes: { name: { en: "Action" }, group: "genre" } },
      { attributes: { name: { en: "Monsters" }, group: "theme" } },
      { attributes: { name: { en: "Adventure" }, group: "genre" } },
    ],
    availableTranslatedLanguages: ["it", "en", null],
  },
  relationships: [
    { id: "a1", type: "author", attributes: { name: "Chugong" } },
    { id: "c1", type: "cover_art", attributes: { fileName: "e90b.jpg" } },
  ],
};

describe("parseMdManga", () => {
  it("usa il titolo inglese quando il principale è traslitterato, e tiene gli altri per abbinare", () => {
    const m = parseMdManga(SOLO);
    expect(m).toMatchObject({
      id: SOLO.id,
      title: "Solo Leveling",
      type: "Manhwa",
      status: "Finito",
      year: 2018,
      genres: ["Azione", "Avventura"],
      author: "Chugong",
      cover: "https://uploads.mangadex.org/covers/32d76d19-8a05-4db0-9fc2-e0b0648fe9d0/e90b.jpg.256.jpg",
      languages: ["it", "en"],
    });
    expect(m.altTitles).toEqual(["Na Honjaman Level-Up", "I Alone Level-Up", "나 혼자만 레벨업"]);
  });
});

describe("parseMdChapter", () => {
  const base = { id: "ch1", type: "chapter", relationships: [{ id: "g", type: "scanlation_group", attributes: { name: "Gruppo X" } }] };

  it("legge numero, lingua, gruppo e data", () => {
    const c = parseMdChapter({
      ...base,
      attributes: { chapter: "12.5", volume: "2", translatedLanguage: "it", pages: 20, readableAt: "2026-11-28T10:00:00+00:00" },
    });
    expect(c).toEqual({
      id: "ch1",
      number: 12.5,
      title: "Capitolo 12.5",
      volume: "2",
      lang: "it",
      group: "Gruppo X",
      date: Date.parse("2026-11-28T10:00:00Z"),
      pages: 20,
    });
  });

  it("scarta i capitoli che sono solo link a siti ufficiali o senza pagine", () => {
    expect(parseMdChapter({ ...base, attributes: { chapter: "1", volume: null, translatedLanguage: "en", pages: 0, externalUrl: "https://x" } })).toBeNull();
    expect(parseMdChapter({ ...base, attributes: { chapter: "1", volume: null, translatedLanguage: "en", pages: 0 } })).toBeNull();
  });

  it("senza numero è un oneshot", () => {
    const c = parseMdChapter({ ...base, attributes: { chapter: null, volume: null, translatedLanguage: "en", pages: 30 } });
    expect([c?.number, c?.title]).toEqual([null, "Oneshot"]);
  });
});

describe("imageSrc", () => {
  afterEach(() => localStorage.clear());

  it("fa passare dal proxy solo le immagini di MangaDex, col token nell'indirizzo", () => {
    localStorage.setItem("tankobon.config", JSON.stringify({ proxyUrl: "https://p.example", token: "abc" }));
    const cover = mdCover("m1", "f.jpg");
    expect(imageSrc(cover)).toBe(`https://p.example/fetch?url=${encodeURIComponent(cover)}&t=abc`);
    expect(imageSrc("https://x1.abc.mangadex.network/data/h/1.png")).toContain("https://p.example/fetch?url=");
    expect(imageSrc("https://cdn.mangaworld.me/a.jpg")).toBe("https://cdn.mangaworld.me/a.jpg");
  });
});
