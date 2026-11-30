# Tankōbon

Il mio reader di manga personale: una PWA che legge da MangaWorld, online o con i capitoli scaricati sul telefono.

La sezione **Anime** cerca nel catalogo di AnimeSaturn ([app/src/lib/animesaturn.ts](app/src/lib/animesaturn.ts)): schede,
lista, episodi visti e "continua a guardare". Gli episodi si aprono sul sito, che protegge i suoi video: il proxy
inoltra solo le pagine HTML, mai i video. Il **Player** della sezione serve per i tuoi video (indirizzo diretto
mp4/webm/HLS o file del telefono), solo in streaming, e ricorda il punto raggiunto.

```
app/     PWA (Vite + React + TypeScript), pubblicata su GitHub Pages
worker/  mini-proxy su Cloudflare Workers: token, solo domini MangaWorld, header CORS
```

Il proxy serve perché MangaWorld non manda header CORS, quindi il browser non può leggerne l'HTML da un altro dominio.
Tutta la logica (ricerca, capitoli, pagine) sta nell'app, in [app/src/lib/mangaworld.ts](app/src/lib/mangaworld.ts).
Nella lettura online le immagini arrivano direttamente dal CDN; per il download offline passano dal proxy e
finiscono nella Cache API del telefono.

## Sviluppo in locale

Serve Node 22 (`nvm use`).

```bash
cd worker && npm install
cp .dev.vars.example .dev.vars   # metti un token a tua scelta
npm run dev                      # proxy su http://localhost:8787
```

```bash
cd app && npm install
npm run dev                      # app su http://localhost:5173
npm test                         # test del parser
```

Alla prima apertura l'app chiede indirizzo del proxy e token.

## Pubblicazione

### 1. Proxy su Cloudflare (gratis)

```bash
cd worker
npx wrangler login
npx wrangler secret put TOKEN    # incolla un token lungo e casuale, es. da: openssl rand -hex 24
npx wrangler deploy              # stampa l'indirizzo, es. https://manga-reader-proxy.<tuo-account>.workers.dev
```

In `worker/wrangler.toml` controlla che `ALLOWED_ORIGINS` contenga l'indirizzo della tua GitHub Pages
(es. `https://<utente>.github.io`) e rilancia `npx wrangler deploy` se lo cambi.

### 2. App su GitHub Pages (gratis)

1. Crea il repository su GitHub e fai push su `main`.
2. In **Settings → Pages**, come sorgente scegli **GitHub Actions**.
3. In **Settings → Secrets and variables → Actions → Variables** aggiungi `PROXY_URL` con l'indirizzo del Worker.
4. A ogni push la workflow fa test, build e pubblica su `https://<utente>.github.io/<repo>/`.

Sul telefono apri l'indirizzo, inserisci il token e usa **Aggiungi a schermata Home**.

## Account Cloudflare

Il proxy vive su un account Cloudflare dedicato, separato da ogni altro progetto:
`https://manga-reader-proxy.tankobon.workers.dev`. Ha la sua quota gratuita di 100.000 richieste al giorno.

Per pubblicarlo serve `wrangler` collegato a quell'account (`npx wrangler whoami` per controllare,
`npx wrangler login` per entrare). Se cambi l'indirizzo del proxy, aggiorna la variabile `PROXY_URL` su GitHub
e aggiungi il vecchio indirizzo a `RETIRED_PROXY_URLS` in `app/src/lib/config.ts`: l'app installata passa da sola
al nuovo.

## Amici invitati

Il proxy può dare un accesso personale a qualche amico, ognuno con un limite di richieste al giorno,
revocabile quando vuoi. Il tuo token (`TOKEN`) resta quello dell'amministratore, senza limiti.
Gli accessi degli amici stanno in un database Cloudflare D1 gratuito, che conserva solo l'hash dei token.

Il database (`manga-reader`) è già creato e collegato in `wrangler.toml`. Per attivarlo, una volta sola:

```bash
cd worker
git pull                                     # schema.sql e wrangler.toml aggiornati
npx wrangler d1 execute manga-reader --remote --file schema.sql
npx wrangler deploy
```

Poi nell'app: **Impostazioni → Connessione → Amici**. Scrivi il nome, scegli il limite e crei un link di invito:
chi lo apre ha l'app già configurata. Il link contiene il suo token personale e si vede una volta sola.
Senza database il proxy funziona come prima, solo con il tuo token, e la voce Amici non compare.

## Note

- L'app su GitHub Pages è pubblica ma vuota: senza il token il proxy risponde 401.
- Se MangaWorld cambia dominio, aggiorna `MW_BASE` in `app/src/lib/mangaworld.ts` (il proxy accetta già
  qualsiasi `mangaworld.<tld>`).
- Il piano gratuito di Workers concede 100.000 richieste al giorno; scaricare un capitolo ne usa una per pagina.
