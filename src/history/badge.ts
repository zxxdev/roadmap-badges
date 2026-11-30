/**
 * The 7-day badge (history-badge.svg): how many more items are done than at
 * the most recent point at least 7 days older. Drawn like the other badges.
 */
import { NO_ITEMS_COLOR } from "../badges/color.js";
import { renderBadge } from "../badges/svg.js";
import { cleanText } from "../badges/text.js";
import { plural } from "../report/status.js";
import { day, doneCount, recentChange } from "./record.js";
import type { History } from "./schema.js";

/** The badge's file name inside the output folder. Area badges are badge-<id>.svg, so it cannot clash. */
export const HISTORY_BADGE_FILE = "history-badge.svg";

/** GitHub's "success" and "danger" colours, as in the default thresholds: 4.5:1 with white text. */
export const GAIN_COLOR = "#1a7f37";
export const LOSS_COLOR = "#cf222e";

const WINDOW_LABEL = "last 7 days";

/**
 * "+3 done" in green, "-1 done" in red, "no change" in grey. A history younger
 * than 7 days is labelled "since <its first day>", so two days of work do not
 * pass for a week; with a single point there is nothing to compare yet.
 */
export function renderHistoryBadge(project: string, history: History): string {
  const name = cleanText(project, 80);
  const recent = recentChange(history);
  if (recent === undefined) {
    return renderBadge({
      label: WINDOW_LABEL,
      message: "no history yet",
      color: NO_ITEMS_COLOR,
      title: `${name}: not enough history yet to show a change (${plural(history.points.length, "point")})`,
    });
  }

  const { change, fullWindow, latest, baseline } = recent;
  const since = day(baseline.time);
  const period = fullWindow ? "in the last 7 days" : `since ${since}, when the history starts`;
  const counts = `${String(doneCount(latest))} done now, ${String(doneCount(baseline))} on ${since}`;
  const words =
    change > 0
      ? `${plural(change, "more item")} done ${period}`
      : change < 0
        ? `${plural(-change, "fewer item")} done ${period}`
        : `no change in items done ${period}`;
  return renderBadge({
    label: fullWindow ? WINDOW_LABEL : `since ${since}`,
    message:
      change > 0 ? `+${String(change)} done` : change < 0 ? `${String(change)} done` : "no change",
    color: change > 0 ? GAIN_COLOR : change < 0 ? LOSS_COLOR : NO_ITEMS_COLOR,
    title: `${name}: ${words} (${counts})`,
  });
}
