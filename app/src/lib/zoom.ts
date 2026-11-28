// Zoom del reader gestito da noi, al posto di quello del browser.
// Il contenitore è uno scroller: lo zoom ingrandisce il contenuto (variabile CSS --zoom) e
// lo spostamento è lo scroll nativo in entrambe le direzioni, con la sua inerzia.
// Lo zoom nativo della pagina, dentro un reader a tutto schermo, bloccava lo spostamento.

import { useCallback, useEffect, useRef, type RefObject } from "react";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;

const clamp = (v: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v));

interface Options {
  /** Doppio tocco/doppio clic per ingrandire e tornare a 1× */
  doubleTap?: boolean;
  onZoom?: (zoom: number) => void;
}

export function useZoom(ref: RefObject<HTMLElement | null>, { doubleTap = false, onZoom }: Options = {}) {
  const zoom = useRef(1);
  const onZoomRef = useRef(onZoom);
  onZoomRef.current = onZoom;
  /** Momento dell'ultimo pinch: il clic che a volte lo segue va ignorato */
  const pinchedAt = useRef(0);

  /** Applica lo zoom tenendo fermo sotto il punto (x, y) dello scroller il punto del contenuto (cx, cy) a zoom 1 */
  const apply = useCallback(
    (next: number, at?: { x: number; y: number; cx: number; cy: number }) => {
      const el = ref.current;
      if (!el) return;
      const s = clamp(next);
      zoom.current = s;
      el.style.setProperty("--zoom", String(s));
      el.classList.toggle("is-zoomed", s > 1);
      if (at) {
        el.scrollLeft = at.cx * s - at.x;
        el.scrollTop = at.cy * s - at.y;
      }
      onZoomRef.current?.(s);
    },
    [ref],
  );

  /** Il punto del contenuto (a zoom 1) che sta sotto le coordinate di schermo */
  const anchorAt = useCallback(
    (clientX: number, clientY: number) => {
      const el = ref.current!;
      const r = el.getBoundingClientRect();
      const x = clientX - r.left;
      const y = clientY - r.top;
      return { x, y, cx: (el.scrollLeft + x) / zoom.current, cy: (el.scrollTop + y) / zoom.current };
    },
    [ref],
  );

  const reset = useCallback(() => apply(1), [apply]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let pinch: { d0: number; s0: number; cx: number; cy: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const m = mid(e.touches);
      const a = anchorAt(m.x, m.y);
      pinch = { d0: dist(e.touches) || 1, s0: zoom.current, cx: a.cx, cy: a.cy };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const m = mid(e.touches);
      const r = el.getBoundingClientRect();
      // Calcolo sempre dall'inizio del gesto: così anche se il browser scorre un po' da solo, si riallinea
      apply(pinch.s0 * (dist(e.touches) / pinch.d0), { x: m.x - r.left, y: m.y - r.top, cx: pinch.cx, cy: pinch.cy });
    };
    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      pinch = null;
      pinchedAt.current = Date.now();
      if (zoom.current < 1.05) apply(1);
    };
    // Trackpad e Ctrl+rotellina da computer
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      apply(zoom.current * Math.exp(-e.deltaY / 200), anchorAt(e.clientX, e.clientY));
      if (zoom.current < 1.05) apply(1);
    };
    const onDouble = (e: MouseEvent) => {
      if (!doubleTap) return;
      apply(zoom.current > 1 ? 1 : DOUBLE_TAP_ZOOM, anchorAt(e.clientX, e.clientY));
    };
    // Safari su iOS: blocca il suo zoom a due dita
    const stopGesture = (e: Event) => e.preventDefault();

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("dblclick", onDouble);
    el.addEventListener("gesturestart", stopGesture);
    el.addEventListener("gesturechange", stopGesture);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("dblclick", onDouble);
      el.removeEventListener("gesturestart", stopGesture);
      el.removeEventListener("gesturechange", stopGesture);
    };
  }, [ref, apply, anchorAt, doubleTap]);

  /** Vero se un pinch è finito da poco: il tocco va ignorato */
  const justPinched = useCallback(() => Date.now() - pinchedAt.current < 350, []);

  return { zoom, reset, justPinched };
}
