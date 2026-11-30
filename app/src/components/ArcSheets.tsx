// Pannelli dei capitoli nella pagina della serie: Filtri (raggruppa per volumi o saghe, mostra, ordine),
// elenco delle saghe e creazione o modifica di una saga (mockup "Saghe nella pagina della serie")
import { useState } from "react";
import type { Arc, GroupBy } from "../lib/arcs";
import type { Chapter } from "../lib/mangaworld";
import { Sheet } from "./Sheet";

function Segmented<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="arc-group">
      <span className="arc-label">{label}</span>
      <div className="arc-seg" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const Chevron = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6e7380" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export function FiltersSheet(p: {
  groupBy: GroupBy;
  arcCount: number;
  arcsFromApp: boolean;
  filter: "all" | "unread" | "downloaded";
  newestFirst: boolean;
  onGroupBy: (g: GroupBy) => void;
  onFilter: (f: "all" | "unread" | "downloaded") => void;
  onOrder: (newestFirst: boolean) => void;
  onEditArcs: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label="Capitoli" onClose={p.onClose} className="arc-sheet">
      <h2 className="arc-title">Capitoli</h2>
      {p.arcCount > 0 && (
        <Segmented
          label="Raggruppa per"
          value={p.groupBy}
          options={[
            { id: "volumes", label: "Volumi" },
            { id: "arcs", label: "Saghe" },
          ]}
          onPick={p.onGroupBy}
        />
      )}
      <Segmented
        label="Mostra"
        value={p.filter}
        options={[
          { id: "all", label: "Tutti" },
          { id: "unread", label: "Da leggere" },
          { id: "downloaded", label: "Scaricati" },
        ]}
        onPick={p.onFilter}
      />
      <Segmented
        label="Ordine"
        value={p.newestFirst ? "last" : "first"}
        options={[
          { id: "first", label: "Dal primo" },
          { id: "last", label: "Dall'ultimo" },
        ]}
        onPick={(v) => p.onOrder(v === "last")}
      />
      <button className="arc-row" onClick={p.onEditArcs}>
        <span>
          <b>{p.arcCount > 0 ? "Modifica le saghe" : "Aggiungi le saghe"}</b>
          <span>
            {p.arcCount > 0
              ? `${p.arcCount} ${p.arcCount === 1 ? "saga" : "saghe"}${p.arcsFromApp ? ", dall'elenco dell'app" : ""} · rinomina, sposta o aggiungi`
              : "Dividi i capitoli nelle saghe della storia"}
          </span>
        </span>
        <Chevron />
      </button>
      <button className="arc-done" onClick={p.onClose}>
        Fatto
      </button>
    </Sheet>
  );
}

/** Elenco delle saghe della serie, da cui si modificano, si aggiungono o si torna all'elenco dell'app */
export function ArcsSheet(p: {
  arcs: Arc[];
  custom: boolean;
  hasBuiltin: boolean;
  onEdit: (index: number | null) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label="Saghe" onClose={p.onClose} className="arc-sheet">
      <div className="arc-head">
        <h2 className="arc-title">Saghe</h2>
        <span className="arc-sub">Ognuna va dal suo capitolo d'inizio fino alla successiva</span>
      </div>
      {p.arcs.length > 0 && (
        <div className="arc-list">
          {p.arcs.map((a, i) => (
            <button key={`${a.name}-${a.start}`} className="arc-row" onClick={() => p.onEdit(i)}>
              <span>
                <b>{a.name}</b>
                <span>
                  {p.arcs[i + 1] ? `Capitoli ${a.start}–${p.arcs[i + 1].start - 1}` : `Dal capitolo ${a.start}`}
                </span>
              </span>
              <Chevron />
            </button>
          ))}
        </div>
      )}
      <button className="arc-add" onClick={() => p.onEdit(null)}>
        Aggiungi una saga
      </button>
      {p.custom && p.hasBuiltin && (
        <button className="arc-link" onClick={p.onReset}>
          Torna all'elenco dell'app
        </button>
      )}
      <p className="arc-note">Le saghe che crei o modifichi restano su questo telefono e finiscono nel backup.</p>
    </Sheet>
  );
}

/** Nuova saga o modifica di una esistente: nome e capitolo d'inizio; la fine si calcola dalla successiva */
export function ArcEditSheet(p: {
  arcs: Arc[];
  index: number | null;
  chapters: Chapter[];
  /** Capitolo da proporre come inizio di una saga nuova */
  suggestedStart?: number;
  onSave: (arcs: Arc[]) => void;
  onClose: () => void;
}) {
  const editing = p.index !== null ? p.arcs[p.index] : undefined;
  const numbered = p.chapters.filter((c): c is Chapter & { number: number } => c.number !== null);
  const [name, setName] = useState(editing?.name ?? "");
  const [start, setStart] = useState<number>(editing?.start ?? p.suggestedStart ?? numbered[0]?.number ?? 1);
  const others = p.arcs.filter((_, i) => i !== p.index);
  const next = others.filter((a) => a.start > start).sort((a, b) => a.start - b.start)[0];
  const inside = numbered.filter((c) => c.number >= start && (!next || c.number < next.start));
  const end = inside.length ? inside[inside.length - 1].number : null;
  const clash = others.some((a) => a.start === start);
  const valid = name.trim().length > 0 && !clash;

  return (
    <Sheet label={editing ? "Modifica la saga" : "Nuova saga"} onClose={p.onClose} className="arc-sheet">
      <div className="arc-head">
        <h2 className="arc-title">{editing ? "Modifica la saga" : "Nuova saga"}</h2>
        <span className="arc-sub">Da un capitolo fino all'inizio della saga successiva</span>
      </div>
      <label className="arc-field">
        <span className="arc-label">Nome</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Greed Island" autoFocus={!editing} />
      </label>
      <div className="arc-box">
        <label className="arc-box-row">
          <span>
            <span className="arc-small">Inizia dal</span>
            <select value={start} onChange={(e) => setStart(Number(e.target.value))}>
              {numbered.map((c) => (
                <option key={c.id} value={c.number}>
                  {c.title}
                </option>
              ))}
            </select>
          </span>
          <Chevron />
        </label>
        <div className="arc-box-row">
          <span>
            <span className="arc-small">Finisce al</span>
            <b>{end !== null ? `Capitolo ${end}` : "—"}</b>
          </span>
          {next && (
            <span className="arc-then">
              poi inizia
              <br />
              {next.name}
            </span>
          )}
        </div>
      </div>
      <p className="arc-note">
        {clash
          ? "C'è già una saga che inizia da questo capitolo."
          : `${inside.length} ${inside.length === 1 ? "capitolo" : "capitoli"}. Le saghe che crei o modifichi restano su questo telefono e finiscono nel backup.`}
      </p>
      <div className="arc-actions">
        {editing ? (
          <button className="arc-ghost is-danger" onClick={() => p.onSave(others)}>
            Elimina
          </button>
        ) : (
          <button className="arc-ghost" onClick={p.onClose}>
            Annulla
          </button>
        )}
        <button className="arc-primary" disabled={!valid} onClick={() => p.onSave([...others, { name: name.trim(), start }])}>
          Salva la saga
        </button>
      </div>
    </Sheet>
  );
}
