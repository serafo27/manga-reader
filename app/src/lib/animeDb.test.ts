import { describe, expect, it } from "vitest";
import type { Anime } from "./animesaturn";
import { nextEpisode, type WatchRecord } from "./animeDb";

const anime: Anime = {
  id: "x-AAAAA",
  title: "X",
  cover: "",
  plot: "",
  genres: [],
  episodes: ["ep-1", "ep-2", "ep-3", "ep-4"].map((id) => ({ id, label: id.slice(3) })),
};
const watch = (watched: string[], lastEpisode: string): WatchRecord => ({ animeId: anime.id, watched, lastEpisode, updatedAt: 0 });

describe("prossimo episodio", () => {
  it("senza storia è il primo", () => {
    expect(nextEpisode(anime, undefined)?.id).toBe("ep-1");
  });

  it("è il primo non visto dopo l'ultimo aperto", () => {
    expect(nextEpisode(anime, watch(["ep-1", "ep-2", "ep-3"], "ep-2"))?.id).toBe("ep-4");
  });

  it("se dopo sono tutti visti, torna al primo rimasto indietro", () => {
    expect(nextEpisode(anime, watch(["ep-1", "ep-3", "ep-4"], "ep-4"))?.id).toBe("ep-2");
  });

  it("finiti tutti, non ce n'è", () => {
    expect(nextEpisode(anime, watch(["ep-1", "ep-2", "ep-3", "ep-4"], "ep-4"))).toBeUndefined();
  });
});
