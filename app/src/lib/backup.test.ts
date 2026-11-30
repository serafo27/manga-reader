import { describe, expect, it } from "vitest";
import { backupFileName, mergeAnime, mergePosition, mergeProgress, mergeSeries, mergeWatch, parseBackup } from "./backup";
import type { PositionRecord, ProgressRecord, SeriesRecord } from "./db";

const series = (over: Partial<SeriesRecord> = {}): SeriesRecord => ({
  id: "1",
  series: { id: "1", slug: "s", title: "Serie", cover: "", plot: "", altTitles: "", genres: [], volumes: [] },
  inLibrary: false,
  fetchedAt: 100,
  ...over,
});

const progress = (over: Partial<ProgressRecord> = {}): ProgressRecord => ({
  seriesId: "1",
  chapterId: "c1",
  page: 0,
  pageCount: 10,
  updatedAt: 100,
  read: [],
  ...over,
});

describe("parseBackup", () => {
  const valid = {
    app: "tankobon",
    version: 1,
    exportedAt: "2026-11-28T10:00:00.000Z",
    series: [series({ inLibrary: true })],
    progress: [progress({ read: ["c0"] })],
    positions: [{ chapterId: "c1", seriesId: "1", page: 3, pageCount: 10, updatedAt: 100 }],
    bookmarks: [],
    settings: { "tankobon.libraryView": "list", "tankobon.config": "{\"token\":\"segreto\"}" },
  };

  it("legge un backup valido", () => {
    const b = parseBackup(JSON.stringify(valid));
    expect(b.series).toHaveLength(1);
    expect(b.progress[0].read).toEqual(["c0"]);
    expect(b.positions[0].page).toBe(3);
  });

  it("non importa mai la configurazione del proxy, anche se il file la contiene", () => {
    expect(parseBackup(JSON.stringify(valid)).settings).toEqual({ "tankobon.libraryView": "list" });
  });

  it("scarta le voci malformate e tiene le altre", () => {
    const b = parseBackup(JSON.stringify({ ...valid, progress: [progress(), { seriesId: 1 }, null, "x"] }));
    expect(b.progress).toHaveLength(1);
  });

  it("rifiuta file che non sono backup o di una versione futura", () => {
    expect(() => parseBackup("non json")).toThrow(/non riesco a leggerlo/);
    expect(() => parseBackup(JSON.stringify({ app: "altro" }))).toThrow(/non è un backup/);
    expect(() => parseBackup(JSON.stringify({ ...valid, version: 99 }))).toThrow(/più nuova/);
  });
});

describe("unione con i dati presenti", () => {
  it("una serie resta in libreria se lo è in una delle due copie", () => {
    const merged = mergeSeries(series({ inLibrary: true, addedAt: 50 }), series({ inLibrary: false, fetchedAt: 200 }));
    expect(merged.inLibrary).toBe(true);
    expect(merged.addedAt).toBe(50);
    expect(merged.fetchedAt).toBe(200);
  });

  it("il punto di lettura più recente vince e i capitoli letti si sommano", () => {
    const local = progress({ chapterId: "c5", page: 4, updatedAt: 300, read: ["c1", "c2"] });
    const incoming = progress({ chapterId: "c3", page: 9, updatedAt: 200, read: ["c2", "c3"] });
    const merged = mergeProgress(local, incoming);
    expect(merged.chapterId).toBe("c5");
    expect(merged.page).toBe(4);
    expect([...merged.read].sort()).toEqual(["c1", "c2", "c3"]);
  });

  it("per ogni capitolo vince la pagina raggiunta più di recente", () => {
    const pos = (page: number, updatedAt: number): PositionRecord => ({
      chapterId: "c1",
      seriesId: "1",
      page,
      pageCount: 10,
      updatedAt,
    });
    expect(mergePosition(pos(2, 100), pos(7, 200)).page).toBe(7);
    expect(mergePosition(pos(2, 300), pos(7, 200)).page).toBe(2);
    expect(mergePosition(undefined, pos(7, 200)).page).toBe(7);
  });
});

it("il nome del file contiene la data", () => {
  expect(backupFileName(new Date("2026-11-28T10:00:00Z"))).toBe("tankobon-backup-2026-11-28.json");
});

describe("anime nel backup", () => {
  const anime = { id: "x-AAAAA", title: "X", cover: "", plot: "", genres: [], episodes: [{ id: "ep-1", label: "1" }] };
  const base = { app: "tankobon", version: 1, series: [], progress: [], positions: [], bookmarks: [], settings: {} };

  it("i backup di prima, senza anime, si leggono lo stesso", () => {
    const b = parseBackup(JSON.stringify(base));
    expect(b.anime).toEqual([]);
    expect(b.animeWatch).toEqual([]);
  });

  it("legge lista ed episodi visti, scartando le voci malformate", () => {
    const b = parseBackup(
      JSON.stringify({
        ...base,
        anime: [{ id: "x-AAAAA", anime, inList: true, fetchedAt: 1 }, { id: "y" }],
        animeWatch: [{ animeId: "x-AAAAA", watched: ["ep-1"], lastEpisode: "ep-1", updatedAt: 1 }, { animeId: 2 }],
      }),
    );
    expect(b.anime).toHaveLength(1);
    expect(b.animeWatch).toHaveLength(1);
  });

  it("unisce: resta in lista se lo è in una copia, gli episodi visti si sommano", () => {
    const local = { id: "x-AAAAA", anime, inList: true, addedAt: 5, fetchedAt: 10 };
    const incoming = { id: "x-AAAAA", anime: { ...anime, title: "Nuovo" }, inList: false, fetchedAt: 20 };
    expect(mergeAnime(local, incoming)).toMatchObject({ inList: true, addedAt: 5, anime: { title: "Nuovo" } });
    const w = mergeWatch(
      { animeId: "x-AAAAA", watched: ["ep-1"], lastEpisode: "ep-1", updatedAt: 10 },
      { animeId: "x-AAAAA", watched: ["ep-2"], lastEpisode: "ep-2", updatedAt: 5 },
    );
    expect(w).toMatchObject({ lastEpisode: "ep-1", watched: ["ep-1", "ep-2"] });
  });
});
