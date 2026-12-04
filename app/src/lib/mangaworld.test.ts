import { describe, expect, it } from "vitest";
import {
  allChapters,
  chapterNumber,
  parseChapterPages,
  parseSearch,
  parseSeries,
  parseSeriesLink,
  parseCollection,
  parseCollectionCards,
  parseHotChapters,
  parseLatest,
  parseReleases,
  parseTrending,
} from "./mangaworld";

// Frammenti che riproducono il markup di MangaWorld (novembre 2026)
const doc = (html: string) => new DOMParser().parseFromString(html, "text/html");

const SEARCH = `
<p class="filters-count">25 risultati trovati.</p>
<div class="archive-grid">
  <article class="card archive-card">
    <a class="card-cover" href="https://www.mangaworld.me/manga/2144/hunter-x-hunter"><img src="https://cdn.mangaworld.me/mangas/a.jpg?1"></a>
    <div class="card-body">
      <div class="card-tags"><a class="tag" href="#">Manga</a><a class="status" href="#">In pausa</a>
        <span class="rating-chip"><strong>9.26</strong></span></div>
      <h3 class="card-title"><a href="https://www.mangaworld.me/manga/2144/hunter-x-hunter">Hunter x Hunter</a></h3>
      <dl class="fact-list">
        <div><dt>Autore:</dt><dd><a href="#">TOGASHI Yoshihiro</a></dd></div>
        <div><dt>Generi:</dt><dd><a href="#">Avventura</a>, <a href="#">Azione</a>, <a href="#">Shounen</a></dd></div>
      </dl>
    </div>
  </article>
  <article class="card archive-card">
    <a class="card-cover" href="/manga/1940/the-first-hunter"><img src="/mangas/b.jpg"></a>
    <h3 class="card-title"><a href="/manga/1940/the-first-hunter">The First Hunter</a></h3>
  </article>
</div>
<nav class="pager"><a href="https://www.mangaworld.me/archive?keyword=hunter&amp;page=2">2</a></nav>`;

const SERIES = `
<div class="manga-cover"><img src="https://cdn.mangaworld.me/mangas/k.jpg"></div>
<div class="manga-info">
  <h1 class="manga-title display">Kingdom</h1>
  <p class="manga-alt"><strong>Titoli alternativi:</strong> キングダム, 王者天下</p>
  <a href="https://www.mangaworld.me/archive?genre=azione">Azione</a>
  <div class="rating"><p class="rating-score"><strong class="display">9.26</strong>/10</p></div>
  <dl class="fact-list manga-facts">
    <div><dt>Autore:</dt><dd><a href="#">HARA Yasuhisa</a></dd></div>
    <div><dt>Tipo:</dt><dd><a href="#">Manga</a></dd></div>
    <div><dt>Stato:</dt><dd><a href="#">In corso</a></dd></div>
    <div><dt>Anno di uscita:</dt><dd><a href="#">2006</a></dd></div>
  </dl>
</div>
<p class="manga-plot">Nella Cina dei Regni Combattenti…</p>
<div class="volume-list" data-chapters-list>
  <div class="volume">
    <div class="volume-row"><button class="volume-head"><span class="volume-name">Volume 02</span></button></div>
    <ul class="ch-list volume-chapters">
      <li class="ch-row" data-chapter="c4"><a class="ch" href="/manga/1683/kingdom/read/c4"><span class="ch-name">Capitolo 04</span><span class="ch-date">3 Gennaio 2021</span></a></li>
      <li class="ch-row" data-chapter="c3"><a class="ch" href="/manga/1683/kingdom/read/c3"><span class="ch-name">Capitolo 03</span></a></li>
    </ul>
  </div>
  <div class="volume">
    <div class="volume-row"><button class="volume-head"><span class="volume-name">Volume 01</span></button></div>
    <ul class="ch-list volume-chapters">
      <li class="ch-row" data-chapter="c2"><a class="ch" href="/manga/1683/kingdom/read/c2"><span class="ch-name">Capitolo 02</span></a></li>
      <li class="ch-row" data-chapter="c1"><a class="ch" href="/manga/1683/kingdom/read/c1"><span class="ch-name">Capitolo 01</span></a></li>
    </ul>
  </div>
</div>`;

describe("parseSearch", () => {
  it("legge le card, gli URL relativi e il numero di pagine", () => {
    const r = parseSearch(doc(SEARCH), 1);
    expect(r.total).toBe(25);
    expect(r.totalPages).toBe(2);
    expect(r.items).toEqual([
      {
        id: "2144",
        slug: "hunter-x-hunter",
        title: "Hunter x Hunter",
        cover: "https://cdn.mangaworld.me/mangas/a.jpg?1",
        type: "Manga",
        status: "In pausa",
        rating: "9.26",
        genres: ["Avventura", "Azione", "Shounen"],
      },
      { id: "1940", slug: "the-first-hunter", title: "The First Hunter", cover: "https://www.mangaworld.me/mangas/b.jpg" },
    ]);
  });
});

describe("parseSeries", () => {
  it("mette volumi e capitoli in ordine di lettura", () => {
    const s = parseSeries(doc(SERIES), "1683", "kingdom");
    expect(s.title).toBe("Kingdom");
    expect(s.altTitles).toBe("キングダム, 王者天下");
    expect(s.genres).toEqual(["Azione"]);
    expect([s.type, s.status, s.rating, s.author, s.year]).toEqual(["Manga", "In corso", "9.26", "HARA Yasuhisa", "2006"]);
    expect(s.volumes.map((v) => v.name)).toEqual(["Volume 01", "Volume 02"]);
    expect(allChapters(s).map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"]);
    expect(s.volumes[1].chapters[1]).toEqual({ id: "c4", title: "Capitolo 04", number: 4, date: "3 Gennaio 2021" });
  });

  it("raggruppa i capitoli senza volume", () => {
    const s = parseSeries(
      doc(`<h1 class="manga-title">X</h1><ul class="ch-list"><li class="ch-row" data-chapter="a"><a class="ch" href="/r"><span class="ch-name">Capitolo 1</span></a></li></ul>`),
      "1",
      "x",
    );
    expect(s.volumes).toEqual([{ name: "Capitoli", chapters: [{ id: "a", title: "Capitolo 1", number: 1, date: undefined }] }]);
  });

  it("rifiuta una pagina che non è una serie", () => {
    expect(() => parseSeries(doc("<p>404</p>"), "1", "x")).toThrow();
  });

  it("legge gli autori anche quando sono più di uno", () => {
    const many = SERIES.replace(
      '<dt>Autore:</dt><dd><a href="#">HARA Yasuhisa</a></dd>',
      '<dt>Autori:</dt><dd><a href="#">ISAYAMA Hajime</a>, <a href="#">SUZUKAZE Ryo</a></dd></div><div><dt>Artista:</dt><dd><a href="#">SHIKI Satoshi</a></dd>',
    );
    expect(parseSeries(doc(many), "3797", "x").author).toBe("ISAYAMA Hajime, SUZUKAZE Ryo");
  });
});

describe("parseChapterPages", () => {
  it("restituisce le pagine senza duplicati", () => {
    const pages = parseChapterPages(
      doc(`<img class="reader-page" src="https://cdn.mangaworld.me/1.jpg"><img class="reader-page" src="https://cdn.mangaworld.me/2.jpg"><img class="reader-page" src="https://cdn.mangaworld.me/1.jpg"><img class="logo" src="x.png">`),
    );
    expect(pages).toEqual(["https://cdn.mangaworld.me/1.jpg", "https://cdn.mangaworld.me/2.jpg"]);
  });
});

describe("helper", () => {
  it("ricava id e slug anche da un link a un capitolo", () => {
    expect(parseSeriesLink("https://www.mangaworld.me/manga/1683/kingdom/read/abc")).toEqual({ id: "1683", slug: "kingdom" });
    expect(parseSeriesLink("https://example.com")).toBeNull();
  });

  it("legge i numeri dei capitoli", () => {
    expect(chapterNumber("Capitolo 12.5")).toBe(12.5);
    expect(chapterNumber("Capitolo 007")).toBe(7);
    expect(chapterNumber("Extra")).toBeNull();
  });
});

const TOP_ITEM = (rank: number, id: number, slug: string, name: string, type: string, views: string, rating: string) => `
<li><a class="top-item" href="https://www.mangaworld.me/manga/${id}/${slug}">
  <span class="top-rank display" aria-hidden="true">${rank}</span>
  <span class="sr-only">Posizione ${rank}: </span>
  <span class="top-cover"><img src="https://cdn.mangaworld.me/mangas/${slug}.jpg?1" alt="${name}"></span>
  <span>
    <span class="top-name">${name}</span>
    <span class="top-meta">${type}</span>
    <span class="top-views"><svg class="icon"></svg><strong>${views}</strong> letture<span class="rating-chip"><svg class="icon"></svg><strong>${rating}</strong></span></span>
  </span>
</a></li>`;

const HOME = `
<section class="panel" aria-labelledby="top-title">
  <h2 class="panel-title display" id="top-title"><span>Manga del giorno</span> <a href="https://www.mangaworld.me/top">Più letti</a></h2>
  <div id="top-panel-day" role="tabpanel"><ol class="top-list">
    ${TOP_ITEM(1, 1708, "one-piece", "One Piece", "Manga", "37,7 mila", "9.34")}
    ${TOP_ITEM(2, 1972, "martial-peak", "Martial Peak", "Manhua", "10,1 mila", "8.70")}
  </ol></div>
  <div id="top-panel-month" role="tabpanel" hidden><ol class="top-list">
    ${TOP_ITEM(1, 1708, "one-piece", "One Piece", "Manga", "1,2 mln", "9.34")}
  </ol></div>
  <div id="top-panel-total" role="tabpanel" hidden><ol class="top-list"></ol></div>
</section>`;

describe("parseTrending", () => {
  it("legge le tre classifiche della homepage", () => {
    const t = parseTrending(doc(HOME));
    expect(t.day).toHaveLength(2);
    expect(t.day[1]).toEqual({
      id: "1972",
      slug: "martial-peak",
      title: "Martial Peak",
      rank: 2,
      cover: "https://cdn.mangaworld.me/mangas/martial-peak.jpg?1",
      type: "Manhua",
      views: "10,1 mila",
      rating: "8.70",
    });
    expect(t.month.map((s) => s.views)).toEqual(["1,2 mln"]);
    expect(t.total).toEqual([]);
  });

  it("segnala se il sito cambia e le classifiche spariscono", () => {
    expect(() => parseTrending(doc("<p>niente</p>"))).toThrow(/classifiche/);
  });
});

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
  <item>
    <title>The Siren: Becoming the Villain's Family - Capitolo 75</title>
    <link>https://www.mangaworld.me/manga/4100/the-siren/read/6b0b5d0bf51f1585190649d9?style=list</link>
    <pubDate>Sun, 29 Nov 2026 00:00:27 +0100</pubDate>
    <category>Manhwa</category><category>Fantasy</category><category>Romantico</category>
    <media:thumbnail url="https://cdn.mangaworld.me/mangas/a.jpg?1"/>
  </item>
  <item>
    <title>Spy x Family - Extra - Vol. 2 - Capitolo 3</title>
    <link>https://www.mangaworld.me/manga/12/spy-x-family/read/abc</link>
    <pubDate>Fri, 27 Nov 2026 19:10:28 +0100</pubDate>
    <category>Manga</category>
  </item>
  <item><title>Senza link</title><pubDate>Fri, 27 Nov 2026 19:10:28 +0100</pubDate></item>
</channel></rss>`;

describe("parseReleases", () => {
  const xml = new DOMParser().parseFromString(RSS, "application/xml");

  it("legge serie, capitolo, data, copertina, tipo e generi dal feed", () => {
    const [first] = parseReleases(xml);
    expect(first).toEqual({
      seriesId: "4100",
      slug: "the-siren",
      seriesTitle: "The Siren: Becoming the Villain's Family",
      chapterId: "6b0b5d0bf51f1585190649d9",
      chapterTitle: "Capitolo 75",
      date: Date.parse("2026-11-28T23:00:27Z"),
      cover: "https://cdn.mangaworld.me/mangas/a.jpg?1",
      type: "Manhwa",
      genres: ["Fantasy", "Romantico"],
    });
  });

  it("separa il titolo della serie dal primo pezzo che indica il capitolo e salta le voci senza link", () => {
    const list = parseReleases(xml);
    expect(list).toHaveLength(2);
    expect(list[1].seriesTitle).toBe("Spy x Family");
    expect(list[1].chapterTitle).toBe("Extra - Vol. 2 - Capitolo 3");
    expect(list[1].cover).toBe("");
  });
});

// Frammenti della homepage e delle raccolte (novembre 2026)
const HOME_PARTS = `
<article class="slide"><div class="slide-head"><p class="eyebrow"><span class="rank-pill">#01</span></p>
  <h3 class="slide-title"><a href="https://www.mangaworld.me/manga/1708/one-piece">One Piece</a></h3>
  <p class="slide-chapter"><span class="bar"></span>Capitolo 29</p><p class="slide-meta"><span>Manga</span><span>In corso</span></p></div>
  <ul class="hero-chips"><li><a href="#">Azione</a></li><li><a href="#">Avventura</a></li></ul>
  <span class="views"><strong>4,2 mila</strong> letture oggi</span><span class="rating-chip"><strong>9.34</strong></span>
  <a class="slide-cover" href="#"><img src="https://cdn.mangaworld.me/mangas/op.jpg"></a></article>
<section class="collection-row"><a class="poster collection-card" href="https://www.mangaworld.me/collections/per-chi-inizia">
  <span class="collection-covers"><img src="/mangas/a.jpg"><img src="/mangas/b.jpg"></span>
  <span class="poster-info"><span class="poster-title">Per chi inizia</span><span class="poster-meta">12 manga · I titoli da cui partire.</span></span></a></section>
<div id="latest-grid"><article class="card"><a class="card-cover" href="#"><img src="/mangas/c.png"></a>
  <div class="card-tags"><span class="tag">Manhwa</span></div>
  <h3 class="card-title"><a href="https://www.mangaworld.me/manga/2679/lee">Lee</a></h3>
  <ul class="ch-list">
    <li><a class="ch" href="https://www.mangaworld.me/manga/2679/lee/read/c141?style=list" title="Capitolo 141"><span class="badge-new">Nuovo</span></a></li>
    <li><a class="ch" href="https://www.mangaworld.me/manga/2679/lee/read/c140" title="Vol. 2 - Capitolo 140"><time class="ch-date" datetime="2026-09-05T17:32:18+02:00">05 set</time></a></li>
  </ul></article></div>`;

const COLLECTION = `<h1 class="page-title">Per chi inizia</h1><p class="page-lead">I titoli da cui partire.</p>
<p class="collection-intro">Non sai da dove cominciare?</p>
<div class="poster-grid collection-list"><a class="poster" href="https://www.mangaworld.me/manga/1708/one-piece"><img src="/mangas/op.jpg">
  <span class="rating-chip"><strong>9.35</strong></span><span class="poster-info"><span class="poster-title">One Piece</span><span class="poster-meta">Manga · 1997</span></span></a></div>
<section class="collection-more"><a class="poster collection-card" href="/collections/storie-cupe"><span class="poster-title">Storie cupe</span><span class="poster-meta">12 manga · Opere dure.</span></a></section>`;

describe("homepage", () => {
  const d = doc(HOME_PARTS);

  it("legge i capitoli di tendenza", () => {
    expect(parseHotChapters(d)).toEqual([
      {
        id: "1708",
        slug: "one-piece",
        title: "One Piece",
        cover: "https://cdn.mangaworld.me/mangas/op.jpg",
        rank: 1,
        chapterTitle: "Capitolo 29",
        type: "Manga",
        genres: ["Azione", "Avventura"],
        views: "4,2 mila",
        rating: "9.34",
      },
    ]);
  });

  it("tiene un solo capitolo di tendenza per serie, numerati di nuovo", () => {
    const slide = HOME_PARTS.slice(HOME_PARTS.indexOf("<article class=\"slide\""), HOME_PARTS.indexOf("</article>") + 10);
    const other = slide.replaceAll("1708/one-piece", "2003/one-punch-man").replace(">One Piece<", ">One Punch Man<");
    const hot = parseHotChapters(doc(slide + slide + other));
    expect(hot.map((h) => [h.id, h.rank])).toEqual([
      ["1708", 1],
      ["2003", 2],
    ]);
  });

  it("legge le schede delle raccolte", () => {
    expect(parseCollectionCards(d)).toEqual([
      {
        slug: "per-chi-inizia",
        title: "Per chi inizia",
        count: 12,
        description: "I titoli da cui partire.",
        covers: ["https://www.mangaworld.me/mangas/a.jpg", "https://www.mangaworld.me/mangas/b.jpg"],
      },
    ]);
  });

  it("legge gli ultimi capitoli: data quando c'è, niente data per quelli solo 'Nuovo'", () => {
    const [card] = parseLatest(d);
    expect(card).toMatchObject({ seriesId: "2679", slug: "lee", title: "Lee", type: "Manhwa", cover: "https://www.mangaworld.me/mangas/c.png" });
    expect(card.chapters).toEqual([
      { id: "c141", title: "Capitolo 141", date: undefined },
      { id: "c140", title: "Vol. 2 - Capitolo 140", date: Date.parse("2026-09-05T15:32:18Z") },
    ]);
  });
});

describe("parseCollection", () => {
  it("legge titolo, testi, serie e altre raccolte", () => {
    const c = parseCollection(doc(COLLECTION), "per-chi-inizia");
    expect([c.title, c.lead, c.intro]).toEqual(["Per chi inizia", "I titoli da cui partire.", "Non sai da dove cominciare?"]);
    expect(c.items).toEqual([
      { id: "1708", slug: "one-piece", title: "One Piece", cover: "https://www.mangaworld.me/mangas/op.jpg", type: "Manga", year: "1997", rating: "9.35" },
    ]);
    expect(c.more.map((m) => m.slug)).toEqual(["storie-cupe"]);
  });
});
