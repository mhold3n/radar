# Project fit in the Comparisons tab

Status: approved. 2026-12-30.

## Intent

The Comparisons tab shows two repositories side by side with no context. Add a
verdict per repository that answers "does this fit my project?", with a quote
from the project and a quote from the candidate, so choosing does not require
reading both READMEs.

Radar is not being deployed yet, and no provider or model is set up as part of
this work. The system is built for later deployment.

## Goals

- Pick one of your own repositories, including private ones if you opt in.
- Get a verdict for each compared repository: **fits**, **partly**,
  **doesn't fit** or **not enough evidence**.
- Every verdict shows quotes that exist word for word in the source.
- You enter your own key and model. No provider or model is fixed in the code.

## Non-goals

- No database, no saved verdicts, no embeddings.
- No default model, no live provider setup, no deployment.
- No ranking or recommendations across all stars.
- No change to the feed, lists or default sign-in.
- One candidate alone is not supported; the tab still takes two.

## Approaches considered

| Approach | Trade-off |
|---|---|
| Facts and word matching only | Free, but no verdict and misses synonyms. |
| Copy a prompt into Claude or ChatGPT | No key, but the verdict lives outside Radar. |
| **AI verdict in the tab (picked)** | Answers the question in place; needs a key. |

For private projects: **opt-in `repo` scope (picked)**, public only, or pasting
the README by hand.

Starboard's requirement quoting (unchecked TODOs, "missing ..." lines) was not
used: none of 12 of your repositories checked has such lines.

## What you see

Above the two columns:

    Project: [ me/app v ]   What do you need from it? [ optional ]   [ Check fit ]

In each column, after the check:

    PARTLY
    One-paragraph reason.
    Your project (README.md):  "..."
    This repo (README.md):     "..."

- The check runs only when you press the button, because each press costs money.
- The chosen project is remembered in the browser.
- An **AI settings** link opens two fields, **API key** and **Model**, with a
  button to clear them.
- Without an endpoint, key or model, the tab works as today and says what is
  missing.
- The project list has a "Include private repositories" link when the current
  sign-in cannot read them.

## How it works

**Private access.** `/api/auth/login?private=1` requests `user repo` in place of
`user public_repo`. The callback is unchanged. Whether the token has `repo` is
read from GitHub's `X-OAuth-Scopes` response header.

**Project list.** The 100 most recently pushed repositories you own.

**Evidence.** For the project: the README and up to 10 manifests
(`package.json`, `pyproject.toml`, `requirements.txt`, `Cargo.toml`, `go.mod`),
skipping vendored and test folders. Manifests are sent as text, not parsed. For
the candidate: the README and its license. Long files are cut to a fixed limit,
and the column says so when that happens.

**Verdict.** New route `POST /api/fit` with `{ project, candidate, need }`, one
call per candidate so columns load independently. It sends a plain `fetch` to an
OpenAI-compatible `POST {AI_BASE_URL}/chat/completions`, with no SDK and no new
dependency. The intended endpoint is 9router, which routes to OpenRouter; any
compatible endpoint works. Because models differ, the route asks for JSON in the
prompt instead of relying on a structured-output feature, then checks the shape
itself. A reply that doesn't parse is an error with a retry.

**Quote check.** The server compares each quote with the exact text it sent,
ignoring differences in whitespace. Quotes that don't match are dropped. A
verdict left without a candidate quote, or without a project or need quote, is
shown as "not enough evidence". So is a "fits" or "partly" whose only candidate
quote is the license.

**Caching.** Results are held in page memory, keyed by project, candidate and
need. A reload clears them. Pressing the button again retries a "not enough
evidence" result.

## Configuration

    AI_BASE_URL=     # e.g. http://localhost:20128/v1 for a local 9router

The endpoint is set by whoever runs Radar. The **key** and **model** are typed in
the AI settings fields. They are stored in an httpOnly cookie, like the GitHub
token, and are never sent back to the page. The cookie also records the GitHub
login that saved it and is ignored for anyone else. The model is free text, in whatever
form the endpoint expects.

The endpoint is not a UI field: letting a visitor choose the address the server
calls would let them reach the server's internal network.

Each user brings their own key, so no owner lock is needed.

## Security and privacy

- **`repo` scope grants read and write access to all your private
  repositories.** GitHub OAuth apps have no read-only version. Radar only reads
  them. To withdraw the access, revoke Radar in your GitHub settings.
- A check sends your project's README and manifests to the endpoint, and from
  there to whichever provider serves the model. Their retention and training
  terms apply.
- The key passes from the browser to Radar, so a deployed copy must use HTTPS.
  It is not logged.
- Candidate READMEs are written by strangers and may try to steer the verdict.
  The model gets no tools, returns a fixed shape, its text is rendered as plain
  text, and quotes are checked. This limits the damage but cannot guarantee an
  honest verdict.
- `/api/fit` accepts only `owner/name` values, and the project must belong to the
  signed-in user.

## Errors

A GitHub or endpoint failure shows a message and a retry button in that column only.
A missing README on either side gives "not enough evidence" without a model call,
unless a need was typed and only the project README is missing.

## Proof

Unit tests for the quote check, reply parsing and the missing-README case, with
the endpoint stubbed. No live model call is required. One manual check that
opt-in sign-in lists a private repository.

## Left to the builder

File layout, prompt wording and the exact file size limits.
