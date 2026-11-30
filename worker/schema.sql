-- Database degli amici invitati al proxy (Cloudflare D1).
-- Si applica con: npx wrangler d1 execute manga-reader --remote --file schema.sql
-- (in locale: --local al posto di --remote). Si può rieseguire senza danni.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- SHA-256 del token: il token vero si vede una volta sola, quando si crea l'invito
  token_hash TEXT NOT NULL UNIQUE,
  daily_limit INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Richieste al proxy per amico e per giorno (AAAA-MM-GG, UTC)
CREATE TABLE IF NOT EXISTS usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- Sincronizzazione tra dispositivi: una riga per voce (serie, progresso, pagina, segnalibro, impostazione).
-- owner è "admin" o l'id dell'amico: ogni accesso ha il suo spazio. Vince la voce con updated_at più alto
-- (l'ora della modifica sul dispositivo); seq è l'ora di scrittura sul proxy, per chiedere "cosa è cambiato".
CREATE TABLE IF NOT EXISTS sync (
  owner TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  data TEXT,
  updated_at INTEGER NOT NULL,
  device TEXT,
  seq INTEGER NOT NULL,
  PRIMARY KEY (owner, kind, key)
);
CREATE INDEX IF NOT EXISTS sync_seq ON sync (owner, seq);

-- Dispositivi che si sincronizzano, con l'ultima volta che si sono fatti sentire
CREATE TABLE IF NOT EXISTS devices (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (owner, id)
);
