/**
 * The HTML report (progress.html): every item of the catalog with its result,
 * why it is not done, and the tests that prove it, each linked to its file.
 *
 * It is one self-contained page: the styles are inline and it loads nothing
 * but the progress map next to it. Everything in it that comes from the
 * catalog or the test reports is untrusted, so all of it is cleaned and
 * escaped, links are only built from checked parts (links.ts), and a Content
 * Security Policy forbids scripts, so even a mistake in escaping could not
 * run code in the reader's browser.
 */
import { cleanText, escapeXml } from "../badges/text.js";
import type { Catalog } from "../catalog/schema.js";
import type {
  AreaResult,
  Evaluation,
  ItemResult,
  ItemStatus,
  MetricResult,
  Test,
} from "../evidence/evaluate.js";
import { formatNumber, nearestBound, targetWords } from "../evidence/metric.js";
import { commitUrl, fileUrl, relativeFilePath, runUrl, type Source } from "./links.js";
import { MAP_FILE, progressWords } from "./map.js";
import { mapGroup, plural, STATUS_LABELS, TEST_STATUS_LABELS, why } from "./status.js";

/** The report's file name inside the output folder. */
export const REPORT_FILE = "progress.html";

/** Where people can find the action that wrote the report. */
const HOME = "https://github.com/zxxdev/roadmap-badges";

/**
 * No scripts, no fonts, no requests to other sites: only the inline styles and
 * images from the same folder. "base-uri" and "form-action" close the two
 * holes that "default-src" does not cover.
 */
export const CONTENT_SECURITY_POLICY =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export interface ReportOptions {
  /** The repository and commit, for links; without it the report has none. */
  source?: Source | undefined;
  /** True if a path is a file in the repository: only those get a link. */
  isFile: (path: string) => boolean;
  /** Links to the history page next to the report, when the run writes one. */
  history?: boolean | undefined;
}

/** Text from the catalog or a report, ready for the page: cleaned, cut and escaped. */
function h(text: string, max = 300): string {
  return escapeXml(cleanText(text, max));
}

export function renderReport(catalog: Catalog, result: Evaluation, options: ReportOptions): string {
  const project = h(catalog.project, 100);
  const dropped = result.areas.reduce((sum, area) => sum + area.dropped, 0);
  const { source } = options;

  const meta: string[] = [];
  if (source !== undefined) {
    meta.push(
      `From commit <a href="${escapeXml(commitUrl(source))}"><code>${source.sha.slice(0, 7)}</code></a>`,
    );
    const run = runUrl(source);
    if (run !== undefined) meta.push(`<a href="${escapeXml(run)}">workflow run</a>`);
  }
  const metricFiles = new Set(
    result.areas
      .flatMap((area) => area.items)
      .flatMap((item) =>
        item.metric !== undefined && item.status !== "dropped" ? [item.metric.file] : [],
      ),
  );
  // A catalog of metrics only reads no reports: "0 tests" would only confuse.
  if (result.tests.length > 0 || metricFiles.size === 0) {
    meta.push(`${plural(result.tests.length, "test")} in the reports`);
  }
  if (metricFiles.size > 0) meta.push(plural(metricFiles.size, "metric file"));
  if (options.history === true) meta.push('<a href="history.html">history</a>');

  const lead =
    `<strong>${escapeXml(progressWords(result))}</strong>` +
    (dropped > 0 ? `, and ${String(dropped)} dropped` : "") +
    ".";

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    '<meta name="referrer" content="no-referrer">',
    '<meta name="color-scheme" content="light dark">',
    `<title>${project} progress</title>`,
    `<style>${STYLE}</style>`,
    "</head>",
    "<body>",
    "<main>",
    "<header>",
    '<p class="eyebrow">Progress report</p>',
    `<h1>${project}</h1>`,
    `<p class="lead">${lead}</p>`,
    `<p class="meta">${meta.join(" · ")}</p>`,
    "</header>",
    `<figure class="map"><img src="${MAP_FILE}" alt="Progress map: one row per area and one square per item, coloured by its result. The tables below give the same information."></figure>`,
    areasTable(result),
    ...result.areas.map((area) => areaSection(area, options)),
    orphansSection(result),
    "</main>",
    `<footer>Made with <a href="${HOME}">roadmap-badges</a>. An item counts as done only when all its tests are in the reports and pass, or when its number meets the target.</footer>`,
    "</body>",
    "</html>",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n")
    .concat("\n");
}

function areasTable(result: Evaluation): string {
  const rows = result.areas.map((area) => {
    const percent = area.percent === null ? "–" : `${String(area.percent)}%`;
    const bar =
      area.percent === null
        ? ""
        : `<span class="bar" aria-hidden="true"><span style="width:${String(area.percent)}%"></span></span>`;
    return (
      `<tr><th scope="row"><a href="#area-${area.id}">${h(area.title, 100)}</a></th>` +
      `<td class="num">${String(area.done)}</td><td class="num">${String(area.total)}</td>` +
      `<td class="progress">${bar}<span>${percent}</span></td></tr>`
    );
  });
  return [
    '<section aria-labelledby="areas">',
    '<h2 id="areas">Areas</h2>',
    '<div class="scroll"><table class="areas">',
    '<thead><tr><th scope="col">Area</th><th scope="col" class="num">Done</th><th scope="col" class="num">Items</th><th scope="col">Progress</th></tr></thead>',
    `<tbody>${rows.join("")}</tbody>`,
    "</table></div>",
    "</section>",
  ].join("\n");
}

function areaSection(area: AreaResult, options: ReportOptions): string {
  const count =
    area.percent === null
      ? "no items to count"
      : `${String(area.done)} of ${String(area.total)} done · ${String(area.percent)}%`;
  const rows = area.items.map((item) => itemRow(item, options));
  return [
    `<section id="area-${area.id}" aria-labelledby="title-${area.id}">`,
    `<h2 id="title-${area.id}">${h(area.title, 100)} <span class="count">${count}</span></h2>`,
    ...(area.openapi === undefined
      ? []
      : [`<p class="note">One item per operation in ${specLink(area.openapi, options)}.</p>`]),
    rows.length === 0
      ? '<p class="empty">This area has no items yet.</p>'
      : [
          '<div class="scroll"><table class="items">',
          '<thead><tr><th scope="col">Item</th><th scope="col">Result</th><th scope="col">Evidence</th></tr></thead>',
          `<tbody>\n${rows.join("\n")}\n</tbody>`,
          "</table></div>",
        ].join("\n"),
    "</section>",
  ].join("\n");
}

/** The specification's path, linked to the file at the run's commit when it is one. */
function specLink(path: string, { source, isFile }: ReportOptions): string {
  const name = `<code>${h(path, 200)}</code>`;
  return source !== undefined && isFile(path)
    ? `<a href="${escapeXml(fileUrl(source, path))}">${name}</a>`
    : name;
}

function itemRow(item: ItemResult, options: ReportOptions): string {
  const group = mapGroup(item.status);
  // Only what the evidence column does not already say: why it was dropped,
  // that it is marked as not done by hand, or why there is no number.
  const reason =
    item.status === "dropped"
      ? (item.dropped ?? "")
      : item.status === "not-done" || item.status === "no-value"
        ? why(item)
        : "";
  return (
    `<tr id="item-${item.id}">` +
    `<td><code>${item.id}</code><span class="title">${h(item.title)}</span></td>` +
    `<td><span class="pill ${group}">${STATUS_LABELS[item.status]}</span>` +
    (reason === "" ? "" : `<span class="why">${h(reason)}</span>`) +
    "</td>" +
    `<td>${testsCell(item, options)}</td></tr>`
  );
}

/** With more tests than this, the ones that pass or are skipped are folded away. */
export const FOLD_AFTER = 5;

/**
 * The item's tests. Failures and tests not found always show, first; when
 * there are many tests, the rest are folded under a summary of what the fold
 * holds, such as "27 tests: 27 passed", or "29 more: 28 passed, 1 skipped"
 * below the failures, so an item with dozens of passing tests does not take a
 * whole screen.
 */
function testsCell(item: ItemResult, options: ReportOptions): string {
  if (item.evidence === "manual") {
    return '<span class="none">Decided by hand in the catalog.</span>';
  }
  if (item.metric !== undefined) return metricCell(item.metric, item.status);
  const failing = item.tests.filter((test) => test.status === "failed" || test.status === "error");
  const others = item.tests.filter((test) => test.status === "passed" || test.status === "skipped");
  const shown = [
    ...failing.map((test) => testLine(test, options)),
    ...item.missing.map(
      (selector) =>
        `<li><span class="test missing">Not found</span> <span class="name">${h(selector.name)}</span></li>`,
    ),
  ];
  const rest = others.map((test) => testLine(test, options));
  const count = shown.length + rest.length;
  if (count === 0) {
    return `<span class="none">No test is tagged <code>@${item.id}</code>.</span>`;
  }
  if (count <= FOLD_AFTER || rest.length === 0) return list([...shown, ...rest]);

  // The summary counts only what the fold holds; the failures are above it.
  const parts = [countOf(others, "passed", "passed"), countOf(others, "skipped", "skipped")];
  const what = shown.length > 0 ? `${String(rest.length)} more` : plural(rest.length, "test");
  return (
    (shown.length > 0 ? list(shown) : "") +
    `<details><summary>${what}: ${parts.filter((part) => part !== "").join(", ")}</summary>` +
    `${list(rest)}</details>`
  );
}

/**
 * The number, its target and where it comes from. The file is not linked: it
 * is usually written by the build (a coverage summary), so it is not in the
 * repository at the run's commit and a link would lead nowhere.
 */
function metricCell(metric: MetricResult, status: ItemStatus): string {
  const value =
    metric.value !== undefined
      ? `<strong class="value">${escapeXml(formatNumber(metric.value, nearestBound(metric.value, metric)))}</strong>`
      : status === "dropped"
        ? '<span class="none">not read</span>'
        : '<span class="none">no number</span>';
  // The no-break space keeps the arrow with the field when the line wraps.
  return (
    '<ul class="tests">' +
    `<li><span class="test label">Value</span> <span class="name">${value} ` +
    `<span class="note">· target ${escapeXml(targetWords(metric))}</span></span></li>` +
    `<li><span class="test label">From</span> <span class="file">${h(metric.file, 200)} →&nbsp;${h(metric.field, 200)}</span></li>` +
    "</ul>"
  );
}

function list(lines: readonly string[]): string {
  return `<ul class="tests">${lines.join("")}</ul>`;
}

function countOf(tests: readonly Test[], status: Test["status"], word: string): string {
  const n = tests.filter((test) => test.status === status).length;
  return n > 0 ? `${String(n)} ${word}` : "";
}

function testLine(test: Test, options: ReportOptions): string {
  const notes: string[] = [];
  if (test.flaky) notes.push("passed after a retry");
  if (test.runs > 1) notes.push(`ran ${String(test.runs)} times`);
  const note = notes.length > 0 ? ` <span class="note">(${notes.join(", ")})</span>` : "";
  return (
    `<li><span class="test ${test.status}">${TEST_STATUS_LABELS[test.status]}</span> ` +
    `<span class="name">${h(test.name)}</span>${note}` +
    `${fileLink(test.classname, options)}</li>`
  );
}

/** The test's file as a link when its classname is a file in the repository; else the classname as text. */
function fileLink(classname: string, { source, isFile }: ReportOptions): string {
  if (classname === "") return "";
  const path = relativeFilePath(classname);
  if (source !== undefined && path !== undefined && isFile(path)) {
    return ` <a class="file" href="${escapeXml(fileUrl(source, path))}">${h(path, 200)}</a>`;
  }
  return ` <span class="file">${h(classname, 200)}</span>`;
}

function orphansSection(result: Evaluation): string {
  if (result.orphans.length === 0) return "";
  const rows = result.orphans.map(
    ({ tag, tests }) =>
      `<li><code>@${tag}</code> in ${tests.map((test) => `<span class="name">${h(test.name)}</span>`).join(", ")}</li>`,
  );
  return [
    '<section aria-labelledby="orphans">',
    '<h2 id="orphans">Tags that match no item</h2>',
    "<p>These tests carry a tag that is not an item id in the catalog. It is usually a misspelt id.</p>",
    `<ul class="orphans">${rows.join("")}</ul>`,
    "</section>",
  ].join("\n");
}

/**
 * GitHub's colours, light and dark. The status colours keep at least 4.5:1
 * contrast with their background, for text. The history page uses them too.
 */
export const STYLE = `
:root{--bg:#ffffff;--fg:#1f2328;--muted:#59636e;--line:#d1d9e0;--soft:#f6f8fa;--link:#0969da;
--done:#1a7f37;--done-bg:#dafbe1;--failed:#cf222e;--failed-bg:#ffebe9;--pending:#59636e;--pending-bg:#eff2f5;--bar:#1a7f37}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#f0f6fc;--muted:#9198a1;--line:#3d444d;--soft:#151b23;--link:#4493f8;
--done:#3fb950;--done-bg:#12261e;--failed:#ff7b72;--failed-bg:#25171c;--pending:#9198a1;--pending-bg:#212830;--bar:#2ea043}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif}
main{max-width:1000px;margin:0 auto;padding:32px 16px}
a{color:var(--link)}
code{font:13px ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace}
h1{font-size:28px;margin:0 0 8px;overflow-wrap:anywhere}
h2{font-size:20px;margin:40px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.eyebrow{margin:0;color:var(--muted);font-size:13px;text-transform:uppercase;letter-spacing:.06em}
.lead{font-size:17px;margin:0 0 4px}
.meta,.count,.why,.note,.file,.none,.empty,footer{color:var(--muted)}
.meta{margin:0;font-size:14px}
.count{font-size:14px;font-weight:400;margin-left:8px}
.map{margin:24px 0 0;width:fit-content;max-width:100%}
.map img{display:block;max-width:100%;height:auto}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%}
th,td{text-align:left;vertical-align:top;padding:8px 12px;border-bottom:1px solid var(--line)}
thead th{font-size:13px;color:var(--muted);font-weight:600;border-bottom-width:2px}
.num{text-align:right;font-variant-numeric:tabular-nums}
.areas td.progress{white-space:nowrap;font-variant-numeric:tabular-nums}
.bar{display:inline-block;vertical-align:middle;margin-right:8px;width:120px;height:8px;border-radius:4px;background:var(--pending-bg);overflow:hidden}
.bar span{display:block;height:100%;background:var(--bar)}
.items td:first-child{width:34%}
.items td:nth-child(2){width:24%}
.title,.why{display:block;overflow-wrap:anywhere}
.why{font-size:13px;margin-top:4px}
.pill,.test{display:inline-block;border-radius:999px;font-size:12px;font-weight:600;padding:1px 8px;white-space:nowrap}
.pill.done,.test.passed{color:var(--done);background:var(--done-bg)}
.pill.failed,.test.failed,.test.error{color:var(--failed);background:var(--failed-bg)}
.pill.pending,.pill.dropped,.test.skipped,.test.missing{color:var(--pending);background:var(--pending-bg)}
.pill.dropped{text-decoration:line-through}
.test.label{color:var(--muted);background:none;box-shadow:none;padding:1px 0;min-width:40px}
.value{font-variant-numeric:tabular-nums}
.tests,.orphans{margin:0;padding:0;list-style:none}
.tests li{display:grid;grid-template-columns:auto 1fr;column-gap:8px;align-items:baseline;margin:0 0 6px;overflow-wrap:anywhere}
.tests .name,.tests .file,.tests .note{grid-column:2}
details{margin-top:6px}
summary{cursor:pointer;font-size:14px;padding:4px 0;color:var(--muted)}
details .tests{margin-top:6px}
.tests li:last-child{margin-bottom:0}
.name{font-size:14px}
.file{display:block;font-size:12px;font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace}
a.file{color:var(--link)}
.orphans li{margin:0 0 6px}
footer{max-width:1000px;margin:0 auto;padding:24px 16px 48px;font-size:13px;border-top:1px solid var(--line)}
@media (max-width:640px){.bar{width:64px}
.items thead{display:none}
.items,.items tbody{display:block}
.items tr{display:grid;grid-template-columns:1fr auto;column-gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}
.items td{display:block;border:0;padding:0;width:auto}
.items td:first-child,.items td:nth-child(2){width:auto}
.items td:nth-child(3){grid-column:1/-1;margin-top:8px}}
`
  .trim()
  .replace(/\n/g, "");
