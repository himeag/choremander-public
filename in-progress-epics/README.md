# In-progress epics

This folder holds **epics**: one folder per initiative that's being planned or
built, named **`YYYY-MM-DD-<name>/`** (the date the epic started, so the
folder listing reads as a timeline). An epic is the coordination layer — slice
list and status, sequencing, cross-slice decisions (data model, permissions),
decision log — plus the spec drafts for surfaces whose build PR hasn't opened
yet.

It exists because of a hard rule about `docs/`:

> **`docs/` always describes the current state** — of the repo on `main`, or
> of the branch's target state while a PR is building it. It never contains
> scope, roadmaps, or descriptions of future work. Those live here.

## Anatomy of an epic folder

- **`epic.md`** — the map: slice table with status, sequencing rules,
  cross-slice decisions, decision log, open questions. Every fact has **one
  home**: the epic never restates what a surface doc owns, and vice versa.
- **`slice-N-<name>.md`** — one spec per pending slice, **named by its slice
  number** (so every slice is discoverable by number, and a surface touched by
  several slices doesn't collide on a single `<surface>.md` filename). Each
  opens with **YAML front matter** listing the `surfaces:` it touches — `NEW
  surface` vs `delta`, and for a delta which shipped/created surface — so the
  cross-slice overlap is legible without reading the body. Two kinds:
  - **new-surface spec** — builds a screen that doesn't exist yet, written in
    the `docs/surfaces/` template, trimmed to what the slice builds. At PR-open
    it **moves and renames** to `docs/surfaces/<surface>.md` (dropping the
    `slice-N-` prefix).
  - **delta spec** — changes a later slice makes to already-shipped surface
    doc(s) (a second-pass feature on an existing screen); applied into those
    docs at its PR, then the delta file is deleted.

## Lifecycle

1. **Spec & review** happen here: drafts + `epic.md` are reviewed before
   building starts.
2. **At PR-open**, the slice's first commit **moves** its new-surface spec into
   `docs/surfaces/`, renaming off the `slice-N-` prefix (and adds it to the
   inventory). From that moment the doc
   is the PR's working truth — edited in place as implementation reveals
   adjustments. On a feature branch, `docs/` describes that branch's target
   state; on `main`, always reality.
3. **Delta slices** apply their `slice-N-*.md` into the already-moved doc and
   delete the delta file. Cross-slice outcomes (schema shipped, decisions
   changed) update `epic.md` — mark the slice's status and log the decision.
4. **When every slice has shipped or been abandoned, delete the epic folder.**
   A fully-shipped epic is redundant with `docs/` + git history; a dead one is
   noise.

## Current epics

None — the last epic (nav cleanup & week lock, PRs #47–#50) shipped in full
and its folder was deleted per the lifecycle above.
