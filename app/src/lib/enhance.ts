// "Migliora le pagine": ingrandisce le scansioni piccole fino alla risoluzione dello schermo,
// porta la carta al bianco e l'inchiostro al nero (livelli automatici) e rende più netti i contorni.
// Il lavoro pesante si fa in un worker (enhance.worker.ts); qui ci sono i calcoli sui pixel e il
// collegamento con il lettore.
import { useEffect, useRef, useState } from "react";
import { getConfig, type EnhanceLevel } from "./config";

export { enhancePage, isGrayscale, upscaleFactor } from "./enhancePixels";

// ---------- Collegamento con il lettore ----------

/**
 * Le immagini di MangaWorld arrivano da un altro sito: per poterne leggere i pixel passano dal proxy,
 * che risponde con gli header CORS. Le pagine scaricate (blob:) e quelle già dal proxy vanno bene così.
 */
function readableUrl(src: string): string {
  const cfg = getConfig();
  if (!cfg || src.startsWith("blob:") || src.startsWith(cfg.proxyUrl)) return src;
  return `${cfg.proxyUrl}/fetch?url=${encodeURIComponent(src)}&t=${encodeURIComponent(cfg.token)}`;
}

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { ok: (b: Blob) => void; fail: (e: Error) => void }>();
function enhanceInWorker(url: string, targetWidth: number, strong: boolean): Promise<Blob> {
  if (!worker) {
    worker = new Worker(new URL("./enhance.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (!w) return;
      if (e.data.blob) w.ok(e.data.blob);
      else w.fail(new Error(e.data.error ?? "Elaborazione non riuscita"));
    };
  }
  const id = nextId++;
  return new Promise((ok, fail) => {
    waiting.set(id, { ok, fail });
    worker!.postMessage({ id, url, targetWidth, strong });
  });
}

const EMPTY = new Map<string, string>();

/**
 * Versioni migliorate delle pagine, a partire da quella che stai leggendo e dalle successive.
 * Finché una pagina non è pronta si mostra l'originale.
 */
export function useEnhancedPages(sources: string[], level: EnhanceLevel, page: number): Map<string, string> {
  const on = level !== "off";
  const [ready, setReady] = useState<Map<string, string>>(EMPTY);
  const cache = useRef(new Map<string, string>());
  const started = useRef(new Set<string>());
  const queue = useRef<string[]>([]);
  const busy = useRef(false);
  // Cambia a ogni nuovo capitolo o livello: le elaborazioni ancora in corso vengono scartate
  const epoch = useRef(0);
  const levelNow = useRef(level);
  levelNow.current = level;

  // Nuovo capitolo o nuovo livello: si libera tutto e si ricomincia
  useEffect(() => {
    const c = cache.current;
    const s = started.current;
    return () => {
      c.forEach((u) => URL.revokeObjectURL(u));
      c.clear();
      s.clear();
      queue.current = [];
      epoch.current++;
      setReady(EMPTY);
    };
  }, [sources, level]);

  useEffect(() => {
    if (!on || sources.length === 0) return;
    // Prima la pagina corrente, poi le prossime e quella prima
    const order = [page, page + 1, page + 2, page - 1, page + 3, page + 4, page + 5];
    const wanted = order.filter((i) => i >= 0 && i < sources.length).map((i) => sources[i]);
    queue.current = [...wanted.filter((s) => !started.current.has(s)), ...queue.current.filter((s) => !wanted.includes(s))];
    const target = Math.round(Math.min(window.innerWidth, 1200) * (window.devicePixelRatio || 1));
    const pump = async () => {
      if (busy.current) return;
      busy.current = true;
      while (queue.current.length) {
        const src = queue.current.shift()!;
        if (started.current.has(src)) continue;
        started.current.add(src);
        const at = epoch.current;
        try {
          const blob = await enhanceInWorker(readableUrl(src), target, levelNow.current === "strong");
          // Nel frattempo si è passati a un altro capitolo o livello
          if (at !== epoch.current) continue;
          cache.current.set(src, URL.createObjectURL(blob));
          setReady(new Map(cache.current));
        } catch {
          // Resta l'originale
        }
      }
      busy.current = false;
    };
    void pump();
  }, [on, level, sources, page]);

  return on ? ready : EMPTY;
}
