// Coda delle modifiche da mandare agli altri dispositivi. Ogni scrittura importante (libreria, progressi,
// pagine, segnalibri) lascia qui la sua voce con l'ora della modifica; lib/sync.ts la manda al proxy.
// Le voci della stessa cosa si sovrascrivono: conta solo l'ultima versione.

export type SyncKind = "series" | "progress" | "position" | "bookmark" | "setting";

export interface SyncEntry {
  kind: SyncKind;
  key: string;
  /** null = cancellata (la "lapide" che impedisce agli altri dispositivi di farla ricomparire) */
  data: unknown;
  /** Ora della modifica, in ms: vince la più recente */
  updatedAt: number;
}

const OUTBOX_KEY = "tankobon.syncOutbox";

function read(): Record<string, SyncEntry> {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "{}") as Record<string, SyncEntry>;
  } catch {
    return {};
  }
}

function write(all: Record<string, SyncEntry>): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(all));
  } catch {
    // Senza spazio locale la modifica resta solo qui: verrà ripresa alla prossima sincronizzazione completa
  }
}

const id = (kind: string, key: string) => `${kind}:${key}`;

/** Mentre si applicano le modifiche arrivate da un altro dispositivo non si rimandano indietro */
let applying = false;
export function whileApplying<T>(fn: () => Promise<T>): Promise<T> {
  applying = true;
  return fn().finally(() => {
    applying = false;
  });
}

let onQueued: (() => void) | null = null;
/** lib/sync.ts si registra qui per partire poco dopo ogni modifica */
export function onSyncQueued(fn: () => void): void {
  onQueued = fn;
}

/** Registra una modifica da sincronizzare */
export function track(kind: SyncKind, key: string, data: unknown, updatedAt = Date.now()): void {
  if (applying) return;
  const all = read();
  const prev = all[id(kind, key)];
  // Una voce più vecchia di quella già in coda non la sostituisce (succede solo con la prima copia completa)
  if (prev && prev.updatedAt > updatedAt) return;
  all[id(kind, key)] = { kind, key, data, updatedAt };
  write(all);
  onQueued?.();
}

/** Registra più modifiche in una volta, senza sostituire quelle più recenti già in coda */
export function trackMany(entries: SyncEntry[]): void {
  if (applying || entries.length === 0) return;
  const all = read();
  for (const e of entries) {
    const prev = all[id(e.kind, e.key)];
    if (!prev || prev.updatedAt <= e.updatedAt) all[id(e.kind, e.key)] = e;
  }
  write(all);
  onQueued?.();
}

export function pendingEntries(): SyncEntry[] {
  return Object.values(read());
}

/** Toglie dalla coda le voci mandate, se nel frattempo non sono cambiate */
export function markSent(sent: SyncEntry[]): void {
  const all = read();
  for (const e of sent) {
    const cur = all[id(e.kind, e.key)];
    if (cur && cur.updatedAt === e.updatedAt) delete all[id(e.kind, e.key)];
  }
  write(all);
}

/** La voce in coda per questa cosa, se c'è (una modifica locale non ancora mandata vince su quelle in arrivo) */
export function pendingFor(kind: SyncKind, key: string): SyncEntry | undefined {
  return read()[id(kind, key)];
}
