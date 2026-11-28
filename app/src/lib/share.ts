// Condivisione di una serie con il foglio di condivisione del telefono, o copiando il link.
// Si condivide la pagina su MangaWorld: il link dell'app non funzionerebbe per altri,
// perché senza il token del proxy si fermerebbe alla schermata di configurazione.

import { seriesUrl, type Series } from "./mangaworld";

export type ShareResult = "shared" | "copied" | "cancelled";

export async function shareSeries(series: Pick<Series, "id" | "slug" | "title">): Promise<ShareResult> {
  const url = seriesUrl(series.id, series.slug);
  const data = { title: series.title, text: `${series.title} su MangaWorld`, url };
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
