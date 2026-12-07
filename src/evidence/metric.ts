/**
 * Reads one number from a parsed JSON file and compares it with a target.
 * Pure functions: main.ts reads and parses the files, so the rules can be
 * tested without any.
 *
 * The field is a list of keys joined by dots ("total.lines.pct"). Only keys
 * that the file itself holds are followed, never inherited ones: "constructor"
 * or "__proto__" in a field cannot reach anything that is not in the JSON.
 */

/**
 * A metric file larger than this is refused before it is parsed, as the
 * history is: a coverage summary of a large project is a few megabytes.
 */
export const MAX_METRIC_CHARS = 50 * 1024 * 1024;

/** The number at the field, or why there is none. */
export type MetricRead = { ok: true; value: number } | { ok: false; problem: string };

export interface MetricTarget {
  min?: number | undefined;
  max?: number | undefined;
}

export function readMetric(data: unknown, field: string): MetricRead {
  const keys = field.split(".");
  let current = data;
  for (const [index, key] of keys.entries()) {
    const where = index === 0 ? "the top level" : keys.slice(0, index).join(".");
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9][0-9]*)$/.test(key)) {
        return {
          ok: false,
          problem: `${where} is a list, so "${key}" must be a position (0, 1, …)`,
        };
      }
      const position = Number(key);
      if (position >= current.length) {
        return {
          ok: false,
          problem: `${where} has ${String(current.length)} entries, so there is no position ${key}`,
        };
      }
      current = current[position];
    } else if (isRecord(current)) {
      if (!Object.hasOwn(current, key)) return { ok: false, problem: `no "${key}" in ${where}` };
      current = current[key];
    } else {
      return { ok: false, problem: `${where} is ${describe(current)}, so it has no "${key}"` };
    }
  }
  if (typeof current !== "number" || !Number.isFinite(current)) {
    return { ok: false, problem: `${field} is ${describe(current)}, not a number` };
  }
  return { ok: true, value: current };
}

/** Both ends are included: with min 80, exactly 80 meets the target. */
export function meetsTarget(value: number, { min, max }: MetricTarget): boolean {
  return (min === undefined || value >= min) && (max === undefined || value <= max);
}

/** "≥ 80", "≤ 200" or "from 0.8 to 1". */
export function targetWords({ min, max }: MetricTarget): string {
  if (min !== undefined && max !== undefined) {
    return `from ${formatNumber(min)} to ${formatNumber(max)}`;
  }
  if (min !== undefined) return `≥ ${formatNumber(min)}`;
  if (max !== undefined) return `≤ ${formatNumber(max)}`;
  return "";
}

/**
 * The bound a value is closest to failing: the one it misses, or else the
 * nearer one. Shortening the value must never make it look equal to it.
 */
export function nearestBound(value: number, { min, max }: MetricTarget): number | undefined {
  if (min !== undefined && value < min) return min;
  if (max !== undefined && value > max) return max;
  if (min === undefined) return max;
  if (max === undefined) return min;
  return value - min <= max - value ? min : max;
}

/** Why a value misses its target, such as "79.5 is below the minimum of 80". */
export function missWords(value: number, { min, max }: MetricTarget): string {
  if (min !== undefined && value < min) {
    return `${formatNumber(value, min)} is below the minimum of ${formatNumber(min)}`;
  }
  if (max !== undefined && value > max) {
    return `${formatNumber(value, max)} is above the maximum of ${formatNumber(max)}`;
  }
  return "";
}

/**
 * A number for people: at most six significant digits, so 0.8333333333 reads
 * 0.833333. When rounding would make it look equal to the bound it is
 * compared with (79.9999999 next to 80), it is shown in full instead.
 */
export function formatNumber(value: number, bound?: number): string {
  // Whole numbers are shown in full: a limit of 1234567 bytes must not read 1234570.
  if (Number.isInteger(value)) return String(value);
  const short = String(Number(value.toPrecision(6)));
  if (bound !== undefined && value !== bound && short === String(bound)) return String(value);
  return short;
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "a list";
  if (typeof value === "string") return "text";
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") return String(value);
  return "a mapping";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
