// Scaffale della libreria in un menu a tendina, accanto alla ricerca
import { useEffect, useRef, useState } from "react";
import { SHELVES, type Shelf } from "../lib/shelves";
import { Icon } from "./Icon";

export function ShelfMenu({
  value,
  counts,
  total,
  onChange,
}: {
  value: Shelf | "all";
  counts: Map<Shelf, number>;
  total: number;
  onChange: (s: Shelf | "all") => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Si chiude toccando fuori o con Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const options = [
    { id: "all" as const, label: "Tutte", count: total },
    ...SHELVES.filter((s) => counts.get(s.id)).map((s) => ({ id: s.id, label: s.label, count: counts.get(s.id) ?? 0 })),
  ];
  const current = options.find((o) => o.id === value) ?? options[0];

  return (
    <div className="shelf-menu" ref={ref}>
      <button
        className={`shelf-menu-btn${value !== "all" ? " is-filtered" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Scaffale: ${current.label}, ${current.count}`}
        onClick={() => setOpen(!open)}
      >
        {current.label} · {current.count}
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="shelf-menu-list" role="listbox" aria-label="Scaffale">
          {options.map((o) => (
            <button
              key={o.id}
              role="option"
              aria-selected={o.id === value}
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
            >
              <span>{o.label}</span>
              <span className="shelf-menu-count">{o.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
