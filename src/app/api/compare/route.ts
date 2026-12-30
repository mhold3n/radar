import { NextRequest, NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { getRepoComparisonDetails, GithubError } from "@/lib/github";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

export async function GET(req: NextRequest) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const raw = req.nextUrl.searchParams.get("repos") ?? "";
  const fullNames = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => REPO_RE.test(s))
    .slice(0, 2);

  if (fullNames.length !== 2) {
    return NextResponse.json(
      { error: "invalid_request", message: "Provide two valid repositories to compare." },
      { status: 400 },
    );
  }

  try {
    const repos = await Promise.all(
      fullNames.map((name) => getRepoComparisonDetails(token, name)),
    );
    return NextResponse.json({ repos });
  } catch (error) {
    if (error instanceof GithubError) {
      if (error.status === 401) {
        return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
      }
      return NextResponse.json(
        { error: "compare_failed", message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "compare_failed" }, { status: 502 });
  }
}
