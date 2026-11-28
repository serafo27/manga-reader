# Idea: notifiche dei capitoli nuovi

Stato: **da decidere**, nulla è stato implementato. Ragionamento fatto il 28 novembre 2026.

Oggi i capitoli nuovi si scoprono solo aprendo l'app (controllo in `app/src/lib/updates.ts`, etichette
"N nuovi"). Per avvisare ad app chiusa serve qualcuno che lavori quando l'app non è aperta: il proxy.

## Come funzionerebbe

1. **Il proxy controlla a orari fissi.** Un Cron Trigger di Cloudflare (gratuito) avvia il Worker, per
   esempio ogni 2 ore, e confronta l'ultimo capitolo di ogni serie seguita con quello che conosceva.
2. **Il proxy sa cosa si segue.** Attivando le notifiche, l'app manda al proxy le serie in libreria
   (solo id, slug e ultimo capitolo) e le aggiorna quando si aggiungono o tolgono serie. Nuove tabelle
   nel database D1 già usato per gli amici (`worker/schema.sql`):
   - `subscriptions`: endpoint e chiavi Web Push di ogni telefono, legati al token (amministratore o amico);
   - `follows`: serie seguite per ogni iscrizione, con l'ultimo capitolo noto.
3. **Il proxy manda la notifica** con Web Push: arriva anche ad app chiusa, toccandola si apre la pagina
   della serie. Esempio: "Hunter x Hunter: è uscito il Capitolo 401". Più serie insieme: una sola
   notifica, "3 serie con capitoli nuovi".
4. **Nell'app:** interruttore "Notifiche capitoli nuovi" nelle Impostazioni (chiede il permesso) e una
   campanella nella pagina della serie per escludere quelle che non interessano.

## Limiti

- **iPhone:** notifiche solo con l'app **aggiunta alla schermata Home**, iOS 16.4 o successivo. Dal Safari
  normale no. Su Android anche dal browser. Il permesso va chiesto dopo un tocco dell'utente.
- **Piano gratuito Cloudflare:** al massimo 50 richieste esterne per esecuzione. Le serie in comune tra
  amici si controllano una volta sola; se sono più di 50 si controllano a rotazione (ogni serie ogni 2–4
  ore). Sul totale giornaliero sono poche centinaia di richieste su 100.000.
- **Secondo lettore delle pagine:** il proxy deve leggere da solo la pagina della serie. Basta l'ultimo
  capitolo, il primo `li.ch-row[data-chapter]` della pagina (HTMLRewriter). Se MangaWorld cambia
  markup, vanno aggiornati due punti (app e proxy).
- **Privacy:** il proxy conosce le serie seguite da ciascuno. Le notifiche sono facoltative e personali.

## Cosa serve tecnicamente

- Worker: handler `scheduled`, endpoint per iscriversi e aggiornare le serie seguite, invio Web Push
  (chiavi VAPID, firma ES256 e cifratura aes128gcm con WebCrypto, senza librerie Node).
- Chiavi VAPID: la privata come segreto del Worker (`wrangler secret put VAPID_PRIVATE_KEY`), la
  pubblica nell'app.
- App: il service worker generato da vite-plugin-pwa va esteso (opzione `importScripts` o passaggio a
  `injectManifest`) per gestire `push` e `notificationclick`.
- `wrangler.toml`: `[triggers] crons = ["0 */2 * * *"]`.

## Alternativa: bot Telegram

Il proxy manda un messaggio in una chat Telegram invece della notifica.
- Pro: uguale su iPhone e Android, nessuna installazione sulla schermata Home, codice molto più semplice.
- Contro: serve Telegram; il messaggio apre un link, non l'app come una notifica.

## Domande aperte

1. Web Push (consigliato, se tutti usano l'app dalla schermata Home) o Telegram?
2. Frequenza: proposta ogni 2 ore, senza notifiche di notte (23–8).
3. Notifiche anche per gli amici, ognuno con le sue serie, o solo per l'amministratore?
