import { describe, expect, it } from "vitest";
import { parseHistory } from "../src/history/schema.js";
import { DEFAULT_CATALOG, run, tableCell, type FileLocation, type Runner } from "../src/main.js";

/**
 * A runner that records what the action did, with the given inputs and files.
 * findFiles answers from `globs` (pattern to files), or finds a file whose
 * path is exactly the pattern. isFile is true for the given files, getEnv
 * reads from `env`, and the clock says `now`.
 */
function fakeRunner(
  inputs: Record<string, string>,
  files: Record<string, string> = {},
  globs: Record<string, string[]> = {},
  env: Record<string, string> = {},
  now = new Date("2026-11-30T09:15:00Z"),
) {
  const done = {
    logs: [] as string[],
    warnings: [] as string[],
    errors: [] as { message: string; location: FileLocation | undefined }[],
    outputs: {} as Record<string, string>,
    summary: "",
    written: {} as Record<string, string>,
    failed: undefined as string | undefined,
  };
  const runner: Runner = {
    getInput: (name) => inputs[name] ?? "",
    info: (message) => done.logs.push(message),
    warning: (message) => done.warnings.push(message),
    error: (message, location) => done.errors.push({ message, location }),
    setOutput: (name, value) => {
      done.outputs[name] = value;
    },
    addSummary: (markdown) => {
      done.summary += markdown;
      return Promise.resolve();
    },
    readFile: (path) => files[path],
    findFiles: (pattern) => globs[pattern] ?? (pattern in files ? [pattern] : []),
    isFile: (path) => path in files,
    writeFile: (path, text) => {
      done.written[path] = text;
    },
    getEnv: (name) => env[name],
    now: () => now,
    setFailed: (message) => {
      done.failed = message;
    },
  };
  return { runner, done };
}

const CATALOG = `project: demo
areas:
  - id: api
    title: API | v2
    items:
      - id: api.get
        title: Get
        evidence: junit
      - id: api.old
        title: Old endpoint
        evidence: junit
        dropped: Replaced by api.get
  - id: docs
    title: Docs
    items:
      - id: docs.guide
        title: Guide
        evidence: manual
        done: true
`;

/** A JUnit report with the given <testcase> elements. */
function report(...cases: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="tests/api.test.ts">
    ${cases.join("\n    ")}
  </testsuite>
</testsuites>
`;
}

const PASSING = report(
  `<testcase classname="tests/api.test.ts" name="api > gets a user @api.get"/>`,
);

describe("run @catalog.read", () => {
  it("reads the catalog and the reports, and reports the progress of each area", async () => {
    const { runner, done } = fakeRunner(
      { catalog: "docs/progress.yml", reports: "reports/junit.xml" },
      { "docs/progress.yml": CATALOG, "reports/junit.xml": PASSING },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.errors).toEqual([]);
    expect(done.warnings).toEqual([]);
    expect(done.logs).toEqual([
      "roadmap-badges: read docs/progress.yml for demo: 2 areas, 2 items and 1 dropped.",
      "roadmap-badges: read 1 test from 1 report.",
      "roadmap-badges: 2 of 2 items done (100%).",
      "roadmap-badges: wrote 3 badges, progress.svg and progress.html to roadmap-badges/.",
    ]);
    expect(done.outputs).toEqual({
      areas: "2",
      items: "2",
      dropped: "1",
      done: "2",
      percent: "100",
      output: "roadmap-badges",
    });
    expect(done.summary).toContain(
      "**demo**: 2 of 2 items done (100%). Catalog `docs/progress.yml`, 1 JUnit report with 1 test.",
    );
    expect(done.summary).toContain("| API \\| v2 | 1 | 1 | 100% | 1 |");
    expect(done.summary).toContain("| Docs | 1 | 1 | 100% | 0 |");
    expect(done.summary).not.toContain("not done");
  });

  it("uses progress.yml when the input is empty or blank", async () => {
    const { runner, done } = fakeRunner(
      { catalog: "  ", reports: "junit.xml" },
      { [DEFAULT_CATALOG]: CATALOG, "junit.xml": PASSING },
    );
    await run(runner);
    expect(done.failed).toBeUndefined();
    expect(done.logs[0]).toContain(`read ${DEFAULT_CATALOG} for demo`);
  });

  it("fails when there is no catalog, saying how to fix it", async () => {
    const { runner, done } = fakeRunner({ catalog: "progress.yml" });
    await run(runner);
    expect(done.failed).toBe(
      'roadmap-badges: no catalog at progress.yml. Create it, or set the "catalog" input to its path.',
    );
    expect(done.outputs).toEqual({});
    expect(done.summary).toContain("No catalog at `progress.yml`.");
  });

  it("fails on an invalid catalog with one annotation per problem", async () => {
    const broken = CATALOG.replace("title: Get", 'title: ""').replace("done: true", "done: 1");
    const { runner, done } = fakeRunner({ catalog: "progress.yml" }, { "progress.yml": broken });
    await run(runner);
    expect(done.errors).toEqual([
      {
        message: "progress.yml:7:16 areas[0].items[0].title: must not be empty",
        location: { file: "progress.yml", line: 7, column: 16 },
      },
      {
        message: "progress.yml:19:15 areas[1].items[0].done: must be true or false, not 1",
        location: { file: "progress.yml", line: 19, column: 15 },
      },
    ]);
    expect(done.failed).toBe("roadmap-badges: the catalog at progress.yml has 2 problems.");
    expect(done.outputs).toEqual({});
    expect(done.summary).toContain(
      "- `progress.yml:7:16 areas[0].items[0].title: must not be empty`",
    );
  });

  it("keeps a backtick in the path from breaking the summary's code span", async () => {
    const { runner, done } = fakeRunner({ catalog: "a`b.yml" });
    await run(runner);
    expect(done.summary).toContain("`a'b.yml`");
  });

  it("fails the step with the error's message instead of throwing", async () => {
    const { runner, done } = fakeRunner({});
    runner.readFile = () => {
      throw new Error("disk unavailable");
    };
    await expect(run(runner)).resolves.toBeUndefined();
    expect(done.failed).toBe("disk unavailable");
    expect(done.outputs).toEqual({});
    expect(done.summary).toBe("");
  });
});

describe("run writes the badges @outputs.badges", () => {
  it("writes one badge for the catalog and one per area, and says where", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": PASSING },
    );
    await run(runner);
    expect(Object.keys(done.written)).toEqual([
      "roadmap-badges/badge.svg",
      "roadmap-badges/badge-api.svg",
      "roadmap-badges/badge-docs.svg",
      "roadmap-badges/progress.svg",
      "roadmap-badges/progress.html",
    ]);
    expect(done.written["roadmap-badges/badge-api.svg"]).toContain(
      'aria-label="API | v2: 100% (1 of 1 item done)"',
    );
    expect(done.summary).toContain(
      "3 badges, the progress map (`progress.svg`) and the report (`progress.html`) written to `roadmap-badges/`.",
    );
  });

  it("writes them to the folder in the output input", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml", output: " site/badges/ " },
      { "progress.yml": CATALOG, "junit.xml": PASSING },
    );
    await run(runner);
    expect(Object.keys(done.written)).toContain("site/badges/badge.svg");
    expect(done.outputs.output).toBe("site/badges/");
  });

  it("refuses an output folder outside the repository, before reading anything", async () => {
    for (const output of ["../site", "a/../../b", "/tmp/badges", "C:\\badges", "a\\..\\..\\b"]) {
      const { runner, done } = fakeRunner(
        { reports: "junit.xml", output },
        { "progress.yml": CATALOG, "junit.xml": PASSING },
      );
      await run(runner);
      expect(done.failed, output).toBe(
        `roadmap-badges: the "output" input must be a folder inside the repository, such as roadmap-badges, not "${output}".`,
      );
      expect(done.written, output).toEqual({});
    }
  });

  it("uses the colours from the catalog's thresholds", async () => {
    const catalog = CATALOG.replace(
      "project: demo\n",
      'project: demo\nbadges:\n  thresholds:\n    - { from: 0, color: "#0a0a0a" }\n',
    );
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": catalog, "junit.xml": PASSING },
    );
    await run(runner);
    expect(done.failed).toBeUndefined();
    expect(done.written["roadmap-badges/badge.svg"]).toContain('fill="#0a0a0a"');
  });

  it("writes nothing when the catalog is invalid", async () => {
    const { runner, done } = fakeRunner({}, { "progress.yml": "project: demo\n" });
    await run(runner);
    expect(done.failed).toBeDefined();
    expect(done.written).toEqual({});
  });
});

const GITHUB_ENV = {
  GITHUB_SERVER_URL: "https://github.com",
  GITHUB_REPOSITORY: "octo/demo",
  GITHUB_SHA: "0123456789abcdef0123456789abcdef01234567",
  GITHUB_RUN_ID: "42",
};

describe("run writes the map @outputs.map", () => {
  it("writes progress.svg with every area of the catalog", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml", output: "site" },
      { "progress.yml": CATALOG, "junit.xml": PASSING },
    );
    await run(runner);
    const map = done.written["site/progress.svg"] ?? "";
    expect(map).toContain('aria-label="demo progress map: 2 of 2 items done (100%)"');
    expect(map).toContain("API | v2");
    expect(map).toContain(">Docs</text>");
  });
});

describe("run writes the report @outputs.report", () => {
  it("links the commit, the run and a test's file when it is in the repository", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": PASSING, "tests/api.test.ts": "" },
      {},
      GITHUB_ENV,
    );
    await run(runner);
    const html = done.written["roadmap-badges/progress.html"] ?? "";
    expect(html).toContain(
      'href="https://github.com/octo/demo/commit/0123456789abcdef0123456789abcdef01234567"',
    );
    expect(html).toContain('href="https://github.com/octo/demo/actions/runs/42"');
    expect(html).toContain(
      'href="https://github.com/octo/demo/blob/0123456789abcdef0123456789abcdef01234567/tests/api.test.ts"',
    );
  });

  it("names a test's file without a link when it is not in the repository", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": PASSING },
      {},
      GITHUB_ENV,
    );
    await run(runner);
    const html = done.written["roadmap-badges/progress.html"] ?? "";
    expect(html).toContain('<span class="file">tests/api.test.ts</span>');
    expect(html).not.toContain("/blob/");
  });

  it("has no links outside a workflow", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": PASSING, "tests/api.test.ts": "" },
    );
    await run(runner);
    const html = done.written["roadmap-badges/progress.html"] ?? "";
    expect(html).not.toContain("https://github.com/octo");
    expect(html).toContain("1 test in the reports");
  });
});

describe("run with test reports @evidence.junit", () => {
  it("lists every item that is not done, with the reason", async () => {
    const catalog = `project: demo
areas:
  - id: api
    title: API
    items:
      - { id: api.get, title: Get a user, evidence: junit }
      - { id: api.list, title: List users, evidence: junit }
      - { id: api.find, title: Find users, evidence: junit, tests: [{ name: test_find }] }
      - { id: api.export, title: Export, evidence: junit }
      - { id: api.docs, title: Docs, evidence: manual, done: false }
`;
    const junit = report(
      `<testcase classname="api" name="gets a user @api.get"><failure message="500"/></testcase>`,
      `<testcase classname="api" name="lists users @api.list"><skipped/></testcase>`,
    );
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": catalog, "junit.xml": junit },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.outputs).toMatchObject({ done: "0", percent: "0" });
    expect(done.summary).toContain("<summary>5 items not done</summary>");
    expect(done.summary).toContain(
      '| `api.get` Get a user | API | failed: "gets a user @api.get" |',
    );
    expect(done.summary).toContain(
      '| `api.list` List users | API | skipped: "lists users @api.list" |',
    );
    expect(done.summary).toContain(
      '| `api.find` Find users | API | not in any report: "test\\_find" |',
    );
    expect(done.summary).toContain("| `api.export` Export | API | no test is tagged @api.export |");
    expect(done.summary).toContain("| `api.docs` Docs | API | marked as not done |");
  });

  it("fails when the catalog has items proved by tests but no reports were given", async () => {
    const { runner, done } = fakeRunner({}, { "progress.yml": CATALOG });
    await run(runner);

    expect(done.failed).toBe(
      "roadmap-badges: the catalog has items proved by tests, but no reports were given. " +
        'Set the "reports" input to the JUnit XML files that your tests write.',
    );
    expect(done.outputs).not.toHaveProperty("done");
  });

  it("needs no reports when every item that counts is manual", async () => {
    const catalog = CATALOG.replace(
      "        evidence: junit\n      - id: api.old",
      "        evidence: manual\n        done: false\n      - id: api.old",
    );
    const { runner, done } = fakeRunner({}, { "progress.yml": catalog });
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.logs).toContain("roadmap-badges: 1 of 2 items done (50%).");
    expect(done.summary).toContain("Catalog `progress.yml`, no test reports.");
  });

  it("fails when a pattern matches no file, instead of reporting 0 %", async () => {
    const { runner, done } = fakeRunner(
      { reports: "reports/*.xml\ntest-results/*.xml" },
      { "progress.yml": CATALOG, "test-results/a.xml": PASSING },
      { "test-results/*.xml": ["test-results/a.xml"] },
    );
    await run(runner);

    expect(done.errors).toEqual([
      {
        message: "roadmap-badges: no file matches the reports pattern reports/*.xml",
        location: undefined,
      },
    ]);
    expect(done.failed).toBe("roadmap-badges: 1 problem with the test reports.");
    expect(done.summary).toContain("- `no file matches the reports pattern reports/*.xml`");
    expect(done.outputs).not.toHaveProperty("percent");
  });

  it("fails on reports it cannot read, naming each file and the line when it is known", async () => {
    const { runner, done } = fakeRunner(
      { reports: "reports/*.xml" },
      {
        "progress.yml": CATALOG,
        "reports/broken.xml": "<testsuite>\n<testcase name='a'></testsuite>",
        "reports/empty.xml": "",
      },
      { "reports/*.xml": ["reports/broken.xml", "reports/empty.xml"] },
    );
    await run(runner);

    expect(done.errors).toEqual([
      {
        message: expect.stringMatching(
          /^roadmap-badges: reports\/broken\.xml:2:\d+: invalid XML: /,
        ) as string,
        location: { file: "reports/broken.xml", line: 2, column: expect.any(Number) as number },
      },
      { message: "roadmap-badges: reports/empty.xml: the file is empty", location: undefined },
    ]);
    expect(done.failed).toBe("roadmap-badges: 2 problems with the test reports.");
  });

  it("reads a file that two patterns match only once", async () => {
    const { runner, done } = fakeRunner(
      { reports: "reports/*.xml\nreports/junit.xml" },
      { "progress.yml": CATALOG, "reports/junit.xml": PASSING },
      { "reports/*.xml": ["reports/junit.xml"] },
    );
    await run(runner);

    expect(done.logs).toContain("roadmap-badges: read 1 test from 1 report.");
    expect(done.summary).not.toContain("more than once");
  });

  it("reads a file once when two patterns spell its path differently", async () => {
    const { runner, done } = fakeRunner(
      { reports: "reports/junit.xml\n./reports/junit.xml" },
      { "progress.yml": CATALOG, "reports/junit.xml": PASSING, "./reports/junit.xml": PASSING },
    );
    await run(runner);

    expect(done.logs).toContain("roadmap-badges: read 1 test from 1 report.");
  });

  it("warns about a report with no test cases and carries on", async () => {
    const { runner, done } = fakeRunner(
      { reports: "a.xml\nnone.xml" },
      { "progress.yml": CATALOG, "a.xml": PASSING, "none.xml": "<testsuites/>" },
    );
    await run(runner);

    expect(done.warnings).toEqual(["roadmap-badges: none.xml has no test cases."]);
    expect(done.failed).toBeUndefined();
    expect(done.outputs).toMatchObject({ percent: "100" });
  });

  it("notes tests that appear more than once and tests that passed on a retry", async () => {
    const twice = report(
      `<testcase classname="api" name="gets a user @api.get"/>`,
      `<testcase classname="api" name="gets a user @api.get"><flakyFailure/></testcase>`,
    );
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": twice },
    );
    await run(runner);

    expect(done.summary).toContain(
      "- 1 test appears more than once; a failure in any run counts, and a pass counts over a skip.",
    );
    expect(done.summary).toContain("- 1 test passed only after a retry.");
  });
});

describe("run with metric files @evidence.metric", () => {
  const METRICS = `project: demo
areas:
  - id: quality
    title: Quality
    items:
      - id: quality.lines
        title: Line coverage
        evidence: metric
        file: coverage/coverage-summary.json
        field: total.lines.pct
        min: 80
      - id: quality.branches
        title: Branch coverage
        evidence: metric
        file: coverage/coverage-summary.json
        field: total.branches.pct
        min: 80
      - id: quality.speed
        title: Fast enough
        evidence: metric
        file: bench/results.json
        field: median.ms
        max: 200
      - id: quality.old
        title: Old score
        evidence: metric
        file: old/score.json
        field: score
        min: 1
        dropped: The tool that wrote it is gone
`;
  const COVERAGE = JSON.stringify({
    total: { lines: { pct: 84.5 }, branches: { pct: 75 } },
  });

  it("reads each file once, without reports, and says what it read", async () => {
    const { runner, done } = fakeRunner(
      {},
      {
        "progress.yml": METRICS,
        "coverage/coverage-summary.json": COVERAGE,
        "bench/results.json": '{"median": {"ms": 180}}',
      },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.warnings).toEqual([]);
    expect(done.logs).toContain("roadmap-badges: read 2 metric files.");
    expect(done.logs).toContain("roadmap-badges: 2 of 3 items done (66%).");
    expect(done.summary).toContain("Catalog `progress.yml`, 2 metric files, no test reports.");
    expect(done.summary).toContain(
      "| `quality.branches` Branch coverage | Quality | 75 is below the minimum of 80 |",
    );
    const html = done.written["roadmap-badges/progress.html"] ?? "";
    expect(html).toContain('<span class="pill pending">Target missed</span>');
    expect(html).toContain(
      '<strong class="value">84.5</strong> <span class="note">· target ≥ 80</span>',
    );
    expect(html).toContain("coverage/coverage-summary.json →&nbsp;total.lines.pct");
    expect(html).toContain("2 metric files");
    expect(html).not.toContain("tests in the reports");
  });

  it("fails when a metric file is missing or is not valid JSON, before writing anything", async () => {
    const { runner, done } = fakeRunner(
      {},
      { "progress.yml": METRICS, "coverage/coverage-summary.json": "{ not json" },
    );
    await run(runner);

    expect(done.errors.map((error) => error.message)).toEqual([
      expect.stringMatching(
        /^roadmap-badges: coverage\/coverage-summary\.json is not valid JSON: /,
      ) as unknown,
      "roadmap-badges: no metric file at bench/results.json, which quality.speed reads",
    ]);
    expect(done.failed).toBe("roadmap-badges: 2 problems with the metric files.");
    expect(done.summary).toContain("2 problems with the metric files:");
    expect(done.written).toEqual({});
    expect(done.outputs).not.toHaveProperty("percent");
  });

  it("warns about a field with no number and counts the item as not done", async () => {
    const { runner, done } = fakeRunner(
      {},
      {
        "progress.yml": METRICS,
        "coverage/coverage-summary.json": COVERAGE,
        "bench/results.json": '{"mean": {"ms": 180}}',
      },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.warnings).toEqual([
      'roadmap-badges: quality.speed: no number in bench/results.json: no "median" in the top level.',
    ]);
    expect(done.logs).toContain("roadmap-badges: 1 of 3 items done (33%).");
  });

  it("refuses a metric file larger than 50 MB without parsing it", async () => {
    const { runner, done } = fakeRunner(
      {},
      {
        "progress.yml": METRICS,
        "coverage/coverage-summary.json": COVERAGE,
        "bench/results.json": " ".repeat(50 * 1024 * 1024 + 1),
      },
    );
    await run(runner);

    expect(done.errors.map((error) => error.message)).toEqual([
      "roadmap-badges: bench/results.json is larger than 50 MB",
    ]);
    expect(done.failed).toBe("roadmap-badges: 1 problem with the metric files.");
  });

  it("lists a metric file it cannot read, such as a folder, instead of crashing", async () => {
    const files: Record<string, string> = {
      "progress.yml": METRICS,
      "coverage/coverage-summary.json": COVERAGE,
    };
    const { runner, done } = fakeRunner({}, files);
    runner.readFile = (path) => {
      if (path === "bench/results.json")
        throw new Error("EISDIR: illegal operation on a directory");
      return files[path];
    };
    await run(runner);

    expect(done.errors.map((error) => error.message)).toEqual([
      "roadmap-badges: cannot read bench/results.json: EISDIR: illegal operation on a directory",
    ]);
    expect(done.failed).toBe("roadmap-badges: 1 problem with the metric files.");
    expect(done.written).toEqual({});
  });

  it("reads a file that starts with a byte order mark", async () => {
    const { runner, done } = fakeRunner(
      {},
      {
        "progress.yml": METRICS,
        "coverage/coverage-summary.json": String.fromCharCode(0xfeff) + COVERAGE,
        "bench/results.json": '{"median": {"ms": 180}}',
      },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.logs).toContain("roadmap-badges: 2 of 3 items done (66%).");
  });
});

describe("run with OpenAPI areas @catalog.openapi", () => {
  const OPENAPI_CATALOG = `project: demo
areas:
  - id: api
    title: API
    openapi: openapi.yaml
    items:
      - id: api.delete-pet
        title: Delete a pet
        evidence: junit
        dropped: Not offered yet
      - id: api.docs
        title: API guide
        evidence: manual
        done: true
`;
  const SPEC = `openapi: 3.1.0
paths:
  /pets:
    get:
      operationId: listPets
      summary: List all pets
    post:
      operationId: createPet
  /pets/{petId}:
    get: {}
    delete:
      operationId: deletePet
`;
  const REPORT = report(
    `<testcase classname="tests/pets.test.ts" name="lists pets @api.list-pets"/>`,
    `<testcase classname="tests/pets.test.ts" name="gets one pet @api.get-pets-pet-id"><failure/></testcase>`,
  );

  it("adds an item per operation, in place of the hand-written one with its id", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": OPENAPI_CATALOG, "openapi.yaml": SPEC, "junit.xml": REPORT },
      {},
      {
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "octo/pets",
        GITHUB_SHA: "a".repeat(40),
      },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.errors).toEqual([]);
    expect(done.warnings).toEqual([]);
    expect(done.logs.slice(0, 2)).toEqual([
      "roadmap-badges: read progress.yml for demo: 1 area, 4 items and 1 dropped.",
      "roadmap-badges: read 4 operations from openapi.yaml.",
    ]);
    expect(done.logs).toContain("roadmap-badges: 2 of 4 items done (50%).");
    expect(done.outputs).toMatchObject({ items: "4", dropped: "1", done: "2", percent: "50" });
    expect(done.summary).toContain(
      "Catalog `progress.yml`, 1 OpenAPI specification, 1 JUnit report with 2 tests.",
    );
    expect(done.summary).toContain(
      "| `api.create-pet` POST /pets | API | no test is tagged @api.create-pet |",
    );

    const html = done.written["roadmap-badges/progress.html"] ?? "";
    expect(html).toContain(
      '<p class="note">One item per operation in <a href="https://github.com/octo/pets/blob/' +
        "a".repeat(40) +
        '/openapi.yaml"><code>openapi.yaml</code></a>.</p>',
    );
    const ids = [...html.matchAll(/<tr id="item-([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toEqual([
      "api.list-pets",
      "api.create-pet",
      "api.get-pets-pet-id",
      "api.delete-pet",
      "api.docs",
    ]);
    expect(html).toContain('<span class="title">GET /pets: List all pets</span>');
  });

  it("warns when a specification has no operations", async () => {
    const { runner, done } = fakeRunner(
      {},
      {
        "progress.yml": OPENAPI_CATALOG,
        "openapi.yaml": "openapi: 3.1.0\nwebhooks: {}\n",
      },
    );
    await run(runner);

    expect(done.failed).toBeUndefined();
    expect(done.warnings).toEqual([
      "roadmap-badges: openapi.yaml has no operations, so the area api gets no items from it.",
    ]);
    expect(done.logs).toContain("roadmap-badges: 1 of 1 item done (100%).");
  });

  it("fails before writing anything when the specification is missing", async () => {
    const { runner, done } = fakeRunner({}, { "progress.yml": OPENAPI_CATALOG });
    await run(runner);

    expect(done.errors).toEqual([
      {
        message:
          "roadmap-badges: no OpenAPI specification at openapi.yaml, which the area api reads",
        location: undefined,
      },
    ]);
    expect(done.failed).toBe("roadmap-badges: 1 problem with the OpenAPI specifications.");
    expect(done.summary).toContain("1 problem with the OpenAPI specifications:");
    expect(done.written).toEqual({});
    expect(done.outputs).toEqual({});
  });

  it("shows each problem in the specification on its line", async () => {
    const spec = SPEC.replace("operationId: createPet", "operationId: listPets").replace(
      "    get: {}",
      "    GET: {}",
    );
    const { runner, done } = fakeRunner(
      {},
      { "progress.yml": OPENAPI_CATALOG, "openapi.yaml": spec },
    );
    await run(runner);

    expect(done.errors).toEqual([
      {
        message: "roadmap-badges: openapi.yaml:10:5 methods are lowercase in OpenAPI: get, not GET",
        location: { file: "openapi.yaml", line: 10, column: 5 },
      },
    ]);
    expect(done.written).toEqual({});

    const clash = fakeRunner(
      {},
      { "progress.yml": OPENAPI_CATALOG, "openapi.yaml": SPEC.replace("createPet", "listPets") },
    );
    await run(clash.runner);
    expect(clash.done.errors).toEqual([
      {
        message:
          'roadmap-badges: openapi.yaml:7:5 POST /pets and GET /pets (line 4) would both get the item id "api.list-pets": give one of them a different operationId',
        location: { file: "openapi.yaml", line: 7, column: 5 },
      },
    ]);
    expect(clash.done.failed).toBe("roadmap-badges: 1 problem with the OpenAPI specifications.");
  });

  it("reads a specification once when two areas share it", async () => {
    const catalog = `project: demo
areas:
  - id: v1
    title: v1
    openapi: openapi.yaml
  - id: v2
    title: v2
    openapi: openapi.yaml
`;
    const files: Record<string, string> = {
      "progress.yml": catalog,
      "openapi.yaml": SPEC,
      "junit.xml": REPORT,
    };
    const { runner, done } = fakeRunner({ reports: "junit.xml" }, files);
    const read: string[] = [];
    runner.readFile = (path) => {
      read.push(path);
      return files[path];
    };
    await run(runner);

    expect(read.filter((path) => path === "openapi.yaml")).toHaveLength(1);
    expect(done.outputs.items).toBe("8");
    // The tests are tagged for the area api, which this catalog does not have.
    expect(done.warnings).toHaveLength(2);
  });
});

describe("run with tags that match no item @evidence.link", () => {
  const typo = report(
    `<testcase classname="api" name="gets a user @api.get"/>`,
    `<testcase classname="api" name="gets a user @api.gte"/>`,
  );
  const message =
    'roadmap-badges: the tag @api.gte in "gets a user @api.gte" (junit.xml) matches no item in the catalog. Is the id misspelt?';

  it("warns about each tag that matches no item", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml" },
      { "progress.yml": CATALOG, "junit.xml": typo },
    );
    await run(runner);

    expect(done.warnings).toEqual([message]);
    expect(done.failed).toBeUndefined();
    expect(done.summary).toContain("- Tags that match no item: `@api.gte`.");
  });

  it("fails the step on such a tag when strict is on, after setting the outputs", async () => {
    const { runner, done } = fakeRunner(
      { reports: "junit.xml", strict: "true" },
      { "progress.yml": CATALOG, "junit.xml": typo },
    );
    await run(runner);

    expect(done.errors).toEqual([{ message, location: undefined }]);
    expect(done.failed).toBe(
      'roadmap-badges: 1 tag in test names matches no item, and "strict" is on.',
    );
    expect(done.outputs).toMatchObject({ done: "2", percent: "100" });
  });

  it("rejects a strict input that is not true or false", async () => {
    const { runner, done } = fakeRunner({ strict: "yes" }, { "progress.yml": CATALOG });
    await run(runner);
    expect(done.failed).toBe(
      'roadmap-badges: the "strict" input must be true or false, not "yes".',
    );
  });
});

describe("run keeps a history @history.record", () => {
  const PAYLOAD = JSON.stringify({ repository: { default_branch: "main" } });
  /** The environment of a push to main for a commit made of one repeated digit. */
  const push = (digit: string) => ({
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main",
    GITHUB_EVENT_PATH: "/github/event.json",
    GITHUB_SHA: digit.repeat(40),
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_REPOSITORY: "octo/demo",
  });
  const inputs = { reports: "reports/junit.xml", history: "previous/history.json" };

  /** Runs the action with the given history file (or none) and returns what it did. */
  async function runWith(
    history: string | undefined,
    env: Record<string, string>,
    now: Date,
    junit = PASSING,
  ) {
    const files: Record<string, string> = {
      "progress.yml": CATALOG,
      "reports/junit.xml": junit,
      "/github/event.json": PAYLOAD,
    };
    if (history !== undefined) files["previous/history.json"] = history;
    const fake = fakeRunner(inputs, files, {}, env, now);
    await run(fake.runner);
    return fake.done;
  }

  it("starts a history on the first push, and adds a second point on the next one", async () => {
    const first = await runWith(undefined, push("a"), new Date("2026-11-29T10:00:00Z"));
    expect(first.failed).toBeUndefined();
    expect(first.warnings).toEqual([
      "roadmap-badges: no history at previous/history.json, so a new one starts. " +
        "If there should be one, check the path and the step that fetches it before publishing.",
    ]);
    expect(first.outputs["history-points"]).toBe("1");
    expect(first.outputs["history-recorded"]).toBe("true");
    expect(Object.keys(first.written).sort()).toEqual(
      [
        "badge-api.svg",
        "badge-docs.svg",
        "badge.svg",
        "history-badge.svg",
        "history.html",
        "history.json",
        "history.svg",
        "progress.html",
        "progress.svg",
      ].map((file) => `roadmap-badges/${file}`),
    );

    const second = await runWith(
      first.written["roadmap-badges/history.json"],
      push("b"),
      new Date("2026-11-30T10:00:00Z"),
    );
    const read = parseHistory(second.written["roadmap-badges/history.json"] ?? "");
    expect(read.ok && read.history.points.map((point) => [point.time, point.commit])).toEqual([
      ["2026-11-29T10:00:00Z", "a".repeat(40)],
      ["2026-11-30T10:00:00Z", "b".repeat(40)],
    ]);
    expect(second.outputs["history-points"]).toBe("2");
    expect(second.written["roadmap-badges/history.html"]).toContain("2 points since 2026-11-29");
    expect(second.written["roadmap-badges/progress.html"]).toContain(
      '<a href="history.html">history</a>',
    );
    expect(second.summary).toContain(
      "**History**: 2 of 2 items done on 2026-11-30, 2 points since 2026-11-29. " +
        "This run added a point for bbbbbbb.",
    );
  });

  it("replaces the point when a run is repeated on the same commit", async () => {
    const first = await runWith(undefined, push("a"), new Date("2026-11-29T10:00:00Z"), report());
    const again = await runWith(
      first.written["roadmap-badges/history.json"],
      push("a"),
      new Date("2026-11-29T11:00:00Z"),
    );
    const read = parseHistory(again.written["roadmap-badges/history.json"] ?? "");
    expect(read.ok && read.history.points).toEqual([
      {
        time: "2026-11-29T10:00:00Z",
        commit: "a".repeat(40),
        areas: [
          { id: "api", total: 1, done: ["api.get"] },
          { id: "docs", total: 1, done: ["docs.guide"] },
        ],
      },
    ]);
    expect(again.logs).toContain(
      "roadmap-badges: history: replaced the point for aaaaaaa, which a run on the same commit had recorded.",
    );
  });

  it("draws the history on a pull request without adding a point", async () => {
    const first = await runWith(undefined, push("a"), new Date("2026-11-29T10:00:00Z"));
    const history = first.written["roadmap-badges/history.json"] ?? "";
    const pr = await runWith(
      history,
      { ...push("b"), GITHUB_EVENT_NAME: "pull_request", GITHUB_REF: "refs/pull/7/merge" },
      new Date("2026-11-30T10:00:00Z"),
    );
    expect(pr.failed).toBeUndefined();
    expect(pr.written["roadmap-badges/history.json"]).toBe(history);
    expect(pr.outputs["history-recorded"]).toBe("false");
    expect(pr.logs).toContain(
      "roadmap-badges: history: added no point: this run is for a pull_request event, not a push.",
    );
    expect(pr.written["roadmap-badges/history.html"]).toBeDefined();
  });

  it.each([
    ["broken JSON", '{"schemaVersion": 1, "points": [', /is not valid JSON/],
    [
      "a point that does not match the schema",
      '{"schemaVersion": 1, "points": [{"time": "yesterday", "commit": "x", "areas": []}]}',
      /points\[0\]\.time: must be a UTC time/,
    ],
    [
      "a newer schema version",
      '{"schemaVersion": 9, "points": []}',
      /newer version of roadmap-badges/,
    ],
  ])("fails on %s and writes nothing, so the file is never overwritten", async (_, text, error) => {
    const done = await runWith(text, push("a"), new Date("2026-11-30T10:00:00Z"));
    expect(done.failed).toMatch(
      /^roadmap-badges: the history at previous\/history\.json has \d problems?\. It was left as it is, and nothing was written\.$/,
    );
    expect(done.errors[0]?.message).toMatch(error);
    expect(done.written).toEqual({});
    expect(done.summary).toContain("so it was left as it is and nothing was written");
  });

  it("writes no history files without the history input", async () => {
    const { runner, done } = fakeRunner(
      { reports: "reports/junit.xml" },
      { "progress.yml": CATALOG, "reports/junit.xml": PASSING, "/github/event.json": PAYLOAD },
      {},
      push("a"),
    );
    await run(runner);
    expect(Object.keys(done.written).filter((file) => file.includes("history"))).toEqual([]);
    expect(done.outputs["history-points"]).toBeUndefined();
    expect(done.written["roadmap-badges/progress.html"]).not.toContain("history.html");
  });
});

describe("tableCell", () => {
  it("keeps catalog text from ending the cell, adding HTML or formatting", () => {
    expect(tableCell("a | <b>\n*c* & [d](e) `f` _g_ \\ $x$ ~~h~~")).toBe(
      "a \\| &lt;b&gt; \\*c\\* &amp; \\[d\\](e) \\`f\\` \\_g\\_ \\\\ \\$x\\$ \\~\\~h\\~\\~",
    );
  });
});
