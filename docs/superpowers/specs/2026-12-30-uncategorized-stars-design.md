# Uncategorized stars and bulk filing

Status: approved 2026-12-30.

## Intent

Star many repositories quickly without the stars turning into clutter. Saving works like Instagram saves: a star is saved immediately, a dialog offers a list, and anything not filed waits in Uncategorized to be sorted later.

## Goals

- Starring keeps opening the existing list dialog. Dismissing it leaves the repo uncategorized.
- My Lists shows **Uncategorized** first, with a count.
- Several uncategorized repos can be selected and added to one list at once.
- Lists longer than 100 repos load completely.

## Non-goals

A setting to turn the dialog off, suggested lists, a database, AI, Starboard-style project fit.

## Decisions

Uncategorized is **computed**: all stars minus every repo that is in any list. It covers existing stars and stars made on github.com, and needs nothing kept in sync. It does not appear as a list on github.com.

Rejected: a real GitHub list named "Uncategorized" (a write on every skip, a backfill, removal on filing, and it misses stars made outside Radar). A local database was not needed for either.

Builder's calls:

- Uncategorized shows compact rows with checkboxes, not full-height cards. Compare checkboxes stay on real lists only.
- Bulk filing adds to a repo's current lists, never replaces them, so a stale view cannot remove memberships.
- The dialog's dismiss button reads "Keep uncategorized" after a star.
