/**
 * Recording a point and reading change from the history. Pure functions: the
 * time comes in as a parameter and the environment as a function, so the tests
 * control both and nothing here calls the clock.
 */
import type { Evaluation } from "../evidence/evaluate.js";
import { SHA } from "../report/links.js";
import type { History, HistoryPoint } from "./schema.js";

/** The badge's window, in days. */
export const RECENT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** This run's point: the time, the commit, and the items done in each area. */
export function pointFromEvaluation(result: Evaluation, commit: string, now: Date): HistoryPoint {
  return {
    time: utcSeconds(now),
    commit,
    areas: result.areas.map((area) => ({
      id: area.id,
      total: area.total,
      done: area.items.filter((item) => item.status === "done").map((item) => item.id),
    })),
  };
}

/** "2026-11-30T09:15:42Z": UTC, to the second. */
export function utcSeconds(date: Date): string {
  return date.toISOString().replace(/\.\d+Z$/, "Z");
}

/**
 * The history with the point added. A point for a commit that already has one
 * replaces its numbers and keeps its time and place, so re-running a workflow
 * never adds a second point for the same commit. A new point goes in time
 * order; with a working clock that is the end.
 */
export function recordPoint(
  history: History,
  point: HistoryPoint,
): { history: History; replaced: boolean } {
  const points = [...history.points];
  const existing = points.findIndex((entry) => entry.commit === point.commit);
  const old = points[existing];
  if (old !== undefined) {
    points[existing] = { ...point, time: old.time };
    return { history: { ...history, points }, replaced: true };
  }
  let at = points.length;
  while (at > 0 && Date.parse(points[at - 1]?.time ?? "") > Date.parse(point.time)) at--;
  points.splice(at, 0, point);
  return { history: { ...history, points }, replaced: false };
}

export type RecordDecision = { record: true; commit: string } | { record: false; reason: string };

/**
 * Whether this run adds a point: only a push to the repository's default
 * branch does. A pull request, a scheduled run or a push to another branch
 * draws the history without changing it. The default branch is not in the
 * environment, so it is read from the event's payload, the file at
 * GITHUB_EVENT_PATH.
 */
export function shouldRecord(
  getEnv: (name: string) => string | undefined,
  readFile: (path: string) => string | undefined,
): RecordDecision {
  const event = getEnv("GITHUB_EVENT_NAME");
  if (event === undefined || event === "") {
    return { record: false, reason: "not running in a GitHub workflow" };
  }
  if (event !== "push") {
    return { record: false, reason: `this run is for a ${event} event, not a push` };
  }
  const ref = getEnv("GITHUB_REF") ?? "";
  if (!ref.startsWith("refs/heads/")) {
    return { record: false, reason: `this push is to ${ref || "an unknown ref"}, not a branch` };
  }
  const branch = ref.slice("refs/heads/".length);
  const defaultBranch = readDefaultBranch(getEnv("GITHUB_EVENT_PATH"), readFile);
  if (defaultBranch === undefined) {
    return { record: false, reason: "the event payload does not say which branch is the default" };
  }
  if (branch !== defaultBranch) {
    return {
      record: false,
      reason: `this push is to ${branch}, not to the default branch (${defaultBranch})`,
    };
  }
  const commit = getEnv("GITHUB_SHA") ?? "";
  if (!SHA.test(commit)) {
    return { record: false, reason: "GITHUB_SHA is not a commit id" };
  }
  return { record: true, commit };
}

function readDefaultBranch(
  path: string | undefined,
  readFile: (path: string) => string | undefined,
): string | undefined {
  if (path === undefined || path === "") return undefined;
  try {
    const text = readFile(path);
    if (text === undefined) return undefined;
    const payload = JSON.parse(text) as { repository?: { default_branch?: unknown } } | null;
    const branch = payload?.repository?.default_branch;
    return typeof branch === "string" && branch !== "" ? branch : undefined;
  } catch {
    return undefined;
  }
}

/** Items done at a point, across all its areas. */
export function doneCount(entry: HistoryPoint): number {
  return entry.areas.reduce((sum, area) => sum + area.done.length, 0);
}

/** Items that count at a point, across all its areas. */
export function totalCount(entry: HistoryPoint): number {
  return entry.areas.reduce((sum, area) => sum + area.total, 0);
}

/** Which items became done, and which stopped being done, from one point to another. */
export function itemChanges(
  before: HistoryPoint | undefined,
  after: HistoryPoint,
): { gained: string[]; lost: string[] } {
  const was = new Set(before?.areas.flatMap((area) => area.done) ?? []);
  const now = new Set(after.areas.flatMap((area) => area.done));
  return {
    gained: [...now].filter((id) => !was.has(id)),
    lost: [...was].filter((id) => !now.has(id)),
  };
}

export interface RecentChange {
  /** The newest point. */
  latest: HistoryPoint;
  /** The point it is compared with. */
  baseline: HistoryPoint;
  /** Items done at the newest point minus items done at the baseline. Negative when items stopped being done. */
  change: number;
  /**
   * True when the baseline is the most recent point at least 7 days older than
   * the newest. False when the history is younger than that and the baseline
   * is its first point: then the change is "since" that point, not "in the
   * last 7 days".
   */
  fullWindow: boolean;
}

/**
 * The change behind the 7-day badge: items done at the newest point minus
 * items done at the most recent point at least 7 days older. It counts items,
 * not the percentage, so a catalog that grows does not look like lost work.
 * Undefined with fewer than two points: one point has nothing to compare with.
 */
export function recentChange(history: History): RecentChange | undefined {
  const { points } = history;
  const latest = points.at(-1);
  const first = points[0];
  if (latest === undefined || first === undefined || points.length < 2) return undefined;
  const cutoff = Date.parse(latest.time) - RECENT_DAYS * DAY_MS;
  const baseline = points.findLast((entry) => Date.parse(entry.time) <= cutoff);
  const compared = baseline ?? first;
  return {
    latest,
    baseline: compared,
    change: doneCount(latest) - doneCount(compared),
    fullWindow: baseline !== undefined,
  };
}

/** "2026-11-30": the date part of a point's time. */
export function day(time: string): string {
  return time.slice(0, 10);
}
