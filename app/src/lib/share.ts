// Condivisione di una serie con il foglio di condivisione del telefono, o copiando il link.
// Col proxy aggiornato si condivide il suo indirizzo /s/<id>/<slug>: le app di chat ne leggono
// l'anteprima (copertina, titolo, trama) e chi lo tocca finisce sulla serie nell'app.
// Altrimenti si condivide la pagina della serie in quest'app. Chi la apre senza proxy configurato
// passa prima dalla configurazione e poi arriva comunque alla serie (vedi RequireConfig e Setup).

import { getConfig } from "./config";
import type { Series } from "./mangaworld";

export type ShareResult = "shared" | "copied" | "cancelled";

/** Indirizzo della pagina della serie nell'app, valido anche su GitHub Pages (BASE_URL) */
export const appSeriesUrl = (series: Pick<Series, "id" | "slug">) =>
  `${location.origin}${import.meta.env.BASE_URL}#/series/${series.id}/${series.slug}`;

let previews: Promise<string | null> | undefined;

/** L'indirizzo del proxy se sa fare le anteprime (risponde "ok" su /s, senza token); si chiede una volta */
export function previewBase(): Promise<string | null> {
  const cfg = getConfig();
  if (!cfg) return Promise.resolve(null);
  const base = cfg.proxyUrl.replace(/\/+$/, "");
  previews ??= fetch(`${base}/s`, { signal: AbortSignal.timeout(4000) })
    .then(async (r) => (r.ok && (await r.text()).trim() === "ok" ? base : null))
    .catch(() => null)
    .then((v) => {
      if (!v) previews = undefined;
      return v;
    });
  return previews;
}

export async function shareSeries(series: Pick<Series, "id" | "slug" | "title">): Promise<ShareResult> {
  const base = await previewBase();
  const url = base ? `${base}/s/${series.id}/${series.slug}` : appSeriesUrl(series);
  // Con l'anteprima basta il titolo: copertina e trama le mostra già la chat
  const data = base ? { title: series.title, text: series.title, url } : { title: series.title, text: `${series.title} su Tankōbon`, url };
  if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      // Chiuso dall'utente: nessun messaggio
      if ((e as Error).name === "AbortError") return "cancelled";
      // Altri errori (es. permesso negato): si ripiega sulla copia del link
    }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
