// Dati locali della sezione Anime, in un database IndexedDB a parte ("tankobon-anime"):
// anime salvati in lista, episodi visti, e il punto raggiunto nei video del player.
// Le modifiche avvisano le stesse schermate del database dei manga (useDb si aggiorna da solo).

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Anime } from "./animesaturn";
import { notifyDbChange } from "./db";

export interface AnimeRecord {
  id: string;
  anime: Anime;
  inList: boolean;
  addedAt?: number;
  fetchedAt: number;
}

export interface WatchRecord {
  animeId: string;
  /** Episodi visti (id "ep-N") */
  watched: string[];
  /** L'ultimo episodio aperto */
  lastEpisode: string;
  updatedAt: number;
}

/** Un video aperto nel player: indirizzo o file del telefono */
export interface VideoRecord {
  /** L'indirizzo, oppure "file:<nome>:<dimensione>" per un file scelto dal telefono */
  key: string;
  title: string;
  /** Solo per i video da indirizzo: i file vanno scelti di nuovo ogni volta */
  url?: string;
  position: number;
  duration: number;
  updatedAt: number;
}

interface AnimeDB extends DBSchema {
  anime: { key: string; value: AnimeRecord };
  watch: { key: string; value: WatchRecord };
  videos: { key: string; value: VideoRecord };
}

let dbPromise: Promise<IDBPDatabase<AnimeDB>> | null = null;

export function animeDb(): Promise<IDBPDatabase<AnimeDB>> {
  dbPromise ??= openDB<AnimeDB>("tankobon-anime", 1, {
    upgrade(d) {
      d.createObjectStore("anime", { keyPath: "id" });
      d.createObjectStore("watch", { keyPath: "animeId" });
      d.createObjectStore("videos", { keyPath: "key" });
    },
  });
  return dbPromise;
}

// ---------- Anime ----------

export async function getAnimeRecord(id: string): Promise<AnimeRecord | undefined> {
  return (await animeDb()).get("anime", id);
}

/** Salva l'ultima versione della scheda, mantenendo lo stato "in lista" */
export async function storeAnime(anime: Anime): Promise<void> {
  const d = await animeDb();
  const prev = await d.get("anime", anime.id);
  await d.put("anime", { ...prev, id: anime.id, anime, inList: prev?.inList ?? false, fetchedAt: Date.now() });
  notifyDbChange();
}

export async function setInList(anime: Anime, inList: boolean): Promise<void> {
  const d = await animeDb();
  const prev = await d.get("anime", anime.id);
  await d.put("anime", {
    id: anime.id,
    anime,
    fetchedAt: prev?.fetchedAt ?? Date.now(),
    inList,
    addedAt: inList ? (prev?.addedAt ?? Date.now()) : undefined,
  });
  notifyDbChange();
}

export async function allAnimeRecords(): Promise<AnimeRecord[]> {
  return (await animeDb()).getAll("anime");
}

// ---------- Episodi visti ----------

export async function getWatch(animeId: string): Promise<WatchRecord | undefined> {
  return (await animeDb()).get("watch", animeId);
}

export async function allWatch(): Promise<WatchRecord[]> {
  return (await (await animeDb()).getAll("watch")).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** L'episodio è stato aperto: diventa visto e diventa il punto da cui riprendere */
export async function markEpisodeOpened(animeId: string, episodeId: string): Promise<void> {
  const d = await animeDb();
  const prev = await d.get("watch", animeId);
  const watched = new Set(prev?.watched ?? []);
  watched.add(episodeId);
  await d.put("watch", { animeId, watched: [...watched], lastEpisode: episodeId, updatedAt: Date.now() });
  notifyDbChange();
}

/** Segna o toglie "visto" senza cambiare il punto da cui riprendere */
export async function setEpisodeWatched(animeId: string, episodeId: string, isWatched: boolean): Promise<void> {
  const d = await animeDb();
  const prev = await d.get("watch", animeId);
  const watched = new Set(prev?.watched ?? []);
  if (isWatched) watched.add(episodeId);
  else watched.delete(episodeId);
  if (!prev && !isWatched) return;
  await d.put("watch", {
    animeId,
    watched: [...watched],
    lastEpisode: prev?.lastEpisode ?? episodeId,
    updatedAt: prev?.updatedAt ?? Date.now(),
  });
  notifyDbChange();
}

/** Toglie l'anime da "Continua a guardare" e dimentica gli episodi visti */
export async function forgetWatch(animeId: string): Promise<void> {
  await (await animeDb()).delete("watch", animeId);
  notifyDbChange();
}

/** Il primo episodio non visto dopo l'ultimo aperto (o il primo in assoluto) */
export function nextEpisode(anime: Anime, watch: WatchRecord | undefined): Anime["episodes"][number] | undefined {
  const eps = anime.episodes;
  if (!watch) return eps[0];
  const seen = new Set(watch.watched);
  const from = eps.findIndex((e) => e.id === watch.lastEpisode);
  return eps.slice(from + 1).find((e) => !seen.has(e.id)) ?? eps.find((e) => !seen.has(e.id));
}

// ---------- Video del player ----------

export async function getVideo(key: string): Promise<VideoRecord | undefined> {
  return (await animeDb()).get("videos", key);
}

export async function allVideos(): Promise<VideoRecord[]> {
  return (await (await animeDb()).getAll("videos")).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Salva il punto raggiunto; non avvisa le schermate, si chiama di continuo durante la visione */
export async function saveVideo(rec: VideoRecord): Promise<void> {
  await (await animeDb()).put("videos", rec);
}

export async function removeVideo(key: string): Promise<void> {
  await (await animeDb()).delete("videos", key);
  notifyDbChange();
}
