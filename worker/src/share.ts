// Anteprima dei link condivisi: /s/<id>/<slug> risponde con i meta tag Open Graph (titolo, trama,
// immagine) che leggono WhatsApp, Telegram e simili, e porta subito chi tocca il link alla serie
// nell'app. /s/<id>/<slug>/og.png è l'immagine dell'anteprima: copertina e dati della serie su
// sfondo scuro, 1200×630.
//
// Queste pagine sono aperte a tutti (le app di chat non hanno il token): mostrano solo titolo,
// copertina e trama di una serie, mai i capitoli.

import { ImageResponse } from "workers-og";

export interface ShareEnv {
  /** Indirizzo dell'app, dove portare chi apre il link (es. https://utente.github.io/manga-reader/) */
  APP_URL?: string;
}

interface Card {
  title: string;
  cover?: string;
  plot?: string;
  authors: string[];
  type?: string;
  status?: string;
  volumes?: string;
  rating?: string;
}

const MW_HOST = "https://www.mangaworld.me";
const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const MD_UA = "Tankobon/1.0 (lettore personale)";
const DAY = 60 * 60 * 24;

const ID_RE = /^(?:\d{1,9}|md-[0-9a-f-]{36})$/;
const SLUG_RE = /^[a-z0-9-]{0,160}$/;

/** /s/<id>/<slug>[/og.png]; altrimenti null */
export function matchShare(pathname: string): { id: string; slug: string; image: boolean } | null {
  const m = /^\/s\/([^/]+)(?:\/([^/]*))?(\/og\.png)?$/.exec(pathname);
  if (!m || !ID_RE.test(m[1]) || !SLUG_RE.test(m[2] ?? "")) return null;
  return { id: m[1], slug: m[2] ?? "", image: !!m[3] };
}

export async function share(request: Request, env: ShareEnv, ctx: ExecutionContext, target: { id: string; slug: string; image: boolean }): Promise<Response> {
  const cache = caches.default;
  const key = new Request(new URL(request.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;

  let res: Response;
  try {
    const card = await loadCard(target.id, target.slug);
    res = target.image ? await renderImage(card) : renderPage(card, target, request, env);
  } catch {
    // La serie non si legge (sito giù, id sbagliato): si porta comunque all'app, senza anteprima
    if (target.image) return new Response("Immagine non disponibile", { status: 404 });
    return Response.redirect(appLink(env, target), 302);
  }
  // Un'immagine senza copertina (CDN che non ha risposto) si rifà presto
  const short = res.headers.get("X-No-Cover") === "1";
  res.headers.delete("X-No-Cover");
  res.headers.set("Cache-Control", `public, max-age=${short ? 3600 : DAY}`);
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// ---------- Dati della serie ----------

async function loadCard(id: string, slug: string): Promise<Card> {
  return id.startsWith("md-") ? loadMd(id.slice(3)) : loadMw(id, slug);
}

const decode = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

async function loadMw(id: string, slug: string): Promise<Card> {
  const res = await fetch(`${MW_HOST}/manga/${id}/${slug}`, {
    headers: { "User-Agent": UA, "Accept-Language": "it-IT,it;q=0.9" },
    cf: { cacheTtl: 3600 },
  });
  if (!res.ok) throw new Error(`MangaWorld ${res.status}`);
  const html = await res.text();
  const title = decode(/<h1[^>]*class="[^"]*manga-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "");
  if (!title) throw new Error("Serie non trovata");
  const facts = new Map<string, string>();
  for (const m of html.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) {
    facts.set(decode(m[1]).replace(/:$/, "").toLowerCase(), decode(m[2]));
  }
  const cover = /class="[^"]*manga-cover[^"]*"[\s\S]*?<img[^>]*src="([^"]+)"/.exec(html)?.[1];
  const author = facts.get("autore") ?? facts.get("autori") ?? facts.get("artista") ?? facts.get("artisti");
  return {
    title,
    cover: cover ? new URL(cover, MW_HOST).toString() : undefined,
    plot: decode(/class="[^"]*manga-plot[^"]*"[^>]*>([\s\S]*?)<\/(?:div|p|section)>/.exec(html)?.[1] ?? "") || undefined,
    authors: author ? author.split(/\s*,\s*/).filter(Boolean) : [],
    type: facts.get("tipo"),
    status: facts.get("stato"),
    volumes: facts.get("volumi totali"),
    rating: decode(/class="[^"]*rating-score[^"]*"[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>/.exec(html)?.[1] ?? "") || undefined,
  };
}

interface MdEntity {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
}

async function loadMd(uuid: string): Promise<Card> {
  const get = async <T>(path: string) => {
    const res = await fetch(`https://api.mangadex.org${path}`, { headers: { "User-Agent": MD_UA }, cf: { cacheTtl: 3600 } });
    if (!res.ok) throw new Error(`MangaDex ${res.status}`);
    return (await res.json()) as T;
  };
  const [{ data }, stats] = await Promise.all([
    get<{ data: MdEntity & { relationships: MdEntity[] } }>(`/manga/${uuid}?includes[]=cover_art&includes[]=author`),
    get<{ statistics: Record<string, { rating?: { bayesian?: number | null } }> }>(`/statistics/manga/${uuid}`).catch(() => null),
  ]);
  const a = data.attributes ?? {};
  const pick = (m: unknown) => {
    const o = (m ?? {}) as Record<string, string>;
    return o.it ?? o.en ?? Object.values(o)[0];
  };
  const alt = ((a.altTitles as Record<string, string>[] | undefined) ?? []).find((t) => t.it || t.en);
  const file = data.relationships.find((r) => r.type === "cover_art")?.attributes?.fileName as string | undefined;
  const rating = stats?.statistics?.[uuid]?.rating?.bayesian;
  const STATUS: Record<string, string> = { ongoing: "In corso", completed: "Finito", hiatus: "In pausa", cancelled: "Interrotto" };
  return {
    title: pick(a.title) ?? (alt ? pick(alt) : "") ?? "Serie",
    cover: file ? `https://uploads.mangadex.org/covers/${uuid}/${file}.512.jpg` : undefined,
    plot: (pick(a.description) ?? "").replace(/\[[^\]]*\]\([^)]*\)/g, "").replace(/[*_#>]/g, "").trim() || undefined,
    authors: [...new Set(data.relationships.filter((r) => r.type === "author").map((r) => String(r.attributes?.name ?? "")).filter(Boolean))],
    type: ({ ja: "Manga", ko: "Manhwa", zh: "Manhua", "zh-hk": "Manhua" } as Record<string, string>)[String(a.originalLanguage)],
    status: STATUS[String(a.status)],
    volumes: a.lastVolume ? String(a.lastVolume) : undefined,
    rating: rating ? rating.toFixed(2) : undefined,
  };
}

// ---------- Pagina con i meta tag ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function appLink(env: ShareEnv, t: { id: string; slug: string }): string {
  const base = (env.APP_URL || "https://serafo27.github.io/manga-reader/").replace(/\/?$/, "/");
  return `${base}#/series/${t.id}/${t.slug}`;
}

/** "Manga · Finito · 17 volumi" */
function facts(c: Card): string {
  const vols = c.volumes && c.volumes !== "0" ? `${c.volumes} ${c.volumes === "1" ? "volume" : "volumi"}` : "";
  return [c.type, c.status, vols].filter(Boolean).join(" · ");
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

function renderPage(c: Card, t: { id: string; slug: string }, request: Request, env: ShareEnv): Response {
  const app = appLink(env, t);
  const image = `${new URL(request.url).origin}/s/${t.id}/${t.slug}/og.png`;
  const head = facts(c);
  const description = clip([head && `${head}.`, c.plot].filter(Boolean).join(" "), 200);
  const html = `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)} · Tankōbon</title>
<meta name="description" content="${esc(description)}">
<meta property="og:site_name" content="Tankōbon">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(request.url)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(app)}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#141518;color:#f1f2f4;font:16px system-ui,sans-serif}a{color:#7cb8ff}</style>
</head>
<body>
<p>Apro <a href="${esc(app)}">${esc(c.title)}</a> su Tankōbon…</p>
<script>location.replace(${JSON.stringify(app)})</script>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// ---------- Immagine ----------

let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 600 | 800; style: "normal" }[]> | undefined;

/** Figtree da Google Fonts in TTF (senza User-Agent il CSS punta ai .ttf, che l'impaginatore legge) */
function loadFonts() {
  fonts ??= (async () => {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Figtree:wght@600;800")).text();
    const urls = [...css.matchAll(/font-weight:\s*(\d+);[\s\S]*?src:\s*url\(([^)]+)\)/g)];
    return Promise.all(
      urls.map(async ([, weight, url]) => ({
        name: "Figtree",
        data: await (await fetch(url)).arrayBuffer(),
        weight: Number(weight) as 600 | 800,
        style: "normal" as const,
      })),
    );
  })().catch((e) => {
    fonts = undefined;
    throw e;
  });
  return fonts;
}

/** La copertina come data URI (MangaWorld la dà solo con il Referer del sito); PNG e JPEG soltanto */
async function coverData(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  const res = await fetch(url, {
    headers: url.includes("mangaworld") ? { "User-Agent": UA, Referer: `${MW_HOST}/` } : { "User-Agent": MD_UA },
    cf: { cacheEverything: true, cacheTtl: 30 * DAY },
  });
  const type = res.headers.get("Content-Type") ?? "";
  if (!res.ok || !/image\/(png|jpe?g)/.test(type)) return undefined;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type.split(";")[0]};base64,${btoa(bin)}`;
}

const STAR = `data:image/svg+xml;base64,${btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="#7cb8ff" d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/></svg>',
)}`;

async function renderImage(c: Card): Promise<Response> {
  const [font, cover] = await Promise.all([loadFonts(), coverData(c.cover).catch(() => undefined)]);
  const author = c.authors.length ? `${c.authors[0]}${c.authors.length > 1 ? ` +${c.authors.length - 1}` : ""}` : "";
  const vols = c.volumes && c.volumes !== "0" ? `${c.volumes} ${c.volumes === "1" ? "volume" : "volumi"}` : "";
  const line = [c.rating, vols].filter(Boolean).join(" · ");
  const title = clip(c.title, 70);
  const titleSize = title.length > 40 ? 58 : 70;

  const html = `<div style="display:flex;width:1200px;height:630px;background:#141518;color:#f1f2f4;font-family:Figtree;align-items:center;padding:0 80px;">
  ${
    cover
      ? `<img src="${cover}" width="300" height="450" style="width:300px;height:450px;border-radius:16px;object-fit:cover;box-shadow:0 24px 60px rgba(0,0,0,0.6);" />`
      : `<div style="display:flex;width:300px;height:450px;border-radius:16px;background:#26292e;"></div>`
  }
  <div style="display:flex;flex-direction:column;flex:1;margin-left:64px;">
    <div style="display:flex;font-size:${titleSize}px;font-weight:800;line-height:1.1;">${esc(title)}</div>
    ${author ? `<div style="display:flex;margin-top:22px;font-size:32px;font-weight:600;color:#9ea3ad;">${esc(author)}</div>` : ""}
    ${
      line
        ? `<div style="display:flex;align-items:center;margin-top:18px;font-size:32px;font-weight:800;color:#7cb8ff;">${
            c.rating
              ? `<img src="${STAR}" width="30" height="30" style="width:30px;height:30px;margin-right:12px;" />`
              : ""
          }${esc(line)}</div>`
        : ""
    }
    ${c.type || c.status ? `<div style="display:flex;margin-top:14px;font-size:28px;font-weight:600;color:#9ea3ad;">${esc([c.type, c.status].filter(Boolean).join(" · "))}</div>` : ""}
    <div style="display:flex;margin-top:56px;font-size:24px;font-weight:800;letter-spacing:4px;color:#6b707a;">TANKŌBON</div>
  </div>
</div>`;

  const res = new ImageResponse(html, { width: 1200, height: 630, fonts: font });
  // Si legge tutta per poterla mettere in cache
  return new Response(await res.arrayBuffer(), { headers: { "Content-Type": "image/png", ...(cover ? {} : { "X-No-Cover": "1" }) } });
}
