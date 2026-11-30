/**
 * The history file (history.json): one point per recorded run, oldest first.
 * Each point says when it was recorded, for which commit, and which items were
 * done in each area. Keeping the ids, not just the counts, makes it possible to
 * say what changed between two points.
 *
 * The file is the only state the action keeps, so reading it is strict: a file
 * that is not valid JSON, does not match the schema or was written by a newer
 * version is an error, never a reason to start again. Losing the history would
 * be worse than a red build (docs/adr/0007).
 */
import { z } from "zod";
import { fieldName } from "../catalog/parse.js";
import { ID_PATTERN } from "../catalog/schema.js";
import { SHA } from "../report/links.js";

/** The history's file name inside the output folder. */
export const HISTORY_FILE = "history.json";

/** The format this version writes, and the newest one it can read. */
export const SCHEMA_VERSION = 1;

/**
 * A history this big is refused rather than read. At a few hundred bytes per
 * point that is tens of thousands of pushes; anything larger is not a history.
 */
export const MAX_HISTORY_CHARS = 50 * 1024 * 1024;

/** Above this many points the action warns that the file keeps growing. */
export const LARGE_HISTORY = 10_000;

const id = z
  .string()
  .max(64, { error: "must be an item or area id of at most 64 characters" })
  .regex(ID_PATTERN, { error: 'must be an id: lowercase letters and digits joined by "." or "-"' });

const areaPoint = z
  .strictObject({
    id,
    total: z.int({ error: "must be a whole number" }).min(0, { error: "must not be negative" }),
    done: z.array(id),
  })
  .superRefine((area, ctx) => {
    if (new Set(area.done).size !== area.done.length) {
      ctx.addIssue({ code: "custom", path: ["done"], message: "lists an item more than once" });
    }
    if (area.done.length > area.total) {
      ctx.addIssue({
        code: "custom",
        path: ["done"],
        message: `lists ${String(area.done.length)} items done, more than the area's total (${String(area.total)})`,
      });
    }
  });

const point = z
  .strictObject({
    time: z.iso.datetime({ error: 'must be a UTC time such as "2026-11-30T09:15:00Z"' }),
    commit: z.string().regex(SHA, { error: "must be a commit id: 40 or 64 lowercase hex digits" }),
    areas: z.array(areaPoint),
  })
  .superRefine((value, ctx) => {
    const ids = value.areas.map((area) => area.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["areas"], message: "lists an area more than once" });
    }
  });

export const historySchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    points: z.array(point),
  })
  .superRefine((history, ctx) => {
    const commits = new Set<string>();
    history.points.forEach((current, index) => {
      if (commits.has(current.commit)) {
        ctx.addIssue({
          code: "custom",
          path: ["points", index, "commit"],
          message: "has a point already: each commit has one point",
        });
      }
      commits.add(current.commit);
      const previous = history.points[index - 1];
      if (previous !== undefined && Date.parse(current.time) < Date.parse(previous.time)) {
        ctx.addIssue({
          code: "custom",
          path: ["points", index, "time"],
          message: "is earlier than the point before it: points must be in time order",
        });
      }
    });
  });

export type History = z.infer<typeof historySchema>;
export type HistoryPoint = History["points"][number];
export type AreaPoint = HistoryPoint["areas"][number];

/** A history with no points, for the first run. */
export function emptyHistory(): History {
  return { schemaVersion: SCHEMA_VERSION, points: [] };
}

/**
 * Turns a file of one schema version into the next: MIGRATIONS[n] takes a
 * version n file and returns a version n + 1 file. Version 1 is the first, so
 * there are none yet; the first one comes with the first change of format.
 */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export type HistoryResult = { ok: true; history: History } | { ok: false; errors: string[] };

/** Reads and checks the text of a history file. It never throws for bad input. */
export function parseHistory(text: string): HistoryResult {
  if (text.length > MAX_HISTORY_CHARS) {
    return fail(`is larger than ${String(MAX_HISTORY_CHARS / 1024 / 1024)} MB`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return fail(`is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return fail("is not a roadmap-badges history: it is not a JSON object");
  }
  const migrated = migrate(data as Record<string, unknown>, SCHEMA_VERSION, MIGRATIONS);
  if (!migrated.ok) return migrated;

  const result = historySchema.safeParse(migrated.data);
  if (result.success) return { ok: true, history: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => {
      const path = issue.path.filter((key) => typeof key !== "symbol");
      return path.length === 0 ? issue.message : `${fieldName(path)}: ${issue.message}`;
    }),
  };
}

/**
 * Brings a file up to `version` by applying each migration in turn. A file
 * from a newer version is refused: this version cannot know what it means, and
 * rewriting it in the old format would lose whatever the newer one added.
 */
export function migrate(
  data: Record<string, unknown>,
  version: number,
  migrations: Readonly<Record<number, Migration>>,
): { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] } {
  const found = data.schemaVersion;
  if (found === undefined) {
    return fail("is not a roadmap-badges history: it has no schemaVersion");
  }
  if (typeof found !== "number" || !Number.isInteger(found) || found < 1) {
    return fail(`schemaVersion: must be a whole number from 1, not ${JSON.stringify(found)}`);
  }
  if (found > version) {
    return fail(
      `was written by a newer version of roadmap-badges (schema version ${String(found)}; ` +
        `this version reads up to ${String(version)}). Update the action.`,
    );
  }
  let current = data;
  for (let from = found; from < version; from++) {
    const step = migrations[from];
    if (step === undefined) {
      return fail(`schemaVersion: no migration from version ${String(from)}`);
    }
    current = { ...step(current), schemaVersion: from + 1 };
  }
  return { ok: true, data: current };
}

function fail(message: string): { ok: false; errors: string[] } {
  return { ok: false, errors: [message] };
}

/**
 * The file's text: one point per line, so that recording a point adds one
 * line to the diff of the Pages branch. Keys keep the schema's order.
 */
export function serializeHistory(history: History): string {
  const lines = history.points.map((entry) => `    ${JSON.stringify(entry)}`);
  const points = lines.length === 0 ? "[]" : `[\n${lines.join(",\n")}\n  ]`;
  return `{\n  "schemaVersion": ${String(history.schemaVersion)},\n  "points": ${points}\n}\n`;
}
