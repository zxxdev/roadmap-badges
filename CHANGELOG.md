# Changelog

All notable changes to this action. Versions follow [semantic versioning](https://semver.org/);
see [Releasing](CONTRIBUTING.md#releasing).

## 1.0.0 - 2026-12-10

The first stable version. Workflows can use `zxxdev/roadmap-badges@v1`.

### The catalog

- `progress.yml` lists what a project sets out to do, in areas. It is checked with the same rules
  that generate [`schema/progress.schema.json`](schema/progress.schema.json), for editors, and
  every problem is reported with its line, column and field, also as annotations in pull requests.
- An area can take one item per operation from an OpenAPI specification (3.0, 3.1, 3.2 or
  Swagger 2.0, YAML or JSON).
- `dropped` items leave the total and stay visible with their reason.

### Evidence

- Items proved by tests (`evidence: junit`), linked by a tag in the test's name or by a selector
  in the catalog. An item is done only when its tests exist and all of them pass.
- JUnit XML from Vitest, Pester, pytest, Playwright and Maven Surefire, each checked against a
  report the real tool wrote; Surefire's reruns are read.
- Items proved by a number in a JSON file and its target (`evidence: metric`), such as line
  coverage.
- Manual items (`evidence: manual`), decided by their `done` flag.
- `strict: true` fails the step on a tag that matches no item.

### Outputs

- A job summary with the progress of each area and why each item is not done.
- An SVG badge for the whole catalog and one per area, with colour thresholds that a catalog can
  change, readable contrast and accessible text.
- A progress map (`progress.svg`) and an HTML report (`progress.html`) that links each test to its
  file.
- With the `history` input, a history kept as JSON (one point per push to the default branch), a
  chart, a page and a 7-day badge.
- Outputs for workflows: `areas`, `items`, `dropped`, `done`, `percent`, `output`,
  `history-points` and `history-recorded`.
