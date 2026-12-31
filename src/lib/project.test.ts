import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as login } from "@/app/api/auth/login/route";
import { getCandidateDocs, getOwnRepos, getProjectDocs } from "@/lib/github";

const blob = (path: string) => ({ path, type: "blob" });

function stub(routes: Record<string, () => Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = url.replace("https://api.github.com", "");
      return routes[path]?.() ?? new Response("", { status: 404 });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getOwnRepos", () => {
  it.each([
    ["user, repo", true],
    ["user, public_repo", false],
  ])("reads private access from scopes %s", async (scopes, expected) => {
    stub({
      "/user/repos?affiliation=owner&sort=pushed&per_page=100": () =>
        Response.json([{ full_name: "me/app" }], { headers: { "x-oauth-scopes": scopes } }),
    });
    expect(await getOwnRepos("t")).toEqual({ repos: ["me/app"], canReadPrivate: expected });
  });
});

describe("getProjectDocs", () => {
  it("reads the README and manifests, skipping vendored and test folders", async () => {
    stub({
      "/repos/me/app/readme": () => new Response("x".repeat(13_000)),
      "/repos/me/app/git/trees/HEAD?recursive=1": () =>
        Response.json({
          tree: [
            blob("web/package.json"),
            blob("node_modules/a/package.json"),
            blob("tests/pyproject.toml"),
            blob("go.mod"),
            blob("src/main.go"),
          ],
        }),
      "/repos/me/app/contents/go.mod": () => new Response("module app"),
      "/repos/me/app/contents/web/package.json": () => new Response("{}"),
    });
    const docs = await getProjectDocs("t", "me/app");
    expect(docs.map((d) => d.path)).toEqual(["README", "go.mod", "web/package.json"]);
    expect(docs[0]).toMatchObject({ truncated: true });
    expect(docs[0].text).toHaveLength(12_000);
  });

  it("returns nothing for an empty repository", async () => {
    stub({ "/repos/me/app/git/trees/HEAD?recursive=1": () => new Response("", { status: 409 }) });
    expect(await getProjectDocs("t", "me/app")).toEqual([]);
  });
});

describe("getCandidateDocs", () => {
  it("adds the license after the README", async () => {
    stub({
      "/repos/o/lib/readme": () => new Response("Lib readme"),
      "/repos/o/lib": () => Response.json({ license: { spdx_id: "MIT" } }),
    });
    expect((await getCandidateDocs("t", "o/lib")).map((d) => d.text)).toEqual([
      "Lib readme",
      "License: MIT",
    ]);
  });
});

describe("sign-in scope", () => {
  it.each([
    ["", "user public_repo"],
    ["?private=1", "user repo"],
  ])("login%s asks for %s", async (query, scope) => {
    vi.stubEnv("GITHUB_CLIENT_ID", "id");
    const res = await login(new NextRequest(`http://localhost/api/auth/login${query}`));
    expect(new URL(res.headers.get("location")!).searchParams.get("scope")).toBe(scope);
  });
});
