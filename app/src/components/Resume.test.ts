import { describe, expect, it } from "vitest";
import { whenRead } from "./Resume";

describe("whenRead", () => {
  const now = new Date(2026, 10, 28, 9, 0).getTime();
  it("usa oggi, ieri e i giorni fa", () => {
    expect(whenRead(new Date(2026, 10, 28, 0, 5).getTime(), now)).toBe("Oggi");
    expect(whenRead(new Date(2026, 10, 27, 23, 50).getTime(), now)).toBe("Ieri");
    expect(whenRead(new Date(2026, 10, 25, 12, 0).getTime(), now)).toBe("3 giorni fa");
  });
  it("oltre una settimana mostra la data", () => {
    expect(whenRead(new Date(2026, 10, 1).getTime(), now)).toBe("1 nov");
  });
});
