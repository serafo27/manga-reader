// Finestra di conferma al centro dello schermo, con lo stesso aspetto di quella del lettore
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useScrollLock } from "../lib/scrollLock";

export function ConfirmDialog(p: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const { onCancel } = p;
  useScrollLock();

  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <>
      <button className="sheet-backdrop" aria-label="Chiudi" onClick={onCancel} />
      <section className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}>
        <h2 id={`${id}-t`}>{p.title}</h2>
        <div id={`${id}-d`} className="dialog-body">
          {p.children}
        </div>
        <div className="dialog-actions">
          <button className="btn" onClick={onCancel}>
            Annulla
          </button>
          <button className="btn btn-primary" ref={confirmRef} onClick={p.onConfirm}>
            {p.confirmLabel}
          </button>
        </div>
      </section>
    </>
  );
}
