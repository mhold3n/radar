"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  ExternalLink,
  FolderGit2,
  GitCompareArrows,
  GitFork,
  Globe,
  Scale,
  Star,
  Tag,
  X,
} from "lucide-react";
import { FitBar, FitVerdict, useFit } from "@/components/fit-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { languageColor } from "@/lib/languages";
import { cn, formatCount, relativeTime } from "@/lib/utils";
import type { CompareRepoDetails, Repo } from "@/lib/types";

type CompareMode = "split" | "readme" | "specs";

interface CompareViewProps {
  selectedRepos: Repo[];
  onSwap: () => void;
  onRemove: (repo: Repo) => void;
  onGoToLists: () => void;
}

export function CompareView({
  selectedRepos,
  onSwap,
  onRemove,
  onGoToLists,
}: CompareViewProps) {
  const [details, setDetails] = useState<[CompareRepoDetails, CompareRepoDetails] | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<CompareMode>("split");

  const pairKey =
    selectedRepos.length === 2
      ? `${selectedRepos[0].fullName},${selectedRepos[1].fullName}`
      : "";

  const loadComparison = useCallback(async (key: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/compare?repos=${encodeURIComponent(key)}`);
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      if (!res.ok) {
        setError("Couldn't load comparison details from GitHub.");
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        repos: [CompareRepoDetails, CompareRepoDetails];
      };
      setDetails(data.repos);
    } catch {
      setError("Couldn't load comparison details from GitHub.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fit = useFit(selectedRepos.length === 2 ? selectedRepos.map((r) => r.fullName) : []);

  useEffect(() => {
    if (!pairKey) {
      setDetails(null);
      return;
    }
    void loadComparison(pairKey);
  }, [pairKey, loadComparison]);

  const sharedTopics = useMemo(() => {
    if (!details) return new Set<string>();
    const left = new Set(details[0].repo.topics);
    return new Set(details[1].repo.topics.filter((t) => left.has(t)));
  }, [details]);

  if (selectedRepos.length < 2) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <Card className="relative overflow-hidden p-7">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
          <div className="flex flex-col items-center text-center">
            <div className="flex size-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
              <GitCompareArrows className="size-5" />
            </div>
            <h1 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
              Side-by-Side Repository Comparison
            </h1>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
              Check any two starred repositories inside <strong className="font-medium text-foreground">My Lists</strong> to compare their specs, stack, and READMEs side-by-side without flipping tabs.
            </p>

            <div className="mt-6 grid w-full max-w-lg gap-3 sm:grid-cols-2">
              {[0, 1].map((slot) => {
                const picked = selectedRepos[slot];
                return picked ? (
                  <div
                    key={picked.fullName}
                    className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/8 px-3.5 py-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-primary uppercase">
                        Slot {slot + 1}
                      </p>
                      <p className="truncate font-mono text-xs font-medium text-foreground">
                        {picked.fullName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(picked)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label={`Remove ${picked.name}`}
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <div
                    key={slot}
                    className="flex flex-col justify-center rounded-xl border border-dashed border-border bg-background/40 px-3.5 py-3 text-left"
                  >
                    <p className="text-[11px] font-medium text-muted-foreground uppercase">
                      Slot {slot + 1}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground/75">
                      Waiting for selection…
                    </p>
                  </div>
                );
              })}
            </div>

            <Button className="mt-6" size="sm" onClick={onGoToLists}>
              <FolderGit2 />
              Open My Lists
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-4 pb-12">
      {/* Workbench toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/80 px-4 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <GitCompareArrows className="size-4 shrink-0 text-primary" />
          <span className="truncate font-mono font-medium text-foreground">
            {selectedRepos[0].name}
          </span>
          <span className="text-muted-foreground">vs</span>
          <span className="truncate font-mono font-medium text-foreground">
            {selectedRepos[1].name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-background/70 p-0.5 text-xs">
            {(
              [
                { id: "split", label: "Specs + README" },
                { id: "readme", label: "README Focus" },
                { id: "specs", label: "Specs Only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  mode === opt.id
                    ? "bg-secondary text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button variant="outline" size="sm" onClick={onSwap} title="Swap left and right">
            <ArrowLeftRight />
            Swap
          </Button>
          <Button variant="ghost" size="sm" onClick={onGoToLists}>
            Change
          </Button>
        </div>
      </div>

      {loading && !details ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <Card key={i} className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="size-9 rounded-full" />
                <Skeleton className="h-5 w-44" />
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-96 w-full" />
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card className="flex flex-col items-center gap-3 px-5 py-10 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadComparison(pairKey)}
          >
            Try again
          </Button>
        </Card>
      ) : details ? (
        <>
          {mode !== "readme" && <FitBar fit={fit} />}

          {mode !== "readme" && (
            <div className="grid gap-4 lg:grid-cols-2">
              {details.map((item, idx) => {
                const other = details[idx === 0 ? 1 : 0];
                const moreStars = item.repo.stars > other.repo.stars;
                const moreForks = item.forks > other.forks;
                const newerPush =
                  new Date(item.repo.pushedAt).getTime() >
                  new Date(other.repo.pushedAt).getTime();

                return (
                  <Card
                    key={item.repo.fullName}
                    className="relative flex flex-col justify-between overflow-hidden p-5"
                  >
                    <div
                      className={cn(
                        "pointer-events-none absolute inset-x-0 top-0 h-0.5",
                        idx === 0 ? "bg-primary/70" : "bg-star/70",
                      )}
                    />
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={item.repo.ownerAvatar}
                            alt={item.repo.owner}
                            width={36}
                            height={36}
                            className="size-9 shrink-0 rounded-full border border-border"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs text-muted-foreground">
                              {item.repo.owner}
                            </p>
                            <a
                              href={item.repo.url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 font-mono text-base font-semibold tracking-tight text-foreground transition-colors hover:text-primary"
                            >
                              <span className="truncate">{item.repo.name}</span>
                              <ArrowUpRight className="size-3.5 shrink-0 opacity-70" />
                            </a>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.isArchived && (
                            <Badge className="border-destructive/40 bg-destructive/10 text-destructive">
                              Archived
                            </Badge>
                          )}
                          {item.homepageUrl && (
                            <a
                              href={item.homepageUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                            >
                              <Globe className="size-3" />
                              Site
                            </a>
                          )}
                        </div>
                      </div>

                      <p className="mt-3 min-h-[2.5rem] text-sm leading-relaxed text-muted-foreground">
                        {item.repo.description || "No description provided."}
                      </p>

                      {/* Key metrics grid */}
                      <div className="mt-4 grid grid-cols-3 gap-2">
                        <MetricTile
                          icon={<Star className="size-3.5 text-star" />}
                          label="Stars"
                          value={formatCount(item.repo.stars)}
                          highlight={moreStars}
                        />
                        <MetricTile
                          icon={<GitFork className="size-3.5 text-muted-foreground" />}
                          label="Forks"
                          value={formatCount(item.forks)}
                          highlight={moreForks}
                        />
                        <MetricTile
                          icon={
                            <AlertTriangle className="size-3.5 text-muted-foreground" />
                          }
                          label="Open Issues"
                          value={formatCount(item.openIssues)}
                        />
                      </div>

                      {/* Metadata rows */}
                      <dl className="mt-4 divide-y divide-border/60 rounded-xl border border-border/70 bg-background/40 text-xs">
                        <MetaRow
                          icon={<Calendar className="size-3.5" />}
                          label="Last push"
                          value={relativeTime(item.repo.pushedAt)}
                          accent={newerPush}
                        />
                        <MetaRow
                          icon={<Tag className="size-3.5" />}
                          label="Latest release"
                          value={
                            item.latestRelease
                              ? `${item.latestRelease.tagName}${
                                  item.latestRelease.publishedAt
                                    ? ` (${relativeTime(item.latestRelease.publishedAt)})`
                                    : ""
                                }`
                              : "No releases"
                          }
                        />
                        <MetaRow
                          icon={<Scale className="size-3.5" />}
                          label="License"
                          value={item.license ?? "Unspecified"}
                        />
                      </dl>

                      {/* Language breakdown bar */}
                      {item.languages.length > 0 && (
                        <div className="mt-4">
                          <div className="flex h-2 overflow-hidden rounded-full bg-secondary">
                            {item.languages.map((lang) => (
                              <div
                                key={lang.name}
                                style={{
                                  width: `${lang.percentage}%`,
                                  backgroundColor: languageColor(lang.name),
                                }}
                                title={`${lang.name} ${lang.percentage}%`}
                              />
                            ))}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            {item.languages.map((lang) => (
                              <span
                                key={lang.name}
                                className="inline-flex items-center gap-1.5"
                              >
                                <span
                                  className="size-2 rounded-full"
                                  style={{
                                    backgroundColor: languageColor(lang.name),
                                  }}
                                />
                                <span className="text-foreground/90">{lang.name}</span>
                                <span className="font-mono tabular-nums">
                                  {lang.percentage}%
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Topics with shared vs unique highlighting */}
                      {item.repo.topics.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {item.repo.topics.map((topic) => {
                            const isShared = sharedTopics.has(topic);
                            return (
                              <Badge
                                key={topic}
                                className={cn(
                                  isShared &&
                                    "border-primary/40 bg-primary/15 text-primary",
                                )}
                                title={
                                  isShared
                                    ? "Shared topic between both repos"
                                    : undefined
                                }
                              >
                                {topic}
                              </Badge>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <FitVerdict fit={fit} candidate={item.repo.fullName} />
                  </Card>
                );
              })}
            </div>
          )}

          {mode !== "specs" && (
            <div className="grid gap-4 lg:grid-cols-2">
              {details.map((item, idx) => (
                <Card
                  key={`${item.repo.fullName}-readme`}
                  className="flex flex-col overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border bg-background/50 px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          idx === 0 ? "bg-primary" : "bg-star",
                        )}
                      />
                      <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate font-mono text-xs font-medium text-foreground">
                        {item.repo.fullName}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        README
                      </span>
                    </div>
                    <a
                      href={item.repo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
                    >
                      GitHub
                      <ExternalLink className="size-3" />
                    </a>
                  </div>

                  <div className="relative h-[74dvh] bg-card">
                    {item.readmeHtml ? (
                      <iframe
                        title={`${item.repo.name} README comparison`}
                        srcDoc={compareReadmeDocument(
                          item.readmeHtml,
                          item.repo.fullName,
                        )}
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                        className="h-full w-full border-0"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                        No README found for {item.repo.fullName}.
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

function MetricTile({
  icon,
  label,
  value,
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5",
        highlight
          ? "border-primary/35 bg-primary/8"
          : "border-border/70 bg-background/40",
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1 font-mono text-base font-semibold tracking-tight text-foreground tabular-nums">
        {value}
      </p>
    </div>
  );
}

function MetaRow({
  icon,
  label,
  value,
  accent = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <dt className="flex items-center gap-2 text-muted-foreground">
        {icon}
        <span>{label}</span>
      </dt>
      <dd
        className={cn(
          "truncate font-mono text-xs",
          accent ? "font-medium text-primary" : "text-foreground",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

const COMPARE_README_STYLE = `
  :root { color-scheme: dark; }
  body {
    margin: 0;
    padding: 20px 22px 40px;
    background: #1b1d25;
    color: #e6e7ec;
    font: 14px/1.65 ui-sans-serif, system-ui, -apple-system, sans-serif;
    overflow-x: hidden;
  }
  a { color: #a4adff; text-decoration: none; }
  a:hover { text-decoration: underline; }
  img { max-width: 100%; height: auto; border-radius: 8px; }
  h1, h2, h3, h4 { line-height: 1.25; margin: 1.3em 0 .5em; font-weight: 600; }
  h1 { font-size: 1.45em; }
  h2 { font-size: 1.2em; border-bottom: 1px solid #2b2d38; padding-bottom: .3em; }
  h3 { font-size: 1.05em; }
  p { margin: 0 0 .9em; }
  ul, ol { padding-left: 1.35em; }
  code { font-family: ui-monospace, "SF Mono", monospace; font-size: .85em; background: #11131a; padding: .15em .4em; border-radius: 5px; }
  pre { background: #11131a; padding: 12px 14px; border-radius: 10px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 0 0 1em; padding-left: 14px; border-left: 3px solid #2b2d38; color: #a9acb8; }
  table { border-collapse: collapse; display: block; overflow-x: auto; }
  th, td { border: 1px solid #2b2d38; padding: 6px 10px; font-size: 13px; }
  hr { border: 0; border-top: 1px solid #2b2d38; margin: 1.5em 0; }
`;

function compareReadmeDocument(body: string, fullName: string) {
  const base = `https://github.com/${fullName}/`;
  return `<!doctype html><html><head><meta charset="utf-8"><base href="${base}" target="_blank"><style>${COMPARE_README_STYLE}</style></head><body>${body}</body></html>`;
}
