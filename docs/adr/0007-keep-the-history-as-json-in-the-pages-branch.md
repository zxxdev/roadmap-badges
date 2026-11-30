# 0007. Keep the history as a JSON file in the Pages branch, computed by the action

- **Status:** accepted
- **Date:** 2026-11-30

## Context

The badges and the report show where a project is now. The history shows how it got there: each
run on the default branch records a point (when, which commit, which items were done in each
area), and a page draws them. It is the only part of the action with state: each run reads what
the previous one published, adds to it and publishes again. A mistake there does not give a
wrong number for one run; it can wipe the record of every run before it.

Three questions: where the points live, who reads and writes them, and what stops two runs, or a
broken file, from losing points.

## Options

1. **A database or a hosted store** (a gist, an external service). Queries and concurrency come
   with it, but it is one more service and one more secret to look after, for a few points a week.
2. **A JSON file in the Pages branch, read and written by the action.** The action would fetch
   the branch, add the point and push. It would need write permission in every repository that
   uses it, and the push, the delicate part, would be hidden inside the bundle.
3. **A JSON file in the Pages branch; the action computes, the workflow publishes.** The action
   gets the previous file as an input, adds the point and writes the result to its output folder.
   The workflow fetches the file before and pushes it after, in a few lines anyone can read.

## Decision

Option 3.

- **The file** (`history.json`) has a `schemaVersion` and a list of points in time order. Each
  point keeps the ids of the items done in each area, not only the counts, so the page can say
  which items changed between two points. One point per line, so each point is one line in the
  branch's diff. A file of an older version is migrated in steps; a file from a newer version is
  refused, because this version cannot know what it means.
- **Only a push to the default branch adds a point.** A pull request, a scheduled run or a push
  to another branch draws the history without changing it. A run on a commit that already has a
  point replaces that point's numbers and keeps its time and place, so re-running a workflow
  never adds a second point.
- **A file that cannot be read fails the step before anything is written**: broken JSON, a
  schema mismatch, points out of order, two points for one commit, or a newer version. A missing
  file starts a new history. Losing the history is worse than a red build.
- **Time is a parameter.** The action reads the clock once, through its runner, and every
  function gets the time from it, all in UTC. Without that, the 7-day badge could not be tested.
- **The 7-day badge counts items, not the percentage**: items done now minus items done at the
  most recent point at least 7 days older. A catalog that grows does not look like lost work. A
  history younger than 7 days is compared with its first point and the badge says "since" that
  day; a drop shows as a negative number. The chart draws two lines, items done and items in the
  catalog, for the same reason. The 7 days end at the newest point, not today, because the badge
  is only redrawn on a push; its label gives that date ("7 days to 2026-11-30"), so a project
  that stopped does not keep showing an old week as the current one.
- **In this repository's workflow:** the checks job fetches `history.json` from `gh-pages` with
  git (no cache) and records which commit of the branch it read. Runs on `main` already run one
  at a time (the workflow's concurrency group never cancels them), so no other run can publish in
  between. The publish job still checks: if `gh-pages` is no longer at the commit the history was
  read from, or the new history has fewer points than the branch, it stops without pushing. The
  push is never forced.

## Consequences

- No new service, no secret, and the action still needs no permissions. The history is public,
  versioned by git, and anyone can read or check it.
- A failed check in the publish job is not retried. A retry would have to run the action again,
  which means running the repository's code in the only job that can write to it (ADR 0006).
  With runs on `main` queued one at a time, only someone pushing to `gh-pages` by hand can make
  it fail. Then "Re-run all jobs" builds the history again; "Re-run failed jobs" would not, because
  it reuses the old run's record of the branch's commit. This replaces the retry that ADR 0006
  expected the history to add.
- GitHub keeps one waiting run per concurrency group: with three pushes in quick succession, the
  middle run is cancelled and records no point. Since May 2026, `queue: max` lets up to 100 runs
  wait, but it cannot be combined with `cancel-in-progress: true`, which this workflow uses for
  pull requests, and the documentation does not say whether an expression that is true only for
  pull requests is allowed. One lost point when pushes land minutes apart is accepted for now;
  moving the publishing to a workflow of its own would let it use `queue: max`. The weekly
  scheduled run has a concurrency group of its own, so it never replaces a waiting push.
- A re-run of an old commit that never got a point (its run was the cancelled middle one) adds a
  point with the time of the re-run, so it lands after newer points.
- The file grows by one point per push to the default branch and nothing trims it yet. At a few
  hundred bytes per point that is years of pushes; the action warns above 10,000 points and
  refuses a file over 50 MB.
- Repositories that publish Pages only from an artifact have no branch to read from: they must
  download `history.json` from the published site, through its ten-minute cache, before running
  the action. The README says so.
