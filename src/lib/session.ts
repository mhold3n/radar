import { cookies } from "next/headers";

const TOKEN_COOKIE = "gh_token";
const STATE_COOKIE = "gh_oauth_state";
const AI_COOKIE = "radar_ai";

export async function getToken() {
  const store = await cookies();
  return store.get(TOKEN_COOKIE)?.value ?? null;
}

export const cookieNames = {
  token: TOKEN_COOKIE,
  state: STATE_COOKIE,
  ai: AI_COOKIE,
};

export const tokenCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

/**
 * The user's model key and name, as entered in AI settings. Bound to the GitHub
 * login that saved it: a session can end without sign-out, leaving the cookie behind.
 */
export async function getAiSettings(
  login: string,
): Promise<{ key: string; model: string } | null> {
  const store = await cookies();
  try {
    const saved = JSON.parse(store.get(AI_COOKIE)?.value ?? "null") ?? {};
    const { key, model } = saved;
    return saved.login === login && typeof key === "string" && key && typeof model === "string" && model
      ? { key, model }
      : null;
  } catch {
    return null;
  }
}
