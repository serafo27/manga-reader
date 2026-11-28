# Tankōbon

Il mio reader di manga personale: una PWA che legge da MangaWorld, online o con i capitoli scaricati sul telefono.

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

## Da fare: spostare il Worker su un account Cloudflare dedicato

Oggi `manga-reader-proxy` vive nello stesso account Cloudflare di manadex
(`https://manga-reader-proxy.manadex-cloudflare-probe.workers.dev`). Il codice è separato, ma i due progetti
condividono la quota gratuita di 100.000 richieste al giorno e il sottodominio `workers.dev`. Per separarli del tutto:

1. Crea un account Cloudflare dedicato e fai `npx wrangler login` con quell'account.
2. Da `worker/`: `npx wrangler deploy`, poi `npx wrangler secret put TOKEN` (anche con un token nuovo).
3. Su GitHub aggiorna la variabile `PROXY_URL` con il nuovo indirizzo e rilancia la workflow Pages.
4. Sul telefono aggiorna indirizzo e token in Impostazioni → Cambia proxy o token.
5. Cancella `manga-reader-proxy` dall'account di manadex.

## Note

- L'app su GitHub Pages è pubblica ma vuota: senza il token il proxy risponde 401.
- Se MangaWorld cambia dominio, aggiorna `MW_BASE` in `app/src/lib/mangaworld.ts` (il proxy accetta già
  qualsiasi `mangaworld.<tld>`).
- Il piano gratuito di Workers concede 100.000 richieste al giorno; scaricare un capitolo ne usa una per pagina.
