// Coda dei download offline. Un capitolo alla volta, alcune pagine in parallelo.
// Le immagini passano dal proxy (così il browser può salvarle davvero, senza risposte
// "opache") e finiscono nella Cache API sotto il loro URL originale del CDN.

import { getConfig } from "./config";
import { getDownload, putDownload, removeDownloadRecord, downloadsForSeries } from "./db";
import { type Series } from "./mangaworld";
import { fetchChapterPages } from "./sources";
import { proxyFetch } from "./proxy";

export const PAGES_CACHE = "mw-pages";
const PAGE_CONCURRENCY = 4;

export interface Job {
  chapterId: string;
  seriesId: string;
  slug: string;
  seriesTitle: string;
  chapterTitle: string;
  volumeName: string;
  status: "queued" | "running" | "error";
  done: number;
  total: number;
  error?: string;
}

let jobs: Job[] = [];
let running = false;
const listeners = new Set<() => void>();

function emit() {
  jobs = [...jobs];
  listeners.forEach((l) => l());
}

export const downloadQueue = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  snapshot: () => jobs,
};

/** Mette in coda i capitoli indicati, saltando quelli già scaricati o già in coda */
export async function enqueue(series: Series, chapterIds: string[]): Promise<number> {
  await requestPersistence();
  let added = 0;
  for (const volume of series.volumes) {
    for (const ch of volume.chapters) {
      if (!chapterIds.includes(ch.id)) continue;
      if (jobs.some((j) => j.chapterId === ch.id && j.status !== "error")) continue;
      if (await getDownload(ch.id)) continue;
      jobs = jobs.filter((j) => j.chapterId !== ch.id);
      jobs.push({
        chapterId: ch.id,
        seriesId: series.id,
        slug: series.slug,
        seriesTitle: series.title,
        chapterTitle: ch.title,
        volumeName: volume.name,
        status: "queued",
        done: 0,
        total: 0,
      });
      added++;
    }
  }
  emit();
  void run();
  return added;
}

export function cancel(chapterId: string): void {
  jobs = jobs.filter((j) => j.chapterId !== chapterId || j.status === "running");
  emit();
}

export function clearErrors(): void {
  jobs = jobs.filter((j) => j.status !== "error");
  emit();
}

async function run() {
  if (running) return;
  running = true;
  try {
    let job: Job | undefined;
    while ((job = jobs.find((j) => j.status === "queued"))) {
      await runJob(job);
    }
  } finally {
    running = false;
  }
}

function update(chapterId: string, patch: Partial<Job>) {
  jobs = jobs.map((j) => (j.chapterId === chapterId ? { ...j, ...patch } : j));
  listeners.forEach((l) => l());
}

async function runJob(job: Job) {
  const cfg = getConfig();
  update(job.chapterId, { status: "running" });
  try {
    if (!cfg) throw new Error("Configura il proxy prima di scaricare.");
    const pages = await fetchChapterPages(job.seriesId, job.slug, job.chapterId);
    update(job.chapterId, { total: pages.length });

    const cache = await caches.open(PAGES_CACHE);
    let bytes = 0;
    let done = 0;
    let next = 0;
    const worker = async () => {
      while (next < pages.length) {
        const url = pages[next++];
        let hit = await cache.match(url);
        if (!hit) {
          const res = await proxyFetch(url, cfg);
          const blob = await res.blob();
          hit = new Response(blob, { headers: { "Content-Type": blob.type || "image/jpeg" } });
          await cache.put(url, hit.clone());
        }
        bytes += (await hit.blob()).size;
        update(job.chapterId, { done: ++done });
      }
    };
    await Promise.all(Array.from({ length: PAGE_CONCURRENCY }, worker));

    await putDownload({
      chapterId: job.chapterId,
      seriesId: job.seriesId,
      slug: job.slug,
      seriesTitle: job.seriesTitle,
      chapterTitle: job.chapterTitle,
      volumeName: job.volumeName,
      pages,
      bytes,
      downloadedAt: Date.now(),
    });
    jobs = jobs.filter((j) => j.chapterId !== job.chapterId);
    emit();
  } catch (e) {
    update(job.chapterId, { status: "error", error: (e as Error).message });
  }
}

export async function deleteDownload(chapterId: string): Promise<void> {
  const rec = await getDownload(chapterId);
  if (!rec) return;
  const cache = await caches.open(PAGES_CACHE);
  await Promise.all(rec.pages.map((p) => cache.delete(p)));
  await removeDownloadRecord(chapterId);
}

export async function deleteSeriesDownloads(seriesId: string): Promise<void> {
  for (const rec of await downloadsForSeries(seriesId)) await deleteDownload(rec.chapterId);
}

/** URL da mostrare per una pagina: la copia offline se c'è, altrimenti il CDN */
export async function pageSource(url: string, offline: boolean): Promise<string> {
  if (!offline) return url;
  const hit = await (await caches.open(PAGES_CACHE)).match(url);
  return hit ? URL.createObjectURL(await hit.blob()) : url;
}

/** Chiede al browser di non cancellare i dati scaricati quando manca spazio */
async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // non supportato: pazienza
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usage, quota };
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}
