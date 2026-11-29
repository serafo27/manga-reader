// Scelte da ritrovare dopo un aggiornamento della pagina (scheda aperta, filtri): durano quanto la sessione
export function readSession<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try {
    const raw = sessionStorage.getItem(`tankobon.${key}`);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeSession(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(`tankobon.${key}`, JSON.stringify(value));
  } catch {
    // Senza memoria del browser si riparte dalla scheda iniziale
  }
}

/** Controllo per valori presi da un elenco fisso */
export const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (values as readonly string[]).includes(v);
