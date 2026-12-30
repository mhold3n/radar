"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Flame,
  FolderGit2,
  GitCompareArrows,
  Loader2,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { CompareView } from "@/components/compare-view";
import { ListPickerModal } from "@/components/list-picker-modal";
import { ListsView } from "@/components/lists-view";
import { RepoCard } from "@/components/repo-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSeen } from "@/lib/seen";
import { cn } from "@/lib/utils";
import type {
  FeedResponse,
  FeedTab,
  ListsResponse,
  Repo,
  UserListSummary,
} from "@/lib/types";

const TABS: { id: FeedTab; label: string; icon: typeof Flame }[] = [
  { id: "foryou", label: "For You", icon: Sparkles },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "following", label: "Following", icon: Users },
  { id: "stars", label: "My Stars", icon: Star },
  { id: "lists", label: "My Lists", icon: FolderGit2 },
  { id: "compare", label: "Comparisons", icon: GitCompareArrows },
];

// Stable identity: the list dialog resets its checkboxes when this changes.
const NO_LISTS: string[] = [];

type Status = "idle" | "loading" | "error" | "rate";

export function Feed() {
  const [tab, setTab] = useState<FeedTab>("foryou");
  const [items, setItems] = useState<Repo[]>([]);
  const [page, setPage] = useState<number | null>(1);
  const [status, setStatus] = useState<Status>("loading");
  const [followed, setFollowed] = useState<Set<string>>(new Set());
  const [starred, setStarred] = useState<Set<string>>(new Set());

  // GitHub Star Lists state
  const [lists, setLists] = useState<UserListSummary[]>([]);
  const [membershipByRepo, setMembershipByRepo] = useState<Record<string, string[]>>({});
  const [loadingLists, setLoadingLists] = useState(true);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [listsRefreshTick, setListsRefreshTick] = useState(0);

  // "Would you like to add to a list?" / manage lists modal
  const [pickerState, setPickerState] = useState<{
    repo: Repo;
    mode: "prompt" | "manage";
  } | null>(null);

  // Side-by-side comparison selection (up to 2 starred repos from My Lists)
  const [selectedCompare, setSelectedCompare] = useState<Repo[]>([]);

  const seen = useRef<Set<number>>(new Set());
  const tabRef = useRef(tab);
  const sentinel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const isFeedStream =
    tab === "foryou" || tab === "trending" || tab === "following" || tab === "stars";

  const refreshLists = useCallback(async () => {
    setLoadingLists(true);
    setListError(null);
    try {
      const res = await fetch("/api/lists");
      if (res.status === 401) {
        window.location.reload();
        return;
      }
      if (res.status === 403) {
        setNeedsReauth(true);
        setLoadingLists(false);
        return;
      }
      if (!res.ok) {
        setListError("Couldn't load your GitHub Star Lists.");
        setLoadingLists(false);
        return;
      }
      const data = (await res.json()) as ListsResponse;
      setLists(data.lists);
      setMembershipByRepo(data.membershipByRepo);
      setNeedsReauth(false);
    } catch {
      setListError("Couldn't load your GitHub Star Lists.");
    } finally {
      setLoadingLists(false);
    }
  }, []);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const fetchPage = useCallback(
    async (currentTab: FeedTab, pageToLoad: number, replace: boolean) => {
      if (
        currentTab !== "foryou" &&
        currentTab !== "trending" &&
        currentTab !== "following" &&
        currentTab !== "stars"
      ) {
        return;
      }
      setStatus("loading");
      try {
        const res = await fetch(`/api/feed?tab=${currentTab}&page=${pageToLoad}`);
        if (tabRef.current !== currentTab) return;
        if (res.status === 401) {
          window.location.reload();
          return;
        }
        if (res.status === 429) {
          setStatus("rate");
          return;
        }
        if (!res.ok) {
          setStatus("error");
          return;
        }
        const data = (await res.json()) as FeedResponse;
        if (tabRef.current !== currentTab) return;
        const viewed = currentTab === "stars" ? new Set<number>() : getSeen();
        const fresh = data.items.filter(
          (repo) => !seen.current.has(repo.id) && !viewed.has(repo.id),
        );
        fresh.forEach((repo) => seen.current.add(repo.id));
        setItems((prev) => (replace ? fresh : [...prev, ...fresh]));
        setFollowed((prev) => {
          const next = replace ? new Set<string>() : new Set(prev);
          data.followedOwners.forEach((owner) => next.add(owner));
          return next;
        });
        setStarred((prev) => {
          const next = replace ? new Set<string>() : new Set(prev);
          data.starredRepos.forEach((name) => next.add(name));
          return next;
        });
        setPage(data.nextPage);
        setStatus("idle");
        if (fresh.length === 0 && data.nextPage) {
          void fetchPage(currentTab, data.nextPage, replace);
        }
      } catch {
        setStatus("error");
      }
    },
    [],
  );

  useEffect(() => {
    tabRef.current = tab;
    scroller.current?.scrollTo({ top: 0 });
    if (
      tab === "foryou" ||
      tab === "trending" ||
      tab === "following" ||
      tab === "stars"
    ) {
      seen.current = new Set();
      setItems([]);
      setPage(1);
      void fetchPage(tab, 1, true);
    } else if (tab === "lists") {
      void refreshLists();
    }
  }, [tab, fetchPage, refreshLists]);

  const stateRef = useRef({ page, status, tab });
  stateRef.current = { page, status, tab };

  useEffect(() => {
    if (!isFeedStream) return;
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        const { page: nextToLoad, status: current, tab: activeTab } = stateRef.current;
        if (nextToLoad && current === "idle") {
          void fetchPage(activeTab, nextToLoad, false);
        }
      },
      { rootMargin: "900px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [fetchPage, isFeedStream]);

  const handleStarChange = useCallback(
    (repo: Repo, isStarred: boolean) => {
      setStarred((prev) => {
        const next = new Set(prev);
        if (isStarred) next.add(repo.fullName);
        else next.delete(repo.fullName);
        return next;
      });

      if (isStarred) {
        const alreadyInList = (membershipByRepo[repo.fullName]?.length ?? 0) > 0;
        if (!alreadyInList) {
          setPickerState({ repo, mode: "prompt" });
        }
      } else {
        setMembershipByRepo((prev) => {
          if (!prev[repo.fullName]) return prev;
          const copy = { ...prev };
          delete copy[repo.fullName];
          return copy;
        });
        setListsRefreshTick((t) => t + 1);
        void refreshLists();
      }
    },
    [membershipByRepo, refreshLists],
  );

  const handleSaveMembership = useCallback(
    async (repo: Repo, listIds: string[]) => {
      // Send changes, not the whole set, so a stale page cannot drop memberships.
      const before = membershipByRepo[repo.fullName] ?? [];
      try {
        const res = await fetch("/api/lists/membership", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: repo.fullName,
            nodeId: repo.nodeId,
            add: listIds.filter((id) => !before.includes(id)),
            remove: before.filter((id) => !listIds.includes(id)),
          }),
        });
        if (res.status === 403) {
          setNeedsReauth(true);
          return { ok: false, needsReauth: true };
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { message?: string };
          return { ok: false, error: data.message ?? "Failed to update GitHub lists." };
        }
        const saved = (await res.json()) as { listIds: string[] };
        setMembershipByRepo((prev) => ({
          ...prev,
          [repo.fullName]: saved.listIds,
        }));
        setListsRefreshTick((t) => t + 1);
        void refreshLists();
        return { ok: true };
      } catch {
        return { ok: false, error: "Network error updating GitHub lists." };
      }
    },
    [membershipByRepo, refreshLists],
  );

  const handleCreateList = useCallback(
    async (input: { name: string; description?: string; isPrivate?: boolean }) => {
      try {
        const res = await fetch("/api/lists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (res.status === 403) {
          setNeedsReauth(true);
          return { needsReauth: true };
        }
        const data = (await res.json().catch(() => ({}))) as {
          list?: UserListSummary;
          message?: string;
        };
        if (!res.ok || !data.list) {
          return { error: data.message ?? "Could not create GitHub list." };
        }
        setLists((prev) => [data.list!, ...prev]);
        return { list: data.list };
      } catch {
        return { error: "Network error creating GitHub list." };
      }
    },
    [],
  );

  const handleToggleCompare = useCallback((repo: Repo) => {
    setSelectedCompare((prev) => {
      const exists = prev.some((r) => r.fullName === repo.fullName);
      if (exists) {
        return prev.filter((r) => r.fullName !== repo.fullName);
      }
      if (prev.length >= 2) return prev;
      return [...prev, repo];
    });
  }, []);

  const handleSwapCompare = useCallback(() => {
    setSelectedCompare((prev) => (prev.length === 2 ? [prev[1], prev[0]] : prev));
  }, []);

  const initialLoading = isFeedStream && status === "loading" && items.length === 0;
  const empty = isFeedStream && status === "idle" && items.length === 0;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <nav className="flex shrink-0 justify-start gap-1 overflow-x-auto border-b border-border px-4 py-2.5 sm:justify-center [&::-webkit-scrollbar]:hidden">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              tab === id
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
            {id === "compare" && selectedCompare.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.25 font-mono text-[11px] tabular-nums",
                  selectedCompare.length === 2
                    ? "bg-primary/20 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {selectedCompare.length}/2
              </span>
            )}
          </button>
        ))}
      </nav>

      <div ref={scroller} className="flex-1 overflow-y-auto scroll-smooth">
        {isFeedStream && (
          <div className="mx-auto max-w-2xl space-y-4 px-4 py-4">
            {items.map((repo) => (
              <RepoCard
                key={repo.id}
                repo={repo}
                initialStarred={starred.has(repo.fullName)}
                initialFollowing={followed.has(repo.owner)}
                listCount={membershipByRepo[repo.fullName]?.length ?? 0}
                onStarChange={handleStarChange}
                onManageLists={(target) =>
                  setPickerState({ repo: target, mode: "manage" })
                }
              />
            ))}

            {initialLoading && <FeedSkeletons />}

            {empty && (
              <Card className="px-5 py-12 text-center">
                <p className="text-sm text-muted-foreground">
                  {tab === "following"
                    ? "Follow a few developers and their new work shows up here."
                    : tab === "stars"
                      ? "Repositories you star land here. Go star something."
                      : "Nothing to show yet. Try another tab."}
                </p>
              </Card>
            )}

            {status === "rate" && (
              <Message text="GitHub's rate limit is catching its breath. Give it a minute, then load more." />
            )}

            {status === "error" && (
              <Retry onRetry={() => page && fetchPage(tab, page, false)} />
            )}

            <div ref={sentinel} className="h-px" />

            {status === "loading" && items.length > 0 && (
              <div className="flex justify-center py-8 text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
              </div>
            )}
          </div>
        )}

        {tab === "lists" && (
          <ListsView
            lists={lists}
            membershipByRepo={membershipByRepo}
            loadingLists={loadingLists}
            needsReauth={needsReauth}
            listError={listError}
            activeListId={activeListId}
            refreshTick={listsRefreshTick}
            selectedCompare={selectedCompare}
            onSelectList={setActiveListId}
            onRefreshLists={refreshLists}
            onCreateList={handleCreateList}
            onManageLists={(target) =>
              setPickerState({ repo: target, mode: "manage" })
            }
            onStarChange={handleStarChange}
            onToggleCompare={handleToggleCompare}
            onClearCompare={() => setSelectedCompare([])}
            onOpenCompare={() => setTab("compare")}
            onFiled={() => {
              setListsRefreshTick((t) => t + 1);
              void refreshLists();
            }}
          />
        )}

        {tab === "compare" && (
          <CompareView
            selectedRepos={selectedCompare}
            onSwap={handleSwapCompare}
            onRemove={handleToggleCompare}
            onGoToLists={() => setTab("lists")}
          />
        )}
      </div>

      <ListPickerModal
        repo={pickerState?.repo ?? null}
        mode={pickerState?.mode ?? "prompt"}
        lists={lists}
        initialSelectedIds={
          (pickerState && membershipByRepo[pickerState.repo.fullName]) || NO_LISTS
        }
        loadingLists={loadingLists}
        needsReauth={needsReauth}
        onClose={() => setPickerState(null)}
        onSave={handleSaveMembership}
        onCreateList={handleCreateList}
      />
    </div>
  );
}

function FeedSkeletons() {
  return (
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
  );
}

function Message({ text }: { text: string }) {
  return (
    <Card className="px-5 py-8 text-center">
      <p className="text-sm text-muted-foreground">{text}</p>
    </Card>
  );
}

function Retry({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-5 py-8 text-center">
      <p className="text-sm text-muted-foreground">That request didn&apos;t go through.</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </Card>
  );
}
