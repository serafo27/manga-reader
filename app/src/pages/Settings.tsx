import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { downloadBackup, importBackup, parseBackup } from "../lib/backup";
import { clearConfig, getConfig, getResumeStyle, saveResumeStyle, type ResumeStyle } from "../lib/config";

const RESUME_OPTIONS: { id: ResumeStyle; label: string; hint: string }[] = [
  { id: "carousel", label: "Carosello", hint: "Le ultime tre serie in schede affiancate, da scorrere." },
  { id: "featured", label: "In evidenza", hint: "L'ultima serie in grande con Continua, le due prima in piccolo." },
];

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();
  const [resume, setResume] = useState(getResumeStyle);
  const chooseResume = (r: ResumeStyle) => {
    setResume(r);
    saveResumeStyle(r);
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  async function onExport() {
    setBusy(true);
    try {
      await downloadBackup();
      setBackupMsg({ text: "Backup creato: lo trovi tra i download del telefono." });
    } catch (e) {
      setBackupMsg({ text: `Non sono riuscito a creare il backup: ${(e as Error).message}`, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function onImport(file: File) {
    setBusy(true);
    try {
      const backup = parseBackup(await file.text());
      const n = await importBackup(backup);
      setResume(getResumeStyle());
      setBackupMsg({
        text: `Importati: ${n.series} serie in libreria, ${n.progress} progressi, ${n.bookmarks} segnalibri.`,
      });
    } catch (e) {
      setBackupMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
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
        <h2 className="section-title">Backup</h2>
        <p className="muted" style={{ margin: "4px 0 12px", fontSize: 13 }}>
          Salva in un file libreria, progressi, segnalibri e preferenze, per spostarli su un altro telefono. Importando, i
          dati si aggiungono a quelli che hai già.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={onExport} disabled={busy}>
            <Icon name="download" size={18} />
            Esporta
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            Importa da file
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImport(f);
            }}
          />
        </div>
        {backupMsg && (
          <p className={`notice${backupMsg.error ? " notice-error" : ""}`} role="status" style={{ marginTop: 12 }}>
            {backupMsg.text}
          </p>
        )}
        <p className="muted" style={{ fontSize: 13 }}>
          Non sono inclusi il token del proxy e i capitoli scaricati.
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
