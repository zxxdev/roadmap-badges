/**
 * Words for each result, shared by the job summary, the progress map and the
 * HTML report, so the three always say the same thing.
 */
import type { ItemResult, ItemStatus } from "../evidence/evaluate.js";
import type { TestStatus } from "../evidence/junit.js";
import { missWords } from "../evidence/metric.js";

/** A short name for each item result. */
export const STATUS_LABELS: Record<ItemStatus, string> = {
  done: "Done",
  failed: "Failed",
  "missing-tests": "Test missing",
  skipped: "Skipped",
  "no-tests": "No tests",
  "not-done": "Not done",
  "missed-target": "Target missed",
  "no-value": "No value",
  dropped: "Dropped",
};

/** A short name for each test result. */
export const TEST_STATUS_LABELS: Record<TestStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  error: "Error",
  skipped: "Skipped",
};

/**
 * The four groups that the map colours: done, failed, every other way of not
 * being done, and dropped. A failure gets its own colour because it is the one
 * that needs looking at first.
 */
export type MapGroup = "done" | "failed" | "pending" | "dropped";

export function mapGroup(status: ItemStatus): MapGroup {
  switch (status) {
    case "done":
    case "failed":
    case "dropped":
      return status;
    case "missing-tests":
    case "skipped":
    case "no-tests":
    case "not-done":
    case "missed-target":
    case "no-value":
      return "pending";
  }
}

/** Why an item is not done, in a few words; empty when it is done or dropped. */
export function why(item: ItemResult): string {
  const names = (tests: readonly { name: string }[]) => {
    const [first, ...rest] = tests;
    if (first === undefined) return "";
    return `"${shorten(first.name)}"${rest.length > 0 ? ` and ${String(rest.length)} more` : ""}`;
  };
  switch (item.status) {
    case "failed":
      return `failed: ${names(item.tests.filter((test) => test.status === "failed" || test.status === "error"))}`;
    case "missing-tests":
      return `not in any report: ${names(item.missing)}`;
    case "skipped":
      return `skipped: ${names(item.tests.filter((test) => test.status === "skipped"))}`;
    case "no-tests":
      return `no test is tagged @${item.id}`;
    case "not-done":
      return "marked as not done";
    case "missed-target":
      return item.metric?.value === undefined ? "" : missWords(item.metric.value, item.metric);
    case "no-value":
      return item.metric === undefined
        ? ""
        : `no number in ${item.metric.file}: ${item.metric.problem ?? "unknown reason"}`;
    case "done":
    case "dropped":
      return "";
  }
}

/** The text on one line, cut to `max` characters with "…". */
export function shorten(text: string, max = 80): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}
