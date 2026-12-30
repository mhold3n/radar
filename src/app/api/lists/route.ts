import { NextRequest, NextResponse } from "next/server";
import { getToken } from "@/lib/session";
import { createUserList, getUserLists, GithubError } from "@/lib/github";

export async function GET() {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  try {
    const data = await getUserLists(token);
    return NextResponse.json(data);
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
    return NextResponse.json({ error: "lists_failed" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const token = await getToken();
  if (!token) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = (await req.json()) as {
    name?: string;
    description?: string;
    isPrivate?: boolean;
  };
  const name = body.name?.trim();
  if (!name || name.length > 32) {
    return NextResponse.json(
      { error: "invalid_name", message: "List name must be 1–32 characters." },
      { status: 400 },
    );
  }

  try {
    const list = await createUserList(token, {
      name,
      description: body.description?.trim(),
      isPrivate: Boolean(body.isPrivate),
    });
    return NextResponse.json({ list }, { status: 201 });
  } catch (error) {
    if (error instanceof GithubError) {
      if (error.code === "insufficient_scopes" || error.status === 403) {
        return NextResponse.json(
          { error: "insufficient_scopes", message: error.message },
          { status: 403 },
        );
      }
      return NextResponse.json(
        { error: "create_failed", message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "create_failed" }, { status: 502 });
  }
}
