import { afterEach, describe, expect, it, vi } from "vitest";
import { clearChecks, keyOf, runCheck, snapshot } from "@/lib/fit-store";

const check = { project: "me/app", need: "" };
const reply = (verdict: string) => Response.json({ verdict });

afterEach(() => {
  clearChecks();
  vi.unstubAllGlobals();
});

describe("fit checks", () => {
  it("sends one request while a check is in flight", async () => {
    const fetchMock = vi.fn(async () => reply("fits"));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all([runCheck(check, "o/lib"), runCheck(check, "o/lib")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not pay again for a decided verdict", async () => {
    const fetchMock = vi.fn(async () => reply("no"));
    vi.stubGlobal("fetch", fetchMock);
    await runCheck(check, "o/lib");
    await runCheck(check, "o/lib");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("runs again after 'not enough evidence'", async () => {
    const fetchMock = vi.fn(async () => reply("unknown"));
    vi.stubGlobal("fetch", fetchMock);
    await runCheck(check, "o/lib");
    await runCheck(check, "o/lib");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("drops a reply that lands after the settings changed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply("fits")));
    const pending = runCheck(check, "o/lib");
    clearChecks();
    await pending;
    expect(snapshot()[keyOf(check, "o/lib")]).toBeUndefined();
  });
});
