# Uncategorized Stars Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show unfiled stars as "Uncategorized" in My Lists and file several at once.

**Architecture:** Uncategorized is computed server-side in `src/lib/github.ts` as all stars minus all list members. Two new routes expose reading and bulk filing. A new view component renders compact checkbox rows inside the existing My Lists tab.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-uncategorized-stars-design.md`

## Global Constraints

- No database, no new dependency, no new OAuth scope.
- Uncategorized is computed; never create a GitHub list for it.
- Bulk filing adds to a repo's current lists, never replaces them.
- Copy, exactly: `Uncategorized`, `Keep uncategorized`.
- Branch `feat/uncategorized-stars`. The earlier My Lists and Comparisons work is still uncommitted there; commit only if the user asks.
- No live writes to the user's GitHub account during verification without their yes.

## Review Focus

1. A repo filed on github.com after the page loaded, then bulk filed: keeps its earlier list (Task 2 test).
2. More than 100 stars or list items: none dropped, none wrongly shown as uncategorized (Task 1 tests).
3. One repo fails during bulk filing: the rest still file, failures stay selected and are reported (Task 2 test, Task 3 UI).
4. Lists cannot be read (missing `user` scope): error shown, never "everything is uncategorized" (Task 2 test).
5. A list created inside the star dialog stays checked (Task 3, manual check).

---

### Task 1: Read every star and list item

**Files:**
- Modify: `src/lib/github.ts`, `src/app/api/lists/[id]/route.ts`
- Test: `src/lib/github.test.ts` (new)

**Interfaces:**
- Produces: `getAllStarred(token: string): Promise<Repo[]>`; `getUncategorized(token: string): Promise<Repo[]>`; `getUserListDetail(token, listId): Promise<UserListDetailResponse>` (now fills `followedOwners` and `starredRepos`); `getUserLists` keeps its signature.

- [ ] **Step 1: Write failing tests** with `vi.stubGlobal("fetch", ...)` serving paged responses:
  - `getAllStarred` returns 101 repos from pages of 100 and 1.
  - `getUserLists` with `pageInfo.hasNextPage` true puts the second-page repo in `membershipByRepo`.
  - `getUncategorized` returns only the starred repo absent from page one and page two of a list.
  - `getUserListDetail` returns items from both pages, and `starredRepos` / `followedOwners` from the GraphQL fields with no REST calls.
- [ ] **Step 2:** `pnpm test` fails on the missing exports.
- [ ] **Step 3: Implement.** Add `pageInfo { hasNextPage endCursor }` and `after:` to both item queries, with one shared helper that fetches remaining pages. In list detail select `viewerHasStarred` and `owner { ... on User { viewerIsFollowing } }`, and drop the route's `getFollowedAmong` / `getStarredAmong` calls (one request per repo today).
- [ ] **Step 4:** `pnpm test` passes.

### Task 2: Routes for reading and bulk filing

**Files:**
- Modify: `src/lib/github.ts`
- Create: `src/app/api/lists/uncategorized/route.ts`, `src/app/api/lists/file/route.ts`
- Test: `src/lib/github.test.ts`

**Interfaces:**
- Produces: `addReposToList(token: string, listId: string, repos: { fullName: string; nodeId?: string }[]): Promise<{ filed: string[]; failed: string[] }>`
- `GET /api/lists/uncategorized` returns `{ items: Repo[] }`.
- `POST /api/lists/file` with `{ listId, repos }` returns `{ filed, failed }`; 400 unless `listId` is a non-empty string and `repos` holds 1 to 100 valid `owner/name` entries.

- [ ] **Step 1: Write failing tests:**
  - a repo already in list `A`, filed to `B`, sends `listIds: ["A","B"]`;
  - when the second of three mutations errors, result is two `filed`, one `failed`;
  - when the lists query returns a scope error, `getUncategorized` and `addReposToList` reject with status 403 and send no mutation.
- [ ] **Step 2:** `pnpm test` fails.
- [ ] **Step 3: Implement.** Read memberships once, then run mutations one at a time (avoids GitHub secondary rate limits). Routes copy the auth and error mapping in `src/app/api/lists/membership/route.ts`.
- [ ] **Step 4:** `pnpm test` and `pnpm typecheck` pass.

### Task 3: Interface

**Files:**
- Create: `src/components/uncategorized-view.tsx`
- Modify: `src/components/lists-view.tsx`, `src/components/feed.tsx`, `src/components/list-picker-modal.tsx`

**Interfaces:**
- Consumes: both routes from Task 2.
- Produces: `UncategorizedView({ items, lists, onFiled, onBack })`; `ListsView` gains `onFiled: () => void`.

- [ ] **Step 1:** `ListsView` loads uncategorized items on mount and on `refreshTick`, shows an `Uncategorized` tile with count first, and opens the new view when `activeListId === "uncategorized"` (skip the list-detail fetch for that id). Show the tile even with no lists. A failed load shows an error with retry, not zero.
- [ ] **Step 2:** `UncategorizedView` renders one labelled checkbox row per repo (name link, description, language), a native `<select>` of lists and an `Add N to list` button, disabled with nothing selected, no list, or more than 100. Failed repos stay selected with a message.
- [ ] **Step 3:** `feed.tsx` passes `onFiled` (bump `listsRefreshTick`, call `refreshLists`).
- [ ] **Step 4:** In the dialog, the dismiss button reads `Keep uncategorized` in `prompt` mode. Replace `?? []` for `initialSelectedIds` in `feed.tsx` with a module constant: a new array each render resets the dialog's checkboxes.
- [ ] **Step 5:** `pnpm typecheck && pnpm test && pnpm build` all pass.
- [ ] **Step 6:** In the browser at `http://localhost:3000`: Uncategorized count matches unfiled stars; rows select; the button enables. Ask before clicking it, since it changes the user's GitHub lists.
