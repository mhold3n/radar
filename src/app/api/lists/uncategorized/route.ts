import { NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { getUncategorized, GithubError } from "@/lib/github";

export async function GET() {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  try {
    return NextResponse.json({ items: await getUncategorized(token) });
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
    return NextResponse.json({ error: "uncategorized_failed" }, { status: 502 });
  }
}
