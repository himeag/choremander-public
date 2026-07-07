# Rule: docs/ describes current state only — epics live in in-progress-epics/

**`docs/` is ALWAYS a representation of the current state** — of the repo on
`main`, or of the branch's target state while a PR is building it. It must
never contain work scope, roadmaps, "planned"/"coming soon"/"future work"
sections, or specs for surfaces that don't exist on the branch.

- **Future work lives in `in-progress-epics/`**, organized as epics (one dated `YYYY-MM-DD-<name>/` folder per
  initiative): `epic.md` (slices, status, cross-slice decisions, decision
  log), spec drafts for unbuilt surfaces, and `slice-N-*.md` delta specs. See
  [in-progress-epics/README.md](../../in-progress-epics/README.md) for the anatomy and lifecycle.
- **At PR-open — not merge — the slice's first commit moves its surface
  doc(s) from the epic into `docs/`** (e.g. `docs/surfaces/`), updating the
  inventory. The moved doc is that PR's working truth: edit it in place as the
  implementation evolves. Later-slice additions stay behind in the epic as
  delta files until their own PR applies them.
- **One home per fact:** the epic owns cross-slice decisions (data model,
  permissions, sequencing); surface docs own per-surface flows, invariants,
  craft, and test ids. Don't restate one in the other — link.
- Keep `epic.md` current as slices ship: status column, decision log. Delete
  the epic folder when everything has shipped or been abandoned.
- If you're writing about something that doesn't exist on the branch into a
  `docs/` file, you're in the wrong folder.
