// Condivisione di una serie con il foglio di condivisione del telefono, o copiando il link.
// Si condivide la pagina della serie in quest'app. Chi la apre senza proxy configurato passa
// prima dalla configurazione e poi arriva comunque alla serie (vedi RequireConfig e Setup).

import type { Series } from "./mangaworld";

export type ShareResult = "shared" | "copied" | "cancelled";

/** Indirizzo della pagina della serie nell'app, valido anche su GitHub Pages (BASE_URL) */
export const appSeriesUrl = (series: Pick<Series, "id" | "slug">) =>
  `${location.origin}${import.meta.env.BASE_URL}#/series/${series.id}/${series.slug}`;

export async function shareSeries(series: Pick<Series, "id" | "slug" | "title">): Promise<ShareResult> {
  const url = appSeriesUrl(series);
  const data = { title: series.title, text: `${series.title} su Tankōbon`, url };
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
