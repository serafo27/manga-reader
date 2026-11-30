# Sincronizzazione tra dispositivi

Idea discussa il 30 novembre 2026, **realizzata lo stesso giorno**: proxy in `worker/src/index.ts` (`/sync`, tabelle `sync` e `devices` in `worker/schema.sql`), app in `app/src/lib/sync.ts`, `app/src/lib/syncQueue.ts` e `app/src/pages/SyncSettings.tsx`. Sotto il ragionamento di partenza.

## Obiettivo

Leggere sul telefono e sul tablet (o su più telefoni) e ritrovare ovunque la stessa situazione: libreria,
capitoli letti, pagina a cui si è arrivati, segnalibri. Tutto automatico, senza premere niente.

## Perché è fattibile

- **Il database c'è già**: il proxy (`worker/`) usa D1 per gli amici (`users`, `usage` in `worker/schema.sql`).
  Basta una tabella in più.
- **L'identità c'è già**: ogni dispositivo ha un token (quello dell'amministratore o di un amico). Lo stesso
  token su due dispositivi = lo stesso spazio di sincronizzazione; ogni amico ha il suo, separato.
- **Il contenuto è già definito**: il backup (`app/src/lib/backup.ts`) esporta libreria, progressi, pagine
  raggiunte, segnalibri e le preferenze in `SETTING_KEYS`. È esattamente quello da sincronizzare.
- I dati restano sull'account Cloudflare dell'utente, nessun servizio esterno.

## Cosa si sincronizza

| Dato | Dove sta oggi | Note |
|---|---|---|
| Serie in libreria, pausa | IndexedDB `series` (SeriesRecord) | non serve copiare tutta la serie: basta id, slug, titolo, copertina, `inLibrary`, `paused`, `addedAt`; il resto si riscarica |
| Capitoli letti, punto di lettura | IndexedDB `progress` (ProgressRecord) | |
| Pagina raggiunta per capitolo, cronologia | IndexedDB `positions` (PositionRecord) | compreso `hidden` (voci tolte dalla cronologia) |
| Segnalibri | IndexedDB `bookmarks` | |
| Saghe create a mano | localStorage `tankobon.arcs` | |
| Preferenze di lettura e dell'app | localStorage, chiavi di `SETTING_KEYS` | escluse quelle legate al dispositivo (es. schermo sempre acceso, due pagine affiancate) |

**Non si sincronizzano**: i capitoli scaricati (immagini nella Cache API, troppo pesanti; ogni dispositivo
scarica i suoi) e la configurazione del proxy (indirizzo e token).

## Come gestire i conflitti

Il caso tipico: si legge sul telefono offline e intanto sul tablet. Soluzione: sincronizzare **voce per voce**,
ognuna con la sua ora di modifica (`updatedAt`); **vince la più recente**.

- Telefono al capitolo 136, tablet al 140 → resta il 140 (quello aggiornato dopo).
- **Cancellazioni come voci**: "Segna come non letto", togliere un segnalibro o una serie dalla libreria
  lasciano una "lapide" (voce con `deleted: true` e la sua ora), così l'altro dispositivo non la fa
  ricomparire. Le lapidi si possono eliminare dopo qualche mese.
- I capitoli letti di una serie: meglio un insieme con ora per capitolo, così due dispositivi che segnano
  capitoli diversi non si sovrascrivono.
- Le modifiche fatte offline restano in coda e partono appena torna la rete.

## Quando sincronizzare

- all'apertura dell'app;
- quando si esce da un capitolo (lì cambiano progresso e pagina);
- ogni pochi minuti mentre l'app è aperta;
- a mano, con "Sincronizza ora".

Ogni volta: si inviano le voci cambiate dall'ultima sincronizzazione e si ricevono quelle cambiate altrove
dopo l'ultima ora vista (`since`).

## Lato proxy (worker)

Nuova tabella, una riga per voce:

```sql
CREATE TABLE IF NOT EXISTS sync (
  owner TEXT NOT NULL,      -- "admin" o l'id dell'amico
  kind TEXT NOT NULL,       -- series | progress | position | bookmark | setting
  key TEXT NOT NULL,        -- id della voce (es. id serie, id capitolo)
  data TEXT,                -- JSON della voce, NULL se cancellata
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner, kind, key)
);
CREATE INDEX IF NOT EXISTS sync_since ON sync (owner, updated_at);
```

Due indirizzi, con lo stesso controllo del token di oggi:

- `GET /sync?since=<ms>` → le voci del proprietario con `updated_at > since`;
- `POST /sync` con un elenco di voci → per ognuna si scrive solo se più recente di quella salvata.

Le richieste di sync non dovrebbero contare nel limite giornaliero degli amici (come le immagini).

Per attivarlo servirà: `npx wrangler d1 execute manga-reader --remote --file schema.sql` e poi
`npx wrangler deploy`, entrambi dalla cartella `worker`.

## Lato app

- Registrare l'ora di modifica su ogni scrittura in `lib/db.ts` (molte voci hanno già `updatedAt`) e le
  cancellazioni come lapidi.
- Un modulo `lib/sync.ts`: coda delle modifiche locali, invio/ricezione, unione (vince la più recente),
  ricordare l'ultima ora vista.
- Dopo una ricezione: `notifyDbChange()`, così le pagine aperte si aggiornano da sole.
- Interfaccia (prima un mockup, come sempre): una riga in Impostazioni con lo stato
  ("Sincronizzato 2 minuti fa"), "Sincronizza ora" e un interruttore per disattivarla.

## Punti da decidere quando si riprende

- Quali preferenze sono "del dispositivo" e quali vanno sincronizzate.
- Se mostrare un avviso quando arriva un progresso più avanti da un altro dispositivo
  ("Sul tablet sei arrivato al capitolo 140").
- Primo collegamento di un dispositivo nuovo: unire con quello che ha già (come fa l'importazione del backup).
