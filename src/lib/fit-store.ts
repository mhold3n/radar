import type { FitResult } from "@/lib/types";

export interface Check {
  project: string;
  need: string;
}
type Entry = { pending?: boolean; result?: FitResult; error?: string };

// Kept outside React: the Comparisons view unmounts on tab switch, and a check
// costs money, so neither results nor requests in flight may be lost with it.
let entries: Record<string, Entry> = {};
let last: Check | null = null;
let generation = 0;
const listeners = new Set<() => void>();

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const snapshot = () => entries;

function setEntries(next: Record<string, Entry>) {
  entries = next;
  listeners.forEach((listener) => listener());
}

export const keyOf = ({ project, need }: Check, candidate: string) =>
  JSON.stringify([project, candidate, need]);

export async function runCheck(check: Check, candidate: string) {
  const key = keyOf(check, candidate);
  const entry = entries[key];
  // "Not enough evidence" may be a misquote or a README since added, so a press retries it.
  if (entry?.pending || (entry?.result && entry.result.verdict !== "unknown")) return;
  const started = generation;
  const save = (entry: Entry) => {
    if (started === generation) setEntries({ ...entries, [key]: entry });
  };
  save({ pending: true });
  try {
    const res = await fetch("/api/fit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...check, candidate }),
    });
    const data = await res.json();
    if (res.status === 401 && data.error === "unauthenticated") {
      window.location.reload();
      return;
    }
    save(res.ok ? { result: data as FitResult } : { error: data.error ?? "ai_failed" });
  } catch {
    save({ error: "ai_failed" });
  }
}

export const lastCheck = () => last;

export function rememberCheck(check: Check | null) {
  last = check;
}

/** Drops every result, including replies still on their way. */
export function clearChecks() {
  generation++;
  setEntries({});
}
