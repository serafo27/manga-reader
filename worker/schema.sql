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
