import { NextRequest, NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { GithubError, setRepoLists } from "@/lib/github";

export async function POST(req: NextRequest) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { fullName, nodeId, add, remove } = (await req.json()) as {
    fullName?: string;
    nodeId?: string;
    add?: string[];
    remove?: string[];
  };
  const isIds = (ids: unknown) => Array.isArray(ids) && ids.every((id) => typeof id === "string");

  if (
    !fullName ||
    !/^[\w.-]+\/[\w.-]+$/.test(fullName) ||
    !isIds(add) ||
    !isIds(remove)
  ) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const listIds = await setRepoLists(token, { fullName, nodeId }, add!, remove!);
    return NextResponse.json({ ok: true, fullName, listIds });
  } catch (error) {
    if (error instanceof GithubError) {
      if (error.code === "insufficient_scopes" || error.status === 403) {
        return NextResponse.json(
          { error: "insufficient_scopes", message: error.message },
          { status: 403 },
        );
      }
      return NextResponse.json(
        { error: "membership_failed", message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "membership_failed" }, { status: 502 });
  }
}
