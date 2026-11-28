import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon, type IconName } from "../components/Icon";
import { downloadBackup, importBackup, parseBackup } from "../lib/backup";
import {
  clearConfig,
  clearRecentSearches,
  getChapterListMode,
  getConfig,
  getDefaultReadingPrefs,
  getLibraryView,
  getRecentSearches,
  getResumeStyle,
  saveChapterListMode,
  saveDefaultReadingPrefs,
  saveLibraryView,
  saveResumeStyle,
  type LibraryView,
  type ReaderMode,
  type ResumeStyle,
} from "../lib/config";
import { allDownloads } from "../lib/db";
import { formatBytes } from "../lib/downloads";
import { useAsync, useDb } from "../lib/hooks";
import { checkProxy } from "../lib/proxy";

interface Choice<T extends string> {
  id: T;
  label: string;
  hint?: string;
}

const READER_MODES: Choice<ReaderMode>[] = [
  { id: "vertical", label: "Scorrimento continuo", hint: "Le pagine scorrono una sotto l'altra" },
  { id: "paged", label: "A pagine", hint: "Una pagina alla volta, con tocco o swipe" },
];
const DIRECTIONS: Choice<"rtl" | "ltr">[] = [
  { id: "rtl", label: "Da destra a sinistra", hint: "Come i manga giapponesi" },
  { id: "ltr", label: "Da sinistra a destra", hint: "Come manhwa e fumetti occidentali" },
];
const RESUME: Choice<ResumeStyle>[] = [
  { id: "carousel", label: "Carosello", hint: "Le ultime tre serie in schede affiancate, da scorrere" },
  { id: "featured", label: "In evidenza", hint: "L'ultima in grande con Continua, le due prima in piccolo" },
];
const VIEWS: Choice<LibraryView>[] = [
  { id: "large", label: "Griglia grande" },
  { id: "small", label: "Griglia piccola", hint: "Tre colonne" },
  { id: "list", label: "Lista", hint: "Con capitolo e avanzamento" },
];

const labelOf = <T extends string>(list: Choice<T>[], id: T) => list.find((c) => c.id === id)?.label ?? "";

type Sheet = "mode" | "direction" | "resume" | "view" | null;

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();

  const [reading, setReading] = useState(getDefaultReadingPrefs);
  const [chapterList, setChapterList] = useState(getChapterListMode);
  const [resume, setResume] = useState(getResumeStyle);
  const [view, setView] = useState(getLibraryView);
  const [recentCount, setRecentCount] = useState(() => getRecentSearches().length);
  const [sheet, setSheet] = useState<Sheet>(null);

  const downloads = useDb(allDownloads, []);
  const downloadedBytes = (downloads ?? []).reduce((n, d) => n + d.bytes, 0);
  const proxy = useAsync(() => (cfg ? checkProxy(cfg) : Promise.reject(new Error("Nessun proxy"))), []);

  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  /** Rilegge le preferenze dopo un'importazione, che può averle cambiate */
  function reloadPrefs() {
    setReading(getDefaultReadingPrefs());
    setChapterList(getChapterListMode());
    setResume(getResumeStyle());
    setView(getLibraryView());
    setRecentCount(getRecentSearches().length);
  }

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
      const n = await importBackup(parseBackup(await file.text()));
      reloadPrefs();
      setBackupMsg({ text: `Importati: ${n.series} serie in libreria, ${n.progress} progressi, ${n.bookmarks} segnalibri.` });
    } catch (e) {
      setBackupMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const proxyHost = cfg ? cfg.proxyUrl.replace(/^https?:\/\//, "") : "";
  const proxyStatus =
    proxy.status === "loading" ? "Controllo…" : proxy.status === "ok" ? "Attivo" : "Non raggiungibile";

  return (
    <div className="page settings">
      <header className="topbar">
        <Link className="icon-btn" to="/" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Impostazioni</h1>
      </header>

      <Group title="Lettura" note="Dal lettore puoi sempre scegliere una modalità diversa per una singola serie.">
        <Row icon="scroll" label="Modalità di lettura" value={labelOf(READER_MODES, reading.readerMode)} onClick={() => setSheet("mode")} />
        <Row
          icon="prev"
          label="Verso nella modalità a pagine"
          value={reading.rtl ? "Da destra" : "Da sinistra"}
          onClick={() => setSheet("direction")}
        />
        <Row
          icon="readLast"
          label="Capitoli letti in fondo"
          sub="Nella pagina della serie"
          toggle={chapterList === "split"}
          onClick={() => {
            const next = chapterList === "split" ? "all" : "split";
            setChapterList(next);
            saveChapterListMode(next);
          }}
        />
      </Group>

      <Group title="Libreria">
        <Row icon="history" label="Riprendi" value={labelOf(RESUME, resume)} onClick={() => setSheet("resume")} />
        <Row icon="gridLarge" label="Visualizzazione" value={labelOf(VIEWS, view)} onClick={() => setSheet("view")} />
      </Group>

      <Group title="Dati" note="Il backup non contiene il token del proxy né i capitoli scaricati.">
        <Row icon="upload" label="Esporta backup" sub="Libreria, progressi, segnalibri e preferenze" onClick={onExport} disabled={busy} />
        <Row
          icon="download"
          label="Importa da file"
          sub="Si aggiunge a quello che hai già"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
        />
        <Row
          icon="disk"
          label="Capitoli scaricati"
          sub={downloads?.length ? `${downloads.length} ${downloads.length === 1 ? "capitolo" : "capitoli"}` : undefined}
          value={!downloads ? "" : downloads.length ? formatBytes(downloadedBytes) : "Nessuno"}
          onClick={() => navigate("/downloads")}
        />
        <Row
          icon="trash"
          label="Cancella ricerche recenti"
          sub={recentCount ? `${recentCount} ${recentCount === 1 ? "ricerca" : "ricerche"}` : "Nessuna ricerca salvata"}
          disabled={recentCount === 0}
          onClick={() => {
            clearRecentSearches();
            setRecentCount(0);
          }}
        />
      </Group>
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
      {backupMsg && (
        <p className={`notice${backupMsg.error ? " notice-error" : ""}`} role="status">
          {backupMsg.text}
        </p>
      )}

      <Group title="Connessione">
        <Row
          icon="link"
          label="Proxy"
          sub={proxyHost}
          value={proxyStatus}
          valueTone={proxy.status === "ok" ? "ok" : proxy.status === "error" ? "danger" : undefined}
        />
        <Row icon="key" label="Cambia proxy o token" onClick={() => navigate("/setup")} chevron />
        <Row
          icon="exit"
          label="Esci"
          sub="Libreria, segnalibri e download restano sul telefono"
          danger
          onClick={() => {
            if (!confirm("Vuoi uscire? Dovrai inserire di nuovo indirizzo del proxy e token.")) return;
            clearConfig();
            navigate("/setup", { replace: true });
          }}
        />
      </Group>

      <footer className="settings-footer">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={32} height={32} />
        <span>Tankōbon · versione {__APP_VERSION__}</span>
      </footer>

      {sheet === "mode" && (
        <ChoiceSheet
          title="Modalità di lettura"
          choices={READER_MODES}
          value={reading.readerMode}
          onPick={(readerMode) => {
            const next = { ...reading, readerMode };
            setReading(next);
            saveDefaultReadingPrefs(next);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "direction" && (
        <ChoiceSheet
          title="Verso nella modalità a pagine"
          choices={DIRECTIONS}
          value={reading.rtl ? "rtl" : "ltr"}
          onPick={(d) => {
            const next = { ...reading, rtl: d === "rtl" };
            setReading(next);
            saveDefaultReadingPrefs(next);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "resume" && (
        <ChoiceSheet
          title="Riprendi, nella libreria"
          choices={RESUME}
          value={resume}
          onPick={(r) => {
            setResume(r);
            saveResumeStyle(r);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "view" && (
        <ChoiceSheet
          title="Visualizzazione della libreria"
          choices={VIEWS}
          value={view}
          onPick={(v) => {
            setView(v);
            saveLibraryView(v);
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <h2 className="settings-group-title">{title}</h2>
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

function Row(p: {
  icon: IconName;
  label: string;
  sub?: string;
  value?: string;
  valueTone?: "ok" | "danger";
  /** Interruttore: acceso o spento */
  toggle?: boolean;
  /** Freccia senza valore, per le righe che portano altrove */
  chevron?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const isToggle = p.toggle !== undefined;
  const body = (
    <>
      <span className="settings-icon">
        <Icon name={p.icon} size={18} />
      </span>
      <span className="settings-text">
        <span className="settings-label">{p.label}</span>
        {p.sub && <span className="settings-sub">{p.sub}</span>}
      </span>
      {isToggle && <span className={`switch${p.toggle ? " is-on" : ""}`} aria-hidden="true" />}
      {(p.value !== undefined || p.chevron) && (
        <span className={`settings-value${p.valueTone ? ` is-${p.valueTone}` : ""}`}>
          {p.value}
          {p.onClick && <Icon name="chevron" size={16} />}
        </span>
      )}
    </>
  );
  const className = `settings-row${p.danger ? " is-danger" : ""}`;
  if (!p.onClick) return <div className={className}>{body}</div>;
  return (
    <button
      className={className}
      onClick={p.onClick}
      disabled={p.disabled}
      role={isToggle ? "switch" : undefined}
      aria-checked={isToggle ? p.toggle : undefined}
    >
      {body}
    </button>
  );
}

/** Pannello dal basso con le scelte possibili; si chiude dopo la scelta */
function ChoiceSheet<T extends string>(p: {
  title: string;
  choices: Choice<T>[];
  value: T;
  onPick: (id: T) => void;
  onClose: () => void;
}) {
  const { onClose } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <button className="sheet-backdrop" aria-label="Chiudi" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={p.title}>
        <div className="sheet-grip" aria-hidden="true" />
        <h2 className="sheet-title">{p.title}</h2>
        <div className="choice-list" role="radiogroup" aria-label={p.title}>
          {p.choices.map((c) => (
            <button
              key={c.id}
              className="choice"
              role="radio"
              aria-checked={c.id === p.value}
              onClick={() => {
                p.onPick(c.id);
                onClose();
              }}
            >
              <span className="settings-text">
                <span className="settings-label">{c.label}</span>
                {c.hint && <span className="settings-sub">{c.hint}</span>}
              </span>
              {c.id === p.value && <Icon name="check" size={20} />}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
