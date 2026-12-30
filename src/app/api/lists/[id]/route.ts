import { NextRequest, NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { getUserListDetail, GithubError } from "@/lib/github";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    return NextResponse.json(await getUserListDetail(token, decodeURIComponent(id)));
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
      return NextResponse.json(
        { error: "list_detail_failed", message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "list_detail_failed" }, { status: 502 });
  }
}
