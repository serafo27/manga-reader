// Sincronizzazione tra dispositivi dello stesso accesso al proxy (lo stesso token = lo stesso spazio).
// Ogni giro manda le modifiche in coda (lib/syncQueue.ts) e riceve quelle fatte altrove; per ogni voce
// vince la modifica più recente. Parte all'apertura, poco dopo ogni modifica, ogni pochi minuti e a mano.

import { useEffect, useState } from "react";
import { getConfig, LANGS_EVENT } from "./config";
import { db, notifyDbChange, seriesSyncData, type BookmarkRecord, type PositionRecord, type ProgressRecord, type SeriesRecord } from "./db";
import type { Series } from "./mangaworld";
import { fetchSeries } from "./sources";
import { markSent, onSyncQueued, pendingEntries, pendingFor, trackMany, whileApplying, type SyncEntry } from "./syncQueue";

// ---------- Dispositivo ----------

const DEVICE_ID_KEY = "tankobon.deviceId";
const DEVICE_NAME_KEY = "tankobon.deviceName";

export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "senza-spazio";
  }
}

/** "Telefono", "Tablet" o "Computer", finché non lo si rinomina */
export function defaultDeviceName(ua = navigator.userAgent): string {
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "Tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "Telefono";
  return "Computer";
}

export function deviceName(): string {
  try {
    return localStorage.getItem(DEVICE_NAME_KEY) || defaultDeviceName();
  } catch {
    return defaultDeviceName();
  }
}

export function saveDeviceName(name: string): void {
  try {
    localStorage.setItem(DEVICE_NAME_KEY, name.trim().slice(0, 40));
  } catch {
    // pazienza
  }
  void syncNow();
}

// ---------- Preferenze che viaggiano ----------

/** Le preferenze uguali su tutti i dispositivi (non quelle legate allo schermo, come le due pagine affiancate) */
export const SYNCED_SETTINGS = [
  "tankobon.prefs",
  "tankobon.libraryView",
  "tankobon.resumeStyle",
  "tankobon.chapterList",
  "tankobon.recent",
  "tankobon.readerLight",
  "tankobon.librarySort",
  "tankobon.downloadAhead",
  "tankobon.autoDeleteRead",
  "tankobon.langMode",
  "tankobon.langOrder",
  "tankobon.seriesSource",
  "tankobon.mdLinks",
  "tankobon.arcs",
  "tankobon.groupBy",
];

const SNAPSHOT_KEY = "tankobon.syncSnapshot";
const CURSOR_KEY = "tankobon.syncCursor";
const ENABLED_KEY = "tankobon.syncEnabled";
const STATUS_KEY = "tankobon.syncStatus";

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // pazienza
  }
}

/** Le preferenze cambiate dall'ultimo giro diventano voci da mandare */
function queueSettingChanges(): void {
  const snap = readJson<Record<string, string | null> | null>(SNAPSHOT_KEY, null);
  const first = snap === null;
  const entries: SyncEntry[] = [];
  const next: Record<string, string | null> = {};
  for (const key of SYNCED_SETTINGS) {
    let v: string | null = null;
    try {
      v = localStorage.getItem(key);
    } catch {
      // niente
    }
    next[key] = v;
    // Al primo giro le preferenze di questo dispositivo valgono poco: se altrove ce ne sono, vincono quelle
    if (first ? v !== null : snap[key] !== v) entries.push({ kind: "setting", key, data: v, updatedAt: first ? 1 : Date.now() });
  }
  writeJson(SNAPSHOT_KEY, next);
  trackMany(entries);
}

export function getSyncEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
}
export function saveSyncEnabled(on: boolean): void {
  try {
    localStorage.setItem(ENABLED_KEY, on ? "on" : "off");
  } catch {
    // pazienza
  }
  if (on) void syncNow();
  emit();
}

// ---------- Stato ----------

export interface SyncDevice {
  id: string;
  name: string;
  lastSeen: number;
}

export interface SyncStatus {
  state: "idle" | "syncing" | "ok" | "offline" | "error";
  lastSync?: number;
  error?: string;
  /** Il proxy non conosce ancora la sincronizzazione: va aggiornato */
  needsProxyUpdate?: boolean;
  devices: SyncDevice[];
}

let status: SyncStatus = { state: "idle", devices: [], ...readJson<Partial<SyncStatus>>(STATUS_KEY, {}) };
if (status.state === "syncing") status.state = "idle";
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function setStatus(next: Partial<SyncStatus>) {
  status = { ...status, ...next };
  writeJson(STATUS_KEY, { lastSync: status.lastSync, devices: status.devices, state: status.state, error: status.error, needsProxyUpdate: status.needsProxyUpdate });
  emit();
}

export function useSyncStatus(): SyncStatus & { pending: number; enabled: boolean } {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { ...status, pending: pendingEntries().length, enabled: getSyncEnabled() };
}

// ---------- Progressi arrivati da altri dispositivi (per l'avviso nella pagina della serie) ----------

export interface RemoteProgress {
  device: string;
  /** Il punto di lettura che c'era qui prima, per poterci tornare */
  previous: ProgressRecord;
}
const remoteProgress = new Map<string, RemoteProgress>();
/** Una volta letto, l'avviso non si ripete */
export function takeRemoteProgress(seriesId: string): RemoteProgress | undefined {
  const r = remoteProgress.get(seriesId);
  remoteProgress.delete(seriesId);
  return r;
}

// ---------- Prima copia completa ----------

/** Al primo giro (o dopo un'importazione) si manda tutto quello che c'è, con l'ora di ogni voce */
export async function queueEverything(): Promise<void> {
  const d = await db();
  const [series, progress, positions, bookmarks] = await Promise.all([
    d.getAll("series"),
    d.getAll("progress"),
    d.getAll("positions"),
    d.getAll("bookmarks"),
  ]);
  const entries: SyncEntry[] = [
    ...series.filter((s) => s.inLibrary).map((s) => ({ kind: "series" as const, key: s.id, data: seriesSyncData(s), updatedAt: s.addedAt ?? s.fetchedAt ?? 1 })),
    ...progress.map((p) => ({ kind: "progress" as const, key: p.seriesId, data: p, updatedAt: p.updatedAt || 1 })),
    ...positions.map((p) => ({ kind: "position" as const, key: p.chapterId, data: p, updatedAt: p.updatedAt || 1 })),
    ...bookmarks.map((b) => ({ kind: "bookmark" as const, key: b.id, data: b, updatedAt: b.createdAt || 1 })),
  ];
  trackMany(entries);
}

// ---------- Applicare quello che arriva ----------

interface RemoteChange extends SyncEntry {
  device: string | null;
}

/** Serie arrivate da altri dispositivi e mai aperte qui: si scaricano i capitoli in un secondo momento */
const toFetch = new Set<string>();

async function apply(changes: RemoteChange[], devices: SyncDevice[]): Promise<boolean> {
  const me = deviceId();
  const names = new Map(devices.map((dv) => [dv.id, dv.name]));
  let settingsChanged = false;
  await whileApplying(async () => {
    const d = await db();
    for (const c of changes) {
      // Le proprie modifiche tornano indietro dal proxy: già applicate
      if (c.device === me) continue;
      // Una modifica locale non ancora mandata e più recente vince
      const mine = pendingFor(c.kind, c.key);
      if (mine && mine.updatedAt >= c.updatedAt) continue;

      if (c.kind === "series") {
        const data = c.data as ReturnType<typeof seriesSyncData> | null;
        if (!data) continue;
        const prev = await d.get("series", c.key);
        if (prev) {
          await d.put("series", { ...prev, inLibrary: data.inLibrary, paused: data.paused || undefined, addedAt: data.addedAt ?? undefined });
        } else {
          const stub: Series = { id: c.key, slug: data.slug, title: data.title, cover: data.cover, plot: "", altTitles: "", genres: [], volumes: [] };
          const rec: SeriesRecord = { id: c.key, series: stub, inLibrary: data.inLibrary, paused: data.paused || undefined, addedAt: data.addedAt ?? undefined, fetchedAt: 0 };
          await d.put("series", rec);
          toFetch.add(c.key);
        }
      } else if (c.kind === "progress") {
        const data = c.data as ProgressRecord | null;
        const prev = await d.get("progress", c.key);
        if (!data) {
          if (prev) await d.delete("progress", c.key);
          continue;
        }
        await d.put("progress", data);
        // Il punto di lettura si è spostato su un altro dispositivo: la pagina della serie lo dirà
        if (prev && prev.pageCount > 0 && (prev.chapterId !== data.chapterId || prev.page !== data.page) && data.updatedAt > prev.updatedAt) {
          remoteProgress.set(c.key, { device: names.get(c.device ?? "") ?? "un altro dispositivo", previous: prev });
        }
      } else if (c.kind === "position") {
        if (c.data) await d.put("positions", c.data as PositionRecord);
        else await d.delete("positions", c.key);
      } else if (c.kind === "bookmark") {
        if (c.data) await d.put("bookmarks", c.data as BookmarkRecord);
        else await d.delete("bookmarks", c.key);
      } else if (c.kind === "setting") {
        if (!SYNCED_SETTINGS.includes(c.key)) continue;
        try {
          if (typeof c.data === "string") localStorage.setItem(c.key, c.data);
          else localStorage.removeItem(c.key);
        } catch {
          continue;
        }
        const snap = readJson<Record<string, string | null>>(SNAPSHOT_KEY, {});
        snap[c.key] = typeof c.data === "string" ? c.data : null;
        writeJson(SNAPSHOT_KEY, snap);
        settingsChanged = true;
      }
    }
  });
  if (changes.length) notifyDbChange();
  if (settingsChanged) window.dispatchEvent(new Event(LANGS_EVENT));
  return settingsChanged;
}

/** Completa le serie arrivate solo con titolo e copertina, poche alla volta */
async function fetchMissingSeries(): Promise<void> {
  const ids = [...toFetch].slice(0, 6);
  for (const id of ids) {
    toFetch.delete(id);
    const d = await db();
    const rec = await d.get("series", id);
    if (!rec || rec.fetchedAt) continue;
    try {
      const series = await fetchSeries(id, rec.series.slug);
      // Direttamente, senza storeSeries: altrimenti tutti i capitoli sembrerebbero "nuovi"
      await d.put("series", { ...rec, series, fetchedAt: Date.now() });
      notifyDbChange();
    } catch {
      toFetch.add(id);
    }
  }
}

// ---------- Un giro ----------

class SyncHttpError extends Error {
  constructor(
    message: string,
    readonly proxyUpdate = false,
  ) {
    super(message);
  }
}

async function post(body: unknown): Promise<{ changes: RemoteChange[]; cursor: number; more: boolean; devices: SyncDevice[] }> {
  const cfg = getConfig();
  if (!cfg) throw new SyncHttpError("Manca la configurazione del proxy");
  const res = await fetch(`${cfg.proxyUrl.replace(/\/+$/, "")}/sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();
  const text = (await res.text().catch(() => "")).slice(0, 200);
  if (res.status === 401) throw new SyncHttpError("Il proxy ha rifiutato il token");
  // Proxy vecchio (non conosce /sync) o database senza le tabelle nuove
  if (res.status === 404 || res.status === 405 || res.status === 500) throw new SyncHttpError(text || `Errore ${res.status}`, true);
  throw new SyncHttpError(text || `Il proxy ha risposto con l'errore ${res.status}`);
}

let running: Promise<void> | null = null;
let again = false;

/** Un giro completo di sincronizzazione (se ce n'è già uno in corso, ne segue un altro) */
export function syncNow(): Promise<void> {
  if (!getConfig()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await round();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function round(): Promise<void> {
  if (!navigator.onLine) {
    setStatus({ state: "offline" });
    return;
  }
  setStatus({ state: "syncing" });
  try {
    let cursor = readJson<number | null>(CURSOR_KEY, null);
    if (cursor === null) {
      await queueEverything();
      cursor = 0;
    }
    queueSettingChanges();
    const me = { id: deviceId(), name: deviceName() };
    let devices = status.devices;
    for (let guard = 0; guard < 200; guard++) {
      const batch = pendingEntries()
        .sort((a, b) => a.updatedAt - b.updatedAt)
        .slice(0, 400);
      const res = await post({ device: me, since: cursor, changes: batch });
      markSent(batch);
      devices = res.devices;
      await apply(res.changes, res.devices);
      cursor = res.cursor;
      writeJson(CURSOR_KEY, cursor);
      if (!res.more && pendingEntries().length === 0) break;
    }
    setStatus({ state: "ok", lastSync: Date.now(), error: undefined, needsProxyUpdate: false, devices });
    void fetchMissingSeries();
  } catch (e) {
    if (e instanceof SyncHttpError) setStatus({ state: "error", error: e.message, needsProxyUpdate: e.proxyUpdate });
    else setStatus({ state: navigator.onLine ? "error" : "offline", error: (e as Error).message });
  }
}

// ---------- Quando partire ----------

let started = false;
let debounce: number | undefined;

/** Da chiamare una volta all'avvio dell'app */
export function startSync(): void {
  if (started) return;
  started = true;
  const auto = () => getConfig() && getSyncEnabled();
  onSyncQueued(() => {
    emit();
    if (!auto()) return;
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => void syncNow(), 4000);
  });
  if (auto()) window.setTimeout(() => void syncNow(), 1500);
  window.setInterval(() => {
    if (auto() && document.visibilityState === "visible") void syncNow();
  }, 3 * 60_000);
  document.addEventListener("visibilitychange", () => {
    if (auto() && document.visibilityState === "visible") void syncNow();
  });
  window.addEventListener("online", () => {
    if (auto()) void syncNow();
  });
  window.addEventListener("offline", () => setStatus({ state: "offline" }));
}

/** "2 minuti fa", "3 ore fa", "ieri" */
export function timeAgo(ts: number | undefined, now = Date.now()): string {
  if (!ts) return "mai";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "ora";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "1 minuto fa" : `${m} minuti fa`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "1 ora fa" : `${h} ore fa`;
  const g = Math.round(h / 24);
  return g === 1 ? "ieri" : `${g} giorni fa`;
}
