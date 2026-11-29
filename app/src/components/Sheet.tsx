// Pannello dal basso: linguetta da trascinare giù per chiuderlo, sfondo fermo, Esc per chiudere
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useScrollLock } from "../lib/scrollLock";

/** Oltre questa distanza (o con un gesto veloce) il pannello si chiude al rilascio */
const CLOSE_AT = 90;
const DURATION = 200;

export function Sheet({
  label,
  labelledBy,
  onClose,
  children,
  className = "",
}: {
  label?: string;
  labelledBy?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  useScrollLock();
  const ref = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState(0);
  const [settling, setSettling] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Trascinamento verso il basso: dalla linguetta sempre, dal resto del pannello solo se è già in cima
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let g: { y: number; t: number; dy: number; fromGrip: boolean; active: boolean } | null = null;
    let timer = 0;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return void (g = null);
      const fromGrip = !!(e.target as Element).closest(".sheet-grip-area");
      g = { y: e.touches[0].clientY, t: e.timeStamp, dy: 0, fromGrip, active: false };
    };
    const onMove = (e: TouchEvent) => {
      // Un pannello che non ha niente da scorrere non passa il gesto alla pagina sotto
      if (el.scrollHeight <= el.clientHeight && e.cancelable) e.preventDefault();
      if (!g) return;
      const dy = e.touches[0].clientY - g.y;
      if (!g.active) {
        // Dal contenuto: solo se il pannello non ha niente da scorrere sopra e il dito va giù
        if (!g.fromGrip && (el.scrollTop > 0 || dy <= 0)) {
          if (Math.abs(dy) > 6) g = null;
          return;
        }
        if (dy < 4) return;
        g.active = true;
        setSettling(false);
      }
      e.preventDefault();
      g.dy = Math.max(0, dy);
      setDrag(g.dy);
    };
    const onEnd = (e: TouchEvent) => {
      if (!g?.active) return void (g = null);
      const speed = g.dy / Math.max(1, e.timeStamp - g.t);
      const shut = g.dy > CLOSE_AT || speed > 0.5;
      g = null;
      setSettling(true);
      if (shut) {
        setDrag(el.offsetHeight);
        timer = window.setTimeout(() => close.current(), DURATION);
      } else setDrag(0);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      window.clearTimeout(timer);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const height = ref.current?.offsetHeight || 1;
  return (
    <>
      <button
        className="sheet-backdrop"
        aria-label="Chiudi"
        onClick={onClose}
        style={drag ? { opacity: Math.max(0, 1 - drag / height), transition: settling ? `opacity ${DURATION}ms` : "none" } : undefined}
      />
      <section
        ref={ref}
        className={`sheet ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        style={
          drag || settling
            ? { transform: `translateY(${drag}px)`, transition: settling ? `transform ${DURATION}ms ease-out` : "none" }
            : undefined
        }
      >
        <div className="sheet-grip-area" aria-hidden="true">
          <div className="sheet-grip" />
        </div>
        {children}
      </section>
    </>
  );
}
