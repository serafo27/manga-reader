import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { DEFAULT_PROXY_URL, getConfig, saveConfig } from "../lib/config";
import { checkProxy } from "../lib/proxy";

export function Setup() {
  const navigate = useNavigate();
  const location = useLocation();
  // La pagina da cui si arrivava (es. una serie aperta da un link condiviso)
  const from = (location.state as { from?: string } | null)?.from;
  const current = getConfig();
  const [proxyUrl, setProxyUrl] = useState(current?.proxyUrl ?? DEFAULT_PROXY_URL);
  const [token, setToken] = useState(current?.token ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const cfg = { proxyUrl: proxyUrl.trim(), token: token.trim() };
    try {
      await checkProxy(cfg);
      saveConfig(cfg);
      navigate(from?.startsWith("/") && !from.startsWith("/setup") ? from : "/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="setup">
      <img className="setup-mark" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={64} height={64} />
      <h1 className="setup-title">Tankōbon</h1>
      <p className="setup-lead">Collega il tuo proxy per iniziare a leggere.</p>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Indirizzo del proxy</span>
          <input
            className="input"
            type="url"
            inputMode="url"
            autoComplete="off"
            required
            value={proxyUrl}
            onChange={(e) => setProxyUrl(e.target.value)}
            placeholder="https://manga-reader-proxy.tuonome.workers.dev"
          />
        </label>
        <label className="field">
          <span>Token</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Verifico…" : "Collega"}
        </button>
      </form>
    </div>
  );
}
