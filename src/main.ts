/**
 * The action's logic, kept apart from the GitHub Actions toolkit so it can be
 * tested with a fake runner: index.ts passes the real one.
 *
 * It reads the catalog and the JUnit reports, decides which items are done,
 * draws the badges, the progress map and the HTML report, and reports the
 * progress of each area. With a history file, it also adds this run's point
 * and draws the history.
 */
import { normalize, posix } from "node:path";
import { buildBadges } from "./badges/build.js";
import {
  expandCatalog,
  MAX_SPEC_CHARS,
  readOperations,
  type Operation,
} from "./catalog/openapi.js";
import { formatError, parseCatalog } from "./catalog/parse.js";
import type { Catalog } from "./catalog/schema.js";
import { evaluate, type Evaluation, type Test } from "./evidence/evaluate.js";
import { parseJUnitReport, ReportError, type TestCase } from "./evidence/junit.js";
import { MAX_METRIC_CHARS } from "./evidence/metric.js";
import { HISTORY_BADGE_FILE, renderHistoryBadge } from "./history/badge.js";
import { CHART_FILE, renderChart, summaryWords } from "./history/chart.js";
import { HISTORY_PAGE_FILE, renderHistoryPage } from "./history/page.js";
import { pointFromEvaluation, recentChange, recordPoint, shouldRecord } from "./history/record.js";
import {
  emptyHistory,
  HISTORY_FILE,
  LARGE_HISTORY,
  parseHistory,
  serializeHistory,
  type History,
} from "./history/schema.js";
import { renderReport, REPORT_FILE } from "./report/html.js";
import { sourceFromEnv } from "./report/links.js";
import { MAP_FILE, progressWords, renderMap } from "./report/map.js";
import { plural, shorten, why } from "./report/status.js";

/** A place in a file, for annotations on the pull request. Line and column start at 1. */
export interface FileLocation {
  file: string;
  line: number;
  column: number;
}

/** What the action needs from the runner. */
export interface Runner {
  getInput(name: string): string;
  info(message: string): void;
  /** Logs a warning and, with a location, shows it on that line of the file. */
  warning(message: string, location?: FileLocation): void;
  /** Logs an error and, with a location, shows it on that line of the file. */
  error(message: string, location?: FileLocation): void;
  setOutput(name: string, value: string): void;
  /** Appends Markdown to the job summary shown on the workflow run's page. */
  addSummary(markdown: string): Promise<void>;
  /** The file's text, or undefined if there is no such file. */
  readFile(path: string): string | undefined;
  /** The files that match a glob pattern, sorted. */
  findFiles(pattern: string): string[];
  /** True if the path is a file, relative to the repository's root. */
  isFile(path: string): boolean;
  /** Writes a text file, creating its folder if needed. */
  writeFile(path: string, text: string): void;
  /** An environment variable, such as GITHUB_SHA, or undefined if it is not set. */
  getEnv(name: string): string | undefined;
  /** The current time: the only clock the action reads, so tests can set it. */
  now(): Date;
  setFailed(message: string): void;
}

export const DEFAULT_CATALOG = "progress.yml";
export const DEFAULT_OUTPUT = "roadmap-badges";

const HEADING = "### Roadmap Badges\n\n";

export async function run(runner: Runner): Promise<void> {
  try {
    const path = runner.getInput("catalog").trim() || DEFAULT_CATALOG;
    const strict = booleanInput(runner, "strict");
    const output = outputFolder(runner.getInput("output"));
    const patterns = runner
      .getInput("reports")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");

    const written = await readCatalog(runner, path);
    if (written === undefined) return;
    const expanded = await readOpenApi(runner, written);
    if (expanded === undefined) return;
    const { catalog, specifications } = expanded;
    describeCatalog(runner, path, catalog);
    for (const [file, operations] of specifications) {
      runner.info(`roadmap-badges: read ${plural(operations.length, "operation")} from ${file}.`);
      if (operations.length === 0) {
        const areas = catalog.areas.filter((area) => area.openapi === file).map((area) => area.id);
        runner.warning(
          `roadmap-badges: ${file} has no operations, so ${areas.length === 1 ? "the area" : "the areas"} ` +
            `${areas.join(", ")} ${areas.length === 1 ? "gets" : "get"} no items from it.`,
        );
      }
    }

    if (patterns.length === 0 && needsReports(catalog)) {
      const message =
        "roadmap-badges: the catalog has items proved by tests, but no reports were given. " +
        'Set the "reports" input to the JUnit XML files that your tests write.';
      runner.setFailed(message);
      await runner.addSummary(`${HEADING}${message.replace("roadmap-badges: t", "T")}\n`);
      return;
    }

    const reports = await readReports(runner, patterns);
    if (reports === undefined) return;

    const metrics = await readMetrics(runner, catalog);
    if (metrics === undefined) return;

    // Read before anything is written: a history that cannot be read fails the
    // step here, and the file is never overwritten.
    const historyPath = runner.getInput("history").trim();
    let history: History | undefined;
    if (historyPath !== "") {
      history = await readHistory(runner, historyPath);
      if (history === undefined) return;
    }

    const result = evaluate(catalog, reports.cases, metrics);
    for (const { tag, tests } of result.orphans) {
      const message = orphanMessage(tag, tests);
      if (strict) runner.error(message);
      else runner.warning(message);
    }
    // A field with no number is often a typo in the field, so it is worth a
    // warning; the item still counts as not done.
    for (const item of result.areas.flatMap((area) => area.items)) {
      if (item.status === "no-value") runner.warning(`roadmap-badges: ${item.id}: ${why(item)}.`);
    }

    if (patterns.length > 0) {
      runner.info(
        `roadmap-badges: read ${plural(result.tests.length, "test")} from ` +
          `${plural(reports.files, "report")}.`,
      );
    }
    if (metrics.size > 0) {
      runner.info(`roadmap-badges: read ${plural(metrics.size, "metric file")}.`);
    }
    runner.info(`roadmap-badges: ${progressWords(result)}.`);
    runner.setOutput("done", String(result.done));
    runner.setOutput("percent", result.percent === null ? "" : String(result.percent));

    const badges = buildBadges(catalog, result);
    for (const badge of badges) runner.writeFile(posix.join(output, badge.name), badge.svg);
    runner.writeFile(posix.join(output, MAP_FILE), renderMap(catalog, result));
    const source = sourceFromEnv((name) => runner.getEnv(name));
    runner.writeFile(
      posix.join(output, REPORT_FILE),
      renderReport(catalog, result, {
        source,
        isFile: (file) => runner.isFile(file),
        history: history !== undefined,
      }),
    );
    const folder = `${output.replace(/[\\/]+$/, "")}/`;
    runner.info(
      `roadmap-badges: wrote ${plural(badges.length, "badge")}, ${MAP_FILE} and ` +
        `${REPORT_FILE} to ${folder}.`,
    );
    runner.setOutput("output", output);

    let historyNote = "";
    if (history !== undefined) {
      historyNote = writeHistory(runner, { catalog, result, history, output, folder });
    }

    await runner.addSummary(
      summary(path, catalog, result, {
        reports: reports.files,
        metricFiles: metrics.size,
        specifications: specifications.size,
      }) +
        `\n${plural(badges.length, "badge")}, the progress map (${codeSpan(MAP_FILE)}) and ` +
        `the report (${codeSpan(REPORT_FILE)}) written to ${codeSpan(folder)}.\n` +
        historyNote,
    );

    if (strict && result.orphans.length > 0) {
      runner.setFailed(
        `roadmap-badges: ${plural(result.orphans.length, "tag")} in test names ` +
          `${result.orphans.length === 1 ? "matches" : "match"} no item, and "strict" is on.`,
      );
    }
  } catch (error) {
    runner.setFailed(error instanceof Error ? error.message : String(error));
  }
}

/** Reads and checks the catalog. On a problem it fails the step and returns undefined. */
async function readCatalog(runner: Runner, path: string): Promise<Catalog | undefined> {
  const text = runner.readFile(path);
  if (text === undefined) {
    runner.setFailed(
      `roadmap-badges: no catalog at ${path}. Create it, or set the "catalog" input to its path.`,
    );
    await runner.addSummary(`${HEADING}No catalog at ${codeSpan(path)}.\n`);
    return undefined;
  }

  const result = parseCatalog(text);
  if (!result.ok) {
    const lines = result.errors.map((error) => formatError(path, error));
    result.errors.forEach((error, index) => {
      runner.error(lines[index] ?? error.message, {
        file: path,
        line: error.line,
        column: error.column,
      });
    });
    const count = plural(result.errors.length, "problem");
    runner.setFailed(`roadmap-badges: the catalog at ${path} has ${count}.`);
    await runner.addSummary(
      `${HEADING}The catalog at ${codeSpan(path)} has ${count}:\n\n` +
        lines.map((line) => `- ${codeSpan(line)}`).join("\n") +
        "\n",
    );
    return undefined;
  }
  return result.catalog;
}

/** Logs what the catalog holds, with the items made from OpenAPI, and sets the outputs. */
function describeCatalog(runner: Runner, path: string, catalog: Catalog): void {
  const counts = countItems(catalog);
  runner.info(
    `roadmap-badges: read ${path} for ${catalog.project}: ` +
      `${plural(counts.areas, "area")}, ${plural(counts.items, "item")}` +
      (counts.dropped > 0 ? ` and ${String(counts.dropped)} dropped.` : "."),
  );
  runner.setOutput("areas", String(counts.areas));
  runner.setOutput("items", String(counts.items));
  runner.setOutput("dropped", String(counts.dropped));
}

/**
 * Reads the OpenAPI specification of every area that has one, once per file,
 * and adds an item for each operation (src/catalog/openapi.ts). A
 * specification that is missing or cannot be read, or operations whose items
 * would clash, fail the step: like a metric file, a quiet zero would hide the
 * mistake. On a problem it fails the step and returns undefined.
 */
async function readOpenApi(
  runner: Runner,
  catalog: Catalog,
): Promise<{ catalog: Catalog; specifications: Map<string, Operation[]> } | undefined> {
  const specifications = new Map<string, Operation[]>();
  const problems: { message: string; location?: FileLocation | undefined }[] = [];
  const tried = new Set<string>();
  for (const area of catalog.areas) {
    const file = area.openapi;
    if (file === undefined || tried.has(file)) continue;
    tried.add(file);
    let text: string | undefined;
    try {
      text = runner.readFile(file);
    } catch (error) {
      const reason = error instanceof Error ? firstLine(error.message) : String(error);
      problems.push({ message: `cannot read ${file}: ${reason}` });
      continue;
    }
    if (text === undefined) {
      problems.push({
        message: `no OpenAPI specification at ${file}, which the area ${area.id} reads`,
      });
      continue;
    }
    if (text.length > MAX_SPEC_CHARS) {
      problems.push({
        message: `${file} is larger than ${String(MAX_SPEC_CHARS / 1024 / 1024)} MB`,
      });
      continue;
    }
    const read = readOperations(text);
    if (read.ok) {
      specifications.set(file, read.operations);
      continue;
    }
    problems.push(...read.problems.map((problem) => located(file, problem)));
  }
  if (problems.length > 0) return failOpenApi(runner, problems);

  const expanded = expandCatalog(catalog, specifications);
  if (expanded.problems.length > 0) {
    return failOpenApi(
      runner,
      expanded.problems.map((problem) => located(problem.file, problem)),
    );
  }
  return { catalog: expanded.catalog, specifications };
}

/** A problem at a place in a specification, as "openapi.yaml:12:5 message". */
function located(
  file: string,
  { line, column, message }: { line: number; column: number; message: string },
): { message: string; location: FileLocation } {
  return {
    message: `${file}:${String(line)}:${String(column)} ${message}`,
    location: { file, line, column },
  };
}

/** Shows the problems with the specifications and fails the step. */
async function failOpenApi(
  runner: Runner,
  problems: readonly { message: string; location?: FileLocation | undefined }[],
): Promise<undefined> {
  for (const { message, location } of problems) {
    runner.error(`roadmap-badges: ${message}`, location);
  }
  const count = plural(problems.length, "problem");
  runner.setFailed(`roadmap-badges: ${count} with the OpenAPI specifications.`);
  await runner.addSummary(
    `${HEADING}${count} with the OpenAPI specifications:\n\n` +
      problems.map(({ message }) => `- ${codeSpan(message)}`).join("\n") +
      "\n",
  );
  return undefined;
}

/**
 * Reads every report that the patterns match. A pattern that matches nothing
 * is an error, not 0 %: a silent 0 % from a mistyped path is worse than a red
 * build. On a problem it fails the step and returns undefined.
 */
async function readReports(
  runner: Runner,
  patterns: readonly string[],
): Promise<{ cases: TestCase[]; files: number } | undefined> {
  const problems: string[] = [];
  const problem = (message: string, location?: FileLocation) => {
    problems.push(message);
    runner.error(`roadmap-badges: ${message}`, location);
  };

  // "reports/a.xml" and "./reports/a.xml" are the same file: read it once.
  const files: string[] = [];
  const seen = new Set<string>();
  for (const pattern of patterns) {
    const found = runner.findFiles(pattern);
    if (found.length === 0) problem(`no file matches the reports pattern ${pattern}`);
    for (const file of found) {
      if (seen.has(normalize(file))) continue;
      seen.add(normalize(file));
      files.push(file);
    }
  }

  const cases: TestCase[] = [];
  for (const file of files) {
    const text = runner.readFile(file);
    if (text === undefined) {
      problem(`cannot read ${file}`);
      continue;
    }
    try {
      const read = parseJUnitReport(text, file);
      if (read.length === 0) runner.warning(`roadmap-badges: ${file} has no test cases.`);
      cases.push(...read);
    } catch (error) {
      if (!(error instanceof ReportError)) throw error;
      const { line, column } = error;
      problem(error.message, line === undefined ? undefined : { file, line, column: column ?? 1 });
    }
  }

  if (problems.length === 0) return { cases, files: files.length };

  const count = plural(problems.length, "problem");
  runner.setFailed(`roadmap-badges: ${count} with the test reports.`);
  await runner.addSummary(
    `${HEADING}${count} with the test reports:\n\n` +
      problems.map((problem) => `- ${codeSpan(problem)}`).join("\n") +
      "\n",
  );
  return undefined;
}

/**
 * Reads and parses the JSON file of every metric item that counts, once per
 * file. A file that is missing or is not valid JSON fails the step, like a
 * reports pattern that matches nothing: the build that should write it did
 * not, or the path is wrong, and a quiet "not done" would hide that. On a
 * problem it fails the step and returns undefined.
 */
async function readMetrics(
  runner: Runner,
  catalog: Catalog,
): Promise<Map<string, unknown> | undefined> {
  const files = new Map<string, unknown>();
  const problems: string[] = [];
  const tried = new Set<string>();
  for (const item of catalog.areas.flatMap((area) => area.items)) {
    if (item.evidence !== "metric" || item.dropped !== undefined || tried.has(item.file)) continue;
    tried.add(item.file);
    let text: string | undefined;
    try {
      text = runner.readFile(item.file);
    } catch (error) {
      // A folder at that path, or a file too large for a string: a problem to
      // list with the others, not a crash.
      const reason = error instanceof Error ? firstLine(error.message) : String(error);
      problems.push(`cannot read ${item.file}: ${reason}`);
      continue;
    }
    if (text === undefined) {
      problems.push(`no metric file at ${item.file}, which ${item.id} reads`);
      continue;
    }
    if (text.length > MAX_METRIC_CHARS) {
      problems.push(`${item.file} is larger than ${String(MAX_METRIC_CHARS / 1024 / 1024)} MB`);
      continue;
    }
    try {
      // A byte order mark is not JSON, but some tools on Windows write one.
      files.set(item.file, JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text));
    } catch (error) {
      const reason = error instanceof Error ? firstLine(error.message) : String(error);
      problems.push(`${item.file} is not valid JSON: ${reason}`);
    }
  }
  if (problems.length === 0) return files;

  for (const problem of problems) runner.error(`roadmap-badges: ${problem}`);
  const count = plural(problems.length, "problem");
  runner.setFailed(`roadmap-badges: ${count} with the metric files.`);
  await runner.addSummary(
    `${HEADING}${count} with the metric files:\n\n` +
      problems.map((problem) => `- ${codeSpan(problem)}`).join("\n") +
      "\n",
  );
  return undefined;
}

function firstLine(message: string): string {
  return message.split("\n", 1)[0] ?? message;
}

/**
 * Reads the history that an earlier run wrote. No file means the first run, so
 * the history starts empty. A file that cannot be read, does not match the
 * schema or comes from a newer version fails the step and returns undefined,
 * before anything is written: losing the history would be worse than a red
 * build.
 */
async function readHistory(runner: Runner, path: string): Promise<History | undefined> {
  const text = runner.readFile(path);
  if (text === undefined) {
    // A warning, not a note: on a first run it is expected, but a mistyped
    // path or a fetch that failed quietly would start over, and publishing the
    // result would replace the real history.
    runner.warning(
      `roadmap-badges: no history at ${path}, so a new one starts. ` +
        "If there should be one, check the path and the step that fetches it before publishing.",
    );
    return emptyHistory();
  }
  const read = parseHistory(text);
  if (read.ok) {
    const points = read.history.points.length;
    runner.info(`roadmap-badges: read the history at ${path}: ${plural(points, "point")}.`);
    if (points > LARGE_HISTORY) {
      runner.warning(
        `roadmap-badges: the history at ${path} has ${plural(points, "point")}. ` +
          "It grows by one point per push to the default branch, and nothing trims it yet.",
      );
    }
    return read.history;
  }
  const lines = read.errors.map((error) => `${path}: ${error}`);
  for (const line of lines) runner.error(`roadmap-badges: ${line}`);
  const count = plural(read.errors.length, "problem");
  runner.setFailed(
    `roadmap-badges: the history at ${path} has ${count}. It was left as it is, and nothing was written.`,
  );
  await runner.addSummary(
    `${HEADING}The history at ${codeSpan(path)} has ${count}, so it was left as it is and ` +
      `nothing was written:\n\n${lines.map((line) => `- ${codeSpan(line)}`).join("\n")}\n`,
  );
  return undefined;
}

interface HistoryRun {
  catalog: Catalog;
  result: Evaluation;
  history: History;
  output: string;
  folder: string;
}

/**
 * Adds this run's point when it is a push to the default branch, then writes
 * the history, its chart, its page and the 7-day badge. Returns the lines for
 * the job summary.
 */
function writeHistory(
  runner: Runner,
  { catalog, result, history, output, folder }: HistoryRun,
): string {
  const decision = shouldRecord(
    (name) => runner.getEnv(name),
    (file) => runner.readFile(file),
  );
  let updated = history;
  let note: string;
  if (decision.record) {
    const point = pointFromEvaluation(result, decision.commit, runner.now());
    const recorded = recordPoint(history, point);
    updated = recorded.history;
    const commit = decision.commit.slice(0, 7);
    note = recorded.replaced
      ? `replaced the point for ${commit}, which a run on the same commit had recorded`
      : `added a point for ${commit}`;
  } else {
    note = `added no point: ${decision.reason}`;
  }
  runner.info(`roadmap-badges: history: ${note}.`);

  // Everything is drawn before the first file is written, so an error while
  // drawing never leaves a new history.json next to old pictures of it.
  const source = sourceFromEnv((name) => runner.getEnv(name));
  const files: [string, string][] = [
    [HISTORY_FILE, serializeHistory(updated)],
    [CHART_FILE, renderChart(catalog.project, updated)],
    [HISTORY_PAGE_FILE, renderHistoryPage(catalog, updated, { source })],
    [HISTORY_BADGE_FILE, renderHistoryBadge(catalog.project, updated)],
  ];
  for (const [name, text] of files) runner.writeFile(posix.join(output, name), text);
  runner.info(
    `roadmap-badges: wrote ${HISTORY_FILE}, ${CHART_FILE}, ${HISTORY_PAGE_FILE} and ` +
      `${HISTORY_BADGE_FILE} to ${folder}.`,
  );
  runner.setOutput("history-points", String(updated.points.length));
  runner.setOutput("history-recorded", String(decision.record));

  const recent = recentChange(updated);
  const change =
    recent === undefined
      ? ""
      : ` Items done ${recent.fullWindow ? `in the 7 days up to ${recent.latest.time.slice(0, 10)}` : `since ${recent.baseline.time.slice(0, 10)}`}: ` +
        `${recent.change > 0 ? "+" : ""}${String(recent.change)}.`;
  return (
    `\n**History**: ${summaryWords(updated)}. This run ${tableCell(note)}.${change} ` +
    `The history (${codeSpan(HISTORY_FILE)}), its chart, its page and the 7-day badge were ` +
    `written to ${codeSpan(folder)}.\n`
  );
}

/** Items that count towards the total, and dropped items, which do not. */
export function countItems(catalog: Catalog): { areas: number; items: number; dropped: number } {
  const all = catalog.areas.flatMap((area) => area.items);
  const dropped = all.filter((item) => item.dropped !== undefined).length;
  return { areas: catalog.areas.length, items: all.length - dropped, dropped };
}

/** True when some item that counts is proved by tests, so reports are needed. */
function needsReports(catalog: Catalog): boolean {
  return catalog.areas.some((area) =>
    area.items.some((item) => item.evidence === "junit" && item.dropped === undefined),
  );
}

/**
 * The "output" input: a folder inside the repository. An absolute path or a
 * ".." segment would write somewhere else, so they are refused.
 */
function outputFolder(input: string): string {
  const folder = input.trim() || DEFAULT_OUTPUT;
  const absolute = /^[\\/]/.test(folder) || /^[A-Za-z]:/.test(folder);
  if (absolute || folder.split(/[\\/]/).includes("..")) {
    throw new Error(
      `roadmap-badges: the "output" input must be a folder inside the repository, ` +
        `such as roadmap-badges, not "${folder}".`,
    );
  }
  return folder;
}

/** A true/false input, read like the toolkit's getBooleanInput. Empty means false. */
function booleanInput(runner: Runner, name: string): boolean {
  const value = runner.getInput(name).trim();
  if (["", "false", "False", "FALSE"].includes(value)) return false;
  if (["true", "True", "TRUE"].includes(value)) return true;
  throw new Error(`roadmap-badges: the "${name}" input must be true or false, not "${value}".`);
}

function orphanMessage(tag: string, tests: readonly Test[]): string {
  const first = tests[0];
  const where =
    first === undefined ? "" : ` in "${shorten(first.name)}" (${first.files.join(", ")})`;
  const more = tests.length > 1 ? ` and ${plural(tests.length - 1, "more test")}` : "";
  return `roadmap-badges: the tag @${tag}${where}${more} matches no item in the catalog. Is the id misspelt?`;
}

/** How many files of each kind the run read, besides the catalog. */
interface FilesRead {
  reports: number;
  metricFiles: number;
  specifications: number;
}

function summary(path: string, catalog: Catalog, result: Evaluation, read: FilesRead): string {
  const rows = result.areas.map(
    (area) =>
      `| ${tableCell(area.title)} | ${String(area.done)} | ${String(area.total)} | ` +
      `${area.percent === null ? "no items" : `${String(area.percent)}%`} | ${String(area.dropped)} |`,
  );
  const specifications =
    read.specifications === 0 ? "" : `, ${plural(read.specifications, "OpenAPI specification")}`;
  const metrics = read.metricFiles === 0 ? "" : `, ${plural(read.metricFiles, "metric file")}`;
  const files = `${specifications}${metrics}`;
  const source =
    read.reports === 0
      ? `Catalog ${codeSpan(path)}${files}, no test reports.`
      : `Catalog ${codeSpan(path)}${files}, ${plural(read.reports, "JUnit report")} with ${plural(result.tests.length, "test")}.`;

  let text =
    `${HEADING}**${tableCell(catalog.project)}**: ${progressWords(result)}. ${source}\n\n` +
    "| Area | Done | Items | Progress | Dropped |\n| --- | ---: | ---: | ---: | ---: |\n" +
    rows.join("\n") +
    "\n";

  const missing = result.areas.flatMap((area) =>
    area.items
      .filter((item) => item.status !== "done" && item.status !== "dropped")
      .map(
        (item) =>
          `| \`${item.id}\` ${tableCell(item.title)} | ${tableCell(area.title)} | ${tableCell(why(item))} |`,
      ),
  );
  if (missing.length > 0) {
    text +=
      `\n<details><summary>${plural(missing.length, "item")} not done</summary>\n\n` +
      "| Item | Area | Why |\n| --- | --- | --- |\n" +
      missing.join("\n") +
      "\n\n</details>\n";
  }

  const notes: string[] = [];
  if (result.orphans.length > 0) {
    const tags = result.orphans.map(({ tag }) => `\`@${tag}\``).join(", ");
    notes.push(`Tags that match no item: ${tags}.`);
  }
  const repeated = result.tests.filter((test) => test.runs > 1).length;
  if (repeated > 0) {
    notes.push(
      `${plural(repeated, "test")} ${repeated === 1 ? "appears" : "appear"} more than once; ` +
        "a failure in any run counts, and a pass counts over a skip.",
    );
  }
  const flaky = result.tests.filter((test) => test.flaky).length;
  if (flaky > 0) {
    notes.push(`${plural(flaky, "test")} passed only after a retry.`);
  }
  if (notes.length > 0) text += `\n${notes.map((note) => `- ${note}`).join("\n")}\n`;
  return text;
}

/** Text inside a code span: no backticks, and on one line. */
function codeSpan(text: string): string {
  return "`" + text.replaceAll("`", "'").replace(/\s+/g, " ") + "`";
}

/**
 * Catalog text inside a Markdown table cell: on one line, with the characters
 * that would end the cell, start HTML or format the text escaped.
 */
export function tableCell(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\\|*_`[\]$~]/g, (char) => `\\${char}`);
}
