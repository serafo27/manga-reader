// Pastiglia "IT · EN" in alto in Catalogo e Cerca, e il pannello per scegliere le lingue dei contenuti
import { useState } from "react";
import { Link } from "react-router-dom";
import { saveLangMode, type LangMode } from "../lib/config";
import { useContentLangs } from "../lib/hooks";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

const OPTIONS: { id: LangMode; label: string; hint: string }[] = [
  { id: "it", label: "Solo italiano", hint: "Solo serie e capitoli in italiano" },
  { id: "it-en", label: "Italiano, poi inglese", hint: "L’inglese solo dove manca l’italiano" },
  { id: "all", label: "Tutte le mie lingue", hint: "Anche le altre lingue scelte nelle Impostazioni" },
];

const LANG_LABEL: Record<string, string> = { it: "italiano", en: "inglese" };

export function LanguagePicker() {
  const { mode, langs } = useContentLangs();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(mode);
  const shown = langs.slice(0, 3).map((l) => l.toUpperCase());

  return (
    <>
      <button
        className="lang-pill"
        onClick={() => {
          setPick(mode);
          setOpen(true);
        }}
        aria-haspopup="dialog"
        aria-label={`Lingua: ${langs.map((l) => LANG_LABEL[l] ?? l).join(" e ")}`}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c0 4-3 7-6 8M13 21l4-9 4 9M14.5 18h5" />
        </svg>
        <span>
          {shown.join(" · ")}
          {langs.length > 3 ? ` +${langs.length - 3}` : ""}
        </span>
        <Icon name="chevron" size={13} />
      </button>

      {open && (
        <Sheet label="Lingua dei contenuti" onClose={() => setOpen(false)}>
          <h2 className="sheet-title">Lingua dei contenuti</h2>
          <p className="source-lead">
            Vale per tutto il Catalogo e per la ricerca. Le serie arrivano da più siti: per ogni capitolo si prende la lingua che
            preferisci.
          </p>
          <div className="source-options" role="radiogroup" aria-label="Lingua">
            {OPTIONS.map((o) => (
              <button key={o.id} className="source-option" role="radio" aria-checked={pick === o.id} onClick={() => setPick(o.id)}>
                <span>
                  <b>{o.label}</b>
                  <span>{o.hint}</span>
                </span>
                <span className="source-ring" aria-hidden="true" />
              </button>
            ))}
          </div>
          <Link className="lang-order-link" to="/settings/languages" onClick={() => setOpen(false)}>
            Ordine delle lingue nelle Impostazioni
          </Link>
          <button
            className="btn btn-primary lang-done"
            onClick={() => {
              if (pick !== mode) saveLangMode(pick);
              setOpen(false);
            }}
          >
            Fatto
          </button>
        </Sheet>
      )}
    </>
  );
}
