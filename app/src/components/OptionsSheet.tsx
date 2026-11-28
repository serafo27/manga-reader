// Pannello dal basso con più gruppi di scelte (es. ordinamento e vista della libreria)
import { useEffect } from "react";
import { Icon } from "./Icon";

export interface OptionGroup<T extends string = string> {
  title: string;
  value: T;
  choices: { id: T; label: string; hint?: string }[];
  onPick: (id: T) => void;
}

export function OptionsSheet({ title, groups, onClose }: { title: string; groups: OptionGroup[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <button className="sheet-backdrop" aria-label="Chiudi" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" aria-hidden="true" />
        <h2 className="sheet-title">{title}</h2>
        {groups.map((g) => (
          <div key={g.title}>
            <span className="sheet-label">{g.title}</span>
            <div className="choice-list" role="radiogroup" aria-label={g.title}>
              {g.choices.map((c) => (
                <button
                  key={c.id}
                  className="choice"
                  role="radio"
                  aria-checked={c.id === g.value}
                  onClick={() => g.onPick(c.id)}
                >
                  <span className="settings-text">
                    <span className="settings-label">{c.label}</span>
                    {c.hint && <span className="settings-sub">{c.hint}</span>}
                  </span>
                  {c.id === g.value && <Icon name="check" size={20} />}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button className="btn btn-primary" onClick={onClose}>
          Fatto
        </button>
      </section>
    </>
  );
}
