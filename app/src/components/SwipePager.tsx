// Sezioni affiancate che si sfogliano col dito: mentre si trascina, quella accanto entra insieme
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

/** Un elemento sotto il dito che scorre già di lato (es. un carosello) tiene lo swipe per sé */
function scrollsSideways(el: Element | null, stop: Element): boolean {
  for (let e = el; e && e !== stop; e = e.parentElement) {
    const ox = getComputedStyle(e).overflowX;
    if ((ox === "auto" || ox === "scroll") && e.scrollWidth > e.clientWidth) return true;
  }
  return false;
}

const EDGE = 24; // i bordi dello schermo restano al gesto "indietro" del telefono
const DURATION = 260;
/** Spazio tra una sezione e l'altra mentre si trascina */
const GAP = 24;

export function SwipePager({
  index,
  count,
  onChange,
  disabled = false,
  renderPage,
  topInset = () => 0,
}: {
  index: number;
  count: number;
  onChange: (i: number) => void;
  disabled?: boolean;
  renderPage: (i: number) => ReactNode;
  /** Fin dove arriva dall'alto ciò che copre il contenuto (es. una barra fissa): l'anteprima parte da lì */
  topInset?: () => number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  // Le sezioni accanto si vedono solo durante il gesto; "shift" le allinea alla parte visibile dello schermo
  const [peek, setPeek] = useState<{ shift: number } | null>(null);
  const live = useRef({ index, count, onChange, disabled, topInset });
  live.current = { index, count, onChange, disabled, topInset };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let g: { x: number; y: number; t: number; dx: number; axis?: "x" | "y" } | null = null;
    let timer = 0;

    const settle = (target: number) => {
      const { index, onChange } = live.current;
      const width = (el.firstElementChild as HTMLElement).clientWidth;
      const finish = () => {
        flushSync(() => {
          if (target !== index) onChange(target);
          setAnimating(false);
          setOffset(0);
          setPeek(null);
        });
      };
      if (reduce) return finish();
      setAnimating(true);
      setOffset(target === index ? 0 : target > index ? -(width + GAP) : width + GAP);
      timer = window.setTimeout(finish, DURATION);
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const ok =
        !live.current.disabled &&
        e.touches.length === 1 &&
        t.clientX > EDGE &&
        t.clientX < window.innerWidth - EDGE &&
        !scrollsSideways(e.target as Element, el);
      g = ok ? { x: t.clientX, y: t.clientY, t: e.timeStamp, dx: 0 } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!g) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        g.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
        if (g.axis === "y") return;
        window.clearTimeout(timer);
        setAnimating(false);
        setPeek({ shift: Math.max(0, live.current.topInset() - el.getBoundingClientRect().top) });
      }
      if (g.axis !== "x") return;
      e.preventDefault();
      const { index, count } = live.current;
      // Oltre la prima o l'ultima sezione si sente una resistenza
      const atEnd = (dx > 0 && index === 0) || (dx < 0 && index === count - 1);
      g.dx = dx;
      setOffset(atEnd ? dx / 3 : dx);
    };
    const onEnd = (e: TouchEvent) => {
      if (!g || g.axis !== "x") return void (g = null);
      const { index, count } = live.current;
      const width = (el.firstElementChild as HTMLElement).clientWidth;
      const speed = g.dx / Math.max(1, e.timeStamp - g.t);
      let target = index;
      if ((g.dx < -width * 0.25 || speed < -0.4) && index < count - 1) target = index + 1;
      else if ((g.dx > width * 0.25 || speed > 0.4) && index > 0) target = index - 1;
      settle(target);
      g = null;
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

  const pages = [index - 1, index, index + 1].filter((i) => i >= 0 && i < count && (i === index || peek));

  return (
    <div className="swipe-pager" ref={ref}>
      <div
        className="swipe-pager-track"
        style={{
          transform: offset ? `translateX(${offset}px)` : undefined,
          transition: animating ? `transform ${DURATION}ms cubic-bezier(0.2, 0.7, 0.3, 1)` : undefined,
        }}
      >
        {pages.map((i) =>
          i === index ? (
            <div key={i} className="swipe-pager-page">
              {renderPage(i)}
            </div>
          ) : (
            <div
              key={i}
              className="swipe-pager-page swipe-pager-peek"
              aria-hidden="true"
              style={{ top: peek?.shift ?? 0, left: `calc(${(i - index) * 100}% + ${(i - index) * GAP}px)` }}
            >
              {renderPage(i)}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
