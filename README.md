# Roadmap Badges

**English** · [Español](README.es.md)

A GitHub Action that **computes** how far a project has got, from a catalog of what it sets out to
do and the results of its own tests, and publishes the result as badges, a progress map and a
history.

[![CI](https://github.com/zxxdev/roadmap-badges/actions/workflows/ci.yml/badge.svg)](https://github.com/zxxdev/roadmap-badges/actions/workflows/ci.yml)
[![Progress](https://zxxdev.github.io/roadmap-badges/badge.svg)](https://zxxdev.github.io/roadmap-badges/)
[![Items done in the 7 days up to the last push](https://zxxdev.github.io/roadmap-badges/history-badge.svg)](https://zxxdev.github.io/roadmap-badges/history.html)
[![Latest release](https://img.shields.io/github/v/release/zxxdev/roadmap-badges)](https://github.com/zxxdev/roadmap-badges/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

```yaml
- uses: zxxdev/roadmap-badges@v1
  if: ${{ !cancelled() }}
  with:
    reports: reports/*.xml
```

Version 1: it reads the catalog, written by hand or made from an OpenAPI specification, the JUnit
reports and metric files, decides which items are done, reports each area in the job summary,
and writes a badge per area, a progress map, an HTML report and, if asked, a history with a
chart and a 7-day badge. What changed in each version is in the [changelog](CHANGELOG.md).

This repository measures itself with the action. On every push to `main`, CI runs it on this
repository's catalog and the report of its own tests, and publishes the result on GitHub Pages:
the badges above, this map, the
[full report](https://zxxdev.github.io/roadmap-badges/), which lists every item, why it is not
done yet, and the tests that prove it, and the
[history](https://zxxdev.github.io/roadmap-badges/history.html), with one point per push.

<a href="https://zxxdev.github.io/roadmap-badges/"><img src="https://zxxdev.github.io/roadmap-badges/progress.svg" alt="This repository's progress map, published by CI: one row per area and one square per item, coloured by its result."></a>

<a href="https://zxxdev.github.io/roadmap-badges/history.html"><img src="https://zxxdev.github.io/roadmap-badges/history.svg" alt="This repository's progress history, published by CI: items done and items in the catalog at each push to main."></a>

<p>
  <img src="docs/images/badges/progress-0.svg" alt="Badge: progress 0%, red">
  <img src="docs/images/badges/progress-50.svg" alt="Badge: progress 50%, orange">
  <img src="docs/images/badges/progress-80.svg" alt="Badge: progress 80%, yellow">
  <img src="docs/images/badges/progress-100.svg" alt="Badge: progress 100%, green">
  <img src="docs/images/badges/progress-no-items.svg" alt="Badge: progress, no items, grey">
</p>

<sub>The default colours, drawn by the action's own code from fixed example values (a snapshot
test keeps these files in step with the code). They are not this repository's progress.</sub>

## Contents

- [Why it exists](#why-it-exists)
- [What it does](#what-it-does)
- [How it differs from existing actions](#how-it-differs-from-existing-actions)
- [Usage](#usage)
- [Workflows for common test tools](docs/examples.md)
- [The catalog: progress.yml](#the-catalog-progressyml)
- [Linking tests to items](#linking-tests-to-items)
- [Metrics from JSON files](#metrics-from-json-files)
- [Areas from an OpenAPI specification](#areas-from-an-openapi-specification)
- [How it works](#how-it-works)
- [Decisions](#decisions)
- [Quality](#quality)
- [Development](#development)
- [Security](#security)
- [Limitations and roadmap](#limitations-and-roadmap)
- [License](#license)

## Why it exists

A README that says "80% done" usually means someone typed 80. This action makes the number
checkable: the project lists what it sets out to do in a `progress.yml` file, each item is linked
to the tests that prove it, and the percentage is what CI can actually verify. Missing or skipped
tests count as not done, dropped items stay visible with their reason, and the history shows when
the list grew.

## What it does

- Reads `progress.yml`: the items a project sets out to do, grouped in areas. An area can take
  its items from an **OpenAPI specification**, one per operation, so an API's catalog grows with
  the API.
- Decides each item from evidence: **JUnit XML** test reports (written by Vitest, Playwright,
  pytest, Maven Surefire, Pester and most other tools), a **number in a JSON file** with a target (coverage, a
  score, an accuracy), or a **manual** `done` flag, used as little as possible. An item proved by
  tests is done only when its tests exist and all of them pass; a metric, only when its number is
  there and meets the target.
- Reports the progress of each area in the job summary, with the reason for every item that is
  not done.
- Draws an **SVG badge** for each area and one for the whole catalog, coloured by thresholds you
  can change, with readable contrast and the meaning in words for screen readers.
- Draws a **progress map** (`progress.svg`): one row per area and one square per item, coloured
  by its result, readable on light and dark pages.
- Writes an **HTML report** (`progress.html`): every item with its result, the reason when it is
  not done, and its tests, each linked to its file in the repository.
- Keeps a **history** (`history.json`): one point per push to the default branch, with the items
  done in each area. It draws it as a chart (`history.svg`) and a page (`history.html`) that says
  which items changed at each point, and a **7-day badge** with how many more items are done than
  a week before.

The action writes files; your workflow decides where they go. This repository publishes them on
GitHub Pages (see [Publishing on GitHub Pages](#publishing-on-github-pages)).

## How it differs from existing actions

Before writing it, these were the closest existing actions (checked in November 2026):

| Action                                                                                                                                                                                                                                                  | What it does                                                                       | Difference                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [gaelgirodon/ci-badges-action](https://github.com/gaelgirodon/ci-badges-action)                                                                                                                                                                         | Badges for test counts and coverage from JUnit, Cobertura, JaCoCo and LCOV reports | Counts tests; no catalog of features, no progress percentage or history |
| [markpatterson27/points-bar](https://github.com/markpatterson27/points-bar)                                                                                                                                                                             | Draws an SVG points bar from a value like `25/50`                                  | Draws a number you give it; does not compute it                         |
| [mikepenz/action-junit-report](https://github.com/mikepenz/action-junit-report), [dorny/test-reporter](https://github.com/dorny/test-reporter), [EnricoMi/publish-unit-test-result-action](https://github.com/EnricoMi/publish-unit-test-result-action) | Turn test reports into check runs, annotations and summaries                       | Report test results; they do not map tests to features                  |
| [shields.io](https://shields.io/) dynamic badges                                                                                                                                                                                                        | Draw a badge from a value in a JSON file or endpoint                               | Draw any number; something else has to compute it                       |

None of them turns a declared list of features plus test evidence into a progress figure. That
calculation, and keeping it honest, is what this action adds.

## Usage

Add a `progress.yml` to the repository ([The catalog](#the-catalog-progressyml)), and run the
action after your tests, with the JUnit reports they write:

```yaml
- uses: actions/checkout@v7
- run: npx vitest run --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
- uses: zxxdev/roadmap-badges@v1
  id: progress
  if: ${{ !cancelled() }} # also when some tests failed: they count as not done
  with:
    reports: reports/*.xml
- run: echo "${{ steps.progress.outputs.done }} of ${{ steps.progress.outputs.items }} items done"
- uses: actions/upload-artifact@v7 # the badges, the map and the report
  with:
    name: report
    path: ${{ steps.progress.outputs.output }}
```

[Workflows for common test tools](docs/examples.md) has a complete workflow for Vitest,
Playwright, pytest, Maven Surefire and Pester, with what each tool writes in its report. `@v1`
follows the latest 1.x release; to run exactly one release, pin its commit SHA instead
([Pinning the version](docs/examples.md#pinning-the-version)).

| Input     | Default          | Description                                                                                                                                                                    |
| --------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `catalog` | `progress.yml`   | Path to the catalog, relative to the repository root. The step fails if it is missing or wrong.                                                                                |
| `reports` | (none)           | JUnit XML reports: glob patterns, one per line. Each must match at least one file. Needed when the catalog has items proved by tests.                                          |
| `strict`  | `false`          | When `true`, a tag in a test name that matches no item fails the step instead of warning.                                                                                      |
| `output`  | `roadmap-badges` | Folder for the badges, the map and the report, inside the repository, created if needed. Other files in it are left alone; absolute paths and `..` are refused.                |
| `history` | (none)           | The `history.json` an earlier run wrote. When set, the action adds this run's point (only on a push to the default branch) and writes the history files ([History](#history)). |

| Output             | Description                                                                            |
| ------------------ | -------------------------------------------------------------------------------------- |
| `areas`            | Number of areas in the catalog.                                                        |
| `items`            | Number of items that count towards the total (dropped items do not).                   |
| `dropped`          | Number of dropped items.                                                               |
| `done`             | Number of items done.                                                                  |
| `percent`          | Percentage done, rounded down so that 100 means everything. Empty if nothing to count. |
| `output`           | The folder the badges, the map and the report were written to.                         |
| `history-points`   | Points in the history after this run. Only with the `history` input.                   |
| `history-recorded` | `true` when this run added or replaced a point, `false` otherwise.                     |

### Badges

Each run writes, into the `output` folder, `badge.svg` for the whole catalog (labelled
"progress") and `badge-<area id>.svg` for each area (labelled with the area's title). The
message is the percentage, or "no items" in grey for an area with nothing to count yet. Each
badge says its meaning in words for screen readers and as a tooltip, for example
"API: 75% (3 of 4 items done)".

The colour comes from thresholds: each percentage takes the colour of the last threshold it
reaches. The defaults are below; a catalog can set its own under `badges.thresholds`:

```yaml
badges:
  thresholds: # lowest first; the first one must be 0
    - { from: 0, color: "#cf222e" } # red below 50
    - { from: 50, color: "#bc4c00" } # orange below 80
    - { from: 80, color: "#9a6700" } # yellow below 100
    - { from: 100, color: "#1a7f37" } # green when everything is done
```

Colours are `#rgb` or `#rrggbb`, in quotes, because `#` starts a comment in YAML. The defaults
all have at least 4.5:1 contrast with their white text (WCAG AA). With any colour, the text is
white or near-black, whichever reads better on it.

The step fails, naming the file, when a pattern matches nothing (a silent 0 % from a mistyped
path would be worse), when a report is empty, broken or not JUnit, or when the catalog has items
proved by tests and no reports were given.

The job summary has a table of areas and lists every item that is not done with its reason. This
is the summary for the example reports in [tests/fixtures/junit](tests/fixtures/junit), written by
Vitest, Pester, pytest, Playwright and Maven Surefire, which CI checks on every change:

> **junit-examples**: 11 of 25 items done (44%). Catalog `tests/fixtures/junit/catalog.yml`, 5
> JUnit reports with 25 tests.
>
> | Area           | Done | Items | Progress | Dropped |
> | -------------- | ---: | ----: | -------: | ------: |
> | Vitest         |    2 |     5 |      40% |       0 |
> | Pester         |    2 |     4 |      50% |       0 |
> | pytest         |    2 |     6 |      33% |       1 |
> | Playwright     |    2 |     5 |      40% |       0 |
> | Maven Surefire |    3 |     5 |      60% |       0 |

Below the table, a folded list gives the 14 items not done with their reasons, for example:

> | Item                                        | Area       | Why                                                    |
> | ------------------------------------------- | ---------- | ------------------------------------------------------ |
> | `vitest.list` List users                    | Vitest     | failed: "users &gt; lists users in pages @vitest.list" |
> | `playwright.history` Show the order history | Playwright | no test is tagged @playwright.history                  |
> | `pytest.removed` A test that was deleted    | pytest     | not in any report: "test_removed"                      |

It ends with the tags that match no item and the number of tests that passed only after a retry.

### Progress map and report

Next to the badges, each run writes `progress.svg`, a map of the whole catalog, and
`progress.html`, a report with the detail. This is the map for the same example reports:

<img src="docs/images/progress-map.svg" alt="Progress map of the example reports: Vitest 2 of 5 done, Pester 2 of 4, pytest 2 of 6 with one item dropped, Playwright 2 of 5, Maven Surefire 3 of 5; failed items are red squares with a cross.">

<sub>Drawn by the action from the example reports in [tests/fixtures/junit](tests/fixtures/junit);
a snapshot test keeps this file in step with the code.</sub>

- **The map** has one row per area and one square per item: green when done, red with a cross
  when a test failed (the cross tells them apart without colour), an outline when it is not done
  yet, and struck through when dropped. It draws its own background, because an image in a
  README follows the system's light or dark theme, not GitHub's. Its title says the result in
  words for screen readers, and its description lists what is not done in each area.
- **The report** is one page with no scripts and nothing loaded from elsewhere. For each item it
  gives its result and its tests. Failures always show; when an item has more than five tests,
  the ones that pass are folded under a summary such as "27 tests: 27 passed". A test links to
  its file in the repository, at the commit of the run, when its classname is a path to a file
  that exists (Vitest and Pester write the file's path; pytest writes a module name, so its tests
  are shown without a link). Tags that match no item are listed at the end.

### History

With the `history` input, the action reads the `history.json` that an earlier run wrote, adds
this run's point and writes, next to the badges ([ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)):

- **`history.json`**: the points in time order, one per line. Each says when it was recorded (UTC),
  for which commit, and which items were done in each area, so two points can be compared item by
  item.
- **`history.svg`**: a chart with two lines, items done and items in the catalog, so a catalog
  that grows does not look like lost work. Each line holds its value until the next point, time
  is to scale, and the legend gives the latest values.
- **`history.html`**: the chart, a table of areas with their change over the last 7 days, and a
  table of points that says which items became done, or stopped being done, at each one.
- **`history-badge.svg`**: items done now minus items done at the most recent point at least 7
  days older.

This is the chart for an example history of four points ([tests/fixtures/history](tests/fixtures/history)),
and the badge in its four forms: a gain, a drop, a history younger than 7 days, and a single point:

<img src="docs/images/history-chart.svg" alt="Example history chart: items done go from 3 to 6 between 16 and 27 November, and items in the catalog from 12 to 15.">

<p>
  <img src="docs/images/badges/history-gain.svg" alt="Badge: 7 days to 2026-11-30, +3 done, green">
  <img src="docs/images/badges/history-loss.svg" alt="Badge: 7 days to 2026-11-30, -1 done, red">
  <img src="docs/images/badges/history-since.svg" alt="Badge: since 2026-11-28, +2 done, green">
  <img src="docs/images/badges/history-none.svg" alt="Badge: 7-day change, 1 point so far, grey">
</p>

<sub>Drawn by the action's own code from fixed example histories; snapshot tests keep these files
in step with the code.</sub>

The rules:

- **Only a push to the default branch adds a point.** A pull request, a scheduled run or a push to
  another branch draws the history without changing it, so a pull request shows the history as it
  is on `main`.
- **One point per commit.** Re-running a workflow on the same commit replaces that commit's
  numbers and keeps its time.
- **A history that cannot be read is never overwritten.** Broken JSON, a file that does not match
  the schema, points out of order, two points for one commit, or a file from a newer version of
  the action: the step fails before writing anything. No file at all starts a new history, with a
  warning in case the path is wrong.
- **The 7-day badge counts items, not the percentage**, so adding items to the catalog does not
  turn it red. A drop is shown as a negative number. The 7 days end at the newest point, the last
  push, and the label says so ("7 days to 2026-11-30"): the badge is only redrawn on a push, so a
  project that stopped does not keep showing an old week as this one. When the history is younger
  than 7 days the badge compares with its first point and says "since" that day; with a single
  point it says "1 point so far".

The action does not fetch or push anything: the workflow gives it the previous `history.json` and
publishes the new one. With the `gh-pages` branch, fetch it before the action:

```yaml
- name: Fetch the published history
  run: |
    set -euo pipefail
    mkdir -p previous
    # 2 means there is no gh-pages branch yet. Any other failure (no network,
    # a GitHub error) must stop the job: treated as "no branch", it would start
    # a new history and the publish step would replace the old one.
    status=0
    git ls-remote --exit-code --heads origin gh-pages > /dev/null || status=$?
    case "$status" in
      0) git fetch -q --depth=1 origin gh-pages
         # Only if the file exists: an empty file would be an unreadable history.
         if [ -n "$(git ls-tree --name-only FETCH_HEAD history.json)" ]; then
           git show FETCH_HEAD:history.json > previous/history.json
         fi ;;
      2) echo "No gh-pages branch yet: a new history starts." ;;
      *) exit "$status" ;;
    esac
- uses: zxxdev/roadmap-badges@v1
  with:
    reports: reports/*.xml
    history: previous/history.json
```

Before publishing, check that the new `history.json` has at least as many points as the one you
fetched, as this repository's publish job does: it is the last guard against losing the history.
This repository's workflow does the same with more checks (below). If a site is published only
from an artifact, with no branch, download `history.json` from the published site instead; it is
served with a ten-minute cache, so two runs close together can start from the same file.

### Publishing on GitHub Pages

The action only writes files, so it needs no permissions. To publish them, this repository's CI
reads the history before the action runs and has two more jobs that run only on pushes to
`main`, after the checks pass
([ADR 0006](docs/adr/0006-publish-the-report-from-a-gh-pages-branch.md),
[ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)):

1. **checks** (read only): fetches `history.json` from `gh-pages` with git, which has no cache,
   notes which commit of the branch it read, and runs the action with it.
2. **publish** (`contents: write`): downloads the files that the action wrote and commits them to
   the `gh-pages` branch with plain git, which keeps a record of every publication; then it
   uploads them for Pages. It runs nothing from the repository or its dependencies. Before
   pushing, it stops if `gh-pages` has moved since the history was read, or if the new history has
   fewer points than the branch. It never force-pushes.
3. **deploy** (`pages: write`, `id-token: write`): deploys them with `actions/deploy-pages`. A
   push made with the workflow's token does not start a Pages build by itself.

Runs on `main` are never cancelled and run one at a time, so two runs cannot read and write the
history at once. The whole workflow is in [.github/workflows/ci.yml](.github/workflows/ci.yml).
In the repository's settings, Pages takes its source from "GitHub Actions". The site has the
badges at `<site>/badge.svg`, `<site>/badge-<area id>.svg` and `<site>/history-badge.svg`, the
map, the report, which is also the front page, and the history.

## The catalog: progress.yml

The catalog lists what the project sets out to do, in areas. Each item says how it is proved:

```yaml
# yaml-language-server: $schema=https://raw.githubusercontent.com/zxxdev/roadmap-badges/main/schema/progress.schema.json
project: my-service
areas:
  - id: api
    title: API
    items:
      - id: api.get-user
        title: Get a user by id
        evidence: junit # done when the tests tagged @api.get-user pass
      - id: api.export
        title: Export users to CSV
        evidence: junit
        tests: # for tests that cannot carry the tag in their name
          - name: exports every user
            classname: tests/export.test.ts
        dropped: Replaced by the reports area # leaves the total, stays visible
  - id: quality
    title: Quality
    items:
      - id: quality.line-coverage
        title: Tests run at least 80 % of the lines
        evidence: metric # done when the number in the file meets the target
        file: coverage/coverage-summary.json
        field: total.lines.pct
        min: 80
  - id: docs
    title: Documentation
    items:
      - id: docs.runbook
        title: Runbook reviewed by the on-call team
        evidence: manual # only for what no test can check
        done: false
```

| Field                      | Rule                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `project`                  | The project's name. Required.                                                                                                                           |
| `areas[].id`, `items[].id` | Lowercase letters and digits joined by `.` or `-`. Area ids are unique; item ids are unique across the whole file.                                      |
| `areas[].items`            | The area's items. An area needs `items`, `openapi` or both.                                                                                             |
| `areas[].openapi`          | Optional: an OpenAPI specification inside the repository; each operation becomes an item ([OpenAPI](#areas-from-an-openapi-specification)).             |
| `title`                    | Required, not empty.                                                                                                                                    |
| `evidence`                 | `junit` (proved by tests), `metric` (a number and its target) or `manual` (decided by `done`). Required: there is no default.                           |
| `tests`                    | Optional, `junit` items only: tests chosen by `name` and, if needed, `classname`.                                                                       |
| `file`, `field`            | Required for `metric` items, and only for them: the JSON file, inside the repository, and the keys to the number ([Metrics](#metrics-from-json-files)). |
| `min`, `max`               | `metric` items only, at least one of them: the lowest and the highest value that count as done, both included.                                          |
| `done`                     | Required for `manual` items, and only for them: `true` or `false`.                                                                                      |
| `dropped`                  | Optional: why the item was dropped. It leaves the total but stays in the file and the report.                                                           |
| `badges.thresholds`        | Optional: badge colours, as `from` (a whole percentage, the first one 0, then increasing) and `color` ([Badges](#badges)).                              |

Unknown fields are errors, so a misspelt field cannot be ignored silently. When the catalog is
not valid, the step fails and lists every problem at once, with its line, column and field, in
the log and in the job summary. In a pull request they also show as annotations on their lines
(GitHub shows up to 10 per step):

```text
Error: tests/fixtures/catalogs/invalid.yml:10:19 areas[0].items[0].evidence: must be "junit", "metric" or "manual", not "junti"
Error: tests/fixtures/catalogs/invalid.yml:11:13 areas[0].items[1].id: must be lowercase letters and digits, joined by single "." or "-" (for example "api.get-user")
Error: tests/fixtures/catalogs/invalid.yml:14:9 areas[0].items[2].title: missing required field
Error: tests/fixtures/catalogs/invalid.yml:16:15 areas[0].items[2].done: must be true or false, not "yes"
Error: roadmap-badges: the catalog at tests/fixtures/catalogs/invalid.yml has 4 problems.
```

That is the output for [tests/fixtures/catalogs/invalid.yml](tests/fixtures/catalogs/invalid.yml),
an example CI runs the action on in every change. The file is read as YAML 1.2, so `yes` is text,
not `true`.

**Editor support.** [`schema/progress.schema.json`](schema/progress.schema.json) is a JSON Schema
generated from the same rules the action applies. With the first line of the example above, VS
Code (with the YAML extension) and JetBrains IDEs autocomplete fields and flag mistakes while you
type. The action still has the last word: the JSON Schema cannot check that ids are unique.

This repository measures itself with its own [progress.yml](progress.yml): CI runs the action
on it with the Vitest report of its own tests and the coverage summary that Vitest writes.

## Linking tests to items

An item with `evidence: junit` is **done only when at least one test is linked to it and all its
linked tests pass**. Otherwise it is not done, with the most serious reason: a test failed or
ended in an error, a test named in `tests` is in no report, a test was skipped, or no test is
linked at all. Deleting, skipping or mistyping a test can only lower the number
([ADR 0003](docs/adr/0003-an-item-is-done-only-when-its-tests-pass.md)).

There are two ways to link a test to an item, and an item can use both:

- **A tag in the test's name**: `@` followed by the item's id, such as
  `it("returns 404 for an unknown user @api.get-user")`. The id is compared whole, so a test
  tagged `@api.get-all` does not link to `api.get`. A tag that matches no item is usually a
  typo: it is a warning, or an error with `strict: true`.
- **A selector in the catalog** (`tests:`), with the test's `name` exactly as the report has it
  and, if two tests share it, its `classname`. For tests that cannot be renamed.

When the same test appears more than once (two reports, or a retry), a failure in any run
counts; otherwise a pass counts over a skip, so a Windows-only test that is skipped on Linux
and passes on Windows proves its item. Percentages are rounded down, so 100 % means everything
is done, and an area with nothing to count has no percentage.

Each tool writes JUnit in its own way. What to know about the common ones, from the
[example reports](tests/fixtures/junit) that [generate.sh](tests/fixtures/junit/generate.sh)
writes with the real tools:

| Tool           | How to get JUnit XML                                                                           | Test name in the report                                                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest         | `--reporter=junit --outputFile.junit=reports/junit.xml`                                        | `describe > test`, so a tag anywhere in the test's title works                                                                                                                                                         |
| Pester         | `TestResult.Enabled = $true` and `TestResult.OutputFormat = 'JUnitXml'` (the default is NUnit) | `Describe.It`: put the tag in the `It` text. At the end of a `Describe` it would run into the dot before the test's name and become part of the id                                                                     |
| pytest         | `--junitxml=reports/pytest.xml`                                                                | the function name, which cannot hold `@`: use a selector, or the id of a single `parametrize`, such as `ids=["@api.get"]`. Stacked `parametrize` ids are joined with `-`, which would become part of the id            |
| Playwright     | `--reporter=junit` with `PLAYWRIGHT_JUNIT_OUTPUT_NAME=reports/playwright.xml`                  | `describe › test`: put the tag in the title. A tag given as an option (`{ tag: "@api.get" }`) is not written to the report. A test that passed on a retry is reported as passed, with no mark                          |
| Maven Surefire | `mvn test` writes `target/surefire-reports/TEST-*.xml`                                         | the method name by default; with `usePhrasedTestCaseMethodName` the `@DisplayName`, which can hold the tag ([how](docs/examples.md#maven-surefire-junit-5)). A test that passed on a rerun is read as passed and flaky |

A complete workflow for each of them is in [Workflows for common test tools](docs/examples.md).

## Metrics from JSON files

Some goals are numbers: line coverage, a benchmark, the accuracy of a model. An item with
`evidence: metric` reads one number from a JSON file that your build writes, and is **done when
the number meets its target** ([ADR 0008](docs/adr/0008-judge-metric-items-by-a-number-and-a-target.md)):

- `file`: the JSON file, relative to the repository root, with `/` between folders. It cannot
  leave the repository: absolute paths, drive letters, `\` and `..` are errors in the catalog.
- `field`: the keys down to the number, joined by dots, such as `total.lines.pct`. A whole number
  picks an entry of a list (`runs.0.accuracy`). Only keys the file itself holds are followed.
- `min`, `max`: the target, at least one of them. Both ends are included: with `min: 80`,
  exactly 80 is done.

What each case gives:

| Case                                               | Result                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| The number meets the target                        | Done                                                                         |
| The number misses it                               | "Target missed", such as `75 is below the minimum of 80`                     |
| No number at the field (missing key, text, `null`) | "No value", with a warning: usually a typo in the field                      |
| The file is missing, or is not valid JSON          | The step fails before writing anything, like a reports pattern with no match |

For coverage, Vitest and Jest (Istanbul) write `coverage/coverage-summary.json` with the
`json-summary` reporter; its `total` holds `lines`, `statements`, `functions` and `branches`,
each with a `pct`. With Vitest:

```yaml
- run: >-
    npx vitest run --coverage.enabled --coverage.reporter=json-summary
    --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
- uses: zxxdev/roadmap-badges@v1
  if: ${{ !cancelled() }}
  with:
    reports: reports/*.xml
```

The report shows each metric's value, its target and where it was read from. This repository
uses one to check its own line coverage, and CI runs the action on
[example metric files](tests/fixtures/metrics) with the result worked out by hand.

## Areas from an OpenAPI specification

An API's specification already lists what it sets out to do. An area with `openapi` takes **one
item per operation** from it, so an operation added to the specification shows up as an item that
is not done until a test proves it
([ADR 0009](docs/adr/0009-make-items-from-the-operations-of-an-openapi-specification.md)):

```yaml
areas:
  - id: pets
    title: Pets API
    openapi: openapi.yaml # YAML or JSON: OpenAPI 3.0, 3.1, 3.2 or Swagger 2.0
    items: # optional
      - id: pets.delete-pet # the id of an operation: this item takes its place
        title: Delete a pet
        evidence: junit
        dropped: Not offered in the first version
```

Each operation's item is proved by tests, linked by tag like any other item:

| Operation in the specification             | Item id                | Title                                       |
| ------------------------------------------ | ---------------------- | ------------------------------------------- |
| `GET /pets`, `operationId: listPets`       | `pets.list-pets`       | `GET /pets: List all pets` (with a summary) |
| `POST /pets`, `operationId: createPet`     | `pets.create-pet`      | `POST /pets`                                |
| `GET /pets/{petId}`, without `operationId` | `pets.get-pets-pet-id` | `GET /pets/{petId}`                         |

So a test named `lists pets @pets.list-pets` proves the first one. The id is the area's id, a dot
and the `operationId` in lowercase words; without an `operationId`, the method and the path. An
item written by hand in the same area with the id of an operation takes its place, in the same
position: that is how an operation is dropped, decided by hand, or linked to tests by name. The
area's other items follow the operations.

The step fails before writing anything, with the file, line and column, when the count could
otherwise be wrong without anyone noticing: the specification is missing, does not parse or is
not OpenAPI; two operations would get the same id (give one an `operationId`); an id would be
longer than 64 characters or is used by another area; a method is written in uppercase, which
OpenAPI does not read as a method, or `query` is used before OpenAPI 3.2; or a path item has a
`$ref` to another file. A `$ref` to a
path item in the same file, such as `#/components/pathItems/pet`, is followed. A specification
with no operations is a warning.

Renaming an `operationId` renames its item: the tests' tags must change too, and the old tag
shows as one that matches no item. The report says which specification each area comes from and
links to it. CI runs the action on [two example specifications](tests/fixtures/openapi), one in
YAML and one in JSON, with the result worked out by hand.

## How it works

```mermaid
flowchart LR
  A[progress.yml] --> R[roadmap-badges]
  O[OpenAPI specification] --> R
  B[JUnit XML reports] --> R
  C[metric JSON files] --> R
  R --> S[job summary]
  R --> D[SVG badges]
  R --> P[progress map and report]
  H0[previous history.json] --> R
  R --> H[history, chart, page and 7-day badge]
  P --> W[GitHub Pages, from the workflow]
  H --> W
  W -. next run .-> H0
```

The dotted loop is the workflow, not the action. The code is in these parts:

- `src/catalog/`: the catalog's rules, written once with [zod](https://zod.dev/)
  (`schema.ts`), and the reader (`parse.ts`), which parses the YAML with
  [`yaml`](https://eemeli.org/yaml/). zod says which field is wrong; the YAML document, which
  keeps each node's position, says on which line and column. `openapi.ts` reads the operations of
  an OpenAPI specification with the same parser and adds an item for each one to its area.
- `src/evidence/junit.ts`: turns any tool's JUnit XML into a flat list of test cases. It walks
  the whole tree (suites can be nested), counts the `<testcase>` elements instead of trusting the
  totals some tools write, and parses with [sax](https://github.com/isaacs/sax-js) in strict
  mode ([ADR 0004](docs/adr/0004-read-junit-reports-with-sax.md)).
- `src/evidence/metric.ts`: finds the number at a metric's field in a parsed JSON file and
  compares it with the target, as pure functions; `main.ts` reads and parses each file once.
- `src/evidence/evaluate.ts`: links tests to items and decides which items are done. It is a
  pure function of the catalog, the test cases and the parsed metric files, with no files or
  clock, so the rule is where most of the tests are.
- `src/badges/`: draws the badges as SVG text, with no drawing library
  ([ADR 0005](docs/adr/0005-draw-badges-by-hand-with-font-metrics.md)). Each box is as wide as
  its text, measured with the advance widths of DejaVu Sans, which `scripts/font-widths.ts` reads
  from the font file into `font.ts`; the text is escaped, and its colour, white or near-black,
  is chosen by WCAG contrast.
- `src/report/`: the progress map (`map.ts`), drawn like the badges, and the HTML report
  (`html.ts`). Every text in them is cleaned and escaped, and links to GitHub are built only from
  checked parts (`links.ts`): the variables GitHub sets, and test file paths that are relative,
  without `..`, and exist in the repository.
- `src/history/`: the history file's rules and its strict reader, with migrations between
  versions (`schema.ts`); recording a point, deciding which runs record one, and the 7-day change
  (`record.ts`), all pure functions that get the time as a parameter; and the chart, the page and
  the badge (`chart.ts`, `page.ts`, `badge.ts`), drawn and escaped like the report.
- `src/main.ts`: the steps of a run, which talk to the runner only through a small `Runner`
  interface, so tests pass a fake one. The runner is also the only clock.
- `src/index.ts`: connects that interface to the real runner with
  [`@actions/core`](https://github.com/actions/toolkit/tree/main/packages/core).

Rollup bundles them, with their dependencies, into `dist/index.js`, which is what GitHub runs.

## Decisions

- [0001](docs/adr/0001-bundle-the-action-with-rollup.md): TypeScript 6.0 bundled by Rollup into a
  committed `dist/index.js`, on Node 24, with CI checking that the bundle matches the source.
- [0002](docs/adr/0002-validate-the-catalog-with-zod-and-yaml.md): the catalog's rules in zod,
  positions from `yaml`, a generated JSON Schema; explicit evidence, unique ids, unknown fields
  are errors, and a missing or invalid catalog fails the step.
- [0003](docs/adr/0003-an-item-is-done-only-when-its-tests-pass.md): an item is done only when
  its linked tests exist and pass; a missing, skipped or failed test means not done.
- [0004](docs/adr/0004-read-junit-reports-with-sax.md): JUnit reports are parsed with sax in
  strict mode, which never expands DOCTYPE entities or loads external ones.
- [0005](docs/adr/0005-draw-badges-by-hand-with-font-metrics.md): badges are drawn by hand as
  SVG, sized with widths read from a font file, with escaped text, accessible titles and colours
  chosen for contrast.
- [0006](docs/adr/0006-publish-the-report-from-a-gh-pages-branch.md): the published report is
  kept in a `gh-pages` branch, as a record, and deployed with the Pages actions, by two jobs with
  only the permissions each needs.
- [0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md): the history is a JSON
  file in the Pages branch; the action computes it and the workflow publishes it; only pushes to
  the default branch add points, and a file that cannot be read is never overwritten.
- [0008](docs/adr/0008-judge-metric-items-by-a-number-and-a-target.md): metric items read one
  number by dotted keys, with an inclusive target; no number means not done, and a missing or
  broken file fails the step.
- [0009](docs/adr/0009-make-items-from-the-operations-of-an-openapi-specification.md): an area can
  take one item per operation of an OpenAPI specification, read with the same YAML parser; a
  hand-written item with the same id takes its place, and anything that could change the count
  silently, such as a clash of ids or a `$ref` to another file, fails the step.

## Quality

On every pull request and push to `main`, CI:

- checks formatting (Prettier), lints with type-aware rules (typescript-eslint) and type checks;
- runs the unit tests (Vitest) with line coverage, including one that fails if `schema/progress.schema.json` no
  longer matches the rules in the source, and snapshot tests that compare each badge with a
  committed file (the example badges and the map on this page are those files), and the report
  for the example reports and for hostile text;
- rebuilds `dist/index.js` and `dist/licenses.txt` and fails if they differ from the committed
  ones;
- runs the action itself from the checkout: on this repository's catalog with the report of its
  own tests and its coverage summary, in strict mode; on the example reports from Vitest, Pester,
  pytest, Playwright and Maven Surefire, the example metric files and the example OpenAPI specifications, checking the
  results worked out by hand; and on an invalid catalog, a missing one, a pattern with no reports,
  a missing metric file, a missing OpenAPI specification and a misspelt tag in strict mode,
  checking that each fails, and that the examples get one
  badge per area plus the overall one, the map, the report and the history; on an example
  history, checking that only a push to `main` adds a point; and on a broken history, checking
  that the step fails and writes nothing;
- uploads what the action wrote for this repository as the `report` artifact of the run and, on
  `main`, publishes it on GitHub Pages;
- audits dependencies, and CodeQL analyses the source and the workflows.

On each release, every week and by hand, the
[Published action](.github/workflows/published.yml) workflow runs `zxxdev/roadmap-badges@v1`
the way another repository does, from what GitHub serves under the tag, and checks its result on
the example reports.

The badges, the map and the history at the top are this repository's own, drawn by the action in
that CI run and published on GitHub Pages; nobody types the number. They change only when a push
to `main` passes CI.

The history's rules are tested as pure functions with a fixed clock: two runs on different
commits give two points in order, the same commit gives one, a pull request adds none, a broken
or newer file fails without being written, and the 7-day badge handles a young history, a single
point, a drop and a growing catalog.

## Development

Requirements: Node.js 24 or later and pnpm 12.

```sh
pnpm install --frozen-lockfile
pnpm all      # format check, lint, type check, tests and bundle
```

```text
action.yml                    inputs, outputs and the file GitHub runs
progress.yml                  this repository's own catalog
src/catalog/                  catalog rules (zod), reader (yaml) and OpenAPI operations
src/evidence/                 JUnit reader (sax) and the rule that decides what is done
src/badges/                   SVG badges: text, colours, drawing; font.ts is generated
src/report/                   progress map, HTML report, links and the words for each result
src/history/                  history file (schema, migrations), points, chart, page, 7-day badge
src/main.ts, src/index.ts     the run, and its connection to the runner
scripts/font-widths.ts        reads glyph widths from a TrueType font into src/badges/font.ts
tests/                        Vitest tests
tests/__snapshots__/          expected output of the edge cases and of the example report
tests/fixtures/junit/         example reports from real tools, their sources and generate.sh
tests/fixtures/history/       an example history, a broken one and one from a newer version
tests/fixtures/openapi/       example OpenAPI specifications, their catalog and a JUnit report
docs/images/                  expected SVG of the README examples (snapshot files)
schema/progress.schema.json   generated JSON Schema (committed, do not edit)
dist/index.js                 generated bundle (committed, do not edit)
dist/licenses.txt             licences of the bundled packages (generated with the bundle)
docs/adr/                     decision records
docs/examples.md              a complete workflow for each common test tool
CHANGELOG.md                  what changed in each version
```

The example reports are regenerated with `tests/fixtures/junit/generate.sh`, one tool or all of
them: it needs PowerShell 7 with Pester, Python 3 with pytest, and Java 21 or later with Maven
for those reports; CI uses the committed files. How a version is released is in
[CONTRIBUTING.md](CONTRIBUTING.md#releasing).

After changing `src/catalog/schema.ts` or how the badges, the map or the report are drawn, run
`pnpm test -u` to regenerate the JSON Schema and the snapshots, and look at the changed files before committing: a
snapshot accepted without looking proves nothing. `pnpm font-widths` regenerates the width table;
it needs DejaVu Sans installed (`fonts-dejavu-core` on Debian and Ubuntu).

More in [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

The action runs inside other people's workflows, so it asks for no permissions of its own and has
four runtime dependencies: `@actions/core`, `zod`, `yaml` and `sax`, the last three with no
dependencies of their own. Their licences are in `dist/licenses.txt`, next to the bundle.
Dependencies wait 7 days after release before pnpm installs them, install scripts are blocked,
and third-party actions in this repository's workflows are pinned by commit SHA.

The catalog is read as data only: YAML tags cannot run code, repeated keys are rejected, and alias
expansion is capped so a small file cannot blow up in memory. Test reports are untrusted XML:
entities declared in a DOCTYPE are never expanded ("billion laughs") and external entities are
never loaded (XXE); both are refused with an error, and tests check it. Text from the catalog and
from test names is escaped before it goes into the job summary. In the badges, catalog text is
put on one line, stripped of characters that XML forbids and of invisible formatting characters
(such as the one that draws text backwards), cut to 40 characters and escaped, and
colours must be `#rgb` or `#rrggbb`, so a catalog cannot add markup or scripts to an SVG; tests
parse the output of hostile titles to check it. The map is drawn the same way. The HTML report
cleans and escapes every text from the catalog and the reports, and its Content Security Policy
allows no scripts, fonts or requests to other sites, so even a mistake in escaping could not run
code in a reader's browser. Links in it are built only from values that GitHub sets and that
match what GitHub would set, and from test file paths that are relative, have no `..` and exist
in the repository; each part of a path is URL-encoded.

Metric files are read only at paths the catalog's rules allow: relative, inside the repository,
without `..`. They are parsed with `JSON.parse`, a file over 50 MB is refused unparsed, and the
field only follows the file's own keys, never inherited ones such as `constructor`.

OpenAPI specifications are read the same way: the catalog's path must be relative, without `..`,
and the file is parsed as data, with alias expansion capped; a file of more than 20 million
characters is refused before it is parsed. The action follows a `$ref` only to a path item in the
same file, never to another file or a URL, so it makes no requests. Like metric files, the path is
not resolved further: a symbolic link committed in the repository is followed. Summaries from the
specification are escaped like any other title.

The history file is read as data with `JSON.parse` and checked against its schema; a file over 50
MB is refused unread. The history page and chart are built like the report: every text from the
catalog is cleaned and escaped, the page has the same Content Security Policy, and commit links
use only ids the schema has checked to be hexadecimal.

In this repository's workflow, only the publish job can write to the repository, and it runs
nothing from the repository or its dependencies; its token cannot push to `main`, which requires
a pull request. It never force-pushes to `gh-pages`. To report a vulnerability, see
[SECURITY.md](SECURITY.md).

## Limitations and roadmap

Today it computes the progress, shows it in the job summary, and writes the badges, the map and
the report into a folder; publishing them is up to the workflow, as this repository does. Known
limits:

- Reports are read as UTF-8. The example reports cover Vitest, Pester, pytest, Playwright and
  Maven Surefire; other tools that write JUnit XML should work, but no report of theirs is
  tested.
- Playwright does not mark a test that passed on a retry, so it counts as a plain pass. Surefire
  does, and the summary counts those tests, but a flaky pass still proves its item.
- A test that passes without checking anything still proves its item. No rule based on test
  results can see that; the catalog and the tests are in the repository for anyone to read.
- Tags are lowercase, like ids. A tag typed with capitals (`@Api.get`) is not read as a tag at
  all, so `strict` does not catch it; its item shows as having no test.
- Badge widths are measured for Latin letters (up to U+017F). Other characters, such as CJK or
  emoji, count as one em each, so their box is wider than needed.
- The action does not delete old badges: when an area is removed or renamed, its badge file stays
  in the `output` folder until someone deletes it. (This repository's publish job replaces the
  whole site each time, so its old badges do disappear.)
- The report links to a test's file, not to the line: JUnit reports do not say where a test is.
  Tests whose classname is not a file path, such as pytest's module names, get no link. The file
  is looked for from the step's working directory, which should be the repository's root; a file
  that exists there but is not committed (generated by the build) gets a link that leads nowhere.
- The report shows the map with `<img src="progress.svg">`, and its Content Security Policy only
  allows images from the same site. Opened from a downloaded artifact (`file://`), some browsers
  block the map; the tables below it say the same. The history page does the same with its chart.
- Points are recorded only on pushes to the default branch; there is no input to record another
  branch. Nothing trims the history yet: it warns above 10,000 points.
- With three pushes to `main` in quick succession, the middle run is cancelled by the concurrency
  group and records no point ([ADR 0007](docs/adr/0007-keep-the-history-as-json-in-the-pages-branch.md)).
  If that run is re-run later, its point is recorded with the time of the re-run.
- The history knows items by id. Renaming an item's id looks like one item stopping being done and
  another becoming done.
- A metric's field cannot reach a key that contains a dot, such as the per-file entries of a
  coverage summary; the `total` entry works. The action checks the number against its target,
  not how it was measured: the file and the step that writes it are in the repository to read.
- An OpenAPI area reads `paths` only: `webhooks`, callbacks and OpenAPI 3.2's
  `additionalOperations` give no items. A specification split over several files must be bundled
  into one first. The action does not validate the rest of the specification; a linter does that.

Planned, in order:

1. ~~The catalog: schema for `progress.yml`, clear errors with line and field, a JSON Schema for
   editors.~~ Done.
2. ~~Evidence: JUnit XML reports and the link between items and tests.~~ Done.
3. ~~Badges: SVG with accessible text.~~ Done.
4. ~~Progress map and HTML report, published on GitHub Pages with the badges.~~ Done.
5. ~~History in the Pages branch, with a chart and a 7-day badge.~~ Done.
6. ~~Metric items: a number from a JSON file and its target.~~ Done.
7. ~~A catalog area built from an OpenAPI specification.~~ Done.
8. ~~Version 1.0: examples from Playwright and Maven Surefire, a workflow for each common tool,
   and the release.~~ Done.
9. A comment on each pull request with how every percentage changes, and an option to fail CI
   when a percentage drops without the catalog growing.

## License

[MIT](LICENSE)
