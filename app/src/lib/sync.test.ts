import { beforeEach, describe, expect, it } from "vitest";
import { defaultDeviceName, timeAgo } from "./sync";
import { markSent, pendingEntries, pendingFor, track, trackMany, whileApplying } from "./syncQueue";

describe("sincronizzazione", () => {
  beforeEach(() => localStorage.clear());

  it("la coda tiene solo l'ultima versione di ogni voce", () => {
    track("progress", "s1", { chapterId: "a" }, 10);
    track("progress", "s1", { chapterId: "b" }, 20);
    track("progress", "s1", { chapterId: "vecchio" }, 5);
    expect(pendingEntries()).toHaveLength(1);
    expect(pendingFor("progress", "s1")?.data).toEqual({ chapterId: "b" });
  });

  it("toglie dalla coda solo le voci mandate e non cambiate nel frattempo", () => {
    track("bookmark", "x", { a: 1 }, 10);
    track("bookmark", "y", { a: 1 }, 10);
    const sent = pendingEntries();
    track("bookmark", "y", null, 30);
    markSent(sent);
    expect(pendingEntries().map((e) => [e.key, e.data])).toEqual([["y", null]]);
  });

  it("non rimanda indietro quello che arriva dagli altri dispositivi", async () => {
    await whileApplying(async () => track("position", "c1", { page: 3 }, 10));
    expect(pendingEntries()).toHaveLength(0);
    trackMany([{ kind: "position", key: "c1", data: { page: 4 }, updatedAt: 11 }]);
    expect(pendingEntries()).toHaveLength(1);
  });

  it("dà un nome al dispositivo dal tipo", () => {
    expect(defaultDeviceName("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari")).toBe("Telefono");
    expect(defaultDeviceName("Mozilla/5.0 (Linux; Android 14; SM-X710) Safari")).toBe("Tablet");
    expect(defaultDeviceName("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("Tablet");
    expect(defaultDeviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Computer");
  });

  it("dice quanto tempo è passato", () => {
    const now = 10 * 86_400_000;
    expect(timeAgo(now - 10_000, now)).toBe("ora");
    expect(timeAgo(now - 2 * 60_000, now)).toBe("2 minuti fa");
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe("3 ore fa");
    expect(timeAgo(now - 30 * 3_600_000, now)).toBe("ieri");
    expect(timeAgo(undefined, now)).toBe("mai");
  });
});
