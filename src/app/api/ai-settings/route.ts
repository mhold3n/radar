import { NextRequest, NextResponse } from "next/server";
import { cookieNames, getAiSettings, getToken, tokenCookieOptions } from "@/lib/session";
import { getViewer, GithubError } from "@/lib/github";

const unauthenticated = () => NextResponse.json({ error: "unauthenticated" }, { status: 401 });

/** The signed-in GitHub login, or the response to send instead. */
async function viewerLogin(): Promise<string | NextResponse> {
  const token = await getToken();
  if (!token) return unauthenticated();
  try {
    return (await getViewer(token)).login;
  } catch (error) {
    if (error instanceof GithubError && error.status === 401) return unauthenticated();
    return NextResponse.json({ error: "github_failed" }, { status: 502 });
  }
}

/** Reports what is set up. The key itself is never sent back. */
export async function GET() {
  const login = await viewerLogin();
  if (typeof login !== "string") return login;
  const settings = await getAiSettings(login);
  return NextResponse.json({
    hasEndpoint: Boolean(process.env.AI_BASE_URL),
    hasKey: Boolean(settings),
    model: settings?.model ?? "",
  });
}

export async function POST(req: NextRequest) {
  const login = await viewerLogin();
  if (typeof login !== "string") return login;
  const body = (await req.json().catch(() => null)) as { key?: unknown; model?: unknown } | null;
  const key = typeof body?.key === "string" ? body.key.trim() : "";
  const model = typeof body?.model === "string" ? body.model.trim() : "";
  // The key goes into a request header, so only visible ASCII can work.
  if (!/^[\x21-\x7e]{1,500}$/.test(key) || !model || model.length > 200) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookieNames.ai, JSON.stringify({ key, model, login }), tokenCookieOptions);
  return res;
}

export async function DELETE() {
  if (!(await getToken())) return unauthenticated();
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(cookieNames.ai);
  return res;
}
