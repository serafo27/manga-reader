// Pannello "Fonte di …": per una serie presente su più siti si sceglie da dove leggere i capitoli
import { useState } from "react";
import { contentLangs, type SourcePref } from "../lib/config";
import type { Series } from "../lib/mangaworld";
import { Sheet } from "./Sheet";

const LANG_NAMES: Record<string, string> = { it: "italiano", en: "inglese", es: "spagnolo", "es-la": "spagnolo", fr: "francese", "pt-br": "portoghese", de: "tedesco" };
const langName = (l: string) => LANG_NAMES[l] ?? l.toUpperCase();

/** "Italiano 20, inglese 425" */
function countsText(counts: Record<string, number> | undefined): string {
  // Nell'ordine delle lingue preferite
  const order = contentLangs("all");
  const parts = Object.entries(counts ?? {})
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([l, n]) => `${langName(l)} ${n}`);
  const s = parts.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function SourceSheet({
  series,
  value,
  onPick,
  onUnlink,
  onClose,
}: {
  series: Series;
  value: SourcePref;
  onPick: (pref: SourcePref) => void;
  onUnlink: () => void;
  onClose: () => void;
}) {
  const [pref, setPref] = useState(value);
  const mw = series.sourceCounts?.mw?.it;
  const options: { id: SourcePref; label: string; hint: string }[] = [
    {
      id: "auto",
      label: "Automatica",
      hint: `Per ogni capitolo la tua lingua preferita, da qualunque sito${
        value === "auto" && series.langCounts
          ? ` · ${Object.entries(series.langCounts)
              .map(([l, n]) => `${l.toUpperCase()} ${n}`)
              .join(", ")}`
          : ""
      }`,
    },
    { id: "mw", label: "Solo MangaWorld", hint: `Italiano${mw !== undefined ? ` · ${mw} capitoli` : ""}` },
    { id: "md", label: "Solo MangaDex", hint: `${countsText(series.sourceCounts?.md) || "Nessun capitolo nelle tue lingue"} · tradotti da gruppi diversi` },
  ];

  return (
    <Sheet label={`Fonte di ${series.title}`} onClose={onClose}>
      <h2 className="sheet-title">Fonte di {series.title}</h2>
      <p className="source-lead">
        Questa serie è su due siti. Puoi lasciar scegliere all'app capitolo per capitolo, o leggerla sempre da uno solo.
      </p>
      <div className="source-options" role="radiogroup" aria-label="Fonte">
        {options.map((o) => (
          <button key={o.id} className="source-option" role="radio" aria-checked={pref === o.id} onClick={() => setPref(o.id)}>
            <span>
              <b>{o.label}</b>
              <span>{o.hint}</span>
            </span>
            <span className="source-ring" aria-hidden="true" />
          </button>
        ))}
      </div>
      <p className="source-note">Progressi, segnalibri e download restano: cambiano solo i capitoli che leggerai da ora.</p>
      <div className="source-actions">
        <button className="btn" onClick={onUnlink}>
          Non è la stessa serie
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            if (pref !== value) onPick(pref);
            onClose();
          }}
        >
          Fatto
        </button>
      </div>
    </Sheet>
  );
}
