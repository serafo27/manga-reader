// Copertina a tutto schermo: si ingrandisce pizzicando (o con la rotella), si sposta trascinando,
// doppio tocco per ingrandire/tornare indietro. Si chiude con la X, toccando fuori o con Esc.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from "react";
import { useScrollLock } from "../lib/scrollLock";
import { Icon } from "./Icon";

const MAX = 5;

interface View {
  scale: number;
  x: number;
  y: number;
}

export function CoverViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useScrollLock();
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [animate, setAnimate] = useState(false);
  /** Misura che riempie lo schermo senza tagliare (le copertine sono piccole: si ingrandiscono) */
  const [fit, setFit] = useState<{ w: number; h: number }>();
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: View; dist: number; mid: { x: number; y: number }; moved: boolean } | null>(null);
  const lastTap = useRef(0);
  /** Il tocco è cominciato sulla copertina? (con il dito catturato, il bersaglio poi è il contenitore) */
  const downOnImage = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Indietro (tasto o gesto del telefono) chiude solo la copertina: aprendola si aggiunge un passo
  // alla cronologia, sullo stesso indirizzo, che si toglie quando la si chiude in altro modo
  useEffect(() => {
    let popped = false;
    history.pushState({ ...(history.state ?? {}), cover: true }, "");
    const onPop = () => {
      if ((history.state as { cover?: boolean } | null)?.cover) return;
      popped = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && (history.state as { cover?: boolean } | null)?.cover) history.back();
    };
  }, []);

  /** Tiene l'immagine dentro lo schermo: a scala 1 resta centrata */
  function clamp(v: View): View {
    const img = imgRef.current;
    const scale = Math.min(MAX, Math.max(1, v.scale));
    if (!img || scale === 1) return { scale, x: 0, y: 0 };
    const mx = Math.max(0, (img.offsetWidth * scale - window.innerWidth) / 2);
    const my = Math.max(0, (img.offsetHeight * scale - window.innerHeight) / 2);
    return { scale, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
  }

  /** Ingrandisce tenendo fermo il punto (px, py) dello schermo */
  function zoomAt(from: View, scale: number, px: number, py: number): View {
    const cx = px - window.innerWidth / 2;
    const cy = py - window.innerHeight / 2;
    const k = scale / from.scale;
    return clamp({ scale, x: cx - (cx - from.x) * k, y: cy - (cy - from.y) * k });
  }

  function snapshot() {
    const pts = [...pointers.current.values()];
    const mid = pts.length > 1 ? { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } : pts[0];
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    return { mid, dist };
  }

  function onDown(e: ReactPointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { mid, dist } = snapshot();
    gesture.current = { start: view, dist, mid, moved: gesture.current?.moved ?? false };
    if (pointers.current.size === 1) {
      gesture.current.moved = false;
      downOnImage.current = e.target === imgRef.current;
    }
    setAnimate(false);
  }

  function onMove(e: ReactPointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const { mid, dist } = snapshot();
    if (Math.hypot(mid.x - g.mid.x, mid.y - g.mid.y) > 6 || (dist && Math.abs(dist - g.dist) > 6)) g.moved = true;
    if (pointers.current.size > 1 && g.dist) {
      const zoomed = zoomAt(g.start, g.start.scale * (dist / g.dist), g.mid.x, g.mid.y);
      setView(clamp({ ...zoomed, x: zoomed.x + mid.x - g.mid.x, y: zoomed.y + mid.y - g.mid.y }));
    } else if (g.start.scale > 1) {
      setView(clamp({ ...g.start, x: g.start.x + mid.x - g.mid.x, y: g.start.y + mid.y - g.mid.y }));
    }
  }

  function onUp(e: ReactPointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (pointers.current.size > 0) {
      // Resta un dito: il gesto riparte da qui, senza salti
      const { mid, dist } = snapshot();
      gesture.current = { start: view, dist, mid, moved: true };
      return;
    }
    gesture.current = null;
    if (!g || g.moved) return;
    const onImage = downOnImage.current;
    const now = Date.now();
    if (onImage && now - lastTap.current < 300) {
      lastTap.current = 0;
      setAnimate(true);
      setView(view.scale > 1 ? { scale: 1, x: 0, y: 0 } : zoomAt(view, 2.5, e.clientX, e.clientY));
      return;
    }
    lastTap.current = now;
    // Un tocco fuori dalla copertina chiude
    if (!onImage) onClose();
  }

  function onWheel(e: WheelEvent) {
    setAnimate(false);
    setView((v) => zoomAt(v, v.scale * Math.exp(-e.deltaY / 300), e.clientX, e.clientY));
  }

  return (
    <div
      className="cover-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`Copertina di ${alt}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onWheel={onWheel}
    >
      <img
        ref={imgRef}
        src={src}
        alt={`Copertina di ${alt}`}
        draggable={false}
        onLoad={(e) => {
          const { naturalWidth: nw, naturalHeight: nh } = e.currentTarget;
          if (!nw || !nh) return;
          const k = Math.min((window.innerWidth - 24) / nw, (window.innerHeight - 24) / nh);
          setFit({ w: Math.round(nw * k), h: Math.round(nh * k) });
        }}
        style={{
          width: fit?.w,
          height: fit?.h,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          transition: animate ? "transform 0.22s ease" : undefined,
        }}
      />
      <button
        className="cover-viewer-close"
        aria-label="Chiudi"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={onClose}
      >
        <Icon name="close" size={22} />
      </button>
    </div>
  );
}
