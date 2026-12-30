import { describe, expect, it, vi } from "vitest";
import { fileInChunks } from "@/lib/file-repos";

const repos = Array.from({ length: 25 }, (_, i) => ({ fullName: `o/r${i}` }));
const ok = async (_url: string, init?: RequestInit) => {
  const body = JSON.parse(String(init?.body)) as { repos: typeof repos };
  return Response.json({ filed: body.repos.map((r) => r.fullName), failed: [] });
};

describe("fileInChunks", () => {
  it("sends ten repos per request and merges the results", async () => {
    const send = vi.fn(ok);
    const result = await fileInChunks("A", repos, send);
    expect(send).toHaveBeenCalledTimes(3);
    expect(result.filed).toHaveLength(25);
    expect(result).toMatchObject({ failed: [], uncertain: false });
  });

  it("stops on a timeout, keeps what was filed, and does not claim nothing changed", async () => {
    const send = vi.fn(ok).mockImplementationOnce(ok);
    send.mockImplementationOnce(async () => new Response("timeout", { status: 504 }));
    const result = await fileInChunks("A", repos, send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.filed).toHaveLength(10);
    expect(result.failed).toHaveLength(15);
    expect(result.uncertain).toBe(true);
  });

  it("is certain nothing was written when the route itself rejects", async () => {
    const send = vi.fn(async () => Response.json({ error: "file_failed" }, { status: 502 }));
    const result = await fileInChunks("A", repos, send);
    expect(result).toMatchObject({ filed: [], uncertain: false });
    expect(result.failed).toHaveLength(25);
  });
});
