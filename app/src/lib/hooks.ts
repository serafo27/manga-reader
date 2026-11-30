import { useEffect, useState, useSyncExternalStore, type DependencyList } from "react";
import { contentLangs, getLangMode, LANGS_EVENT, type LangMode } from "./config";
import { onDbChange } from "./db";
import { downloadQueue } from "./downloads";

export type AsyncState<T> =
  | { status: "loading"; data?: T }
  | { status: "ok"; data: T }
  | { status: "error"; error: Error; data?: T };

/** Esegue una funzione asincrona e la ripete quando cambiano le dipendenze */
export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });
  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ status: "loading", data: s.data }));
    fn(ctrl.signal).then(
      (data) => !ctrl.signal.aborted && setState({ status: "ok", data }),
      (error: Error) => !ctrl.signal.aborted && setState((s) => ({ status: "error", error, data: s.data })),
    );
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Legge dal database locale e si aggiorna a ogni modifica */
export function useDb<T>(fn: () => Promise<T>, deps: DependencyList): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    const load = () => fn().then((v) => alive && setValue(v));
    void load();
    const off = onDbChange(load);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export function useQueue() {
  return useSyncExternalStore(downloadQueue.subscribe, downloadQueue.snapshot);
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Vero quando la media query è soddisfatta; si aggiorna se cambia (es. rotazione dello schermo) */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** Lingue dei contenuti scelte (si aggiorna quando cambiano da un'altra pagina o dal pannello) */
export function useContentLangs(): { mode: LangMode; langs: string[] } {
  const key = useSyncExternalStore(
    (fn) => {
      window.addEventListener(LANGS_EVENT, fn);
      window.addEventListener("storage", fn);
      return () => {
        window.removeEventListener(LANGS_EVENT, fn);
        window.removeEventListener("storage", fn);
      };
    },
    () => `${getLangMode()}|${contentLangs().join(",")}`,
  );
  const [mode, langs] = key.split("|");
  return { mode: mode as LangMode, langs: langs.split(",") };
}
