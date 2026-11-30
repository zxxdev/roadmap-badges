/**
 * The history chart (history.svg): items done and items in the catalog over
 * time, drawn by hand like the map. Two lines, because the percentage alone
 * would drop every time the catalog grows and look like lost work.
 *
 * Each line is a step: a count holds until the next point changes it, which is
 * what happened. Time runs to scale along the bottom, so a busy week and a
 * quiet month look different. The colours follow the map's, light and dark.
 */
import { cleanText, escapeXml, textWidth } from "../badges/text.js";
import { MAP_COLORS } from "../report/map.js";
import { plural } from "../report/status.js";
import { day, doneCount, totalCount } from "./record.js";
import type { History } from "./schema.js";

/** The chart's file name inside the output folder. */
export const CHART_FILE = "history.svg";

const WIDTH = 480;
const HEIGHT = 260;
const PAD = 16;
const TITLE_SIZE = 15;
/** 13 px at 480 px wide: still about 9 px when a phone shrinks the chart to its width. */
const TEXT_SIZE = 13;
const SEMIBOLD = 1.08;
const FONT_FAMILY = "Verdana,DejaVu Sans,sans-serif";
/** Points are marked with a dot up to this many; beyond it the dots would merge into a line. */
const MAX_DOTS = 60;

const PLOT_TOP = PAD + TITLE_SIZE + 22;
const LEGEND_TOP = HEIGHT - PAD - 12;
const X_LABEL_BASELINE = LEGEND_TOP - 14;
const PLOT_BOTTOM = X_LABEL_BASELINE - TEXT_SIZE - 6;

type Palette = (typeof MAP_COLORS)["light" | "dark"];

function rules(colors: Palette): string {
  return (
    `.bg{fill:${colors.page};stroke:${colors.border}}` +
    `.t{fill:${colors.text}}.m{fill:${colors.muted}}` +
    `.grid{stroke:${colors.border};stroke-width:1}` +
    `.done{fill:none;stroke:${colors.done};stroke-width:2.5;stroke-linejoin:round}` +
    `.total{fill:none;stroke:${colors.muted};stroke-width:1.5;stroke-dasharray:5 4}` +
    `.dot{fill:${colors.done}}`
  );
}

export function renderChart(project: string, history: History): string {
  const name = cleanText(project, 40);
  const { points } = history;
  const done = points.map(doneCount);
  const totals = points.map(totalCount);
  const times = points.map((entry) => Date.parse(entry.time));

  // A loop, not Math.max(...totals): spreading tens of thousands of points
  // into one call can exceed the engine's argument limit.
  const { top, step } = axis(totals.reduce((max, value) => Math.max(max, value), 0));
  const labelWidth = Math.ceil(textWidth(String(top), TEXT_SIZE));
  // The chart is wider than 480 only when the project's name needs it; the
  // plot then uses the whole width.
  const { width } = chartSize(project);
  const left = PAD + labelWidth + 8;
  const right = width - PAD;
  const first = times[0] ?? 0;
  const span = (times.at(-1) ?? 0) - first;
  const x = (time: number) =>
    span === 0 ? (left + right) / 2 : left + ((time - first) / span) * (right - left);
  const y = (value: number) => PLOT_BOTTOM - (value / top) * (PLOT_BOTTOM - PLOT_TOP);

  const body: string[] = [];
  for (let value = 0; value <= top; value += step) {
    body.push(
      `<path class="grid" d="M${num(left)} ${num(y(value))}H${num(right)}"/>`,
      text(String(value), left - 8, y(value) + TEXT_SIZE * 0.35, "m", "end"),
    );
  }

  if (points.length === 0) {
    body.push(
      text(
        "No points yet: one per push to the default branch.",
        (left + right) / 2,
        (PLOT_TOP + PLOT_BOTTOM) / 2,
        "m",
        "middle",
      ),
    );
  } else {
    // With every point at one moment (a single point) a step line has no
    // length and would not show: draw a short stroke at the value instead.
    const line = (values: readonly number[]) =>
      span === 0
        ? `M${num(x(first) - 12)} ${num(y(values.at(-1) ?? 0))}h24`
        : stepPath(times, values, x, y);
    // The catalog's line goes over the done line, so its dashes still show
    // when everything is done and the two lines meet.
    body.push(
      `<path class="done" d="${line(done)}"/>`,
      `<path class="total" d="${line(totals)}"/>`,
    );
    const marked = points.length <= MAX_DOTS ? times.map((_, index) => index) : [times.length - 1];
    for (const index of marked) {
      body.push(
        `<circle class="dot" cx="${num(x(times[index] ?? 0))}" cy="${num(y(done[index] ?? 0))}" r="3.5"/>`,
      );
    }
    body.push(
      ...dateLabels(
        points.map((entry) => entry.time),
        left,
        right,
      ),
    );
  }

  // The legend gives the latest values, so they need not be read off the grid.
  const latestDone = done.at(-1);
  const latestTotal = totals.at(-1);
  const doneLabel = latestDone === undefined ? "Items done" : `Items done: ${String(latestDone)}`;
  const totalLabel =
    latestTotal === undefined
      ? "Items in the catalog"
      : `Items in the catalog: ${String(latestTotal)}`;
  const legend = [
    `<path class="done" d="M${String(PAD)} ${String(LEGEND_TOP + 6)}h18"/>`,
    text(doneLabel, PAD + 24, LEGEND_TOP + 6 + TEXT_SIZE * 0.35, "m"),
  ];
  const second = PAD + 24 + Math.ceil(textWidth(doneLabel, TEXT_SIZE)) + 20;
  legend.push(
    `<path class="total" d="M${String(second)} ${String(LEGEND_TOP + 6)}h18"/>`,
    text(totalLabel, second + 24, LEGEND_TOP + 6 + TEXT_SIZE * 0.35, "m"),
  );

  const summary = summaryWords(history);
  const label = escapeXml(`${name} progress history: ${summary}`);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(HEIGHT)}" ` +
      `viewBox="0 0 ${String(width)} ${String(HEIGHT)}" role="img" aria-label="${label}">`,
    `  <title>${label}</title>`,
    `  <desc>${escapeXml(chartDescription(history))}</desc>`,
    "  <style>",
    `    ${rules(MAP_COLORS.light)}`,
    `    @media (prefers-color-scheme:dark){${rules(MAP_COLORS.dark)}}`,
    "  </style>",
    `  <rect class="bg" x="0.5" y="0.5" width="${String(width - 1)}" height="${String(HEIGHT - 1)}" rx="6"/>`,
    `  <g font-family="${FONT_FAMILY}">`,
    `    <text x="${String(PAD)}" y="${String(PAD + TITLE_SIZE - 2)}" font-size="${String(TITLE_SIZE)}">` +
      `<tspan class="t" font-weight="600">${escapeXml(name)}</tspan>` +
      `<tspan class="m"> · progress history</tspan></text>`,
    ...body.map((line) => `    ${line}`),
    ...legend.map((line) => `    ${line}`),
    "  </g>",
    "</svg>",
    "",
  ].join("\n");
}

/** "11 of 16 items done on 2026-11-30, 5 points since 2026-11-23", or "no points yet". */
export function summaryWords(history: History): string {
  const first = history.points[0];
  const last = history.points.at(-1);
  if (first === undefined || last === undefined) return "no points yet";
  const now = `${String(doneCount(last))} of ${plural(totalCount(last), "item")} done on ${day(last.time)}`;
  return history.points.length === 1
    ? `${now}, the first point`
    : `${now}, ${plural(history.points.length, "point")} since ${day(first.time)}`;
}

/**
 * The chart's size: 480 by 260, wider only when the project's name needs it.
 * The page gives it to the image, so the page does not jump while it loads.
 */
export function chartSize(project: string): { width: number; height: number } {
  const heading = `${cleanText(project, 40)} · progress history`;
  const needed = Math.ceil(PAD + textWidth(heading, TITLE_SIZE) * SEMIBOLD + PAD);
  return { width: Math.max(WIDTH, needed), height: HEIGHT };
}

/** The chart in words, for screen readers: its description, and the page's alt text. */
export function chartDescription(history: History): string {
  const first = history.points[0];
  const last = history.points.at(-1);
  if (first === undefined || last === undefined) return "No points have been recorded yet.";
  if (first === last) {
    return `One point, on ${day(first.time)}: ${String(doneCount(first))} of ${plural(totalCount(first), "item")} done.`;
  }
  return (
    `Items done went from ${String(doneCount(first))} on ${day(first.time)} to ` +
    `${String(doneCount(last))} on ${day(last.time)}, and items in the catalog from ` +
    `${String(totalCount(first))} to ${String(totalCount(last))}.`
  );
}

/**
 * The top of the vertical axis and the distance between its lines: a round
 * step (1, 2, 5, 10, 20, 50…) that gives at most five lines above zero.
 */
export function axis(max: number): { top: number; step: number } {
  const target = Math.max(1, max);
  for (let magnitude = 1; magnitude <= 1e9; magnitude *= 10) {
    for (const base of [1, 2, 5]) {
      const step = base * magnitude;
      if (Math.ceil(target / step) <= 5) return { top: Math.ceil(target / step) * step, step };
    }
  }
  return { top: target, step: target };
}

/** A line that holds each value until the next point: across, then up or down if it changed. */
function stepPath(
  times: readonly number[],
  values: readonly number[],
  x: (time: number) => number,
  y: (value: number) => number,
): string {
  return times
    .map((time, index) => {
      const value = values[index] ?? 0;
      if (index === 0) return `M${num(x(time))} ${num(y(value))}`;
      const across = `H${num(x(time))}`;
      return value === values[index - 1] ? across : `${across}V${num(y(value))}`;
    })
    .join("");
}

/** The first and last day under the chart, or one day in the middle when they are the same. */
function dateLabels(times: readonly string[], left: number, right: number): string[] {
  const first = day(times[0] ?? "");
  const last = day(times.at(-1) ?? "");
  if (first === last) {
    const label = times.length === 1 ? `${first} · first point` : first;
    return [text(label, (left + right) / 2, X_LABEL_BASELINE, "m", "middle")];
  }
  return [
    text(first, left, X_LABEL_BASELINE, "m"),
    text(last, right, X_LABEL_BASELINE, "m", "end"),
  ];
}

function text(
  content: string,
  x: number,
  y: number,
  cls: string,
  anchor?: "end" | "middle",
): string {
  const align = anchor === undefined ? "" : ` text-anchor="${anchor}"`;
  return (
    `<text class="${cls}" x="${num(x)}" y="${num(y)}" font-size="${String(TEXT_SIZE)}"${align}>` +
    `${escapeXml(content)}</text>`
  );
}

function num(value: number): string {
  return String(Math.round(value * 10) / 10);
}
