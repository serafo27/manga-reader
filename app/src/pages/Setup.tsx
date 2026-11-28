import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { DEFAULT_PROXY_URL, getConfig, saveConfig } from "../lib/config";
import { checkProxy } from "../lib/proxy";

export function Setup() {
  const navigate = useNavigate();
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
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="setup">
      <div className="setup-mark" aria-hidden="true">
        T
      </div>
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
