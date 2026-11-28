// Schermo sempre acceso mentre si legge (Screen Wake Lock API).
// Il telefono rilascia il blocco quando l'app va in secondo piano: lo si richiede al ritorno.

import { useEffect } from "react";

export const wakeLockSupported = () => typeof navigator !== "undefined" && "wakeLock" in navigator;

export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !wakeLockSupported()) return;
    let sentinel: WakeLockSentinel | null = null;
    let alive = true;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const s = await navigator.wakeLock.request("screen");
        if (alive) sentinel = s;
        else void s.release();
      } catch {
        // Rifiutato (batteria scarica, risparmio energetico…): lo schermo si spegne come sempre
      }
    };
    const onVisible = () => void acquire();

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [enabled]);
}
