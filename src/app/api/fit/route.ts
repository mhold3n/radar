import { NextRequest, NextResponse } from "next/server";
import { getAiSettings, getToken } from "@/lib/session";
import { getCandidateDocs, getProjectDocs, getViewer, GithubError } from "@/lib/github";
import { assessFit, FitError, isRepoName, ownsRepo } from "@/lib/fit";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const token = await getToken();
  if (!token) return fail("unauthenticated", 401);

  const body = (await req.json().catch(() => null)) as {
    project?: unknown;
    candidate?: unknown;
    need?: unknown;
  } | null;
  const { project, candidate, need = "" } = body ?? {};
  if (
    !isRepoName(project) ||
    !isRepoName(candidate) ||
    typeof need !== "string" ||
    need.length > 500
  ) {
    return fail("invalid_request", 400);
  }

  const baseUrl = process.env.AI_BASE_URL;
  if (!baseUrl) return fail("ai_not_configured", 409);

  try {
    const viewer = await getViewer(token);
    const settings = await getAiSettings(viewer.login);
    if (!settings) return fail("ai_not_configured", 409);
    if (!ownsRepo(viewer.login, project)) return fail("not_your_project", 403);
    const [projectDocs, candidateDocs] = await Promise.all([
      getProjectDocs(token, project),
      getCandidateDocs(token, candidate),
    ]);
    return NextResponse.json(
      await assessFit({ projectDocs, candidateDocs, need, ai: { baseUrl, ...settings } }),
    );
  } catch (error) {
    // An endpoint rejecting the key must never read as a GitHub sign-out (401).
    if (error instanceof FitError) {
      return fail(error.code, error.code === "ai_rate_limit" ? 429 : 502);
    }
    if (error instanceof GithubError) {
      return fail(error.status === 401 ? "unauthenticated" : "github_failed", error.status);
    }
    return fail("github_failed", 502);
  }
}
