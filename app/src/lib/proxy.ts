import { getConfig, type Config } from "./config";

export class AuthError extends Error {
  constructor() {
    super("Il proxy ha rifiutato il token. Controllalo nelle impostazioni.");
  }
}

export class OfflineError extends Error {
  constructor() {
    super("Sei offline o il proxy non risponde.");
  }
}

function requireConfig(): Config {
  const cfg = getConfig();
  if (!cfg) throw new AuthError();
  return cfg;
}

/** Scarica un URL di una fonte (MangaWorld, MangaDex, AnimeSaturn) passando dal proxy */
export async function proxyFetch(url: string, cfg: Config = requireConfig(), signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${cfg.proxyUrl}/fetch?url=${encodeURIComponent(url)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new OfflineError();
  }
  if (res.status === 401) throw new AuthError();
  if (res.status === 429) throw new Error("Hai raggiunto il limite di richieste di oggi: riprova domani.");
  if (!res.ok) {
    const site = url.includes("mangadex") ? "MangaDex" : url.includes("animesaturn") ? "AnimeSaturn" : "MangaWorld";
    const body = (await res.text().catch(() => "")).slice(0, 200);
    // Il proxy rifiuta i siti che non conosce: succede se non è stato aggiornato dopo l'arrivo di MangaDex
    if (res.status === 403 && body.includes("Dominio non consentito")) {
      throw new Error(`Il proxy non conosce ancora ${site}: va aggiornato con "npx wrangler deploy" nella cartella worker.`);
    }
    throw new Error(`${site} ha risposto con l'errore ${res.status}${body && !body.trimStart().startsWith("<") ? `: ${body.trim()}` : ""}.`);
  }
  return res;
}

/** Scarica e interpreta una pagina HTML di MangaWorld */
export async function fetchDocument(url: string, signal?: AbortSignal): Promise<Document> {
  const res = await proxyFetch(url, undefined, signal);
  const html = await res.text();
  return new DOMParser().parseFromString(html, "text/html");
}

/** Verifica indirizzo e token con /ping */
export async function checkProxy(cfg: Config): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${cfg.proxyUrl.replace(/\/+$/, "")}/ping`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
  } catch {
    throw new Error("Non riesco a raggiungere il proxy. Controlla l'indirizzo.");
  }
  if (res.status === 401) throw new Error("Il token non è corretto.");
  if (!res.ok) throw new Error(`Il proxy ha risposto con l'errore ${res.status}.`);
}

// ---------- Chi sono e amici invitati ----------

export type Me =
  | { role: "admin"; name: string; /** Il proxy ha il database degli amici */ friends: boolean }
  | { role: "user"; name: string; dailyLimit: number; usedToday: number };

export interface Friend {
  id: string;
  name: string;
  dailyLimit: number;
  usedToday: number;
  createdAt: number;
}

async function proxyApi(path: string, init: RequestInit = {}, cfg: Config = requireConfig()): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${cfg.proxyUrl}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${cfg.token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    throw new OfflineError();
  }
  if (res.status === 401) throw new AuthError();
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || `Il proxy ha risposto con l'errore ${res.status}.`);
  return res;
}

/** Ruolo e consumo di oggi; null con un proxy di versione precedente, che non lo sa dire */
export async function fetchMe(): Promise<Me | null> {
  try {
    return (await (await proxyApi("/me")).json()) as Me;
  } catch (e) {
    if (e instanceof AuthError || e instanceof OfflineError) throw e;
    return null;
  }
}

export async function listFriends(): Promise<Friend[]> {
  return (await proxyApi("/admin/users")).json() as Promise<Friend[]>;
}

/** Crea l'invito: il token torna solo adesso, il proxy ne conserva solo l'hash */
export async function createFriend(name: string, dailyLimit: number): Promise<Friend & { token: string }> {
  return (await proxyApi("/admin/users", { method: "POST", body: JSON.stringify({ name, dailyLimit }) })).json() as Promise<
    Friend & { token: string }
  >;
}

export async function revokeFriend(id: string): Promise<void> {
  await proxyApi(`/admin/users/${id}`, { method: "DELETE" });
}

/** Link che configura l'app di un amico: indirizzo del proxy e token nel frammento (non arriva a nessun server) */
export function inviteLink(proxyUrl: string, token: string): string {
  const params = new URLSearchParams({ proxy: proxyUrl, token });
  return `${location.origin}${import.meta.env.BASE_URL}#/setup?${params}`;
}
