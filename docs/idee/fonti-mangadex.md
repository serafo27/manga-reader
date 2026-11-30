# Idea: MangaDex come seconda fonte (tutte le lingue)

Stato: **decisioni prese il 30 novembre 2026, prossimo passo la verifica tecnica**. Ragionamento iniziale del 29 novembre 2026.

Mockup: https://claude.ai/artifact/JzzkgXcXndMqNCHA2Nxkbv (fila "Tutto in un'unica app").

## Perché

Cercando "Yu Yu Hakusho" non si trova nulla: MangaWorld non ce l'ha (c'è solo *Sensei Hakusho*; di Togashi
solo *Hunter x Hunter*). Su MangaDex, controllato via API:

- *Yu★Yu★Hakusho* (`44a5cbe1-0204-4cc7-a1ff-0fda2ac004b6`): 0 capitoli in italiano, 0 in inglese (serie con
  licenza: MangaDex tiene solo la scheda e i link ai negozi).
- *YuYu Hakusho (Official Colored)* (`0ca29dc2-6e44-408d-aa02-3e8e93d87532`): 0 in italiano, 8 in inglese su 175.
- In italiano c'è solo una doujinshi di 4 capitoli.

Quindi MangaDex **non** risolve Yu Yu Hakusho, ma allarga il catalogo: circa **2.900 serie con capitoli in
italiano** e **49.500 in inglese** (MangaWorld ne ha circa 3.300, tutte in italiano). Forte su manhwa, webtoon,
serie poco note e senza edizione ufficiale; debole sui grandi titoli con licenza, che rimuove.

## Cosa cambierebbe nell'app

- **Ricerca**: risultati di MangaWorld e MangaDex insieme, con l'etichetta della fonte (MW, MD) e la lingua;
  filtro "Lingua".
- **Lingue preferite** (Impostazioni): un ordine, es. *Italiano, poi Inglese*. Per ogni capitolo si prende la
  prima lingua disponibile; ogni capitolo mostra la sua lingua.
- **Gruppi di traduzione**: su MangaDex un capitolo può avere più versioni; se ne sceglie una (lingua preferita,
  poi la più recente) e si mostra il gruppo, come chiede MangaDex.
- **Scheda della serie**: stessa grafica, fonte indicata; copertina, trama e autore dall'API.
- **Lettore, download, capitoli nuovi, scaffali, backup, amici**: uguali per tutte le fonti. Su MangaDex i
  capitoli nuovi si leggono dall'API (più affidabile).
- **Serie già salvate**: restano di MangaWorld, con progressi e segnalibri.

## Cosa cambierebbe dietro

- **Proxy** (`worker/src/index.ts`): consentire `api.mangadex.org`, `uploads.mangadex.org` (copertine) e i server
  delle immagini `*.mangadex.network` (indirizzi che cambiano, li dà `GET /at-home/server/<chapterId>`).
  Poi `npx wrangler deploy`.
- **Regole di MangaDex**: niente pubblicità, citare i gruppi, circa 5 richieste al secondo al massimo.
- **Codice**: `app/src/lib/mangaworld.ts` diventa una "fonte" con un'interfaccia comune (cerca, serie, pagine del
  capitolo, classifiche facoltative); nuovo `lib/sources/mangadex.ts`. Gli id delle serie prendono un prefisso
  (`mw:` / `md:`); gli id salvati senza prefisso valgono come MangaWorld. Migrazione dei dati in IndexedDB con test.

## API utili

- Cerca: `GET https://api.mangadex.org/manga?title=…&availableTranslatedLanguage[]=it&includes[]=cover_art`
- Capitoli: `GET /manga/<id>/feed?translatedLanguage[]=it&translatedLanguage[]=en&order[chapter]=asc&limit=500&includes[]=scanlation_group`
- Pagine: `GET /at-home/server/<chapterId>` → `baseUrl` + `/data/<hash>/<file>`
- Copertine: `https://uploads.mangadex.org/covers/<mangaId>/<file>.256.jpg`

## Passi

1. Fonte generica e migrazione degli id (nessun cambiamento visibile).
2. MangaDex in ricerca, scheda della serie e lettore, con lingue preferite e gruppi.
3. Download, capitoli nuovi e proxy per MangaDex; aggiornamento del proxy da parte del proprietario.

## Decisioni (30 novembre 2026)

- **Un'app sola**: niente scheda o sezione "MangaDex". Catalogo, ricerca e libreria mescolano le fonti.
- **Lingue**: italiano, poi inglese (ordine modificabile nelle Impostazioni, con altre lingue). Pastiglia "IT · EN" in alto
  nel Catalogo e nella ricerca che apre il filtro: Solo italiano / Italiano, poi inglese / Tutte le mie lingue.
- **Una serie, una scheda**: le serie presenti su entrambe le fonti si uniscono (abbinamento per titolo, titoli alternativi,
  anno; nel dubbio restano separate). "Non è la stessa serie" per separarle a mano.
- **Fonte visibile e scelta**: nella ricerca sotto la copertina le fonti ("MangaWorld · MangaDex"); nella pagina della serie
  la riga "Fonte" con Automatica (per ogni capitolo la lingua preferita, da qualunque sito) / Solo MangaWorld /
  Solo MangaDex; su ogni capitolo lingua e fonte (IT·MW, EN·MD) e il gruppo di traduzione per MangaDex.
- **Classifiche, tendenza, raccolte**: restano di MangaWorld (MangaDex non ne ha di equivalenti); Nuove uscite, Generi
  e A–Z mescolano le fonti.

## Prossimo passo

Verifica tecnica: richieste a MangaDex dal proxy Cloudflare (API, copertine, server delle immagini) e regole attuali
sull'uso delle immagini; poi aggiornamento del proxy (da ripubblicare) e i passi sopra.

Nota: per i controlli è stato aggiunto `api.mangadex.org` agli host permessi dell'ambiente cloud "manga-reader".
