import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { clearConfig, getConfig, getResumeStyle, saveResumeStyle, type ResumeStyle } from "../lib/config";

const RESUME_OPTIONS: { id: ResumeStyle; label: string; hint: string }[] = [
  { id: "featured", label: "In evidenza", hint: "L'ultima serie in grande con Continua, le due prima in piccolo." },
  { id: "carousel", label: "Carosello", hint: "Le ultime tre serie in schede affiancate, da scorrere." },
];

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();
  const [resume, setResume] = useState(getResumeStyle);
  const chooseResume = (r: ResumeStyle) => {
    setResume(r);
    saveResumeStyle(r);
  };
  return (
    <div className="page">
      <header className="topbar">
        <Link className="icon-btn" to="/" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Impostazioni</h1>
      </header>
      <section className="block">
        <h2 className="section-title" id="resume-style">
          Riprendi, nella libreria
        </h2>
        <div className="segmented settings-choice" role="radiogroup" aria-labelledby="resume-style">
          {RESUME_OPTIONS.map((o) => (
            <button key={o.id} role="radio" aria-checked={resume === o.id} onClick={() => chooseResume(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>
          {RESUME_OPTIONS.find((o) => o.id === resume)?.hint}
        </p>
      </section>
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
