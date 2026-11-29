// Homepage di MangaWorld scaricata una volta ogni qualche minuto: classifiche, tendenza, raccolte, ultime uscite
import { fetchHome, type Home } from "./mangaworld";

const TTL = 5 * 60_000;
let cache: { at: number; promise: Promise<Home> } | null = null;

export function loadHome(): Promise<Home> {
  if (!cache || Date.now() - cache.at > TTL) {
    const promise = fetchHome();
    cache = { at: Date.now(), promise };
    promise.catch(() => (cache = null));
  }
  return cache.promise;
}
