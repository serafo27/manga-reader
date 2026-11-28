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

/** Scarica un URL di MangaWorld passando dal proxy */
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
  if (!res.ok) throw new Error(`MangaWorld ha risposto con l'errore ${res.status}.`);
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
