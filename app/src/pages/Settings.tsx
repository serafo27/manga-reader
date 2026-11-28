import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { clearConfig, getConfig } from "../lib/config";

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();
  return (
    <div className="page">
      <header className="page-head">
        <Link className="icon-btn" to="/" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="display page-title">Impostazioni</h1>
      </header>
      <section className="block">
        <h2 className="section-title">Proxy</h2>
        <p className="muted">{cfg?.proxyUrl}</p>
        <div className="actions">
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
        <p className="muted">Uscendo, libreria e capitoli scaricati restano sul telefono.</p>
      </section>
    </div>
  );
}
