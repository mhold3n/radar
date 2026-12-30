"use client";

import { useEffect, useState } from "react";
import {
  Check,
  FolderPlus,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Repo, UserListSummary } from "@/lib/types";

interface ListPickerModalProps {
  repo: Repo | null;
  mode: "prompt" | "manage";
  lists: UserListSummary[];
  initialSelectedIds: string[];
  loadingLists: boolean;
  needsReauth: boolean;
  onClose: () => void;
  onSave: (repo: Repo, listIds: string[]) => Promise<{ ok: boolean; needsReauth?: boolean; error?: string }>;
  onCreateList: (input: {
    name: string;
    description?: string;
    isPrivate?: boolean;
  }) => Promise<{ list?: UserListSummary; needsReauth?: boolean; error?: string }>;
}

export function ListPickerModal({
  repo,
  mode,
  lists,
  initialSelectedIds,
  loadingLists,
  needsReauth,
  onClose,
  onSave,
  onCreateList,
}: ListPickerModalProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set(initialSelectedIds));
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPrivate, setNewPrivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauthNeeded, setReauthNeeded] = useState(needsReauth);

  useEffect(() => {
    setSelected(new Set(initialSelectedIds));
    setError(null);
    setShowCreate(false);
    setNewName("");
    setNewDesc("");
    setNewPrivate(false);
  }, [repo?.fullName, initialSelectedIds]);

  useEffect(() => {
    setReauthNeeded(needsReauth);
  }, [needsReauth]);

  useEffect(() => {
    if (!repo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [repo, onClose]);

  if (!repo) return null;

  function toggleList(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSave() {
    if (!repo) return;
    setSaving(true);
    setError(null);
    const result = await onSave(repo, [...selected]);
    setSaving(false);
    if (result.needsReauth) {
      setReauthNeeded(true);
      return;
    }
    if (!result.ok) {
      setError(result.error ?? "Could not update GitHub lists.");
      return;
    }
    onClose();
  }

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    const result = await onCreateList({
      name: trimmed,
      description: newDesc.trim() || undefined,
      isPrivate: newPrivate,
    });
    setCreating(false);
    if (result.needsReauth) {
      setReauthNeeded(true);
      return;
    }
    if (result.error || !result.list) {
      setError(result.error ?? "Could not create list.");
      return;
    }
    setSelected((prev) => new Set(prev).add(result.list!.id));
    setNewName("");
    setNewDesc("");
    setNewPrivate(false);
    setShowCreate(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="list-picker-title"
    >
      <div
        className="radar-pop-in relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />

        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-primary uppercase">
              <ListChecks className="size-3.5" />
              GitHub Star Lists
            </div>
            <h2
              id="list-picker-title"
              className="mt-1 text-base font-semibold tracking-tight text-foreground"
            >
              {mode === "prompt"
                ? "Would you like to add to a list?"
                : "Manage lists"}
            </h2>
            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
              {repo.fullName}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0"
          >
            <X />
          </Button>
        </div>

        <div className="max-h-[55dvh] overflow-y-auto px-5 py-4">
          {reauthNeeded ? (
            <div className="rounded-xl border border-primary/30 bg-primary/8 p-4 text-sm">
              <p className="font-medium text-foreground">
                GitHub Lists permission needed
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Managing your GitHub Star Lists requires the <code className="font-mono text-foreground">user</code> OAuth scope. Reconnect once to sync directly with GitHub.
              </p>
              <a
                href="/api/auth/login"
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <RefreshCw className="size-3.5" />
                Reconnect GitHub
              </a>
            </div>
          ) : loadingLists ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading your GitHub lists…
            </div>
          ) : (
            <div className="space-y-2">
              {lists.length === 0 && !showCreate && (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                  You don&apos;t have any GitHub Star Lists yet. Create one below to start organizing (e.g. AI, Mechanical Engineering).
                </p>
              )}

              {lists.map((list) => {
                const isChecked = selected.has(list.id);
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => toggleList(list.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all",
                      isChecked
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-background/40 text-foreground hover:border-border/80 hover:bg-secondary/50",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                          isChecked
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/40 bg-transparent",
                        )}
                      >
                        {isChecked && <Check className="size-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-medium">
                          <span className="truncate">{list.name}</span>
                          {list.isPrivate && (
                            <Lock className="size-3 shrink-0 text-muted-foreground" />
                          )}
                        </div>
                        {list.description && (
                          <p className="truncate text-xs text-muted-foreground">
                            {list.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      {list.itemCount}
                    </span>
                  </button>
                );
              })}

              {showCreate ? (
                <form
                  onSubmit={handleCreateList}
                  className="mt-3 space-y-2.5 rounded-xl border border-border bg-background/60 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">
                      New GitHub List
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
                    placeholder="e.g. AI Agents, Mechanical Engineering"
                    maxLength={32}
                    autoFocus
                    className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Short description (optional)"
                    maxLength={160}
                    className="w-full rounded-lg border border-input bg-card px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
                  />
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
                    <Button
                      type="submit"
                      size="sm"
                      disabled={creating || !newName.trim()}
                    >
                      {creating ? <Loader2 className="animate-spin" /> : <Plus />}
                      Create
                    </Button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3.5 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  <FolderPlus className="size-3.5" />
                  Create a new GitHub list
                </button>
              )}
            </div>
          )}

          {error && (
            <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        {!reauthNeeded && (
          <div className="flex items-center justify-end gap-2 border-t border-border bg-background/40 px-5 py-3">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
              {mode === "prompt" ? "Keep uncategorized" : "Cancel"}
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving || loadingLists}>
              {saving && <Loader2 className="animate-spin" />}
              Save to GitHub
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
