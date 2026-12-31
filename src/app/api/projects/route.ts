import { NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { getOwnRepos, GithubError } from "@/lib/github";

export async function GET() {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  try {
    return NextResponse.json(await getOwnRepos(token));
  } catch (error) {
    if (error instanceof GithubError && error.status === 401) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    return NextResponse.json({ error: "github_failed" }, { status: 502 });
  }
}
