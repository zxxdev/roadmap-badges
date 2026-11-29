/**
 * The progress map (progress.svg): one row per area and one cell per item,
 * coloured by its result, so the whole catalog fits in one picture. Drawn by
 * hand like the badges, with the same text measuring and escaping.
 *
 * The colours are CSS classes with a dark variant under prefers-color-scheme,
 * so the map reads on a light and on a dark page. A failure is told apart by a
 * cross as well as by its colour, so it does not depend on seeing red.
 */
import { cleanText, escapeXml, textWidth } from "../badges/text.js";
import type { Catalog } from "../catalog/schema.js";
import type { AreaResult, Evaluation, ItemResult, Progress } from "../evidence/evaluate.js";
import { mapGroup, plural, STATUS_LABELS, type MapGroup } from "./status.js";

/** The map's file name inside the output folder. */
export const MAP_FILE = "progress.svg";

/** At most this many cells side by side; an area with more wraps onto more lines. */
export const MAX_COLUMNS = 20;
/** Longest area title, in characters. */
const MAX_TITLE = 32;

const PAD = 16;
const CELL = 14;
const GAP = 4;
const STEP = CELL + GAP;
/** Space between the title column, the cells and the counts. */
const COLUMN_GAP = 12;
const ROW_GAP = 8;
const TITLE_SIZE = 15;
const TEXT_SIZE = 13;
const LEGEND_SIZE = 12;
/** Semibold text is wider than the regular widths in the table: measure it with room to spare. */
const SEMIBOLD = 1.08;
const FONT_FAMILY = "Verdana,DejaVu Sans,sans-serif";

/** The legend, in this order. */
const LEGEND: readonly { group: MapGroup; label: string }[] = [
  { group: "done", label: "Done" },
  { group: "failed", label: "Failed" },
  { group: "pending", label: "Not done yet" },
  { group: "dropped", label: "Dropped" },
];

/**
 * Light colours first, dark under the media query. The map draws its own
 * background, a card like the badges, because an image in a README follows the
 * system's theme, not GitHub's: text on a transparent map could end up dark on
 * dark. Text colours are GitHub's own; the cell colours have at least 3:1
 * contrast with the background in both themes (WCAG's minimum for graphics),
 * which tests/report.test.ts checks.
 */
export const MAP_COLORS = {
  light: {
    page: "#ffffff",
    border: "#d1d9e0",
    text: "#1f2328",
    muted: "#59636e",
    done: "#1a7f37",
    failed: "#cf222e",
    pending: "#818b98",
    dropped: "#818b98",
    mark: "#ffffff",
  },
  dark: {
    page: "#0d1117",
    border: "#3d444d",
    text: "#f0f6fc",
    muted: "#9198a1",
    done: "#2ea043",
    failed: "#f85149",
    pending: "#656c76",
    dropped: "#656c76",
    mark: "#0d1117",
  },
} as const;

type Palette = (typeof MAP_COLORS)["light" | "dark"];

function rules(colors: Palette): string {
  return (
    `.bg{fill:${colors.page};stroke:${colors.border}}` +
    `.t{fill:${colors.text}}.m{fill:${colors.muted}}` +
    `.done{fill:${colors.done}}.failed{fill:${colors.failed}}` +
    `.pending{fill:none;stroke:${colors.pending};stroke-width:1.5}` +
    `.dropped,.strike{fill:none;stroke:${colors.dropped};stroke-width:1.5;stroke-linecap:round}` +
    `.x{stroke:${colors.mark};stroke-width:2;stroke-linecap:round}`
  );
}

export function renderMap(catalog: Catalog, result: Evaluation): string {
  const project = cleanText(catalog.project, 60);
  const summary = progressWords(result);
  const titles = result.areas.map((area) => cleanText(area.title, MAX_TITLE) || area.id);
  const counts = result.areas.map(countText);

  const titleColumn = Math.ceil(Math.max(0, ...titles.map((t) => textWidth(t, TEXT_SIZE))));
  const countColumn = Math.ceil(Math.max(0, ...counts.map((c) => textWidth(c, TEXT_SIZE))));
  const widest = Math.max(1, ...result.areas.map((area) => area.items.length));
  const columns = Math.min(MAX_COLUMNS, widest);
  const cellsX = PAD + titleColumn + COLUMN_GAP;
  const cellsWidth = columns * STEP - GAP;
  const countsRight = cellsX + cellsWidth + COLUMN_GAP + countColumn;

  const heading = `${project} · ${summary}`;
  const headingWidth = PAD + textWidth(heading, TITLE_SIZE) * SEMIBOLD + PAD;

  const body: string[] = [];
  let y = PAD + TITLE_SIZE + 14;
  result.areas.forEach((area, index) => {
    const lines = Math.max(1, Math.ceil(area.items.length / columns));
    const middle = y + CELL / 2;
    const baseline = middle + TEXT_SIZE * 0.35;
    body.push(
      text(titles[index] ?? "", PAD, baseline, "t", TEXT_SIZE),
      text(counts[index] ?? "", countsRight, baseline, "m", TEXT_SIZE, "end"),
    );
    if (area.items.length === 0) {
      body.push(text("no items", cellsX, baseline, "m", TEXT_SIZE));
    }
    area.items.forEach((item, at) => {
      const x = cellsX + (at % columns) * STEP;
      const top = y + Math.floor(at / columns) * STEP;
      body.push(cell(item, x, top));
    });
    y += lines * STEP - GAP + ROW_GAP;
  });

  y += 4;
  const legend: string[] = [];
  let x = PAD;
  for (const { group, label } of LEGEND) {
    const baseline = y + CELL / 2 + LEGEND_SIZE * 0.35;
    legend.push(shape(group, x, y), text(label, x + CELL + 6, baseline, "m", LEGEND_SIZE));
    x += CELL + 6 + Math.ceil(textWidth(label, LEGEND_SIZE)) + 16;
  }
  const legendWidth = x - 16 + PAD;

  const width = Math.ceil(Math.max(countsRight + PAD, headingWidth, legendWidth));
  const height = y + CELL + PAD;
  const label = escapeXml(`${project} progress map: ${summary}`);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" ` +
      `viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="${label}">`,
    `  <title>${label}</title>`,
    `  <desc>${escapeXml(description(result))}</desc>`,
    "  <style>",
    `    ${rules(MAP_COLORS.light)}`,
    `    @media (prefers-color-scheme:dark){${rules(MAP_COLORS.dark)}}`,
    "  </style>",
    `  <rect class="bg" x="0.5" y="0.5" width="${String(width - 1)}" height="${String(height - 1)}" rx="6"/>`,
    `  <g font-family="${FONT_FAMILY}">`,
    `    <text x="${String(PAD)}" y="${String(PAD + TITLE_SIZE - 2)}" font-size="${String(TITLE_SIZE)}">` +
      `<tspan class="t" font-weight="600">${escapeXml(project)}</tspan>` +
      `<tspan class="m"> · ${escapeXml(summary)}</tspan></text>`,
    ...body.map((line) => `    ${line}`),
    ...legend.map((line) => `    ${line}`),
    "  </g>",
    "</svg>",
    "",
  ].join("\n");
}

/** "6 of 15 items done (40%)", or "no items to count". */
export function progressWords({ done, total, percent }: Progress): string {
  if (percent === null) return "no items to count";
  return `${String(done)} of ${plural(total, "item")} done (${String(percent)}%)`;
}

/** "2/5 · 40%", or "–" for an area with nothing to count. */
function countText(area: AreaResult): string {
  if (area.percent === null) return "–";
  return `${String(area.done)}/${String(area.total)} · ${String(area.percent)}%`;
}

/** What the map shows, in words, for screen readers: each area and what is not done. */
function description(result: Evaluation): string {
  return result.areas
    .map((area) => {
      const title = cleanText(area.title, MAX_TITLE) || area.id;
      const open = area.items
        .filter((item) => item.status !== "done" && item.status !== "dropped")
        .map((item) => item.id);
      const rest = open.length > 0 ? ` Not done: ${open.join(", ")}.` : "";
      return `${title}: ${progressWords(area)}.${rest}`;
    })
    .join(" ");
}

function cell(item: ItemResult, x: number, y: number): string {
  const group = mapGroup(item.status);
  const tip = escapeXml(
    `${item.id}: ${cleanText(item.title, 100)} (${STATUS_LABELS[item.status]})`,
  );
  return `<g><title>${tip}</title>${shape(group, x, y)}</g>`;
}

/** One cell's drawing. Outlined cells are drawn inside their box, so all four look the same size. */
function shape(group: MapGroup, x: number, y: number): string {
  const box = (inset: number, cls: string) =>
    `<rect class="${cls}" x="${num(x + inset)}" y="${num(y + inset)}" ` +
    `width="${num(CELL - 2 * inset)}" height="${num(CELL - 2 * inset)}" rx="2"/>`;
  switch (group) {
    case "done":
      return box(0, "done");
    case "failed": {
      const a = 3.5;
      const b = CELL - 3.5;
      return (
        box(0, "failed") +
        `<path class="x" d="M${num(x + a)} ${num(y + a)}L${num(x + b)} ${num(y + b)}` +
        `M${num(x + b)} ${num(y + a)}L${num(x + a)} ${num(y + b)}"/>`
      );
    }
    case "pending":
      return box(0.75, "pending");
    // Outlined and struck through, like the "Dropped" label in the report.
    case "dropped":
      return (
        box(0.75, "dropped") +
        `<path class="strike" d="M${num(x + 3.5)} ${num(y + CELL / 2)}H${num(x + CELL - 3.5)}"/>`
      );
  }
}

function text(
  content: string,
  x: number,
  y: number,
  cls: string,
  size: number,
  anchor?: "end",
): string {
  const end = anchor === undefined ? "" : ` text-anchor="${anchor}"`;
  return (
    `<text class="${cls}" x="${num(x)}" y="${num(y)}" font-size="${String(size)}"${end}>` +
    `${escapeXml(content)}</text>`
  );
}

function num(value: number): string {
  return String(Math.round(value * 10) / 10);
}
