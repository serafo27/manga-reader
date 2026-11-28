// Righe delle Impostazioni: gruppi con titolo e righe con icona, valore e freccia
import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <h2 className="settings-group-title">{title}</h2>
      <div className="settings-card">{children}</div>
      {note && <p className="settings-note">{note}</p>}
    </section>
  );
}

export function Row(p: {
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

