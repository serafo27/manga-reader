import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Sheet as BottomSheet } from "../components/Sheet";
import { Group, Row } from "../components/SettingsRows";
import { downloadBackup, importBackup, parseBackup } from "../lib/backup";
import {
  clearConfig,
  clearRecentSearches,
  getChapterListMode,
  getConfig,
  getDefaultReadingPrefs,
  getKeepAwake,
  getAutoDeleteRead,
  getDownloadAhead,
  AHEAD_OPTIONS,
  getReaderLight,
  getSpread,
  getLibraryView,
  getRecentSearches,
  getResumeStyle,
  saveChapterListMode,
  saveDefaultReadingPrefs,
  saveKeepAwake,
  saveAutoDeleteRead,
  saveDownloadAhead,
  saveReaderLight,
  saveSpread,
  saveLibraryView,
  saveResumeStyle,
  type LibraryView,
  type ReaderLight,
  type ReaderMode,
  type ResumeStyle,
  contentLangs,
  getMdEnabled,
  languageName,
} from "../lib/config";
import { allDownloads } from "../lib/db";
import { formatBytes } from "../lib/downloads";
import { useAsync, useDb } from "../lib/hooks";
import { checkProxy, fetchMe } from "../lib/proxy";
import { wakeLockSupported } from "../lib/wakeLock";
import { timeAgo, useSyncStatus } from "../lib/sync";
import { useAppearance } from "../lib/theme";

const THEME_LABEL = { dark: "Scuro", light: "Chiaro", eink: "E-reader" } as const;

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
const LIGHTS: Choice<ReaderLight>[] = [
  { id: "normal", label: "Normale" },
  { id: "dim", label: "Scura", hint: "Pagine più scure, per leggere al buio" },
  { id: "sepia", label: "Seppia", hint: "Toni caldi, più riposanti per gli occhi" },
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

type Sheet = "mode" | "direction" | "light" | "ahead" | "resume" | "view" | null;

const AHEAD: Choice<string>[] = AHEAD_OPTIONS.map((n) => ({
  id: String(n),
  label: n ? `${n} capitoli` : "Spento",
  hint: n ? `I ${n} capitoli non letti dopo quello che stai leggendo` : undefined,
}));

export function Settings() {
  const navigate = useNavigate();
  const cfg = getConfig();

  const [reading, setReading] = useState(getDefaultReadingPrefs);
  const [chapterList, setChapterList] = useState(getChapterListMode);
  const [keepAwake, setKeepAwake] = useState(getKeepAwake);
  const [light, setLight] = useState(getReaderLight);
  const [ahead, setAhead] = useState(getDownloadAhead);
  const [autoDelete, setAutoDelete] = useState(getAutoDeleteRead);
  const [spread, setSpread] = useState(getSpread);
  const [resume, setResume] = useState(getResumeStyle);
  const [view, setView] = useState(getLibraryView);
  const [recentCount, setRecentCount] = useState(() => getRecentSearches().length);
  const [sheet, setSheet] = useState<Sheet>(null);

  const downloads = useDb(allDownloads, []);
  const downloadedBytes = (downloads ?? []).reduce((n, d) => n + d.bytes, 0);
  const proxy = useAsync(() => (cfg ? checkProxy(cfg) : Promise.reject(new Error("Nessun proxy"))), []);
  // Chi sono per il proxy: amministratore (gestisce gli amici) o amico invitato (con un limite)
  const me = useAsync(() => fetchMe(), []).data;

  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const sync = useSyncStatus();
  const appearance = useAppearance();

  /** Rilegge le preferenze dopo un'importazione, che può averle cambiate */
  function reloadPrefs() {
    setReading(getDefaultReadingPrefs());
    setChapterList(getChapterListMode());
    setKeepAwake(getKeepAwake());
    setLight(getReaderLight());
    setAhead(getDownloadAhead());
    setAutoDelete(getAutoDeleteRead());
    setSpread(getSpread());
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
    proxy.status === "loading"
      ? "Controllo…"
      : proxy.status === "ok"
        ? "Attivo"
        : // 401: token sbagliato o accesso tolto dall'amministratore
          /token/i.test(proxy.error.message)
          ? "Token non valido"
          : "Non raggiungibile";

  return (
    <div className="page settings">
      <header className="topbar">
        <Link className="icon-btn" to="/" aria-label="Indietro">
          <Icon name="back" />
        </Link>
        <h1 className="topbar-title">Impostazioni</h1>
      </header>

      <Group title="Account" note="Libreria, capitoli letti e segnalibri uguali su tutti i dispositivi con lo stesso accesso.">
        <Row
          icon="cloud"
          label="Sincronizzazione"
          sub={
            !sync.enabled
              ? "Spenta su questo dispositivo"
              : sync.state === "error"
                ? sync.needsProxyUpdate
                  ? "Il proxy va aggiornato"
                  : (sync.error ?? "Non riesco a sincronizzare")
                : sync.pending > 0 && sync.state === "offline"
                  ? `${sync.pending} ${sync.pending === 1 ? "modifica" : "modifiche"} in attesa di rete`
                  : `Sincronizzato ${timeAgo(sync.lastSync)}${sync.devices.length ? ` · ${sync.devices.length} ${sync.devices.length === 1 ? "dispositivo" : "dispositivi"}` : ""}`
          }
          value={!sync.enabled ? "Spenta" : sync.state === "error" ? "Errore" : sync.state === "offline" ? "In attesa" : "Attiva"}
          valueTone={!sync.enabled ? undefined : sync.state === "error" ? "danger" : sync.state === "offline" ? undefined : "ok"}
          onClick={() => navigate("/settings/sync")}
        />
      </Group>

      <Group title="Aspetto">
        <Row icon="sun" label="Tema" value={THEME_LABEL[appearance.theme]} onClick={() => navigate("/settings/aspetto")} />
      </Group>

      <Group title="Lettura" note="Dal lettore puoi sempre scegliere una modalità diversa per una singola serie.">
        <Row icon="scroll" label="Modalità di lettura" value={labelOf(READER_MODES, reading.readerMode)} onClick={() => setSheet("mode")} />
        <Row
          icon="prev"
          label="Verso nella modalità a pagine"
          value={reading.rtl ? "Da destra" : "Da sinistra"}
          onClick={() => setSheet("direction")}
        />
        <Row
          icon="pages"
          label="Due pagine in orizzontale"
          sub="Nella modalità a pagine, con lo schermo largo"
          toggle={spread}
          onClick={() => {
            setSpread(!spread);
            saveSpread(!spread);
          }}
        />
        <Row icon="sun" label="Luce delle pagine" value={labelOf(LIGHTS, light)} onClick={() => setSheet("light")} />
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
        <Row
          icon="sun"
          label="Schermo sempre acceso"
          sub={wakeLockSupported() ? "Mentre leggi un capitolo" : "Non disponibile in questo browser"}
          toggle={keepAwake && wakeLockSupported()}
          disabled={!wakeLockSupported()}
          onClick={() => {
            setKeepAwake(!keepAwake);
            saveKeepAwake(!keepAwake);
          }}
        />
      </Group>

      <Group title="Libreria">
        <Row icon="history" label="Riprendi" value={labelOf(RESUME, resume)} onClick={() => setSheet("resume")} />
        <Row icon="gridLarge" label="Visualizzazione" value={labelOf(VIEWS, view)} onClick={() => setSheet("view")} />
      </Group>

      <Group
        title="Download"
        note="Valgono per le serie in libreria. Ogni pagina scaricata usa una richiesta al proxy."
      >
        <Row
          icon="download"
          label="Tieni pronti i prossimi"
          sub="Li scarica mentre leggi, per averli anche offline"
          value={ahead ? `${ahead} capitoli` : "Spento"}
          onClick={() => setSheet("ahead")}
        />
        <Row
          icon="trash"
          label="Elimina dopo la lettura"
          sub="Toglie la copia offline di un capitolo finito"
          toggle={autoDelete}
          onClick={() => {
            setAutoDelete(!autoDelete);
            saveAutoDeleteRead(!autoDelete);
          }}
        />
        <Row
          icon="disk"
          label="Capitoli scaricati"
          sub={downloads?.length ? `${downloads.length} ${downloads.length === 1 ? "capitolo" : "capitoli"}` : undefined}
          value={!downloads ? "" : downloads.length ? formatBytes(downloadedBytes) : "Nessuno"}
          onClick={() => navigate("/downloads")}
        />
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

      <Group title="Contenuti">
        <Row
          icon="translate"
          label="Fonti e lingue"
          sub={`${contentLangs("all").map(languageName).join(", ")} · ${getMdEnabled() ? "MangaWorld e MangaDex" : "solo MangaWorld"}`}
          onClick={() => navigate("/settings/languages")}
          chevron
        />
      </Group>

      <Group title="Connessione">
        <Row
          icon="link"
          label="Proxy"
          sub={proxyHost}
          value={proxyStatus}
          valueTone={proxy.status === "ok" ? "ok" : proxy.status === "error" ? "danger" : undefined}
        />
        {me?.role === "admin" && me.friends && (
          <Row icon="users" label="Amici" sub="Inviti e accessi al tuo proxy" onClick={() => navigate("/settings/friends")} chevron />
        )}
        {me?.role === "user" && (
          <Row
            icon="users"
            label={`Accesso di ${me.name}`}
            sub="Richieste al proxy usate oggi"
            value={`${Math.min(me.usedToday, me.dailyLimit).toLocaleString("it-IT")} di ${me.dailyLimit.toLocaleString("it-IT")}`}
          />
        )}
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
      {sheet === "ahead" && (
        <ChoiceSheet
          title="Tieni pronti i prossimi"
          choices={AHEAD}
          value={String(ahead)}
          onPick={(v) => {
            setAhead(Number(v));
            saveDownloadAhead(Number(v));
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "light" && (
        <ChoiceSheet
          title="Luce delle pagine"
          choices={LIGHTS}
          value={light}
          onPick={(l) => {
            setLight(l);
            saveReaderLight(l);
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

/** Pannello dal basso con le scelte possibili; si chiude dopo la scelta */
function ChoiceSheet<T extends string>(p: {
  title: string;
  choices: Choice<T>[];
  value: T;
  onPick: (id: T) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet label={p.title} onClose={p.onClose}>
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
              p.onClose();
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
    </BottomSheet>
  );
}
