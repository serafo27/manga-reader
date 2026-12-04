// Mini-proxy privato per le fonti dell'app: MangaWorld e MangaDex.
//
// Controlla chi chiama, inoltra la richiesta soltanto ai domini delle fonti e aggiunge gli
// header CORS per le origini consentite. Tutta la logica (ricerca, capitoli, pagine) vive
// nell'app: l'HTML di MangaWorld si legge con DOMParser, MangaDex risponde in JSON.
//
// Chi può chiamare:
// - l'amministratore, con il token TOKEN (segreto del Worker): nessun limite, gestisce gli amici;
// - gli amici invitati, ognuno col suo token, se il database D1 (binding DB) è configurato.
//   Del token di un amico si salva solo l'hash; ogni amico ha un limite di richieste al giorno.

import { matchShare, share, type ShareEnv } from "./share";

export interface Env extends ShareEnv {
  /** Token dell'amministratore (wrangler secret put TOKEN, o .dev.vars in locale) */
  TOKEN: string;
  /** Origini dell'app separate da virgola, es. "https://utente.github.io,http://localhost:5173" */
  ALLOWED_ORIGINS: string;
  /** Database degli amici (vedi schema.sql); senza, funziona solo il token dell'amministratore */
  DB?: D1Database;
}

/** mangaworld.<tld>, www.mangaworld.<tld> e cdn.mangaworld.<tld>: il sito cambia dominio ogni tanto */
const MW_RE = /^(?:www\.|cdn\.)?mangaworld\.[a-z]{2,}$/;
/** MangaDex: API, copertine e i server delle immagini (indirizzi che cambiano, sempre *.mangadex.network) */
const MD_RE = /^(?:api\.mangadex\.org|uploads\.mangadex\.org|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.mangadex\.network)$/;
const allowedHost = (host: string) => MW_RE.test(host) || MD_RE.test(host);
/** Immagini: si tengono a lungo in cache e non contano nel limite giornaliero degli amici */
const isImageHost = (host: string) =>
  host.startsWith("cdn.") || host === "uploads.mangadex.org" || host.endsWith(".mangadex.network");

/** MangaDex chiede un User-Agent che dica chi siamo */
const MD_UA = "Tankobon/1.0 (lettore personale)";

const UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

/** Limite giornaliero predefinito per un amico: circa 25 capitoli scaricati più la lettura online */
const DEFAULT_DAILY_LIMIT = 2000;

type Caller = { role: "admin"; name: string } | { role: "user"; id: string; name: string; dailyLimit: number };

interface UserRow {
  id: string;
  name: string;
  daily_limit: number;
  created_at: number;
}

function corsHeaders(origin: string, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Expose-Headers": "X-Final-Url",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const enc = new TextEncoder();

async function sameToken(given: string, expected: string): Promise<boolean> {
  if (!given || !expected) return false;
  const a = enc.encode(given);
  const b = enc.encode(expected);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Token casuale da 32 byte, in base64url */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Chi sta chiamando, dal token nell'header Authorization. Per le immagini (copertine e pagine mostrate
 * con <img>, che non può mandare header) il token può stare anche nel parametro t dell'indirizzo.
 */
async function identify(request: Request, env: Env): Promise<Caller | null> {
  const header = request.headers.get("Authorization");
  const url = new URL(request.url);
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length)
    : request.method === "GET" && url.pathname === "/fetch"
      ? url.searchParams.get("t")
      : null;
  if (!token) return null;
  if (await sameToken(token, env.TOKEN)) return { role: "admin", name: "Amministratore" };
  if (!env.DB) return null;
  const row = await env.DB.prepare("SELECT id, name, daily_limit FROM users WHERE token_hash = ?")
    .bind(await sha256(token))
    .first<{ id: string; name: string; daily_limit: number }>();
  return row ? { role: "user", id: row.id, name: row.name, dailyLimit: row.daily_limit } : null;
}

/** Conta una richiesta dell'amico e dice se è ancora entro il limite di oggi */
async function consume(env: Env, userId: string, limit: number): Promise<{ ok: boolean; used: number }> {
  const row = await env.DB!.prepare(
    `INSERT INTO usage (user_id, day, count) VALUES (?, ?, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(userId, today())
    .first<{ count: number }>();
  const used = row?.count ?? 0;
  return { ok: used <= limit, used };
}

async function usedToday(env: Env, userId: string): Promise<number> {
  const row = await env.DB!.prepare("SELECT count FROM usage WHERE user_id = ? AND day = ?")
    .bind(userId, today())
    .first<{ count: number }>();
  return row?.count ?? 0;
}

function text(status: number, body: string, headers: Record<string, string>): Response {
  return new Response(body, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
}

function json(status: number, body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---------- Sincronizzazione tra dispositivi ----------

const SYNC_KINDS = new Set(["series", "progress", "position", "bookmark", "setting"]);
/** Voci per richiesta, in entrata e in uscita: l'app manda e riceve a blocchi */
const SYNC_BATCH = 500;

interface SyncChange {
  kind: string;
  key: string;
  data: unknown;
  updatedAt: number;
  device?: string;
}

/**
 * Un giro di sincronizzazione: il dispositivo manda le sue modifiche (vince la più recente per ogni voce)
 * e riceve quelle scritte sul proxy dopo `since`. Non conta nel limite giornaliero degli amici.
 */
async function sync(request: Request, env: Env, caller: Caller, cors: Record<string, string>): Promise<Response> {
  if (!env.DB) return text(501, "Sincronizzazione non disponibile: il proxy non ha il database", cors);
  const db = env.DB;
  const owner = caller.role === "admin" ? "admin" : caller.id;
  let body: { device?: { id?: unknown; name?: unknown }; since?: unknown; changes?: unknown };
  try {
    body = await request.json();
  } catch {
    return text(400, "Corpo della richiesta non valido", cors);
  }
  const deviceId = typeof body.device?.id === "string" ? body.device.id.slice(0, 64) : "";
  const deviceName = typeof body.device?.name === "string" ? body.device.name.trim().slice(0, 40) : "";
  if (!deviceId) return text(400, "Manca il dispositivo", cors);
  const since = Number(body.since) || 0;
  const changes = (Array.isArray(body.changes) ? body.changes : []).slice(0, SYNC_BATCH) as SyncChange[];

  // seq: l'ora del proxy in millesimi di millisecondo, diversa per ogni voce della stessa richiesta
  const now = Date.now();
  const writes = changes
    .filter((c) => SYNC_KINDS.has(c?.kind) && typeof c.key === "string" && c.key && Number.isFinite(c.updatedAt))
    .map((c, i) =>
      db
        .prepare(
          `INSERT INTO sync (owner, kind, key, data, updated_at, device, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (owner, kind, key) DO UPDATE SET
             data = excluded.data, updated_at = excluded.updated_at, device = excluded.device, seq = excluded.seq
           WHERE excluded.updated_at > sync.updated_at`,
        )
        .bind(owner, c.kind, c.key.slice(0, 200), c.data == null ? null : JSON.stringify(c.data), c.updatedAt, deviceId, now * 1000 + i),
    );
  writes.push(
    db
      .prepare(
        `INSERT INTO devices (owner, id, name, last_seen) VALUES (?, ?, ?, ?)
         ON CONFLICT (owner, id) DO UPDATE SET name = excluded.name, last_seen = excluded.last_seen`,
      )
      .bind(owner, deviceId, deviceName || "Dispositivo", now),
  );
  await db.batch(writes);

  // Cosa è cambiato dopo l'ultima volta (con un margine: chi riceve due volte la stessa voce non sbaglia)
  const { results } = await db
    .prepare(
      `SELECT kind, key, data, updated_at, device, seq FROM sync WHERE owner = ? AND seq > ? ORDER BY seq LIMIT ?`,
    )
    .bind(owner, since, SYNC_BATCH + 1)
    .all<{ kind: string; key: string; data: string | null; updated_at: number; device: string | null; seq: number }>();
  const more = results.length > SYNC_BATCH;
  const page = results.slice(0, SYNC_BATCH);
  const devices = await db
    .prepare("SELECT id, name, last_seen FROM devices WHERE owner = ? ORDER BY last_seen DESC")
    .bind(owner)
    .all<{ id: string; name: string; last_seen: number }>();
  return json(
    200,
    {
      changes: page.map((r) => ({
        kind: r.kind,
        key: r.key,
        data: r.data == null ? null : JSON.parse(r.data),
        updatedAt: r.updated_at,
        device: r.device,
      })),
      cursor: page.length ? page[page.length - 1].seq : Math.max(since, 0),
      more,
      devices: devices.results.map((d) => ({ id: d.id, name: d.name, lastSeen: d.last_seen })),
    },
    cors,
  );
}

/** Gestione degli amici: solo per l'amministratore */
async function admin(request: Request, url: URL, env: Env, cors: Record<string, string>): Promise<Response> {
  if (!env.DB) return text(501, "Database degli amici non configurato sul proxy", cors);
  const db = env.DB;

  if (url.pathname === "/admin/users" && request.method === "GET") {
    // I conteggi più vecchi di una settimana non servono più
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    await db.prepare("DELETE FROM usage WHERE day < ?").bind(weekAgo).run();
    const { results } = await db
      .prepare(
        `SELECT u.id, u.name, u.daily_limit, u.created_at, COALESCE(g.count, 0) AS used_today
         FROM users u LEFT JOIN usage g ON g.user_id = u.id AND g.day = ?
         ORDER BY u.created_at`,
      )
      .bind(today())
      .all<UserRow & { used_today: number }>();
    return json(
      200,
      results.map((r) => ({
        id: r.id,
        name: r.name,
        dailyLimit: r.daily_limit,
        createdAt: r.created_at,
        usedToday: r.used_today,
      })),
      cors,
    );
  }

  if (url.pathname === "/admin/users" && request.method === "POST") {
    let body: { name?: unknown; dailyLimit?: unknown };
    try {
      body = await request.json();
    } catch {
      return text(400, "Corpo della richiesta non valido", cors);
    }
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
    if (!name) return text(400, "Serve un nome", cors);
    const limit = Number(body.dailyLimit ?? DEFAULT_DAILY_LIMIT);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100_000) return text(400, "Limite non valido", cors);

    const id = crypto.randomUUID();
    const token = newToken();
    const createdAt = Date.now();
    await db
      .prepare("INSERT INTO users (id, name, token_hash, daily_limit, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, name, await sha256(token), limit, createdAt)
      .run();
    // Il token si vede solo adesso: nel database resta solo il suo hash
    return json(201, { id, name, dailyLimit: limit, createdAt, usedToday: 0, token }, cors);
  }

  const match = /^\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname);
  if (match && request.method === "DELETE") {
    await db.batch([
      db.prepare("DELETE FROM usage WHERE user_id = ?").bind(match[1]),
      db.prepare("DELETE FROM users WHERE id = ?").bind(match[1]),
    ]);
    return new Response(null, { status: 204, headers: cors });
  }

  return text(404, "Percorso sconosciuto", cors);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(request.headers.get("Origin") ?? "", env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    // Anteprime dei link condivisi: aperte a tutti, le app di chat non hanno il token (vedi share.ts)
    if (request.method === "GET") {
      const path = new URL(request.url).pathname;
      if (path === "/s") return text(200, "ok", cors);
      const target = matchShare(path);
      if (target) return share(request, env, ctx, target);
    }

    const caller = await identify(request, env);
    if (!caller) return text(401, "Token mancante o errato", cors);

    const url = new URL(request.url);

    if (url.pathname.startsWith("/admin/")) {
      if (caller.role !== "admin") return text(403, "Solo l'amministratore può farlo", cors);
      return admin(request, url, env, cors);
    }

    if (url.pathname === "/sync") {
      if (request.method !== "POST") return text(405, "Metodo non consentito", cors);
      return sync(request, env, caller, cors);
    }

    if (request.method !== "GET") return text(405, "Metodo non consentito", cors);
    if (url.pathname === "/ping") return text(200, "ok", cors);

    // Chi sei e quanto hai usato oggi: l'app lo mostra nelle Impostazioni
    if (url.pathname === "/me") {
      if (caller.role === "admin") return json(200, { role: "admin", name: caller.name, friends: !!env.DB }, cors);
      return json(
        200,
        { role: "user", name: caller.name, dailyLimit: caller.dailyLimit, usedToday: await usedToday(env, caller.id) },
        cors,
      );
    }

    if (url.pathname !== "/fetch") return text(404, "Percorso sconosciuto", cors);

    let target: URL;
    try {
      target = new URL(url.searchParams.get("url") ?? "");
    } catch {
      return text(400, "Parametro url non valido", cors);
    }
    if (target.protocol !== "https:" || !allowedHost(target.hostname)) {
      return text(403, "Dominio non consentito", cors);
    }

    const isImage = isImageHost(target.hostname);
    const isMangaDex = MD_RE.test(target.hostname);
    if (caller.role === "user" && !isImage) {
      const { ok } = await consume(env, caller.id, caller.dailyLimit);
      if (!ok) return text(429, "Limite di oggi raggiunto", cors);
    }

    const upstream = await fetch(target.toString(), {
      headers: isMangaDex
        ? { "User-Agent": MD_UA, Accept: isImage ? "image/*,*/*;q=0.8" : "application/json" }
        : {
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
