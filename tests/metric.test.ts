import { describe, expect, it } from "vitest";
import { parseCatalog, type CatalogError } from "../src/catalog/parse.js";
import type { Catalog, CatalogItem } from "../src/catalog/schema.js";
import { evaluate } from "../src/evidence/evaluate.js";
import {
  formatNumber,
  meetsTarget,
  missWords,
  nearestBound,
  readMetric,
  targetWords,
} from "../src/evidence/metric.js";
import { why } from "../src/report/status.js";

/** A coverage summary as Vitest and Istanbul write it (json-summary reporter). */
const COVERAGE = {
  total: {
    lines: { total: 200, covered: 169, skipped: 0, pct: 84.5 },
    branches: { total: 80, covered: 60, skipped: 0, pct: 75 },
  },
};

describe("readMetric @evidence.metric", () => {
  it("follows the keys of the field down to the number", () => {
    expect(readMetric(COVERAGE, "total.lines.pct")).toEqual({ ok: true, value: 84.5 });
    expect(readMetric({ accuracy: 0.92 }, "accuracy")).toEqual({ ok: true, value: 0.92 });
  });

  it("picks an entry of a list by its position", () => {
    const data = { runs: [{ score: 3 }, { score: 7 }] };
    expect(readMetric(data, "runs.1.score")).toEqual({ ok: true, value: 7 });
    expect(readMetric([10, 20], "0")).toEqual({ ok: true, value: 10 });
  });

  it("says which key is missing and where", () => {
    expect(readMetric(COVERAGE, "total.lines.percent")).toEqual({
      ok: false,
      problem: 'no "percent" in total.lines',
    });
    expect(readMetric(COVERAGE, "summary.pct")).toEqual({
      ok: false,
      problem: 'no "summary" in the top level',
    });
  });

  it("says when the value is there but is not a number", () => {
    expect(readMetric({ pct: "84.5" }, "pct")).toEqual({
      ok: false,
      problem: "pct is text, not a number",
    });
    expect(readMetric({ pct: null }, "pct")).toEqual({
      ok: false,
      problem: "pct is null, not a number",
    });
    expect(readMetric(COVERAGE, "total.lines")).toEqual({
      ok: false,
      problem: "total.lines is a mapping, not a number",
    });
  });

  it("says when the field goes past a number, or into a list with a key", () => {
    expect(readMetric(COVERAGE, "total.lines.pct.value")).toEqual({
      ok: false,
      problem: 'total.lines.pct is 84.5, so it has no "value"',
    });
    expect(readMetric({ runs: [1, 2] }, "runs.first")).toEqual({
      ok: false,
      problem: 'runs is a list, so "first" must be a position (0, 1, …)',
    });
    expect(readMetric({ runs: [1, 2] }, "runs.2")).toEqual({
      ok: false,
      problem: "runs has 2 entries, so there is no position 2",
    });
    expect(readMetric({ runs: [1, 2] }, "runs.01")).toMatchObject({ ok: false });
  });

  it("follows only the file's own keys, never inherited ones", () => {
    for (const field of ["constructor", "toString", "__proto__", "total.hasOwnProperty"]) {
      expect(readMetric(COVERAGE, field), field).toMatchObject({ ok: false });
    }
    // JSON.parse makes "__proto__" an ordinary key of the file, so that one is read.
    expect(readMetric(JSON.parse('{"__proto__": {"pct": 5}}'), "__proto__.pct")).toEqual({
      ok: true,
      value: 5,
    });
  });
});

describe("meetsTarget @evidence.metric", () => {
  it("includes both ends of the target", () => {
    expect(meetsTarget(80, { min: 80 })).toBe(true);
    expect(meetsTarget(79.99, { min: 80 })).toBe(false);
    expect(meetsTarget(200, { max: 200 })).toBe(true);
    expect(meetsTarget(200.5, { max: 200 })).toBe(false);
    expect(meetsTarget(0.9, { min: 0.8, max: 1 })).toBe(true);
    expect(meetsTarget(1.1, { min: 0.8, max: 1 })).toBe(false);
  });
});

describe("words for a metric @evidence.metric", () => {
  it("writes the target as people read it", () => {
    expect(targetWords({ min: 80 })).toBe("≥ 80");
    expect(targetWords({ max: 200 })).toBe("≤ 200");
    expect(targetWords({ min: 0.8, max: 1 })).toBe("from 0.8 to 1");
  });

  it("says which end the value misses", () => {
    expect(missWords(79.5, { min: 80 })).toBe("79.5 is below the minimum of 80");
    expect(missWords(212, { max: 200 })).toBe("212 is above the maximum of 200");
    expect(missWords(90, { min: 80 })).toBe("");
  });

  it("shortens long numbers, but never into the bound they miss", () => {
    expect(formatNumber(0.8333333333)).toBe("0.833333");
    expect(formatNumber(84.5)).toBe("84.5");
    expect(formatNumber(79.9999999, 80)).toBe("79.9999999");
    expect(missWords(79.9999999, { min: 80 })).toBe("79.9999999 is below the minimum of 80");
  });

  it("shows whole numbers in full, so a large limit is never rounded", () => {
    expect(targetWords({ max: 1234567 })).toBe("≤ 1234567");
    expect(missWords(1234600, { max: 1234567 })).toBe("1234600 is above the maximum of 1234567");
  });

  it("compares a value with the bound it misses, or else the nearer one", () => {
    const target = { min: 0.8, max: 1 };
    expect(nearestBound(1.0000001, target)).toBe(1);
    expect(nearestBound(0.7999999, target)).toBe(0.8);
    expect(nearestBound(0.99, target)).toBe(1);
    expect(nearestBound(0.81, target)).toBe(0.8);
    expect(formatNumber(1.0000001, nearestBound(1.0000001, target))).toBe("1.0000001");
    expect(nearestBound(5, { min: 1 })).toBe(1);
    expect(nearestBound(5, { max: 9 })).toBe(9);
  });
});

function metric(
  id: string,
  more: Partial<Extract<CatalogItem, { evidence: "metric" }>> = {},
): CatalogItem {
  return {
    id,
    title: `Title of ${id}`,
    evidence: "metric",
    file: "coverage/coverage-summary.json",
    field: "total.lines.pct",
    min: 80,
    ...more,
  };
}

function catalog(...items: CatalogItem[]): Catalog {
  return { project: "demo", areas: [{ id: "quality", title: "Quality", items }] };
}

const FILES = new Map<string, unknown>([["coverage/coverage-summary.json", COVERAGE]]);

describe("evaluate: metric items @evidence.metric", () => {
  it("is done when the number meets the target, and keeps what it read", () => {
    const result = evaluate(catalog(metric("quality.lines")), [], FILES);
    const item = result.areas[0]?.items[0];

    expect(item?.status).toBe("done");
    expect(item?.metric).toEqual({
      file: "coverage/coverage-summary.json",
      field: "total.lines.pct",
      min: 80,
      max: undefined,
      value: 84.5,
    });
    expect(result).toMatchObject({ done: 1, total: 1, percent: 100 });
  });

  it("is not done when the number misses the target, and says by how much", () => {
    const result = evaluate(
      catalog(metric("quality.branches", { field: "total.branches.pct" })),
      [],
      FILES,
    );
    const item = result.areas[0]?.items[0];

    expect(item?.status).toBe("missed-target");
    expect(item && why(item)).toBe("75 is below the minimum of 80");
    expect(result).toMatchObject({ done: 0, total: 1, percent: 0 });
  });

  it("is not done when there is no number at the field, never unknown", () => {
    const result = evaluate(
      catalog(metric("quality.typo", { field: "total.line.pct" })),
      [],
      FILES,
    );
    const item = result.areas[0]?.items[0];

    expect(item?.status).toBe("no-value");
    expect(item && why(item)).toBe(
      'no number in coverage/coverage-summary.json: no "line" in total',
    );
    expect(result).toMatchObject({ done: 0, total: 1 });
  });

  it("is not done when its file was not read", () => {
    const result = evaluate(catalog(metric("quality.lines")), []);
    expect(result.areas[0]?.items[0]?.status).toBe("no-value");
  });

  it("leaves a dropped metric out of the total without reading it", () => {
    const result = evaluate(
      catalog(
        metric("quality.lines"),
        metric("quality.old", { file: "old.json", dropped: "Gone" }),
      ),
      [],
      FILES,
    );
    expect(result.areas[0]?.items.map((item) => item.status)).toEqual(["done", "dropped"]);
    expect(result).toMatchObject({ done: 1, total: 1, percent: 100 });
  });

  it("counts a metric item next to junit items in the same area", () => {
    const result = evaluate(
      catalog(metric("quality.lines"), { id: "api.get", title: "Get", evidence: "junit" }),
      [],
      FILES,
    );
    expect(result).toMatchObject({ done: 1, total: 2, percent: 50 });
  });
});

/** A catalog with one metric item, given as the YAML lines after "evidence: metric". */
function metricCatalog(...lines: string[]): string {
  return [
    "project: demo",
    "areas:",
    "  - id: quality",
    "    title: Quality",
    "    items:",
    "      - id: quality.lines",
    "        title: Line coverage",
    "        evidence: metric",
    ...lines.map((line) => `        ${line}`),
    "",
  ].join("\n");
}

function errorsOf(text: string): [string, string][] {
  const result = parseCatalog(text);
  if (result.ok) throw new Error("expected the catalog to be invalid");
  return result.errors.map((error: CatalogError) => [error.field, error.message]);
}

describe("parseCatalog: metric items @catalog.read", () => {
  it("reads a metric item with a minimum, a maximum or both", () => {
    const result = parseCatalog(
      metricCatalog("file: coverage/coverage-summary.json", "field: total.lines.pct", "min: 80"),
    );
    expect(result.ok && result.catalog.areas[0]?.items[0]).toEqual({
      id: "quality.lines",
      title: "Line coverage",
      evidence: "metric",
      file: "coverage/coverage-summary.json",
      field: "total.lines.pct",
      min: 80,
    });
    expect(parseCatalog(metricCatalog("file: a.json", "field: ms", "max: 200.5")).ok).toBe(true);
    expect(parseCatalog(metricCatalog("file: a.json", "field: f1", "min: 0", "max: 1")).ok).toBe(
      true,
    );
  });

  it("needs a target", () => {
    expect(errorsOf(metricCatalog("file: a.json", "field: pct"))).toEqual([
      ["areas[0].items[0].min", "needs a target: min, max or both"],
    ]);
  });

  it("refuses a minimum above the maximum", () => {
    expect(errorsOf(metricCatalog("file: a.json", "field: pct", "min: 90", "max: 80"))).toEqual([
      ["areas[0].items[0].max", "must not be below min (90)"],
    ]);
  });

  it("needs the file, the field and a number as the target", () => {
    expect(errorsOf(metricCatalog("min: 80"))).toEqual([
      ["areas[0].items[0].file", "missing required field"],
      ["areas[0].items[0].field", "missing required field"],
    ]);
    expect(errorsOf(metricCatalog("file: a.json", "field: pct", "min: high"))).toEqual([
      ["areas[0].items[0].min", 'must be a number, not "high"'],
    ]);
    // YAML writes infinity as .inf; no value can meet or miss it in a useful way.
    expect(errorsOf(metricCatalog("file: a.json", "field: pct", "max: .inf"))).toEqual([
      ["areas[0].items[0].max", "must be a number, not Infinity"],
    ]);
  });

  it("accepts ordinary paths inside the repository", () => {
    for (const file of [
      "coverage.json",
      "coverage/coverage-summary.json",
      ".hidden/results.json",
      "reports/my results..json",
      "reports/v1.2/score.json",
    ]) {
      expect(parseCatalog(metricCatalog(`file: "${file}"`, "field: pct", "min: 1")).ok, file).toBe(
        true,
      );
    }
  });

  it("refuses a file outside the repository", () => {
    for (const file of [
      "/etc/passwd",
      "../secrets.json",
      "coverage/../../x.json",
      "./coverage.json",
      "C:/x.json",
      "coverage\\\\x.json",
      "coverage//x.json",
      "..",
      ".",
      "coverage/..",
      "coverage/.",
      "coverage/",
      // A line break, written as \n inside YAML double quotes, must not hide a "/..".
      "a\\n/../../x.json",
      "a\\t.json",
    ]) {
      const errors = errorsOf(metricCatalog(`file: "${file}"`, "field: pct", "min: 1"));
      expect(
        errors.map(([field]) => field),
        file,
      ).toEqual(["areas[0].items[0].file"]);
    }
  });

  it("refuses a field with empty keys or spaces", () => {
    for (const field of [".pct", "total..pct", "total.", "total lines"]) {
      const errors = errorsOf(metricCatalog("file: a.json", `field: "${field}"`, "min: 1"));
      expect(errors, field).toEqual([
        [
          "areas[0].items[0].field",
          'must be keys joined by single dots, without spaces, such as "total.lines.pct"',
        ],
      ]);
    }
  });

  it("explains that the fields of a metric belong to metric items only", () => {
    const text = [
      "project: demo",
      "areas:",
      "  - id: api",
      "    title: API",
      "    items:",
      "      - id: api.get",
      "        title: Get",
      "        evidence: junit",
      "        min: 80",
      "",
    ].join("\n");
    expect(errorsOf(text)).toEqual([
      ["areas[0].items[0].min", "unknown field (only metric items have it)"],
    ]);
  });
});
