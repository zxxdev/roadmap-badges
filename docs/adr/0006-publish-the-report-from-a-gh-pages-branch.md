# 0006. Keep the published report in a gh-pages branch and deploy it with Pages actions

- **Status:** accepted
- **Date:** 2026-11-29

## Context

The action now writes a progress map and an HTML report next to the badges. This repository
publishes its own on GitHub Pages, and the next step (history) needs more than a snapshot: each
run must read what the previous run published, add a point and publish again, without losing
anything when two runs are close together.

The action itself only writes files. Publishing is the workflow's job, so the action needs no
write permission and the part that does write is a few lines anyone can read.

GitHub Pages can publish in two ways: from a branch, or from an artifact uploaded by a workflow.
Two facts decide between them. A commit pushed with the workflow's `GITHUB_TOKEN` does not start
a Pages build (stated in GitHub's Pages documentation), and every file Pages serves carries
`Cache-Control: max-age=600`, so reading the published site can return a copy up to ten minutes
old.

## Options

1. **Deploy an artifact only** (`upload-pages-artifact` and `deploy-pages`). The modern way, and
   no job needs to write to the repository. But each deploy replaces the whole site, so the
   history would have to be read back from the site itself, through a cache that can be ten
   minutes old: two runs in a row could both start from the same old history and one point
   would be lost. And there would be no record of what was published.
2. **Publish from a branch** (`gh-pages`), the classic way. The branch is a git history of every
   publication, read without any cache. But a push with `GITHUB_TOKEN` does not start the Pages
   build, so it needs a personal access token, which is a long-lived secret to manage.
3. **Both: the branch is the record, the artifact is the deploy.** The publish job commits the
   report to `gh-pages` and uploads the same files as the Pages artifact; a deploy job publishes
   it. Pages is set to "GitHub Actions" as its source.

## Decision

Option 3.

- **`publish` job**: only on pushes to `main`, after the checks pass. It downloads the files the
  checks job made, replaces the contents of `gh-pages` with them (the report is also copied to
  `index.html`), commits as `github-actions[bot]` and pushes. Then it uploads the folder for
  Pages. It has `contents: write` and nothing else, and it runs no code from the repository or
  its dependencies: plain git, and the token goes in an HTTP header per command, never in a
  file. The token cannot push to `main`, whose ruleset requires a pull request.
- **`deploy` job**: `pages: write` and `id-token: write`, in the `github-pages` environment, and
  nothing else.
- **One at a time**: both jobs share a concurrency group that never cancels a running job, and
  runs on `main` are no longer cancelled by a newer push. A newer run that is waiting replaces
  an older one that is, so the last run wins: with three pushes in quick succession, the middle
  one publishes nothing.

## Consequences

- The history can read the previous state from `gh-pages` with git: no cache, and every
  publication that ran stays in the branch's log, so a bad run can be undone. It is a record of
  publications, not of every commit on `main`.
- A job with `contents: write` exists. It is kept small and does not install or run anything from
  the repository, which is where a compromised dependency would act.
- The site and the branch could differ if the deploy fails after the push. The next run deploys
  again from the branch, and the run's page shows the failed job.
- Two Pages actions and the artifact download are new dependencies of the workflow (not of the
  action), pinned by commit like the others.
- If the push fails because the branch moved, the job fails instead of retrying. With the
  concurrency group that should not happen; the history step will add a retry if it does.
  (Revised by [ADR 0007](0007-keep-the-history-as-json-in-the-pages-branch.md): there is still no
  retry, because it would need the repository's code in this job; the job checks instead that the
  branch has not moved since the history was read.)
