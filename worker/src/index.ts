// Mini-proxy privato per MangaWorld.
//
// Fa tre cose sole: controlla il token, inoltra la richiesta soltanto ai domini di
// MangaWorld e aggiunge gli header CORS per le origini consentite. Tutta la logica
// (ricerca, capitoli, pagine) vive nell'app, che legge l'HTML con DOMParser.

export interface Env {
  /** Segreto condiviso con l'app (wrangler secret put TOKEN, o .dev.vars in locale) */
  TOKEN: string;
  /** Origini dell'app separate da virgola, es. "https://utente.github.io,http://localhost:5173" */
  ALLOWED_ORIGINS: string;
}

/** mangaworld.<tld>, www.mangaworld.<tld> e cdn.mangaworld.<tld>: il sito cambia dominio ogni tanto */
const HOST_RE = /^(?:www\.|cdn\.)?mangaworld\.[a-z]{2,}$/;

const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

function corsHeaders(origin: string, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Expose-Headers": "X-Final-Url",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function tokenMatches(header: string | null, token: string): Promise<boolean> {
  if (!token || !header?.startsWith("Bearer ")) return false;
  const enc = new TextEncoder();
  const a = enc.encode(header.slice("Bearer ".length));
  const b = enc.encode(token);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

function text(status: number, body: string, headers: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request.headers.get("Origin") ?? "", env);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return text(405, "Metodo non consentito", cors);

    if (!(await tokenMatches(request.headers.get("Authorization"), env.TOKEN))) {
      return text(401, "Token mancante o errato", cors);
    }

    const url = new URL(request.url);
    if (url.pathname === "/ping") return text(200, "ok", cors);
    if (url.pathname !== "/fetch") return text(404, "Percorso sconosciuto", cors);

    let target: URL;
    try {
      target = new URL(url.searchParams.get("url") ?? "");
    } catch {
      return text(400, "Parametro url non valido", cors);
    }
    if (target.protocol !== "https:" || !HOST_RE.test(target.hostname)) {
      return text(403, "Dominio non consentito", cors);
    }

    const isImage = target.hostname.startsWith("cdn.");
    const upstream = await fetch(target.toString(), {
      headers: {
        "User-Agent": UA,
        Accept: isImage
          ? "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
          : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.6",
        Referer: `https://${target.hostname.replace(/^cdn\./, "www.")}/`,
      },
      redirect: "follow",
      // Le immagini dei capitoli non cambiano: Cloudflare può tenerle a lungo
      cf: isImage ? { cacheEverything: true, cacheTtl: 60 * 60 * 24 * 30 } : { cacheTtl: 120 },
    });

    const headers = new Headers(cors);
    headers.set("Content-Type", upstream.headers.get("Content-Type") ?? "application/octet-stream");
    headers.set("Cache-Control", isImage ? "private, max-age=2592000, immutable" : "private, max-age=60");
    headers.set("X-Final-Url", upstream.url);
    return new Response(upstream.body, { status: upstream.status, headers });
  },
} satisfies ExportedHandler<Env>;
