"use client";

import { useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fileInChunks } from "@/lib/file-repos";
import type { Repo, UserListSummary } from "@/lib/types";

const MAX_PER_REQUEST = 100;

export function UncategorizedView({
  items,
  lists,
  onFiled,
  onBack,
}: {
  items: Repo[];
  lists: UserListSummary[];
  onFiled: (fullNames: string[]) => void;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [listId, setListId] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const targetId = lists.some((l) => l.id === listId) ? listId : (lists[0]?.id ?? "");
  const chosen = items.filter((repo) => selected.has(repo.fullName));

  function toggle(fullName: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) next.delete(fullName);
      else next.add(fullName);
      return next;
    });
  }

  async function file() {
    setSaving(true);
    setMessage(null);
    const { filed, failed, uncertain, unauthenticated } = await fileInChunks(
      targetId,
      chosen.map(({ fullName, nodeId }) => ({ fullName, nodeId })),
    );
    if (unauthenticated) {
      window.location.reload();
      return;
    }
    setSelected(new Set(failed));
    if (uncertain) {
      setMessage(`Some may have been added. ${failed.length} still selected.`);
    } else if (failed.length > 0) {
      setMessage(`${failed.length} not added. Still selected, so you can retry.`);
    }
    setSaving(false);
    onFiled(filed);
  }

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 space-y-2 border-b border-border/80 bg-background/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2 px-2">
            <ArrowLeft />
            All Lists
          </Button>
          <span className="text-border">/</span>
          <h2 className="font-mono text-sm font-medium text-foreground">Uncategorized</h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {lists.length === 0 ? (
            <p className="mr-auto text-xs text-muted-foreground">
              Create a list first, then file these into it.
            </p>
          ) : chosen.length > MAX_PER_REQUEST ? (
            <p className="mr-auto text-xs text-muted-foreground">
              Select {MAX_PER_REQUEST} or fewer at a time.
            </p>
          ) : null}
          <select
            aria-label="List to add to"
            value={targetId}
            onChange={(e) => setListId(e.target.value)}
            disabled={lists.length === 0 || saving}
            className="max-w-[55%] rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            onClick={() => void file()}
            disabled={
              saving || !targetId || chosen.length === 0 || chosen.length > MAX_PER_REQUEST
            }
          >
            {saving && <Loader2 className="animate-spin" />}
            Add {chosen.length} to list
          </Button>
        </div>
        <p role="status" className="text-xs text-destructive">
          {message}
        </p>
      </div>

      {items.length === 0 ? (
        <Card className="px-5 py-12 text-center">
          <p className="text-sm text-muted-foreground">Every star is filed in a list.</p>
        </Card>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {items.map((repo) => (
            <li key={repo.fullName} className="flex items-start gap-3 px-4 py-3">
              <input
                type="checkbox"
                aria-label={`Select ${repo.fullName}`}
                checked={selected.has(repo.fullName)}
                onChange={() => toggle(repo.fullName)}
                disabled={saving}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <div className="min-w-0 flex-1">
                <a
                  href={repo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-sm break-words text-foreground hover:text-primary"
                >
                  {repo.fullName}
                </a>
                {repo.description && (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {repo.description}
                  </p>
                )}
              </div>
              {repo.language && (
                <span className="shrink-0 text-xs text-muted-foreground">{repo.language}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
