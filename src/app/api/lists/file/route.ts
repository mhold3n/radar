import { NextRequest, NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { addReposToList, GithubError } from "@/lib/github";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

export async function POST(req: NextRequest) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    listId?: unknown;
    repos?: { fullName?: unknown; nodeId?: unknown }[];
  } | null;
  const listId = body?.listId;
  const repos = body?.repos;

  if (
    typeof listId !== "string" ||
    !listId ||
    !Array.isArray(repos) ||
    repos.length < 1 ||
    repos.length > 100 ||
    !repos.every(
      (repo) =>
        typeof repo?.fullName === "string" &&
        REPO_RE.test(repo.fullName) &&
        (repo.nodeId === undefined || typeof repo.nodeId === "string"),
    )
  ) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    return NextResponse.json(
      await addReposToList(token, listId, repos as { fullName: string; nodeId?: string }[]),
    );
  } catch (error) {
    if (error instanceof GithubError) {
      if (error.status === 401) {
        return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
      }
      if (error.code === "insufficient_scopes" || error.status === 403) {
        return NextResponse.json(
          { error: "insufficient_scopes", message: error.message },
          { status: 403 },
        );
      }
    }
    return NextResponse.json({ error: "file_failed" }, { status: 502 });
  }
}
