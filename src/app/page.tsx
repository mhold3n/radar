import { getToken } from "@/lib/session";
import { getViewer } from "@/lib/github";
import { Landing } from "@/components/landing";
import { TopBar } from "@/components/top-bar";
import { Feed } from "@/components/feed";
import type { Viewer } from "@/lib/types";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; error_description?: string }>;
}) {
  const params = await searchParams;
  const token = await getToken();
  let viewer: Viewer | null = null;
  let authError: string | null = params.error
    ? params.error_description
      ? `${params.error}: ${params.error_description}`
      : params.error
    : null;

  if (token) {
    try {
      viewer = await getViewer(token);
    } catch (err) {
      console.error("[radar auth] getViewer failed:", err);
      authError = err instanceof Error ? err.message : "Failed to load GitHub profile";
      viewer = null;
    }
  }

  if (!viewer) {
    return <Landing error={authError} />;
  }

  return (
    <>
      <TopBar viewer={viewer} />
      <Feed />
    </>
  );
}
