import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addReposToList,
  getAllStarred,
  getUncategorized,
  getUserListDetail,
  getUserLists,
  setRepoLists,
} from "@/lib/github";

const raw = (name: string) => ({
  id: name.length,
  node_id: `N_${name}`,
  full_name: `o/${name}`,
  name,
  owner: { login: "o", avatar_url: "" },
  description: null,
  language: null,
  stargazers_count: 0,
  topics: [],
  pushed_at: "2026-01-01T00:00:00Z",
  html_url: "",
});

const node = (name: string) => ({
  id: `N_${name}`,
  databaseId: 1,
  nameWithOwner: `o/${name}`,
  name,
  owner: { login: "o", avatarUrl: "", viewerIsFollowing: true },
  description: null,
  primaryLanguage: null,
  stargazerCount: 0,
  repositoryTopics: { nodes: [] },
  pushedAt: "2026-01-01T00:00:00Z",
  url: "",
  viewerHasStarred: true,
});

const page = (names: string[], next: string | null) => ({
  totalCount: 2,
  pageInfo: { hasNextPage: next !== null, endCursor: next },
  nodes: names.map(node),
});

const list = (items: ReturnType<typeof page>) => ({
  id: "A",
  name: "Alpha",
  description: null,
  slug: "alpha",
  isPrivate: false,
  items,
});

/** One list "A" holding o/one on page one and o/two on page two. */
function stubGithub(stars: string[][]) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.endsWith("/graphql")) {
      const n = Number(new URL(url).searchParams.get("page"));
      const headers = new Headers();
      if (n < stars.length) headers.set("link", '<next>; rel="next"');
      return Response.json((stars[n - 1] ?? []).map(raw), { headers });
    }
    const { query } = JSON.parse(String(init?.body)) as { query: string };
    if (query.includes("query ViewerLists")) {
      return Response.json({
        data: { viewer: { lists: { nodes: [list(page(["one"], "c1"))] } } },
      });
    }
    if (query.includes("query ListItemsPage")) {
      return Response.json({ data: { node: { items: page(["two"], null) } } });
    }
    return Response.json({ data: { node: list(page(["one"], "c1")) } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const hundred = Array.from({ length: 100 }, (_, i) => `s${i}`);

describe("reading stars and lists", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads every star past the first 100", async () => {
    stubGithub([hundred, ["last"]]);
    expect(await getAllStarred("t")).toHaveLength(101);
  });

  it("keeps paging after a short page that has a next link", async () => {
    stubGithub([["a"], ["b"]]);
    expect(await getAllStarred("t")).toHaveLength(2);
  });

  it("asks whether organization owners are followed", async () => {
    const fetchMock = stubGithub([]);
    await getUserListDetail("t", "A");
    const sent = fetchMock.mock.calls.map(([, init]) => String(init?.body)).join();
    expect(sent).toContain("on Organization { viewerIsFollowing }");
  });

  it("records membership for list items past the first page", async () => {
    stubGithub([]);
    const { membershipByRepo } = await getUserLists("t");
    expect(membershipByRepo["o/two"]).toEqual(["A"]);
  });

  it("returns only stars that are in no list", async () => {
    stubGithub([["one", "two", "three"]]);
    const items = await getUncategorized("t");
    expect(items.map((r) => r.fullName)).toEqual(["o/three"]);
  });

  it("returns all list items with star and follow state, using no REST calls", async () => {
    const fetchMock = stubGithub([]);
    const detail = await getUserListDetail("t", "A");
    expect(detail.items.map((r) => r.fullName)).toEqual(["o/one", "o/two"]);
    expect(detail.starredRepos).toEqual(["o/one", "o/two"]);
    expect(detail.followedOwners).toEqual(["o"]);
    expect(fetchMock.mock.calls.every(([url]) => url.endsWith("/graphql"))).toBe(true);
  });
});

/** o/one is already in list "A"; mutations for ids in `failing` error. */
function stubMutations({ failing = [] as string[], noScope = false } = {}) {
  const sent: { itemId: string; listIds: string[] }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.endsWith("/graphql")) return Response.json([raw("one")]);
      const { query, variables } = JSON.parse(String(init?.body));
      if (query.includes("query ViewerLists")) {
        if (noScope) {
          return Response.json({ errors: [{ message: "no", type: "INSUFFICIENT_SCOPES" }] });
        }
        return Response.json({
          data: {
            viewer: { lists: { nodes: [list({ ...page(["one"], null), totalCount: 1 })] } },
          },
        });
      }
      sent.push(variables.input);
      if (failing.includes(variables.input.itemId)) {
        return Response.json({ errors: [{ message: "boom" }] });
      }
      return Response.json({ data: { updateUserListsForItem: { clientMutationId: null } } });
    }),
  );
  return sent;
}

const entry = (name: string) => ({ fullName: `o/${name}`, nodeId: `N_${name}` });

describe("bulk filing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("adds to a repo's current lists instead of replacing them", async () => {
    const sent = stubMutations();
    await addReposToList("t", "B", [entry("one")]);
    expect(sent).toEqual([{ itemId: "N_one", listIds: ["A", "B"] }]);
  });

  it("keeps filing after one repo fails and reports it", async () => {
    stubMutations({ failing: ["N_two"] });
    const result = await addReposToList("t", "B", ["one", "two", "three"].map(entry));
    expect(result).toEqual({ filed: ["o/one", "o/three"], failed: ["o/two"] });
  });

  it("rejects with 403 and writes nothing when lists cannot be read", async () => {
    const sent = stubMutations({ noScope: true });
    await expect(getUncategorized("t")).rejects.toMatchObject({ status: 403 });
    await expect(addReposToList("t", "B", [entry("one")])).rejects.toMatchObject({
      status: 403,
    });
    expect(sent).toEqual([]);
  });
});

describe("rate limits and single-repo saves", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stops writing once GitHub rate limits, and reports the rest as failed", async () => {
    const writes: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const { query, variables } = JSON.parse(String(init?.body));
        if (query.includes("query ViewerLists")) {
          return Response.json({ data: { viewer: { lists: { nodes: [] } } } });
        }
        writes.push(variables.input.itemId);
        return new Response("You have exceeded a secondary rate limit", { status: 403 });
      }),
    );
    const result = await addReposToList("t", "B", ["one", "two", "three"].map(entry));
    expect(writes).toEqual(["N_one"]);
    expect(result).toEqual({ filed: [], failed: ["o/one", "o/two", "o/three"] });
  });

  it("reports a rate limit as 429, not as a missing permission", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] }),
      ),
    );
    await expect(getUserLists("t")).rejects.toMatchObject({ status: 429 });
  });

  it("saving from the dialog keeps lists the page did not know about", async () => {
    const sent = stubMutations();
    expect(await setRepoLists("t", entry("one"), ["B"], [])).toEqual(["A", "B"]);
    expect(sent).toEqual([{ itemId: "N_one", listIds: ["A", "B"] }]);
  });

  it("saving from the dialog removes only unchecked lists", async () => {
    stubMutations();
    expect(await setRepoLists("t", entry("one"), [], ["A"])).toEqual([]);
  });
});
