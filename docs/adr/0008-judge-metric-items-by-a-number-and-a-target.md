# 0008. Judge metric items by a number read from JSON and an inclusive target

- **Status:** accepted
- **Date:** 2026-12-07

## Context

Some goals are numbers, not tests: line coverage, a score, the accuracy of a classifier, a
latency. Tests cannot carry them, and a `manual` item would mean typing the result by hand, which
is what the action exists to avoid. Every tool that measures something can write a JSON file, so
the catalog needs a way to say "this number, in this file, must reach this value".

The same worries as for tests apply (docs/adr/0003): the rule must not reward a missing file, a
typo in the field or a step that did not run, and the catalog is untrusted input that names a
file to read.

## Options

1. **A JSONPath or JMESPath expression to find the number.** Powerful, but it needs a library
   (more code in the bundle, more supply chain), and filters and wildcards can return several
   values, which would then need a rule of their own.
2. **Keys joined by dots (`total.lines.pct`), with whole numbers picking list entries.** Covers
   coverage summaries and evaluation results, needs no library, and always names one value.
3. **Let the user's workflow extract the number and pass it as an input.** Moves the problem to
   shell scripts in every repository, and the catalog would no longer say where its numbers come
   from.

## Decision

Option 2. In detail:

- A `metric` item has `file`, `field` and at least one of `min` and `max`. Both ends are
  included: with `min: 80`, exactly 80 is done. `min` above `max` is an error in the catalog.
- Done when the value meets the target. A value that misses it is "target missed", with the value
  and the bound in the reason. No number at the field (a missing key, text, null, a list) is "no
  value": not done, never unknown, and a warning, because it is usually a typo in the field.
- A metric file that is missing, or is not valid JSON, fails the step before anything is
  written, like a reports pattern that matches nothing: the build that should write it did not
  run, or the path is wrong, and a quiet "not done" would hide that. Dropped items' files are
  not read.
- `file` must be a relative path inside the repository: no drive letter, no leading `/`, no `\`,
  no empty, `.` or `..` parts. The rule is one regular expression, so the JSON Schema gives
  editors the same check.
- `field` only follows keys the file itself holds (`Object.hasOwn`), so `constructor` or
  `toString` cannot reach anything that is not in the JSON. Each file is read and parsed once,
  however many items use it.
- The report shows the value, the target and where it came from. The file is not linked: it is
  usually written by the build, so it is not in the repository at the run's commit.

## Consequences

- Removing the step that writes a metric fails the build instead of quietly lowering the number,
  and a typo in the field shows as a warning on the run.
- A key that contains a dot cannot be reached. Coverage summaries keyed by file path have that
  problem, but their `total` entry does not, and that is the one projects set targets on.
- A number is only as honest as the tool that wrote it: the action checks the target, not how
  the number was measured. A repository could write its own JSON with any value in it; the file
  and the step that writes it are in the repository for anyone to read, which is the same limit
  as a test that passes without checking anything.
- Two more statuses in the report and the summary. The map shows both as "not done", like a
  skipped test: a failure keeps its own colour for what needs looking at first.
