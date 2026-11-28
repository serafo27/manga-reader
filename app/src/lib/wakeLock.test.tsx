import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useWakeLock } from "./wakeLock";

function Probe({ on }: { on: boolean }) {
  useWakeLock(on);
  return null;
}

afterEach(() => vi.unstubAllGlobals());

it("tiene lo schermo acceso finché è montato e lo rilascia all'uscita", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ released: false, release });
  vi.stubGlobal("navigator", { ...navigator, wakeLock: { request } });

  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe on />));
  expect(request).toHaveBeenCalledWith("screen");

  await act(async () => root.unmount());
  expect(release).toHaveBeenCalled();
});

it("spento dalle Impostazioni non chiede nulla", async () => {
  const request = vi.fn();
  vi.stubGlobal("navigator", { ...navigator, wakeLock: { request } });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe on={false} />));
  expect(request).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});
