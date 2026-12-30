"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  FolderGit2,
  FolderPlus,
  GitCompareArrows,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { RepoCard } from "@/components/repo-card";
import { UncategorizedView } from "@/components/uncategorized-view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Repo, UserListDetailResponse, UserListSummary } from "@/lib/types";

const UNCATEGORIZED = "uncategorized";

interface ListsViewProps {
  lists: UserListSummary[];
  membershipByRepo: Record<string, string[]>;
  loadingLists: boolean;
  needsReauth: boolean;
  listError: string | null;
  activeListId: string | null;
  refreshTick: number;
  selectedCompare: Repo[];
  onSelectList: (listId: string | null) => void;
  onRefreshLists: () => Promise<void>;
  onCreateList: (input: {
    name: string;
    description?: string;
    isPrivate?: boolean;
  }) => Promise<{ list?: UserListSummary; needsReauth?: boolean; error?: string }>;
  onManageLists: (repo: Repo) => void;
  onStarChange: (repo: Repo, starred: boolean) => void;
  onToggleCompare: (repo: Repo) => void;
  onClearCompare: () => void;
  onOpenCompare: () => void;
  onFiled: () => void;
}

export function ListsView({
  lists,
  membershipByRepo,
  loadingLists,
  needsReauth,
  listError,
  activeListId,
  refreshTick,
  selectedCompare,
  onSelectList,
  onRefreshLists,
  onCreateList,
  onManageLists,
  onStarChange,
  onToggleCompare,
  onClearCompare,
  onOpenCompare,
  onFiled,
}: ListsViewProps) {
  const [uncategorized, setUncategorized] = useState<Repo[] | null>(null);
  const [uncategorizedError, setUncategorizedError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [detail, setDetail] = useState<UserListDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPrivate, setNewPrivate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadDetail = useCallback(async (listId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/lists/${encodeURIComponent(listId)}`);
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      if (!res.ok) {
        setDetailError("Couldn't load the repositories in this list.");
        setLoadingDetail(false);
        return;
      }
      const data = (await res.json()) as UserListDetailResponse;
      setDetail(data);
    } catch {
      setDetailError("Couldn't load the repositories in this list.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let stale = false;
    setUncategorizedError(false);
    fetch("/api/lists/uncategorized")
      .then(async (res) => {
        if (res.status === 401) return window.location.reload();
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { items: Repo[] };
        if (!stale) setUncategorized(data.items);
      })
      .catch(() => {
        if (!stale) setUncategorizedError(true);
      });
    return () => {
      stale = true;
    };
  }, [refreshTick, retry]);

  useEffect(() => {
    if (!activeListId || activeListId === UNCATEGORIZED) {
      setDetail(null);
      return;
    }
    void loadDetail(activeListId);
  }, [activeListId, refreshTick, loadDetail]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setCreating(true);
    setCreateError(null);
    const result = await onCreateList({
      name: trimmed,
      description: newDesc.trim() || undefined,
      isPrivate: newPrivate,
    });
    setCreating(false);
    if (result.error) {
      setCreateError(result.error);
      return;
    }
    setNewName("");
    setNewDesc("");
    setNewPrivate(false);
    setShowCreate(false);
    if (result.list) {
      onSelectList(result.list.id);
    }
  }

  const compareIds = new Set(selectedCompare.map((r) => r.fullName));
  const followedSet = new Set(detail?.followedOwners ?? []);
  const starredSet = new Set(detail?.starredRepos ?? []);

  if (needsReauth) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        <Card className="relative overflow-hidden p-6">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
          <div className="flex items-start gap-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <FolderGit2 className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Reconnect GitHub to use Star Lists
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Radar syncs directly with your native GitHub Star Lists (no separate database). Re-authorize once to grant the <code className="font-mono text-foreground">user</code> scope so Radar can read and update your lists.
              </p>
              <a
                href="/api/auth/login"
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RefreshCw className="size-4" />
                Reconnect with GitHub
              </a>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-4 pb-28">
      {activeListId === UNCATEGORIZED ? (
        <>
          {uncategorizedError && (
            <Card className="flex flex-col items-center gap-3 px-5 py-6 text-center">
              <p className="text-sm text-muted-foreground">
                Couldn&apos;t load your uncategorized stars.
              </p>
              <Button variant="secondary" size="sm" onClick={() => setRetry((n) => n + 1)}>
                Try again
              </Button>
            </Card>
          )}
          {uncategorized ? (
            <UncategorizedView
              items={uncategorized}
              lists={lists}
              onBack={() => onSelectList(null)}
              onFiled={(filed) => {
                setUncategorized(
                  (prev) => prev?.filter((r) => !filed.includes(r.fullName)) ?? null,
                );
                onFiled();
              }}
            />
          ) : (
            !uncategorizedError && <Skeleton className="h-64 w-full" />
          )}
        </>
      ) : !activeListId ? (
        <>
          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <h1 className="font-mono text-sm font-medium tracking-tight text-foreground">
                GitHub Star Lists
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Synced live with your GitHub account. Open a list to browse or compare repos.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setRetry((n) => n + 1);
                  void onRefreshLists();
                }}
                disabled={loadingLists}
                aria-label="Refresh lists"
              >
                <RefreshCw className={cn(loadingLists && "animate-spin")} />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowCreate((v) => !v)}
              >
                <FolderPlus />
                New list
              </Button>
            </div>
          </div>

          {showCreate && (
            <Card className="radar-pop-in p-4">
              <form onSubmit={handleCreate} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">
                    Create a GitHub Star List
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="List name (e.g. AI, Mechanical Engineering)"
                  maxLength={32}
                  autoFocus
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
                />
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Description (optional)"
                  maxLength={160}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
                />
                {createError && (
                  <p className="text-xs text-destructive">{createError}</p>
                )}
                <div className="flex items-center justify-between pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={newPrivate}
                      onChange={(e) => setNewPrivate(e.target.checked)}
                      className="accent-primary"
                    />
                    Private list
                  </label>
                  <Button type="submit" size="sm" disabled={creating || !newName.trim()}>
                    {creating ? <Loader2 className="animate-spin" /> : <Plus />}
                    Create on GitHub
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <button
            type="button"
            onClick={() => onSelectList(UNCATEGORIZED)}
            className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-primary/50"
          >
            <span className="font-mono text-sm font-medium text-foreground group-hover:text-primary">
              Uncategorized
            </span>
            <span className="flex items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
              {uncategorizedError ? "Couldn't load" : (uncategorized?.length ?? "…")}
              <ArrowRight className="size-4" />
            </span>
          </button>

          {loadingLists && lists.length === 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} className="space-y-3 p-4">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-3 w-20" />
                </Card>
              ))}
            </div>
          ) : listError ? (
            <Card className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <p className="text-sm text-muted-foreground">{listError}</p>
              <Button variant="secondary" size="sm" onClick={() => void onRefreshLists()}>
                Try again
              </Button>
            </Card>
          ) : lists.length === 0 ? (
            <Card className="px-6 py-12 text-center">
              <FolderGit2 className="mx-auto size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium text-foreground">
                No GitHub Star Lists yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Create lists like <span className="font-mono text-foreground">AI</span> or{" "}
                <span className="font-mono text-foreground">Mechanical Engineering</span> to group starred repositories and compare them side-by-side.
              </p>
              <Button
                size="sm"
                className="mt-5"
                onClick={() => setShowCreate(true)}
              >
                <FolderPlus />
                Create your first list
              </Button>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => onSelectList(list.id)}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-primary/50 hover:bg-card/90"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <h2 className="truncate font-mono text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                          {list.name}
                        </h2>
                        {list.isPrivate && (
                          <Lock className="size-3 shrink-0 text-muted-foreground" />
                        )}
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </div>
                    <p className="mt-1.5 line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-muted-foreground">
                      {list.description || "No description"}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      {list.itemCount} {list.itemCount === 1 ? "repo" : "repos"}
                    </span>
                    <span className="text-[11px] text-muted-foreground/75 group-hover:text-foreground">
                      Open list
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="sticky top-0 z-10 -mx-4 border-b border-border/80 bg-background/90 px-4 py-3 backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onSelectList(null)}
                  className="-ml-2 shrink-0 px-2"
                >
                  <ArrowLeft />
                  All Lists
                </Button>
                <span className="text-border">/</span>
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate font-mono text-sm font-medium text-foreground">
                    {detail?.list.name ??
                      lists.find((l) => l.id === activeListId)?.name ??
                      "List"}
                  </h2>
                  {(detail?.list.isPrivate ??
                    lists.find((l) => l.id === activeListId)?.isPrivate) && (
                    <Lock className="size-3 shrink-0 text-muted-foreground" />
                  )}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                {selectedCompare.length}/2 selected
              </span>
            </div>

            {lists.length > 1 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden">
                {lists.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onSelectList(l.id)}
                    className={cn(
                      "shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors",
                      l.id === activeListId
                        ? "border-primary/50 bg-primary/15 text-primary"
                        : "border-border bg-card/60 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {l.name}
                    <span className="ml-1 opacity-70">{l.itemCount}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {loadingDetail ? (
            <>
              {Array.from({ length: 2 }).map((_, index) => (
                <Card key={index} className="min-h-[82dvh] space-y-4 p-5">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="size-8 rounded-full" />
                    <Skeleton className="h-4 w-28" />
                  </div>
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-64 w-full" />
                </Card>
              ))}
            </>
          ) : detailError ? (
            <Card className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <p className="text-sm text-muted-foreground">{detailError}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadDetail(activeListId)}
              >
                Try again
              </Button>
            </Card>
          ) : !detail || detail.items.length === 0 ? (
            <Card className="px-5 py-12 text-center">
              <p className="text-sm text-muted-foreground">
                No starred repositories in this list yet. Star something from the feeds and add it here.
              </p>
            </Card>
          ) : (
            detail.items.map((repo) => (
              <RepoCard
                key={repo.id}
                repo={repo}
                initialStarred={starredSet.has(repo.fullName)}
                initialFollowing={followedSet.has(repo.owner)}
                listCount={membershipByRepo[repo.fullName]?.length ?? 1}
                onStarChange={onStarChange}
                onManageLists={onManageLists}
                compareSelectable
                compareSelected={compareIds.has(repo.fullName)}
                compareDisabled={selectedCompare.length >= 2}
                onToggleCompare={onToggleCompare}
              />
            ))
          )}
        </>
      )}

      {selectedCompare.length > 0 && (
        <div className="radar-dock-in fixed bottom-5 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-card/95 px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-md">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <GitCompareArrows className="size-4 shrink-0 text-primary" />
            {selectedCompare.map((repo) => (
              <span
                key={repo.fullName}
                className="inline-flex max-w-[170px] items-center gap-1 rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 font-mono text-xs text-foreground"
              >
                <span className="truncate">{repo.name}</span>
                <button
                  type="button"
                  onClick={() => onToggleCompare(repo)}
                  aria-label={`Remove ${repo.name} from comparison`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
            {selectedCompare.length === 1 && (
              <span className="text-xs text-muted-foreground">
                Check 1 more repo to compare
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={onClearCompare}>
              Clear
            </Button>
            <Button
              size="sm"
              disabled={selectedCompare.length < 2}
              onClick={onOpenCompare}
            >
              Compare
              <ArrowRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
