/**
 * The history page (history.html): the chart, then the same information as
 * text, for anyone who cannot see the chart. One table per area with its change
 * over the last 7 days, and one row per point with what changed since the point
 * before. Built like the report: one page, no scripts, every text escaped.
 */
import { cleanText, escapeXml } from "../badges/text.js";
import type { Catalog } from "../catalog/schema.js";
import { CONTENT_SECURITY_POLICY, REPORT_FILE, STYLE } from "../report/html.js";
import { repositoryUrl, type Source } from "../report/links.js";
import { plural } from "../report/status.js";
import { CHART_FILE, chartDescription, chartSize } from "./chart.js";
import {
  day,
  doneCount,
  itemChanges,
  recentChange,
  totalCount,
  type RecentChange,
} from "./record.js";
import { HISTORY_FILE, type History, type HistoryPoint } from "./schema.js";

/** The page's file name inside the output folder. */
export const HISTORY_PAGE_FILE = "history.html";

/** The newest points shown at once; older ones are folded away. */
export const SHOWN_POINTS = 30;

const HOME = "https://github.com/zxxdev/roadmap-badges";

const EXTRA_STYLE =
  ".points td{white-space:nowrap}.points td.changes{white-space:normal;min-width:16em}" +
  ".changes .why{margin:0}.changes .why+.why{margin-top:4px}.up{color:var(--done)}.down{color:var(--failed)}";

export interface HistoryPageOptions {
  /** The repository, for links to each point's commit; without it there are none. */
  source?: Source | undefined;
}

function h(text: string, max = 300): string {
  return escapeXml(cleanText(text, max));
}

export function renderHistoryPage(
  catalog: Catalog,
  history: History,
  options: HistoryPageOptions,
): string {
  const project = h(catalog.project, 100);
  const latest = history.points.at(-1);
  const first = history.points[0];
  const recent = recentChange(history);

  let lead = "No points yet. One is recorded on each push to the default branch.";
  if (latest !== undefined) {
    lead =
      `<strong>${String(doneCount(latest))} of ${plural(totalCount(latest), "item")} done</strong> ` +
      `at the latest point` +
      (recent === undefined
        ? ""
        : `; ${signed(recent.change)} ${windowWords(recent)}`) +
      ".";
  }
  const size = chartSize(catalog.project);
  // An <img> does not pass the SVG's own title and description to screen
  // readers, so the alt text carries the same words.
  const alt = escapeXml(
    `Chart: ${chartDescription(history)} The tables below give the same numbers.`,
  );
  const meta = [
    first === undefined
      ? "0 points"
      : `${plural(history.points.length, "point")} since ${day(first.time)}`,
    `<a href="${REPORT_FILE}">full report</a>`,
    `<a href="${HISTORY_FILE}">${HISTORY_FILE}</a>`,
  ];

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    '<meta name="referrer" content="no-referrer">',
    '<meta name="color-scheme" content="light dark">',
    `<title>${project} history</title>`,
    `<style>${STYLE}${EXTRA_STYLE}</style>`,
    "</head>",
    "<body>",
    "<main>",
    "<header>",
    '<p class="eyebrow">Progress history</p>',
    `<h1>${project}</h1>`,
    `<p class="lead">${lead}</p>`,
    `<p class="meta">${meta.join(" · ")}</p>`,
    "</header>",
    `<figure class="map"><img src="${CHART_FILE}" width="${String(size.width)}" height="${String(size.height)}" alt="${alt}"></figure>`,
    areasSection(catalog, latest, recent),
    pointsSection(history, options),
    "</main>",
    `<footer>Made with <a href="${HOME}">roadmap-badges</a>. A point is recorded on each push to the default branch; a re-run on the same commit replaces its point.</footer>`,
    "</body>",
    "</html>",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n")
    .concat("\n");
}

function areasSection(
  catalog: Catalog,
  latest: HistoryPoint | undefined,
  recent: RecentChange | undefined,
): string {
  if (latest === undefined) return "";
  const changeHeader =
    recent === undefined
      ? ""
      : `<th scope="col" class="num">${recent.fullWindow ? `7 days to ${day(recent.latest.time)}` : `Since ${day(recent.baseline.time)}`}</th>`;
  const rows = catalog.areas.map((area) => {
    const now = latest.areas.find((entry) => entry.id === area.id);
    const before = recent?.baseline.areas.find((entry) => entry.id === area.id);
    const cells =
      now === undefined
        ? '<td class="num">–</td><td class="num">–</td>'
        : `<td class="num">${String(now.done.length)}</td><td class="num">${String(now.total)}</td>`;
    const change =
      recent === undefined
        ? ""
        : `<td class="num">${now === undefined ? "–" : signedCell(now.done.length - (before?.done.length ?? 0))}</td>`;
    return `<tr><th scope="row">${h(area.title, 100)}</th>${cells}${change}</tr>`;
  });
  return [
    '<section aria-labelledby="areas">',
    '<h2 id="areas">Areas at the latest point</h2>',
    '<div class="scroll"><table class="areas">',
    `<thead><tr><th scope="col">Area</th><th scope="col" class="num">Done</th><th scope="col" class="num">Items</th>${changeHeader}</tr></thead>`,
    `<tbody>${rows.join("")}</tbody>`,
    "</table></div>",
    "</section>",
  ].join("\n");
}

function pointsSection(history: History, options: HistoryPageOptions): string {
  if (history.points.length === 0) return "";
  // Newest first, each with the point recorded before it.
  const rows = history.points
    .map((entry, index) => pointRow(entry, history.points[index - 1], index === 0, options))
    .reverse();
  const shown = rows.slice(0, SHOWN_POINTS);
  const older = rows.slice(SHOWN_POINTS);
  return [
    '<section aria-labelledby="points">',
    '<h2 id="points">Points</h2>',
    pointsTable(shown),
    older.length === 0
      ? ""
      : `<details><summary>${plural(older.length, "older point")}</summary>\n${pointsTable(older)}\n</details>`,
    "</section>",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function pointsTable(rows: readonly string[]): string {
  return [
    '<div class="scroll"><table class="points">',
    '<thead><tr><th scope="col">Recorded (UTC)</th><th scope="col">Commit</th><th scope="col" class="num">Done</th><th scope="col" class="num">Items</th><th scope="col" class="num">Progress</th><th scope="col">Change from the point before</th></tr></thead>',
    `<tbody>\n${rows.join("\n")}\n</tbody>`,
    "</table></div>",
  ].join("\n");
}

function pointRow(
  entry: HistoryPoint,
  before: HistoryPoint | undefined,
  isFirst: boolean,
  { source }: HistoryPageOptions,
): string {
  const done = doneCount(entry);
  const total = totalCount(entry);
  const percent = total === 0 ? "–" : `${String(Math.floor((done / total) * 100))}%`;
  // The commit id is checked by the history's schema: hexadecimal digits only.
  const short = `<code>${entry.commit.slice(0, 7)}</code>`;
  const commit =
    source === undefined
      ? short
      : `<a href="${escapeXml(`${repositoryUrl(source)}/commit/${entry.commit}`)}">${short}</a>`;
  return (
    `<tr><td>${escapeXml(entry.time.slice(0, 16).replace("T", " "))}</td><td>${commit}</td>` +
    `<td class="num">${String(done)}</td><td class="num">${String(total)}</td>` +
    `<td class="num">${percent}</td><td class="changes">${changes(before, entry, isFirst)}</td></tr>`
  );
}

function changes(before: HistoryPoint | undefined, entry: HistoryPoint, isFirst: boolean): string {
  if (isFirst) return '<span class="none">First point</span>';
  const { gained, lost } = itemChanges(before, entry);
  if (gained.length === 0 && lost.length === 0) return '<span class="none">No change</span>';
  const list = (ids: readonly string[]) =>
    ids.map((id) => `<code>${escapeXml(id)}</code>`).join(", ");
  return [
    gained.length > 0 ? `<span class="why up">Newly done: ${list(gained)}</span>` : "",
    lost.length > 0 ? `<span class="why down">No longer done: ${list(lost)}</span>` : "",
  ].join("");
}

/**
 * "in the 7 days up to 2026-11-27": the window ends at the newest point, which
 * is the last push, not today. Or "since 2026-11-28" for a younger history.
 */
function windowWords(recent: RecentChange): string {
  return recent.fullWindow
    ? `in the 7 days up to ${day(recent.latest.time)}`
    : `since ${day(recent.baseline.time)}`;
}

/** "+3", "-1" or "0", in words a screen reader reads right. */
function signed(change: number): string {
  if (change > 0) return `${plural(change, "more item")} done`;
  if (change < 0) return `${plural(-change, "fewer item")} done`;
  return "no change in items done";
}

function signedCell(change: number): string {
  if (change > 0) return `<span class="up">+${String(change)}</span>`;
  if (change < 0) return `<span class="down">${String(change)}</span>`;
  return "0";
}
