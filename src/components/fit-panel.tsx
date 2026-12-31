"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  clearChecks,
  keyOf,
  lastCheck,
  rememberCheck,
  runCheck,
  snapshot,
  subscribe,
  type Check,
} from "@/lib/fit-store";
import type { Quote, Verdict } from "@/lib/types";

const PROJECT_KEY = "radar.project";

const VERDICT_LABEL: Record<Verdict, string> = {
  fits: "Fits",
  partly: "Partly",
  no: "Doesn't fit",
  unknown: "Not enough evidence",
};

const ERROR_TEXT: Record<string, string> = {
  ai_auth: "The endpoint rejected your key.",
  ai_rate_limit: "The endpoint is rate limiting. Try again shortly.",
  ai_not_configured: "Add your API key and model in AI settings.",
  ai_rejected: "The endpoint refused the request. Check the model name and your credit.",
  bad_reply: "The model's reply couldn't be read. Try again or pick another model.",
  github_failed: "Couldn't read the repository from GitHub.",
};

const FIELD =
  "rounded-lg border border-border bg-background/70 px-2.5 py-1.5 text-xs text-foreground";

interface Settings {
  hasEndpoint: boolean;
  hasKey: boolean;
  model: string;
}
interface Projects {
  repos: string[];
  canReadPrivate: boolean;
}

export function useFit(candidates: string[]) {
  const enabled = candidates.length === 2;
  const results = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [projects, setProjects] = useState<Projects | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [project, setProject] = useState("");
  const [need, setNeed] = useState(lastCheck()?.need ?? "");
  const [submitted, setSubmitted] = useState<Check | null>(lastCheck);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const [settingsRes, projectsRes] = await Promise.all([
        fetch("/api/ai-settings"),
        fetch("/api/projects"),
      ]);
      if (settingsRes.status === 401 || projectsRes.status === 401) {
        window.location.reload();
        return;
      }
      if (!settingsRes.ok || !projectsRes.ok) throw new Error();
      const nextSettings = (await settingsRes.json()) as Settings;
      const nextProjects = (await projectsRes.json()) as Projects;
      setSettings(nextSettings);
      setProjects(nextProjects);
      const stored = localStorage.getItem(PROJECT_KEY) ?? "";
      setProject(nextProjects.repos.includes(stored) ? stored : "");
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const chooseProject = (name: string) => {
    setProject(name);
    localStorage.setItem(PROJECT_KEY, name);
    rememberCheck(null);
    setSubmitted(null);
  };

  const check = () => {
    const next = { project, need: need.trim() };
    rememberCheck(next);
    setSubmitted(next);
    for (const candidate of candidates) void runCheck(next, candidate);
  };

  const settingsChanged = () => {
    clearChecks();
    void load();
  };

  const blocked = !settings
    ? ""
    : !settings.hasEndpoint
      ? "Set AI_BASE_URL on the server to turn the check on."
      : !settings.hasKey
        ? "Add your API key and model in AI settings."
        : !project
          ? "Choose a project."
          : null;

  const column = (candidate: string) =>
    submitted && submitted.project === project
      ? results[keyOf(submitted, candidate)]
      : undefined;

  return {
    settings,
    projects,
    loadFailed,
    load,
    project,
    chooseProject,
    need,
    setNeed,
    blocked,
    busy: candidates.some((candidate) => column(candidate)?.pending),
    check,
    settingsChanged,
    column,
    retry: (candidate: string) => submitted && void runCheck(submitted, candidate),
  };
}

type Fit = ReturnType<typeof useFit>;

export function FitBar({ fit }: { fit: Fit }) {
  const [open, setOpen] = useState(false);
  const { projects, settings, blocked } = fit;

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-card/80 px-4 py-3 text-xs">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (blocked === null && !fit.busy) fit.check();
        }}
      >
        <label className="flex items-center gap-2 text-muted-foreground">
          Project
          <select
            className={cn(FIELD, "max-w-56")}
            value={fit.project}
            onChange={(event) => fit.chooseProject(event.target.value)}
          >
            <option value="">{projects ? "Choose…" : "Loading…"}</option>
            {projects?.repos.map((repo) => (
              <option key={repo} value={repo}>
                {repo}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-48 flex-1 items-center gap-2 text-muted-foreground">
          <span className="shrink-0">What do you need from it?</span>
          <input
            className={cn(FIELD, "min-w-0 flex-1")}
            value={fit.need}
            maxLength={500}
            placeholder="Optional"
            onChange={(event) => fit.setNeed(event.target.value)}
          />
        </label>
        <Button type="submit" size="sm" disabled={blocked !== null || fit.busy}>
          {fit.busy ? "Checking…" : "Check fit"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          AI settings
        </Button>
      </form>

      {open && (
        <AiSettings
          settings={settings}
          onChanged={() => {
            setOpen(false);
            fit.settingsChanged();
          }}
        />
      )}

      {fit.loadFailed ? (
        <p className="text-muted-foreground" role="alert">
          Couldn&apos;t load your repositories.{" "}
          <button type="button" className="text-primary underline" onClick={() => void fit.load()}>
            Try again
          </button>
        </p>
      ) : (
        <p className="flex flex-wrap gap-x-4 text-muted-foreground">
          {blocked && <span>{blocked}</span>}
          {projects && !projects.canReadPrivate && (
            <a href="/api/auth/login?private=1" className="text-primary hover:underline">
              Include private repositories
            </a>
          )}
        </p>
      )}
    </div>
  );
}

function AiSettings({
  settings,
  onChanged,
}: {
  settings: Settings | null;
  onChanged: () => void;
}) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(settings?.model ?? "");
  const [failed, setFailed] = useState(false);

  async function send(init: RequestInit) {
    setFailed(false);
    const res = await fetch("/api/ai-settings", init).catch(() => null);
    if (res?.ok) onChanged();
    else setFailed(true);
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key, model }),
        });
      }}
    >
      <label className="flex items-center gap-2 text-muted-foreground">
        API key
        <input
          type="password"
          autoComplete="new-password"
          className={FIELD}
          value={key}
          required
          placeholder={settings?.hasKey ? "Saved. Enter again to change." : ""}
          onChange={(event) => setKey(event.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-muted-foreground">
        Model
        <input
          className={FIELD}
          value={model}
          required
          maxLength={200}
          onChange={(event) => setModel(event.target.value)}
        />
      </label>
      <Button type="submit" variant="secondary" size="sm">
        Save
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => void send({ method: "DELETE" })}>
        Clear
      </Button>
      {failed && (
        <span className="text-destructive" role="alert">
          Check the key and model and try again.
        </span>
      )}
    </form>
  );
}

export function FitVerdict({ fit, candidate }: { fit: Fit; candidate: string }) {
  const entry = fit.column(candidate);
  if (!entry) return null;
  const { result, error } = entry;

  return (
    <Card className="mt-4 space-y-2 bg-background/40 p-3.5 text-xs" aria-live="polite">
      {result ? (
        <>
          <p className="text-sm font-semibold text-foreground">{VERDICT_LABEL[result.verdict]}</p>
          <p className="leading-relaxed text-muted-foreground">{result.reason}</p>
          <Quotes whose="Your project" quotes={result.projectQuotes} />
          <Quotes whose="This repo" quotes={result.candidateQuotes} />
          {result.truncated.length > 0 && (
            <p className="text-muted-foreground/75">
              Only the start of {result.truncated.join(", ")} was read.
            </p>
          )}
        </>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
          <p className="text-muted-foreground">
            {ERROR_TEXT[error] ?? "Couldn't reach the model endpoint."}
          </p>
          <Button variant="secondary" size="sm" onClick={() => fit.retry(candidate)}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground">Checking…</p>
      )}
    </Card>
  );
}

function Quotes({ whose, quotes }: { whose: string; quotes: Quote[] }) {
  return quotes.map((quote, index) => (
    <figure key={index}>
      <figcaption className="text-[11px] text-muted-foreground">
        {whose} ({quote.source === "need" ? "what you typed" : quote.source})
      </figcaption>
      <blockquote className="mt-0.5 border-l-2 border-border pl-2 font-mono break-words whitespace-pre-wrap text-foreground/90">
        {quote.text}
      </blockquote>
    </figure>
  ));
}
