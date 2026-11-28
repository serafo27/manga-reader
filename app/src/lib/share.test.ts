import { afterEach, describe, expect, it, vi } from "vitest";
import { shareSeries } from "./share";

const series = { id: "2144", slug: "hunter-x-hunter", title: "Hunter x Hunter" };
const url = "https://www.mangaworld.me/manga/2144/hunter-x-hunter";

function mockNavigator(over: Partial<Navigator>) {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText }, ...over });
  return writeText;
}

afterEach(() => vi.unstubAllGlobals());

describe("shareSeries", () => {
  it("usa il foglio di condivisione con il link di MangaWorld", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    mockNavigator({ share });
    await expect(shareSeries(series)).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "Hunter x Hunter", text: "Hunter x Hunter su MangaWorld", url });
  });

  it("se l'utente chiude il foglio non fa altro", async () => {
    const writeText = mockNavigator({ share: vi.fn().mockRejectedValue(Object.assign(new Error(), { name: "AbortError" })) });
    await expect(shareSeries(series)).resolves.toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("senza condivisione copia il link", async () => {
    const writeText = mockNavigator({});
    await expect(shareSeries(series)).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledWith(url);
  });
});
