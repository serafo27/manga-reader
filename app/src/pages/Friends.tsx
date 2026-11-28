// Amici invitati al proxy: crea un invito, vedi quanto usano oggi, revoca. Solo per l'amministratore.
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon } from "../components/Icon";
import { Group, Row } from "../components/SettingsRows";
import { getConfig } from "../lib/config";
import { useAsync } from "../lib/hooks";
import { createFriend, inviteLink, listFriends, revokeFriend, type Friend } from "../lib/proxy";

/** Limiti tra cui scegliere: una richiesta per pagina scaricata, più la lettura online */
const LIMITS = [
  { value: 1000, label: "Leggero · 1.000 al giorno" },
  { value: 2000, label: "Normale · 2.000 al giorno" },
  { value: 5000, label: "Intenso · 5.000 al giorno" },
];

export function Friends() {
  const [reload, setReload] = useState(0);
  const state = useAsync(() => listFriends(), [reload]);
  const friends = state.data ?? [];

  const [name, setName] = useState("");
  const [limit, setLimit] = useState(2000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  /** L'invito appena creato: il token si vede solo adesso */
  const [invite, setInvite] = useState<{ name: string; link: string }>();
  const [copied, setCopied] = useState(false);
  const [toRevoke, setToRevoke] = useState<Friend>();

  async function create(e: FormEvent) {
    e.preventDefault();
    const cfg = getConfig();
    if (!cfg || !name.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const created = await createFriend(name.trim(), limit);
      setInvite({ name: created.name, link: inviteLink(cfg.proxyUrl, created.token) });
      setCopied(false);
      setName("");
      setReload((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function shareInvite() {
    if (!invite) return;
    const data = { title: "Tankōbon", text: `Ciao ${invite.name}, ecco il tuo invito per leggere su Tankōbon`, url: invite.link };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(invite.link);
    setCopied(true);
  }

  async function revoke(f: Friend) {
    setToRevoke(undefined);
    try {
      await revokeFriend(f.id);
      setReload((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="page settings">
      <header className="topbar">
        <Link className="icon-btn" to="/settings" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Amici</h1>
      </header>

      <p className="settings-note friends-intro">
        Ogni amico ha il suo accesso al tuo proxy, con un limite di richieste al giorno. Leggere online costa poco; scaricare
        usa una richiesta per pagina. Puoi togliere l'accesso quando vuoi, senza toccare gli altri.
      </p>

      {invite && (
        <section className="invite-card" aria-live="polite">
          <h2>Invito per {invite.name}</h2>
          <p>
            Mandagli questo link: aprendolo, l'app si configura da sola. Contiene il suo accesso personale, quindi mandalo solo a
            lui. Non potrai rivederlo: se lo perde, crea un nuovo invito.
          </p>
          <code className="invite-link">{invite.link}</code>
          <div className="dialog-actions">
            <button className="btn" onClick={() => setInvite(undefined)}>
              Fatto
            </button>
            <button className="btn btn-primary" onClick={shareInvite}>
              <Icon name={copied ? "check" : "share"} size={18} />
              {copied ? "Copiato" : "Invia"}
            </button>
          </div>
        </section>
      )}

      <Group title="Invita un amico">
        <form className="friend-form" onSubmit={create}>
          <label className="field">
            <span>Nome</span>
            <input
              className="input"
              value={name}
              maxLength={40}
              required
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Luca"
            />
          </label>
          <label className="field">
            <span>Limite</span>
            <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
              {LIMITS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
            {busy ? "Creo l'invito…" : "Crea invito"}
          </button>
        </form>
      </Group>

      <Group title={friends.length ? `Invitati (${friends.length})` : "Invitati"}>
        {state.status === "error" ? (
          <p className="settings-row settings-sub">{state.error.message}</p>
        ) : state.status === "loading" && !state.data ? (
          <p className="settings-row settings-sub">Carico…</p>
        ) : friends.length === 0 ? (
          <p className="settings-row settings-sub">Nessuno, per ora.</p>
        ) : (
          friends.map((f) => (
            <Row
              key={f.id}
              icon="users"
              label={f.name}
              sub={`Oggi ${Math.min(f.usedToday, f.dailyLimit).toLocaleString("it-IT")} di ${f.dailyLimit.toLocaleString("it-IT")}`}
              value="Togli"
              valueTone="danger"
              onClick={() => setToRevoke(f)}
            />
          ))
        )}
      </Group>

      {toRevoke && (
        <ConfirmDialog
          title={`Togliere l'accesso a ${toRevoke.name}?`}
          confirmLabel="Togli accesso"
          onConfirm={() => revoke(toRevoke)}
          onCancel={() => setToRevoke(undefined)}
        >
          <p>Il suo link smette subito di funzionare. Potrai sempre invitarlo di nuovo con un nuovo link.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
