# Idea: chat con un'AI nel dettaglio della serie

Stato: **da decidere**, nulla è stato implementato. Ragionamento fatto il 28 novembre 2026.

Nella pagina di una serie, una sezione dove fare domande a un'AI che conosce il contesto del manga.

## Architettura

Il Worker su Cloudflare (`worker/`) è già protetto dal token: si aggiunge un percorso `/chat`.
L'app manda domanda e contesto al Worker, il Worker chiama il modello. La chiave dell'AI resta un segreto
del Worker (`wrangler secret put`), mai nel codice dell'app.

## Modelli gratuiti possibili

Limiti e condizioni dei piani gratuiti cambiano spesso: vanno ricontrollati quando si decide.

1. **Cloudflare Workers AI** — si collega al Worker esistente, senza altri account né chiavi, con una quota
   gratuita giornaliera. Modelli open (Llama, Mistral, Qwen): discreti, più deboli in italiano e sui fatti
   di nicchia. **Punto di partenza consigliato.**
2. **Google Gemini (Flash), piano gratuito** — migliore in italiano e sui manga, può cercare sul web per
   ridurre le invenzioni. Serve una chiave Google; i dati del piano gratuito possono essere usati da Google.
3. **Groq / OpenRouter (modelli gratuiti)** — veloci, ma limiti e modelli disponibili cambiano spesso.

Passare da uno all'altro tocca solo il Worker, non l'app.

## Contesto che l'AI può avere

- Dall'app: titolo, titoli alternativi, generi, trama, volumi e capitoli, **fin dove si è arrivati**
  (progresso in `lib/db.ts`).
- Da ciò che il modello ha imparato: buono sulle serie famose, tende a inventare su quelle di nicchia o sui
  capitoli recenti.
- Non può leggere le pagine: sono immagini. Usare un modello che vede le immagini sarebbe lento, costoso e
  fuori dai piani gratuiti.

## Cosa funzionerebbe

- Bene: chi è un personaggio, spiegare concetti o termini (es. il Nen), riferimenti culturali giapponesi,
  serie simili, ordine di lettura di spin-off e sequel.
- Rischioso: riassunti di capitoli precisi su serie poco note (possibili invenzioni).
- Spoiler: dire al modello "l'utente è al capitolo N, non rivelare nulla dopo". I modelli grandi lo
  rispettano abbastanza, quelli piccoli meno → interruttore "Evita spoiler" acceso di default.

## Interfaccia proposta

- Terza scheda **"Chiedi"** accanto a Volumi e Segnalibri nella pagina della serie (`pages/Series.tsx`).
- Domande pronte da toccare: "Dove ero rimasto?", "Personaggi principali", "Serie simili".
- Risposta che compare mentre viene scritta (streaming).
- Chat salvata sul telefono per ogni serie (IndexedDB, nuovo store in `lib/db.ts`).
- Avviso discreto: "Le risposte possono contenere errori".

## Domande aperte

1. Uso principale: spiegazioni e personaggi, consigli di serie simili o riassunti?
2. Quanto contano gli spoiler?
3. Restare solo su Cloudflare (più semplice, qualità media) o aggiungere una chiave Google (migliore in
   italiano)?
