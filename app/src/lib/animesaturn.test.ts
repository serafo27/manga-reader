import { describe, expect, it } from "vitest";
import { episodeWatchUrl, parseAnime, parseAnimeLink, parseAnimeSearch, parseEpisodes, searchUrl } from "./animesaturn";

// Frammenti che riproducono il markup di AnimeSaturn (novembre 2026)
const doc = (html: string) => new DOMParser().parseFromString(html, "text/html");

const SEARCH = `
<section><div class="rail">
  <a href="/anime/frieren-beyond-journey-s-end-QEd4Q" class="ac group">
    <div class="ac__poster">
      <img src="https://img.saturncdn.net/static/images/locandine/kbcPv.jpg" alt="Frieren: Beyond Journey&#039;s End">
      <div class="ac__topbar"><span class="ac__type-badge">TV</span><span></span></div>
      <span class="ac__score">
                8.91            </span>
    </div>
    <div class="ac__caption">
      <h3 class="ac__title">Frieren: Beyond Journey&#039;s End</h3>
      <p class="ac__sub">29 Settembre 2023 &middot; 28 ep</p>
    </div>
  </a>
  <a href="/anime/frieren-beyond-journey-s-end-ita-JVrzc" class="ac group">
    <div class="ac__poster">
      <img src="https://img.saturncdn.net/static/images/locandine/kbcPv.jpg" alt="x">
      <div class="ac__topbar"><span class="ac__type-badge">TV</span><span class="ac__dub-badge">DUB</span></div>
    </div>
    <div class="ac__caption"><h3 class="ac__title">Frieren: Beyond Journey&#039;s End (ITA)</h3></div>
  </a>
  <a href="/anime/frieren-beyond-journey-s-end-QEd4Q" class="ac group"><h3 class="ac__title">Doppione</h3></a>
  <a href="/anime/random" class="ac">Non è un anime</a>
</div></section>`;

const ANIME = `
<script type="application/ld+json">{"@context":"https:\\/\\/schema.org","@type":"TVSeries","name":"Frieren: Beyond Journey's End (ITA)","alternateName":"Sousou no Frieren (ITA)","image":"https:\\/\\/img.saturncdn.net\\/copertine\\/full.jpg","description":"Tagliata…","genre":["Avventura","Fantasy"],"datePublished":"2023","aggregateRating":{"@type":"AggregateRating","ratingValue":8.51}}</script>
<section class="anime-hero"><img src="https://img.saturncdn.net/background/5096.jpg" class="anime-hero__bg"></section>
<aside><div class="ag-poster anime-poster-card"><img src="https://img.saturncdn.net/locandine/kbcPv.jpg"></div>
  <a href="/filter?states=1" class="flex"><span class="text-ink-dim">Stato</span><span class="flex"><span class="font-semibold text-brand">Finito</span></span></a>
  <a href="/filter?types=1" class="flex"><span class="text-ink-dim">Tipo</span><span class="flex"><span class="font-medium text-brand">TV</span></span></a>
</aside>
<div class="ag-main"><header class="ag-headwrap"><div class="ag-head">
  <h1 class="text-2xl">
      Frieren: Beyond Journey&#039;s End (ITA)
  </h1>
  <p class="mt-1">Sousou no Frieren (ITA)</p>
</div></header>
<section class="ag-story"><h2>Trama</h2><div class="story-clip">
  Il re dei demoni è stato sconfitto.
  Il party si scioglie.
</div></section>
<section class="ag-episodes">
  <div x-show="active === 0">
    <a href="/episode/frieren-beyond-journey-s-end-ita-JVrzc/ep-1" class="ep-tile" title="Episodio 1">
      1    <span class="ep-seen" aria-hidden="true"><svg></svg></span>
    </a>
    <a href="/episode/frieren-beyond-journey-s-end-ita-JVrzc/ep-2" class="ep-tile">2</a>
    <a href="/episode/frieren-beyond-journey-s-end-ita-JVrzc/ep-2" class="ep-tile">2</a>
  </div>
  <div x-show="active === 1">
    <a href="/episode/frieren-beyond-journey-s-end-ita-JVrzc/ep-12.5" class="ep-tile">12.5</a>
    <a href="/episode/altro-anime-AAAAA/ep-1" class="ep-tile">1</a>
  </div>
</section></div>`;

describe("ricerca", () => {
  it("legge le schede dei risultati, senza doppioni né link non validi", () => {
    const items = parseAnimeSearch(doc(SEARCH));
    expect(items).toEqual([
      {
        id: "frieren-beyond-journey-s-end-QEd4Q",
        title: "Frieren: Beyond Journey's End",
        cover: "https://img.saturncdn.net/static/images/locandine/kbcPv.jpg",
        type: "TV",
        dub: false,
        rating: "8.91",
        meta: "29 Settembre 2023 · 28 ep",
      },
      {
        id: "frieren-beyond-journey-s-end-ita-JVrzc",
        title: "Frieren: Beyond Journey's End (ITA)",
        cover: "https://img.saturncdn.net/static/images/locandine/kbcPv.jpg",
        type: "TV",
        dub: true,
        rating: undefined,
        meta: undefined,
      },
    ]);
  });

  it("costruisce l'indirizzo della ricerca", () => {
    expect(searchUrl("  one piece ")).toBe("https://www.animesaturn.net/filter?key=one%20piece");
  });
});

describe("scheda", () => {
  const anime = parseAnime(doc(ANIME), "frieren-beyond-journey-s-end-ita-JVrzc");

  it("prende titolo, trama completa e dettagli", () => {
    expect(anime.title).toBe("Frieren: Beyond Journey's End (ITA)");
    expect(anime.altTitle).toBe("Sousou no Frieren (ITA)");
    expect(anime.plot).toBe("Il re dei demoni è stato sconfitto. Il party si scioglie.");
    expect(anime.cover).toBe("https://img.saturncdn.net/locandine/kbcPv.jpg");
    expect(anime.banner).toBe("https://img.saturncdn.net/background/5096.jpg");
    expect(anime.genres).toEqual(["Avventura", "Fantasy"]);
    expect(anime).toMatchObject({ type: "TV", status: "Finito", year: "2023", rating: "8.51", dub: true });
  });

  it("elenca gli episodi di tutti i gruppi, in ordine e senza doppioni", () => {
    expect(anime.episodes).toEqual([
      { id: "ep-1", label: "1" },
      { id: "ep-2", label: "2" },
      { id: "ep-12.5", label: "12.5" },
    ]);
  });

  it("senza tessere degli episodi la lista è vuota", () => {
    expect(parseEpisodes(doc("<p>niente</p>"), "x-AAAAA")).toEqual([]);
  });
});

describe("indirizzi", () => {
  it("riconosce i link del sito su qualunque dominio", () => {
    expect(parseAnimeLink("https://www.animesaturn.net/anime/one-piece-YPfyN")).toBe("one-piece-YPfyN");
    expect(parseAnimeLink("animesaturn.cx/anime/one-piece-YPfyN/ep-3")).toBe("one-piece-YPfyN");
    expect(parseAnimeLink("https://www.animesaturn.net/episode/one-piece-YPfyN/ep-3")).toBe("one-piece-YPfyN");
    expect(parseAnimeLink("one piece")).toBeNull();
  });

  it("porta alla pagina del player sul sito", () => {
    expect(episodeWatchUrl("one-piece-YPfyN", "ep-3")).toBe("https://www.animesaturn.net/anime/one-piece-YPfyN/ep-3");
  });
});
