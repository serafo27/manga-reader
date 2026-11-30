// Impostazioni › Sincronizzazione: stato, dispositivi collegati e cosa viaggia tra loro
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { getConfig } from "../lib/config";
import { inviteLink } from "../lib/proxy";
import { deviceId, deviceName, getSyncEnabled, saveDeviceName, saveSyncEnabled, syncNow, timeAgo, useSyncStatus } from "../lib/sync";

const WHAT = ["Serie in libreria e in pausa", "Capitoli letti e pagina raggiunta", "Segnalibri e cronologia", "Saghe create a mano", "Preferenze di lettura"];

export function SyncSettings() {
  const sync = useSyncStatus();
  const [enabled, setEnabled] = useState(getSyncEnabled);
  const [renaming, setRenaming] = useState(false);
  const [flash, setFlash] = useState<string>();
  const me = deviceId();

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(undefined), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  // Si aggiorna lo stato entrando nella pagina
  useEffect(() => {
    void syncNow();
  }, []);

  const devices = sync.devices.length ? sync.devices : [{ id: me, name: deviceName(), lastSeen: sync.lastSync ?? 0 }];
  const busy = sync.state === "syncing";

  const hero =
    sync.state === "error" && sync.needsProxyUpdate
      ? { tone: "error", title: "Non riesco a sincronizzare", sub: "Il proxy non conosce ancora la sincronizzazione" }
      : sync.state === "error"
        ? { tone: "error", title: "Non riesco a sincronizzare", sub: sync.error ?? "Riprova tra poco" }
        : sync.state === "offline" || (!navigator.onLine && sync.pending > 0)
          ? {
              tone: "wait",
              title: sync.pending ? `${sync.pending} ${sync.pending === 1 ? "modifica" : "modifiche"} in attesa` : "Senza connessione",
              sub: "Partono da sole appena torna la connessione",
            }
          : busy
            ? { tone: "ok", title: "Sincronizzo…", sub: `Ultima volta ${timeAgo(sync.lastSync)}` }
            : { tone: "ok", title: "Tutto sincronizzato", sub: `Ultima volta ${timeAgo(sync.lastSync)}` };

  async function shareLink() {
    const cfg = getConfig();
    if (!cfg) return;
    const url = inviteLink(cfg.proxyUrl, cfg.token);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Tankōbon", text: "Apri questo link sull'altro dispositivo: contiene il tuo accesso", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setFlash("Link copiato: aprilo sull'altro dispositivo");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setFlash("Non riesco a condividere il link da qui");
    }
  }

  return (
    <div className="page settings sync-page">
      <header className="topbar">
        <Link className="icon-btn" to="/settings" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Sincronizzazione</h1>
      </header>

      <section className={`sync-hero is-${hero.tone}`}>
        <span className="sync-hero-icon" aria-hidden="true">
          <Icon name="cloud" size={24} />
        </span>
        <span className="sync-hero-text">
          <b>{hero.title}</b>
          <span>{hero.sub}</span>
        </span>
        {hero.tone !== "error" && (
          <button className="sync-hero-btn" onClick={() => void syncNow()} disabled={busy}>
            Sincronizza ora
          </button>
        )}
      </section>
      {sync.state === "error" && sync.needsProxyUpdate && (
        <section className="sync-fix">
          <p>
            Aggiornalo dalla cartella <b>worker</b>:
            <br />
            npx wrangler d1 execute manga-reader --remote --file schema.sql
            <br />
            npx wrangler deploy
          </p>
          <button className="sync-hero-btn" onClick={() => void syncNow()} disabled={busy}>
            Riprova
          </button>
        </section>
      )}

      <div className="settings-card">
        <button
          className="settings-row"
          role="switch"
          aria-checked={enabled}
          onClick={() => {
            setEnabled(!enabled);
            saveSyncEnabled(!enabled);
          }}
        >
          <span className="settings-text">
            <span className="settings-label">Sincronizza da sola</span>
            <span className="settings-sub sync-wrap">All'apertura, quando chiudi un capitolo e ogni pochi minuti</span>
          </span>
          <span className={`switch${enabled ? " is-on" : ""}`} aria-hidden="true" />
        </button>
      </div>

      <section className="settings-group">
        <h2 className="settings-group-title">Dispositivi</h2>
        <div className="settings-card">
          {devices.map((dv) => {
            const mine = dv.id === me;
            const name = mine ? deviceName() : dv.name;
            const body = (
              <>
                <span className="settings-icon">
                  <Icon name={/tablet/i.test(name) ? "tablet" : "phone"} size={18} />
                </span>
                <span className="settings-text">
                  <span className="settings-label">{mine ? `${name}` : name}</span>
                  <span className="settings-sub">{mine ? `Questo dispositivo · ${timeAgo(sync.lastSync)}` : `Sincronizzato ${timeAgo(dv.lastSeen)}`}</span>
                </span>
                {mine && <span className="sync-me">Tu</span>}
              </>
            );
            return mine ? (
              <button key={dv.id} className="settings-row" onClick={() => setRenaming(true)} aria-label={`${name}, questo dispositivo: rinomina`}>
                {body}
              </button>
            ) : (
              <div key={dv.id} className="settings-row">
                {body}
              </div>
            );
          })}
          <button className="settings-row" onClick={() => void shareLink()}>
            <span className="settings-icon">
              <Icon name="plus" size={18} />
            </span>
            <span className="settings-text">
              <span className="settings-label">Collega un altro dispositivo</span>
              <span className="settings-sub">Un link da aprire sull'altro telefono o tablet</span>
            </span>
            <span className="settings-value">
              <Icon name="chevron" size={16} />
            </span>
          </button>
        </div>
        <p className="settings-note">Il link contiene il tuo accesso al proxy: mandalo solo a te stesso.</p>
      </section>

      <section className="settings-group">
        <h2 className="settings-group-title">Cosa si sincronizza</h2>
        <ul className="sync-what">
          {WHAT.map((w) => (
            <li key={w}>
              <Icon name="check" size={16} />
              {w}
            </li>
          ))}
        </ul>
        <p className="settings-note">
          I capitoli scaricati restano su ogni dispositivo. Se due dispositivi cambiano la stessa cosa, vale la modifica più recente.
        </p>
      </section>

      {renaming && <RenameSheet onClose={() => setRenaming(false)} />}
      {flash && (
        <div className="toast toast-flash" role="status">
          {flash}
        </div>
      )}
    </div>
  );
}

function RenameSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(deviceName);
  return (
    <Sheet label="Nome di questo dispositivo" onClose={onClose} className="arc-sheet">
      <h2 className="arc-title">Nome di questo dispositivo</h2>
      <label className="arc-field">
        <span className="arc-label">Come lo vedranno gli altri dispositivi</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
      </label>
      <div className="arc-actions">
        <button className="arc-ghost" onClick={onClose}>
          Annulla
        </button>
        <button
          className="arc-primary"
          disabled={!name.trim()}
          onClick={() => {
            saveDeviceName(name);
            onClose();
          }}
        >
          Salva
        </button>
      </div>
    </Sheet>
  );
}
