import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { clearConfig, getConfig } from "../lib/config";

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();
  return (
    <div className="page">
      <header className="topbar">
        <Link className="icon-btn" to="/" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Impostazioni</h1>
      </header>
      <section className="block">
        <h2 className="section-title">Proxy</h2>
        <p style={{ margin: "4px 0 12px", overflowWrap: "anywhere" }}>{cfg?.proxyUrl}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link className="btn" to="/setup">
            Cambia proxy o token
          </Link>
          <button
            className="btn"
            onClick={() => {
              clearConfig();
              navigate("/setup", { replace: true });
            }}
          >
            Esci
          </button>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          Uscendo, libreria, segnalibri e capitoli scaricati restano sul telefono.
        </p>
      </section>
    </div>
  );
}
