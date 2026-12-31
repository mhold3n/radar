import { afterEach, describe, expect, it, vi } from "vitest";
import { assessFit, checkQuotes, FitError, isRepoName, ownsRepo, parseReply } from "@/lib/fit";

const reply = {
  verdict: "fits" as const,
  reason: "r",
  projectQuotes: ["needs a job queue"],
  candidateQuotes: ["a durable job queue for Node"],
};
const project = [{ path: "README", text: "This app needs a\n  job queue soon." }];
const candidate = [{ path: "README", text: "Bee is a durable job queue for Node." }];

describe("parseReply", () => {
  it("reads JSON inside a code fence with prose around it", () => {
    const content = "Sure:\n```json\n" + JSON.stringify(reply) + "\n```\nDone.";
    expect(parseReply(content)).toEqual(reply);
  });
  const json = JSON.stringify(reply);
  it.each([
    "The project uses {curly} config.\n```json\n" + json + "\n```",
    json + "\nNote: {x} is assumed.",
    "<think>Shape is {verdict, reason}</think>\n" + json,
    JSON.stringify({ ...reply, verdict: "no" }) + "\nOn reflection:\n" + json,
  ])("takes the final reply out of prose with braces", (content) => {
    expect(parseReply(content)).toEqual(reply);
  });
  it.each(["no json", '{"verdict":"great","reason":"r"}', "{}"])("rejects %s", (content) => {
    expect(() => parseReply(content)).toThrow(FitError);
  });
});

describe("checkQuotes", () => {
  it("keeps quotes found in the source, ignoring whitespace", () => {
    const result = checkQuotes(reply, project, candidate);
    expect(result.verdict).toBe("fits");
    expect(result.projectQuotes).toEqual([{ source: "README", text: "needs a job queue" }]);
  });
  it("downgrades when a side has no real quote", () => {
    const result = checkQuotes(
      { ...reply, candidateQuotes: ["ships with a web dashboard"] },
      project,
      candidate,
    );
    expect(result.verdict).toBe("unknown");
    expect(result.candidateQuotes).toEqual([]);
    expect(result.reason).toBe("The model's quotes did not match the source text.");
  });
  it.each([
    ["fits", "unknown"],
    ["partly", "unknown"],
    ["no", "no"],
  ] as const)("treats a license-only %s as %s", (verdict, expected) => {
    const docs = [...candidate, { path: "LICENSE", text: "License: GPL-3.0" }];
    const only = { ...reply, verdict, candidateQuotes: ["License: GPL-3.0"] };
    expect(checkQuotes(only, project, docs).verdict).toBe(expected);
  });
  it("drops quotes under 12 characters, except the whole typed need", () => {
    const docs = [...project, { path: "need", text: "auth" }];
    const result = checkQuotes({ ...reply, projectQuotes: ["app", "auth"] }, docs, candidate);
    expect(result.projectQuotes).toEqual([{ source: "need", text: "auth" }]);
  });
});

describe("repository names", () => {
  it.each(["o/..", "../r", "o/r/x", "o", 3, null])("rejects %s", (value) => {
    expect(isRepoName(value)).toBe(false);
  });
  it("matches the owner without regard to case", () => {
    expect(ownsRepo("Me", "me/app")).toBe(true);
    expect(ownsRepo("me", "meow/app")).toBe(false);
  });
});

const ai = { baseUrl: "http://router/v1/", key: "k", model: "vendor/model" };
const input = { projectDocs: project, candidateDocs: candidate, need: "", ai };
const completion = (content: string) => Response.json({ choices: [{ message: { content } }] });

describe("assessFit", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a plain JSON reply from the configured endpoint and model", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      completion(JSON.stringify(reply)),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect((await assessFit(input)).verdict).toBe("fits");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://router/v1/chat/completions");
    expect(init.headers).toMatchObject({ Authorization: "Bearer k", Accept: "application/json" });
    expect(JSON.parse(String(init.body))).toMatchObject({ model: "vendor/model", stream: false });
  });

  it.each([
    [{ ...input, candidateDocs: [] }],
    [{ ...input, projectDocs: [] }],
  ])("skips the model when a README is missing", async (missing) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await assessFit(missing)).verdict).toBe("unknown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the typed need when only the project README is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        completion(JSON.stringify({ ...reply, projectQuotes: ["a job queue for email"] })),
      ),
    );
    const result = await assessFit({ ...input, projectDocs: [], need: "a job queue for email" });
    expect(result.verdict).toBe("fits");
  });

  it("says which documents were cut", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => completion(JSON.stringify(reply))));
    const cut = [{ ...candidate[0], truncated: true }];
    expect((await assessFit({ ...input, candidateDocs: cut })).truncated).toEqual(["this README"]);
  });

  it.each([
    [401, "ai_auth"],
    [429, "ai_rate_limit"],
    [400, "ai_rejected"],
    [402, "ai_rejected"],
    [404, "ai_rejected"],
    [500, "ai_failed"],
    [200, "bad_reply"],
  ])("turns status %i into %s", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status })));
    await expect(assessFit(input)).rejects.toMatchObject({ code });
  });
});
