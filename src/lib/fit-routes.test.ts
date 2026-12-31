import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
}));

const { POST: fit } = await import("@/app/api/fit/route");
const { GET: settings, POST: save } = await import("@/app/api/ai-settings/route");
const { POST: logout } = await import("@/app/api/auth/logout/route");

const signIn = () => {
  jar.set("gh_token", "t");
  jar.set("radar_ai", JSON.stringify({ key: "secret", model: "m", login: "me" }));
  vi.stubEnv("AI_BASE_URL", "http://router/v1");
};
const call = (body: unknown) =>
  fit(new NextRequest("http://localhost/api/fit", { method: "POST", body: JSON.stringify(body) }));

afterEach(() => {
  jar.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fit routes", () => {
  const viewer = (login: string) =>
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ login, avatar_url: "" })));

  it("never returns the key", async () => {
    signIn();
    viewer("me");
    const body = await (await settings()).json();
    expect(body).toEqual({ hasEndpoint: true, hasKey: true, model: "m" });
  });

  it("refuses a project that is not yours", async () => {
    signIn();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ login: "me", avatar_url: "" })));
    const res = await call({ project: "other/app", candidate: "o/lib", need: "" });
    expect(res.status).toBe(403);
  });

  it("does not report a bad AI key as a GitHub sign-out", async () => {
    signIn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("http://router")) return new Response("", { status: 401 });
        if (url.endsWith("/user")) return Response.json({ login: "me", avatar_url: "" });
        if (url.includes("/git/trees/")) return Response.json({ tree: [] });
        if (url.endsWith("/readme")) return new Response("A readme long enough");
        return Response.json({ license: null });
      }),
    );
    const res = await call({ project: "me/app", candidate: "o/lib", need: "" });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "ai_auth" });
  });

  it("ignores a key saved by another GitHub user", async () => {
    signIn();
    viewer("someone-else");
    expect(await (await settings()).json()).toMatchObject({ hasKey: false, model: "" });
    const res = await call({ project: "someone-else/app", candidate: "o/lib", need: "" });
    expect(res.status).toBe(409);
  });

  it("saves the key under the signed-in user", async () => {
    signIn();
    viewer("me");
    const res = await save(
      new NextRequest("http://localhost/api/ai-settings", {
        method: "POST",
        body: JSON.stringify({ key: " k ", model: "m" }),
      }),
    );
    expect(JSON.parse(res.cookies.get("radar_ai")!.value)).toEqual({
      key: "k",
      model: "m",
      login: "me",
    });
  });

  it("removes the AI key on sign-out", async () => {
    const res = await logout();
    expect(res.cookies.get("radar_ai")?.value).toBe("");
  });
});
