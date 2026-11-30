// Pressione prolungata su un elemento (tocco o mouse): apre un menu invece di seguire il link
import { useRef, type MouseEvent, type PointerEvent } from "react";

/**
 * Un solo hook per tutta una lista: `bind(valore)` dà i gestori per un elemento, e alla pressione lunga
 * arriva quel valore. Il click che segue la pressione viene ignorato, così il link non si apre.
 */
export function useLongPress<T>(onLong: (value: T) => void, ms = 450) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number }>(undefined);
  const fired = useRef(false);
  const latest = useRef(onLong);
  latest.current = onLong;
  const clear = () => {
    clearTimeout(timer.current);
    start.current = undefined;
  };
  return (value: T) => ({
    onPointerDown(e: PointerEvent) {
      if (e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fired.current = true;
        navigator.vibrate?.(15);
        latest.current(value);
      }, ms);
    },
    onPointerMove(e: PointerEvent) {
      // Se il dito scorre è uno scroll, non una pressione
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu(e: MouseEvent) {
      // Il tasto destro (o il menu del sistema sul telefono) apre il nostro menu
      e.preventDefault();
      if (!fired.current) {
        clear();
        fired.current = true;
        latest.current(value);
      }
    },
    onClickCapture(e: MouseEvent) {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  });
}

export type LongPressHandlers = ReturnType<ReturnType<typeof useLongPress>>;
