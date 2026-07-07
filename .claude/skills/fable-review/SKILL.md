---
name: fable-review
description: Review an epic or slice spec in in-progress-epics/ as a prompt that Claude Fable 5 will execute to build the slice, and report how to make it prompt Fable better. Use when the user asks to "review for Fable", "fable-review <doc>", check a spec before handing it to a build agent, or wants a spec assessed against how Fable actually behaves. Report only — never edits the doc.
---

# Fable-review — review a spec as a Fable prompt

These specs (`in-progress-epics/**/epic.md`, `*.md` surface drafts, `slice-N-*.md`)
are handed to Claude to **build** the slice — often to an autonomous build agent
running Fable 5. This skill reviews a spec **as a prompt**: given how Fable 5
actually behaves, does this doc set it up to build the right thing? It **reports
findings only** — it never edits the doc.

## What Fable 5 does (why these checks exist)

Ground every finding in a real Fable behavior, not generic writing advice. If a
finding doesn't trace to one of these, cut it.

1. **Performs better when it knows the *reason*.** Given intent (who it's for,
   what the output enables), Fable connects the task to relevant context instead
   of inferring intent on its own. A spec that opens straight into mechanics
   makes it guess *why*.
2. **Wants the full spec up front, in one place.** Fable does its best work from
   one well-specified brief. Facts scattered across files, or a slice that can't
   be understood without hunting, make it deliberate and overplan.
3. **Takes unrequested-but-adjacent actions; over-engineers at higher effort.**
   Without explicit boundaries it will "helpfully" refactor, add abstractions,
   or build adjacent scope. An explicit *do-not-exceed* boundary is load-bearing.
4. **Follows instructions literally; needs hard vs soft made explicit.** Fable
   does not silently generalize. An unclassified "should" is a coin flip — it may
   treat a nicety as a hard requirement, or a real requirement as optional.
5. **Over-prescription *reduces* output quality.** Step-by-step *implementation*
   instructions written for weaker models constrain Fable and lower quality.
   Observable behavior and constraints are the goal it needs; internal HOW is not.
6. **Ambiguity → overplanning / wrong guesses.** Open questions, contradictions,
   and vague terms ("handle appropriately", "etc.", "as needed") burn deliberation
   and produce confident wrong choices.
7. **Does best with a checkable definition of done.** A clear, gradeable "done"
   (their tested invariants) doubles as an execution rubric and keeps long runs
   on track.

## The keep/flag line (the core stance)

Do **not** recommend collapsing precise behavioral contracts. Their prescriptive
flows, test IDs, precedence rules, and invariants **are** the constraint Fable
needs — keep them.

| KEEP — this is the goal/constraint Fable needs | FLAG — over-prescription (behavior 5) |
|---|---|
| Observable flows (what the user sees/does) | Internal HOW: "create a helper that…", "use a `useEffect`/RPC that…" |
| `Invariants (tested)` — the rubric | Prescribed file/function/component structure |
| Exact test IDs, precedence, ordering rules | Code-level steps that don't change observable behavior |
| `Stub boundary`, `Craft (review-only)` | Restating a fact the epic already owns (breaks one-home) |

When unsure whether a step is contract or implementation, ask: *would a test
assert it?* If yes → contract, keep. If it only describes internal wiring → flag.

## Review procedure

1. **Resolve the target.** Arg is a file or an epic folder. Folder → review
   `epic.md` first, then each `*.md` / `slice-N-*.md`. No arg → review the docs
   under `in-progress-epics/` shown as modified/added in `git status`.
2. **Read the epic first for cross-slice context.** The epic owns the data model,
   permissions, sequencing, and decision log; slice docs own per-surface flows.
   A slice that *correctly* defers a fact to the epic is not "missing" it — verify
   the link exists, don't flag the delegation.
3. **Walk each dimension below** against the doc. Cite line numbers.
4. **Emit the report** (format at the end). Rank blockers first. If the doc is
   already strong, say so plainly and keep the report short — don't manufacture
   findings.

## Dimensions

**A · Intent / the reason (behavior 1).** Does the doc state who the slice is for
and what it enables, before the mechanics? For a slice, a one-line "why" is
enough; the epic carries the larger goal. Flag a spec that is all mechanism, no
purpose.

**B · Self-contained & one-home (behaviors 2, 6).** Can Fable build this from
this doc + its explicit links, without hunting? Cross-slice facts should link to
the epic, not be half-restated. Flag scattered or duplicated facts, and dangling
references.

**C · Explicit boundary (behavior 3).** Is there a `Stub boundary (do not
exceed)` (or equivalent) that names the *tempting adjacent scope* Fable would
otherwise build? Flag a missing/vague boundary, and any language that invites
tidying, refactoring, or "while you're there" additions.

**D · Hard vs soft classified (behavior 4).** Is every requirement clearly a
tested invariant **or** a review-only craft note? Their `Invariants (tested)` vs
`Craft (review-only, never asserted)` split is the model to hold to. Flag any
loose "should/ideally/nicely" that isn't sorted into one bucket — that's the
literal-follower's ambiguity.

**E · No over-prescription (behavior 5).** Apply the keep/flag table. Flag
prescribed implementation; keep behavioral contract. This is the one place to
recommend *removing* detail — and only implementation detail.

**F · Ambiguity & contradiction (behavior 6).** Flag open questions left inline,
contradictions between sections (or with the epic), and vague terms. Anything the
builder would have to *guess* is a blocker — resolve before handing to Fable.

**G · Checkable done (behavior 7).** Do the tested invariants form a complete,
gradeable definition of done for the slice's scope? Flag behavior described in a
Flow but absent from the invariants (it won't be verified), and invariants too
vague to assert.

## Severity

- **Blocker** — will cause a wrong or incomplete build: ambiguity, contradiction,
  missing boundary, un-asserted core behavior.
- **Improvement** — Fable will likely succeed but do better with the fix: missing
  why, mild over-prescription, a loose "should."
- **Nit** — polish; list briefly.

## Output format

```
## Fable review — <doc path>

<one line: overall read — is this ready to hand to a Fable build agent?>

### Blockers
- **[dimension] line N** — <what's wrong> · <the Fable behavior it trips>
  → <concrete suggested rewrite or the specific question to resolve>

### Improvements
- **[dimension] line N** — <finding> → <suggestion>

### Nits
- line N — <finding>

### Strengths (brief)
- <what already prompts Fable well — so it isn't lost in a later edit>
```

Rules for the report:
- Every finding names the dimension and the Fable behavior it traces to.
- Suggested rewrites are concrete (show the line), not "consider clarifying."
- **Never edit the doc.** This skill reports; the author decides.
- If reviewing a whole epic folder, one report section per file, epic first, then
  a short cross-doc note (sequencing gaps, facts that drifted between epic and
  slice).
