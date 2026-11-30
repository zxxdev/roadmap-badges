import { readFileSync } from "node:fs";
import sax from "sax";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../src/badges/color.js";
import { parseCatalog } from "../src/catalog/parse.js";
import type { Catalog } from "../src/catalog/schema.js";
import { evaluate } from "../src/evidence/evaluate.js";
import type { TestCase } from "../src/evidence/junit.js";
import { GAIN_COLOR, LOSS_COLOR, renderHistoryBadge } from "../src/history/badge.js";
import { axis, renderChart, summaryWords } from "../src/history/chart.js";
import { renderHistoryPage, SHOWN_POINTS } from "../src/history/page.js";
import {
  doneCount,
  itemChanges,
  pointFromEvaluation,
  recentChange,
  recordPoint,
  shouldRecord,
  utcSeconds,
} from "../src/history/record.js";
import {
  emptyHistory,
  MAX_HISTORY_CHARS,
  migrate,
  parseHistory,
  serializeHistory,
  type History,
  type HistoryPoint,
} from "../src/history/schema.js";
import type { Source } from "../src/report/links.js";

const SOURCE: Source = {
  serverUrl: "https://github.com",
  repository: "octo/demo",
  sha: "0123456789abcdef0123456789abcdef01234567",
};

/** A commit id made of one repeated hex digit, so tests can tell them apart at a glance. */
function sha(digit: string): string {
  return digit.repeat(40);
}

/** A point; each area is [total, ...done ids]. */
function point(
  time: string,
  digit: string,
  areas: Record<string, [number, ...string[]]>,
): HistoryPoint {
  return {
    time,
    commit: sha(digit),
    areas: Object.entries(areas).map(([id, [total, ...done]]) => ({ id, total, done })),
  };
}

function history(...points: HistoryPoint[]): History {
  return { schemaVersion: 1, points };
}

/** Throws if the text is not well-formed XML; returns the text of every element. */
function xmlTexts(text: string): string[] {
  const parser = sax.parser(true);
  const texts: string[] = [];
  parser.onerror = (error) => {
    throw error;
  };
  parser.ontext = (value) => {
    if (value.trim() !== "") texts.push(value);
  };
  parser.write(text).close();
  return texts;
}

const fixture = (file: string) =>
  readFileSync(new URL(`fixtures/history/${file}`, import.meta.url), "utf8");

/** The example history in tests/fixtures/history, for the catalog in tests/fixtures/junit. */
function example(): { catalog: Catalog; history: History } {
  const parsed = parseCatalog(
    readFileSync(new URL("fixtures/junit/catalog.yml", import.meta.url), "utf8"),
  );
  const read = parseHistory(fixture("history.json"));
  if (!parsed.ok || !read.ok) throw new Error("the example files should be valid");
  return { catalog: parsed.catalog, history: read.history };
}

const HOSTILE = `<script>alert("x")</script> & 'quotes' \u{202E}evil\u{1}`;

describe("reading the history @history.record", () => {
  it("reads a valid file, and writes it back the same", () => {
    const text = fixture("history.json");
    const read = parseHistory(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.history.points).toHaveLength(4);
    expect(serializeHistory(read.history)).toBe(text);
  });

  it("writes one point per line, so a new point adds one line", () => {
    const one = history(point("2026-11-20T10:00:00Z", "a", { api: [2, "api.get"] }));
    const two = history(...one.points, point("2026-11-21T10:00:00Z", "b", { api: [2] }));
    expect(
      serializeHistory(two).split("\n").length - serializeHistory(one).split("\n").length,
    ).toBe(1);
    expect(serializeHistory(emptyHistory())).toBe('{\n  "schemaVersion": 1,\n  "points": []\n}\n');
    expect(parseHistory(serializeHistory(emptyHistory()))).toEqual({
      ok: true,
      history: emptyHistory(),
    });
  });

  it("fails on a file that is not valid JSON, instead of starting again", () => {
    const read = parseHistory(fixture("broken.json"));
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.errors[0]).toMatch(/^is not valid JSON: /);
  });

  it("fails on JSON that is not a history", () => {
    expect(parseHistory("[]")).toEqual({
      ok: false,
      errors: ["is not a roadmap-badges history: it is not a JSON object"],
    });
    expect(parseHistory('{"points": []}')).toEqual({
      ok: false,
      errors: ["is not a roadmap-badges history: it has no schemaVersion"],
    });
    expect(parseHistory('{"schemaVersion": "1", "points": []}')).toEqual({
      ok: false,
      errors: ['schemaVersion: must be a whole number from 1, not "1"'],
    });
  });

  it("fails on a file from a newer version, saying to update the action", () => {
    expect(parseHistory(fixture("newer.json"))).toEqual({
      ok: false,
      errors: [
        "was written by a newer version of roadmap-badges (schema version 2; this version reads up to 1). Update the action.",
      ],
    });
  });

  it("names the field of every problem in a point", () => {
    const text = JSON.stringify({
      schemaVersion: 1,
      points: [
        {
          time: "2026-11-21T10:00:00+01:00",
          commit: "abc",
          areas: [{ id: "api", total: 1, done: ["api.get", "api.put"] }],
          note: "hand-written",
        },
        point("2026-11-22T10:00:00Z", "b", { api: [1], "API!": [1] }),
        point("2026-11-23T10:00:00Z", "c", { api: [2, "api.get", "api.get"] }),
      ],
    });
    const read = parseHistory(text);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.errors).toEqual(
      expect.arrayContaining([
        'points[0].time: must be a UTC time such as "2026-11-30T09:15:00Z"',
        "points[0].commit: must be a commit id: 40 or 64 lowercase hex digits",
        "points[0].areas[0].done: lists 2 items done, more than the area's total (1)",
        expect.stringMatching(/^points\[0\]: .*note/),
        'points[1].areas[1].id: must be an id: lowercase letters and digits joined by "." or "-"',
        "points[2].areas[0].done: lists an item more than once",
      ]),
    );
  });

  it("fails on two points for one commit, and on points out of time order", () => {
    const text = serializeHistory(
      history(
        point("2026-11-22T10:00:00Z", "a", { api: [1] }),
        point("2026-11-21T10:00:00Z", "b", { api: [1] }),
        point("2026-11-23T10:00:00Z", "a", { api: [1] }),
      ),
    );
    expect(parseHistory(text)).toEqual({
      ok: false,
      errors: [
        "points[1].time: is earlier than the point before it: points must be in time order",
        "points[2].commit: has a point already: each commit has one point",
      ],
    });
  });

  it("refuses a file too large to be a history without parsing it", () => {
    const read = parseHistory(" ".repeat(MAX_HISTORY_CHARS + 1));
    expect(read).toEqual({ ok: false, errors: ["is larger than 50 MB"] });
  });
});

describe("migrating the history @history.record", () => {
  // Version 1 is the first format, so there is no real migration yet: these
  // check the mechanism with made-up versions 2 and 3.
  const migrations = {
    1: (old: Record<string, unknown>) => ({ ...old, added: "in 2" }),
    2: (old: Record<string, unknown>) => {
      const { added, ...rest } = old;
      return { ...rest, renamed: added };
    },
  };

  it("applies each migration in turn, up to the current version", () => {
    expect(migrate({ schemaVersion: 1, points: [] }, 3, migrations)).toEqual({
      ok: true,
      data: { schemaVersion: 3, points: [], renamed: "in 2" },
    });
    expect(migrate({ schemaVersion: 2, points: [], added: "x" }, 3, migrations)).toEqual({
      ok: true,
      data: { schemaVersion: 3, points: [], renamed: "x" },
    });
  });

  it("leaves a file of the current version as it is", () => {
    expect(migrate({ schemaVersion: 3, points: [] }, 3, migrations)).toEqual({
      ok: true,
      data: { schemaVersion: 3, points: [] },
    });
  });

  it("fails when a step is missing", () => {
    expect(migrate({ schemaVersion: 1, points: [] }, 3, { 2: migrations[2] })).toEqual({
      ok: false,
      errors: ["schemaVersion: no migration from version 1"],
    });
  });
});

describe("recording a point @history.record", () => {
  const catalog: Catalog = {
    project: "demo",
    areas: [
      {
        id: "api",
        title: "API",
        items: [
          { id: "api.get", title: "Get", evidence: "junit" },
          { id: "api.put", title: "Put", evidence: "junit" },
          { id: "api.old", title: "Old", evidence: "junit", dropped: "Replaced" },
        ],
      },
      {
        id: "docs",
        title: "Docs",
        items: [{ id: "docs.guide", title: "Guide", evidence: "manual", done: true }],
      },
    ],
  };
  const passing = (name: string): TestCase => ({
    file: "junit.xml",
    suite: "",
    classname: "tests/api.test.ts",
    name,
    status: "passed",
    flaky: false,
  });
  const result = evaluate(catalog, [passing("gets @api.get"), passing("old @api.old")]);

  it("keeps the items done in each area, without dropped items, to the second", () => {
    expect(pointFromEvaluation(result, sha("a"), new Date("2026-11-30T09:15:42.789Z"))).toEqual({
      time: "2026-11-30T09:15:42Z",
      commit: sha("a"),
      areas: [
        { id: "api", total: 2, done: ["api.get"] },
        { id: "docs", total: 1, done: ["docs.guide"] },
      ],
    });
    expect(utcSeconds(new Date("2026-01-02T03:04:05Z"))).toBe("2026-01-02T03:04:05Z");
  });

  it("starts a new history with one point, and adds a second in order", () => {
    const first = recordPoint(emptyHistory(), point("2026-11-20T10:00:00Z", "a", { api: [2] }));
    expect(first.replaced).toBe(false);
    const second = recordPoint(
      first.history,
      point("2026-11-21T10:00:00Z", "b", { api: [2, "api.get"] }),
    );
    expect(second.replaced).toBe(false);
    expect(second.history.points.map((entry) => entry.commit)).toEqual([sha("a"), sha("b")]);
  });

  it("replaces the point of a commit that has one, keeping its time and place", () => {
    const start = history(
      point("2026-11-20T10:00:00Z", "a", { api: [2] }),
      point("2026-11-21T10:00:00Z", "b", { api: [2] }),
    );
    const rerun = recordPoint(start, point("2026-11-25T08:00:00Z", "a", { api: [2, "api.get"] }));
    expect(rerun.replaced).toBe(true);
    expect(rerun.history.points).toEqual([
      point("2026-11-20T10:00:00Z", "a", { api: [2, "api.get"] }),
      point("2026-11-21T10:00:00Z", "b", { api: [2] }),
    ]);
    expect(start.points[0]?.areas[0]?.done).toEqual([]);
  });

  it("puts a point recorded with an earlier time in time order", () => {
    const start = history(point("2026-11-22T10:00:00Z", "b", { api: [2] }));
    const recorded = recordPoint(start, point("2026-11-21T10:00:00Z", "a", { api: [2] }));
    expect(recorded.history.points.map((entry) => entry.commit)).toEqual([sha("a"), sha("b")]);
  });

  it("says which items became done and which stopped being done", () => {
    const before = point("2026-11-20T10:00:00Z", "a", { api: [3, "api.get", "api.put"] });
    const after = point("2026-11-21T10:00:00Z", "b", {
      api: [3, "api.get"],
      docs: [1, "docs.guide"],
    });
    expect(itemChanges(before, after)).toEqual({ gained: ["docs.guide"], lost: ["api.put"] });
  });
});

describe("which runs record a point @history.record", () => {
  const payload = JSON.stringify({ repository: { default_branch: "main" } });
  const env = (values: Record<string, string>) => (name: string) => values[name];
  const files = (path: string) => (path === "/event.json" ? payload : undefined);
  const push = {
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_PATH: "/event.json",
    GITHUB_SHA: sha("c"),
  };

  it("records on a push to the default branch", () => {
    expect(shouldRecord(env(push), files)).toEqual({ record: true, commit: sha("c") });
  });

  it("does not record on a pull request, a scheduled run or a push to another branch", () => {
    expect(shouldRecord(env({ ...push, GITHUB_EVENT_NAME: "pull_request" }), files)).toEqual({
      record: false,
      reason: "this run is for a pull_request event, not a push",
    });
    expect(shouldRecord(env({ ...push, GITHUB_EVENT_NAME: "schedule" }), files).record).toBe(false);
    expect(shouldRecord(env({ ...push, GITHUB_REF: "refs/heads/feature" }), files)).toEqual({
      record: false,
      reason: "this push is to feature, not to the default branch (main)",
    });
    expect(shouldRecord(env({ ...push, GITHUB_REF: "refs/tags/v1" }), files).record).toBe(false);
  });

  it("does not record outside a workflow, or when the payload or the commit is unusable", () => {
    expect(shouldRecord(env({}), files)).toEqual({
      record: false,
      reason: "not running in a GitHub workflow",
    });
    expect(shouldRecord(env({ ...push, GITHUB_EVENT_PATH: "/missing.json" }), files).record).toBe(
      false,
    );
    expect(shouldRecord(env(push), () => "not json").record).toBe(false);
    expect(shouldRecord(env({ ...push, GITHUB_SHA: "HEAD" }), files)).toEqual({
      record: false,
      reason: "GITHUB_SHA is not a commit id",
    });
  });
});

describe("the 7-day badge @history.recent", () => {
  const now = "2026-11-30T12:00:00Z";

  it("compares with the most recent point at least 7 days older", () => {
    const full = history(
      point("2026-11-20T12:00:00Z", "a", { api: [5, "api.a"] }),
      point("2026-11-22T12:00:00Z", "b", { api: [5, "api.a", "api.b"] }),
      point("2026-11-25T12:00:00Z", "c", { api: [5, "api.a", "api.b", "api.c"] }),
      point(now, "d", { api: [6, "api.a", "api.b", "api.c", "api.d", "api.e"] }),
    );
    const recent = recentChange(full);
    expect(recent?.baseline.commit).toBe(sha("b"));
    expect(recent?.change).toBe(3);
    expect(recent?.fullWindow).toBe(true);
    const svg = renderHistoryBadge("demo", full);
    // The window ends at the newest point, the last push, and the label says so.
    expect(xmlTexts(svg)).toEqual(expect.arrayContaining(["7 days to 2026-11-30", "+3 done"]));
    expect(svg).toContain(`fill="${GAIN_COLOR}"`);
    expect(svg).toContain(
      'aria-label="demo: 3 more items done in the 7 days up to 2026-11-30 (5 done on 2026-11-30, 2 on 2026-11-22)"',
    );
  });

  it("counts a point exactly 7 days older as the start of the window", () => {
    const edge = history(
      point("2026-11-23T11:59:59Z", "a", { api: [5] }),
      point("2026-11-23T12:00:00Z", "b", { api: [5, "api.a"] }),
      point("2026-11-23T12:00:01Z", "c", { api: [5, "api.a", "api.b"] }),
      point(now, "d", { api: [5, "api.a", "api.b", "api.c"] }),
    );
    const recent = recentChange(edge);
    expect(recent?.baseline.commit).toBe(sha("b"));
    expect(recent?.fullWindow).toBe(true);
    expect(recent?.change).toBe(2);
  });

  it("says since when for a history younger than 7 days", () => {
    const young = history(
      point("2026-11-28T09:00:00Z", "a", { api: [5, "api.a"] }),
      point(now, "b", { api: [5, "api.a", "api.b"] }),
    );
    expect(recentChange(young)?.fullWindow).toBe(false);
    const svg = renderHistoryBadge("demo", young);
    expect(xmlTexts(svg)).toEqual(expect.arrayContaining(["since 2026-11-28", "+1 done"]));
    expect(svg).toContain("1 more item done since 2026-11-28, when the history starts");
  });

  it("shows a drop as a negative number, in red", () => {
    const drop = history(
      point("2026-11-21T12:00:00Z", "a", { api: [5, "api.a", "api.b"] }),
      point(now, "b", { api: [5, "api.a"] }),
    );
    const svg = renderHistoryBadge("demo", drop);
    expect(xmlTexts(svg)).toEqual(expect.arrayContaining(["-1 done"]));
    expect(svg).toContain(`fill="${LOSS_COLOR}"`);
    expect(svg).toContain("1 fewer item done in the 7 days up to 2026-11-30");
  });

  it("counts items, not the percentage, so a growing catalog is no change", () => {
    const grown = history(
      point("2026-11-21T12:00:00Z", "a", { api: [4, "api.a", "api.b"] }),
      point(now, "b", { api: [10, "api.a", "api.b"] }),
    );
    expect(recentChange(grown)?.change).toBe(0);
    expect(xmlTexts(renderHistoryBadge("demo", grown))).toEqual(
      expect.arrayContaining(["no change"]),
    );
  });

  it("has nothing to compare with one point or none", () => {
    expect(recentChange(history(point(now, "a", { api: [1] })))).toBeUndefined();
    expect(xmlTexts(renderHistoryBadge("demo", emptyHistory()))).toEqual(
      expect.arrayContaining(["7-day change", "no points yet"]),
    );
    expect(xmlTexts(renderHistoryBadge("demo", history(point(now, "a", { api: [1] }))))).toEqual(
      expect.arrayContaining(["7-day change", "1 point so far"]),
    );
  });

  it("uses colours with at least 4.5:1 contrast with their white text", () => {
    for (const color of [GAIN_COLOR, LOSS_COLOR]) {
      expect(contrastRatio(color, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("matches the example badges in the README", async () => {
    const examples: Record<string, History> = {
      gain: history(
        point("2026-11-20T12:00:00Z", "a", { api: [8, "a.1", "a.2"] }),
        point(now, "b", { api: [8, "a.1", "a.2", "a.3", "a.4", "a.5"] }),
      ),
      loss: history(
        point("2026-11-20T12:00:00Z", "a", { api: [8, "a.1", "a.2"] }),
        point(now, "b", { api: [8, "a.1"] }),
      ),
      since: history(
        point("2026-11-28T12:00:00Z", "a", { api: [8, "a.1"] }),
        point(now, "b", { api: [8, "a.1", "a.2", "a.3"] }),
      ),
      none: history(point(now, "a", { api: [8, "a.1"] })),
    };
    for (const [name, value] of Object.entries(examples)) {
      await expect(renderHistoryBadge("example", value)).toMatchFileSnapshot(
        `../docs/images/badges/history-${name}.svg`,
      );
    }
  });
});

describe("the history chart @history.page", () => {
  it("picks a round top and step for the vertical axis", () => {
    expect(axis(0)).toEqual({ top: 1, step: 1 });
    expect(axis(5)).toEqual({ top: 5, step: 1 });
    expect(axis(16)).toEqual({ top: 20, step: 5 });
    expect(axis(100)).toEqual({ top: 100, step: 20 });
    expect(axis(101)).toEqual({ top: 150, step: 50 });
  });

  it("draws a line for the items done and one for the items in the catalog", () => {
    const { catalog, history: value } = example();
    const svg = renderChart(catalog.project, value);
    const total = /<path class="total" d="([^"]+)"/.exec(svg)?.[1] ?? "";
    const done = /<path class="done" d="([^"]+)"/.exec(svg)?.[1] ?? "";
    // Four points: a move and three steps across and up or down.
    expect(total.match(/H/g)).toHaveLength(3);
    expect(done.match(/H/g)).toHaveLength(3);
    expect(svg.match(/<circle /g)).toHaveLength(4);
    // The catalog grew once, from 12 to 15 items: the total line goes up once, and
    // ends higher than it starts. A step with no change has no "V".
    const ys =
      total
        .match(/(?:M[\d.]+ |V)([\d.]+)/g)
        ?.map((part) => Number(part.replace(/^M[\d.]+ |^V/, ""))) ?? [];
    expect(ys).toHaveLength(2);
    expect(ys.at(-1)).toBeLessThan(ys[0] ?? 0);
    // The catalog's dashed line is drawn after the done line, so it stays visible
    // where the two meet; the legend gives the latest values.
    expect(svg.indexOf('<path class="total"')).toBeGreaterThan(svg.indexOf('<path class="done"'));
    expect(xmlTexts(svg)).toEqual(
      expect.arrayContaining([
        "2026-11-16",
        "2026-11-27",
        "Items done: 6",
        "Items in the catalog: 15",
      ]),
    );
  });

  it("draws a single point as a dot, and says so when there are none", () => {
    const one = renderChart(
      "demo",
      history(point("2026-11-30T12:00:00Z", "a", { api: [4, "a.1"] })),
    );
    expect(one.match(/<circle /g)).toHaveLength(1);
    // A step line through one point would have no length: each line is a short
    // stroke at its value instead, so both show (the legend's strokes come last).
    const lines = one.match(/<path class="(?:done|total)" d="[^"]*"/g) ?? [];
    expect(lines).toHaveLength(4);
    expect(lines.slice(0, 2).every((line) => line.endsWith('h24"'))).toBe(true);
    expect(xmlTexts(one)).toEqual(expect.arrayContaining(["2026-11-30 · first point"]));
    expect(summaryWords(history(point("2026-11-30T12:00:00Z", "a", { api: [4, "a.1"] })))).toBe(
      "1 of 4 items done on 2026-11-30, the first point",
    );
    const none = renderChart("demo", emptyHistory());
    expect(none).not.toContain("<circle");
    expect(xmlTexts(none)).toEqual(
      expect.arrayContaining(["No points yet: one per push to the default branch."]),
    );
  });

  it("escapes the project's name", async () => {
    const svg = renderChart(HOSTILE, history(point("2026-11-30T12:00:00Z", "a", { api: [1] })));
    expect(svg).not.toContain("<script>");
    // Cleaned (the invisible and control characters go) and cut to 40 characters.
    expect(xmlTexts(svg).join(" ")).toContain("<script>alert(\"x\")</script> & 'quotes'…");
    await expect(svg).toMatchFileSnapshot("./__snapshots__/history/escaped.svg");
  });

  it("matches the example chart in the README", async () => {
    const { catalog, history: value } = example();
    await expect(renderChart(catalog.project, value)).toMatchFileSnapshot(
      "../docs/images/history-chart.svg",
    );
  });
});

describe("the history page @history.page", () => {
  it("matches the example page", async () => {
    const { catalog, history: value } = example();
    const html = renderHistoryPage(catalog, value, { source: SOURCE });
    expect(html).toContain(
      "<strong>6 of 15 items done</strong> at the latest point; 2 more items done in the 7 days up to 2026-11-27.",
    );
    // The alt text says what the chart shows, since an <img> hides the SVG's own text.
    expect(html).toContain(
      '<img src="history.svg" width="480" height="260" alt="Chart: Items done went from 3 on 2026-11-16 to 6 on 2026-11-27, and items in the catalog from 12 to 15. The tables below give the same numbers.">',
    );
    expect(html).toContain(
      '<a href="https://github.com/octo/demo/commit/e5a8d2f7b1c4e9a3d6f0b8c2e5a1d7f4b9c3e6a0"><code>e5a8d2f</code></a>',
    );
    expect(html).toContain("Newly done: <code>pytest.param</code>");
    expect(html).toContain("No longer done: <code>vitest.list</code>");
    await expect(html).toMatchFileSnapshot("./__snapshots__/history/example.html");
  });

  it("gives each area's change over the same window as the badge", () => {
    const { catalog, history: value } = example();
    const html = renderHistoryPage(catalog, value, {});
    // Against the point of 2026-11-19: Vitest 2 → 2, Pester 1 → 2, pytest 1 → 2.
    expect(html).toContain('<th scope="col" class="num">7 days to 2026-11-27</th>');
    expect(html).toContain(
      '<tr><th scope="row">Pester</th><td class="num">2</td><td class="num">4</td><td class="num"><span class="up">+1</span></td></tr>',
    );
    expect(html).toContain(
      '<tr><th scope="row">Vitest</th><td class="num">2</td><td class="num">5</td><td class="num">0</td></tr>',
    );
    expect(html).not.toContain("/commit/");
  });

  it("folds away the points older than the newest few", () => {
    const many: HistoryPoint[] = Array.from({ length: SHOWN_POINTS + 2 }, (_, index) => ({
      time: `2026-11-01T00:${String(index).padStart(2, "0")}:00Z`,
      commit: index.toString(16).padStart(40, "0"),
      areas: [{ id: "api", total: 2, done: [] }],
    }));
    const html = renderHistoryPage(
      { project: "demo", areas: [{ id: "api", title: "API", items: [] }] },
      history(...many),
      {},
    );
    expect(html).toContain("<details><summary>2 older points</summary>");
    expect(html.match(/<tr><td>2026-11-01/g)).toHaveLength(SHOWN_POINTS + 2);
  });

  it("says there are no points yet, with no tables", () => {
    const html = renderHistoryPage({ project: "demo", areas: [] }, emptyHistory(), {});
    expect(html).toContain("No points yet. One is recorded on each push to the default branch.");
    expect(html).not.toContain("<table");
  });

  it("escapes text from the catalog and keeps its Content Security Policy", async () => {
    const catalog: Catalog = {
      project: HOSTILE,
      areas: [{ id: "api", title: HOSTILE, items: [] }],
    };
    const html = renderHistoryPage(
      catalog,
      history(point("2026-11-30T12:00:00Z", "a", { api: [1] })),
      {},
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &apos;quotes&apos; evil",
    );
    expect(html).toContain("default-src 'none'");
    await expect(html).toMatchFileSnapshot("./__snapshots__/history/escaped.html");
  });

  it("counts done items across areas", () => {
    expect(
      doneCount(point("2026-11-30T12:00:00Z", "a", { api: [3, "a.1", "a.2"], docs: [2, "d.1"] })),
    ).toBe(3);
  });
});
