// Blocca lo scorrimento della pagina sotto pannelli e finestre aperte (anche più di uno insieme)
import { useEffect } from "react";

let locks = 0;

export function useScrollLock(): void {
  useEffect(() => {
    if (locks++ === 0) document.documentElement.classList.add("scroll-locked");
    return () => {
      if (--locks === 0) document.documentElement.classList.remove("scroll-locked");
    };
  }, []);
}
