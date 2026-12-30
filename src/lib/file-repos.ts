export interface FileResult {
  filed: string[];
  failed: string[];
  /** True when a request died in a way that may have written some repos anyway. */
  uncertain: boolean;
  unauthenticated: boolean;
}

// Small requests stay inside host time limits and re-read memberships often.
const CHUNK = 10;

export async function fileInChunks(
  listId: string,
  repos: { fullName: string; nodeId?: string }[],
  send: (url: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<FileResult> {
  const result: FileResult = { filed: [], failed: [], uncertain: false, unauthenticated: false };

  for (let start = 0; start < repos.length; start += CHUNK) {
    const chunk = repos.slice(start, start + CHUNK);
    let done: { filed: string[]; failed: string[] } | null = null;
    try {
      const res = await send("/api/lists/file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listId, repos: chunk }),
      });
      if (res.ok) {
        done = (await res.json()) as { filed: string[]; failed: string[] };
      } else {
        result.unauthenticated = res.status === 401;
        // Our route's JSON errors are raised before any write; anything else is unknown.
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        result.uncertain = !body?.error;
      }
    } catch {
      result.uncertain = true;
    }
    if (!done) {
      result.failed.push(...repos.slice(start).map((r) => r.fullName));
      break;
    }
    result.filed.push(...done.filed);
    result.failed.push(...done.failed);
  }
  return result;
}
