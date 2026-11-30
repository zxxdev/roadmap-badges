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

/**
 * "+3 done" in green, "-1 done" in red, "no change" in grey. The window ends at
 * the newest point, not today: the badge is only redrawn on a push, so it says
 * "7 days to <that day>" rather than "last 7 days", and a project that stopped
 * does not keep showing an old week as this one. A history younger than 7 days
 * is labelled "since <its first day>", so two days of work do not pass for a
 * week; with a single point there is nothing to compare yet.
 */
export function renderHistoryBadge(project: string, history: History): string {
  const name = cleanText(project, 80);
  const recent = recentChange(history);
  if (recent === undefined) {
    const count = history.points.length;
    return renderBadge({
      label: "7-day change",
      message: count === 0 ? "no points yet" : `${plural(count, "point")} so far`,
      color: NO_ITEMS_COLOR,
      title: `${name}: nothing to compare yet (${plural(count, "point")})`,
    });
  }

  const { change, fullWindow, latest, baseline } = recent;
  const since = day(baseline.time);
  const until = day(latest.time);
  const period = fullWindow
    ? `in the 7 days up to ${until}`
    : `since ${since}, when the history starts`;
  const counts = `${String(doneCount(latest))} done on ${until}, ${String(doneCount(baseline))} on ${since}`;
  const words =
    change > 0
      ? `${plural(change, "more item")} done ${period}`
      : change < 0
        ? `${plural(-change, "fewer item")} done ${period}`
        : `no change in items done ${period}`;
  return renderBadge({
    label: fullWindow ? `7 days to ${until}` : `since ${since}`,
    message:
      change > 0 ? `+${String(change)} done` : change < 0 ? `${String(change)} done` : "no change",
    color: change > 0 ? GAIN_COLOR : change < 0 ? LOSS_COLOR : NO_ITEMS_COLOR,
    title: `${name}: ${words} (${counts})`,
  });
}
