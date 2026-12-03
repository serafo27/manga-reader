// Nuvoletta in alto vicino all'ingranaggio: lo stato della sincronizzazione a colpo d'occhio
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getConfig } from "../lib/config";
import { useSyncStatus } from "../lib/sync";

const CLOUD = "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5H7z";

type Look = "syncing" | "ok" | "wait" | "error";

export function SyncBadge() {
  const sync = useSyncStatus();
  const [flash, setFlash] = useState(false);
  const prev = useRef(sync.state);

  // Finita una sincronizzazione (o un errore) la scritta resta un attimo, poi si richiude
  useEffect(() => {
    const was = prev.current;
    prev.current = sync.state;
    if (was === "syncing" && sync.state !== "syncing") {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 2600);
      return () => clearTimeout(t);
    }
  }, [sync.state]);

  if (!getConfig() || !sync.enabled) return null;

  const look: Look =
    sync.state === "syncing" ? "syncing" : sync.state === "error" ? "error" : sync.state === "offline" || sync.pending > 0 ? "wait" : "ok";
  const label =
    look === "syncing"
      ? "Sincronizzo…"
      : look === "error"
        ? "Errore"
        : look === "wait"
          ? sync.pending
            ? `${sync.pending} in attesa`
            : "Offline"
          : "Sincronizzato";
  const open = look === "syncing" || flash;

  return (
    <Link
      className={`sync-badge is-${look}${open ? " is-open" : ""}`}
      to="/settings/sync"
      aria-label={`Sincronizzazione: ${label}`}
    >
      <svg className="sync-badge-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={CLOUD} />
        {look === "syncing" && (
          <g className="sync-badge-spin">
            <path d="M14.4 11.2a2.6 2.6 0 0 0-4.6-.6M9.6 14.2a2.6 2.6 0 0 0 4.6.6" />
            <path d="M9.6 9.4v1.4H11M14.4 15.6v-1.4H13" />
          </g>
        )}
        {look === "ok" && <path className="sync-badge-check" d="M9.6 13.4l1.7 1.7 3.1-3.1" />}
        {look === "error" && <path d="M12 10.4v2.6M12 15.3h.01" strokeWidth="2.1" />}
      </svg>
      {look === "wait" && sync.pending > 0 && !open && <span className="sync-badge-count">{sync.pending > 99 ? "99+" : sync.pending}</span>}
      <span className="sync-badge-label">{label}</span>
    </Link>
  );
}
