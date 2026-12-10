import { readFileSync } from "node:fs";
import sax from "sax";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../src/badges/color.js";
import { parseCatalog } from "../src/catalog/parse.js";
import type { Catalog } from "../src/catalog/schema.js";
import { evaluate } from "../src/evidence/evaluate.js";
import { parseJUnitReport, type TestCase } from "../src/evidence/junit.js";
import { CONTENT_SECURITY_POLICY, FOLD_AFTER, renderReport } from "../src/report/html.js";
import { fileUrl, relativeFilePath, sourceFromEnv, type Source } from "../src/report/links.js";
import { MAP_COLORS, MAX_COLUMNS, renderMap } from "../src/report/map.js";

const SOURCE: Source = {
  serverUrl: "https://github.com",
  repository: "octo/demo",
  sha: "0123456789abcdef0123456789abcdef01234567",
  runId: "42",
};

/** A passing, failing or skipped case in tests/demo.test.ts. */
function tc(name: string, status: TestCase["status"] = "passed", flaky = false): TestCase {
  return { file: "junit.xml", suite: "", classname: "tests/demo.test.ts", name, status, flaky };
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

/** The catalog and reports in tests/fixtures/junit, written by the real tools (generate.sh). */
function examples() {
  const folder = new URL("fixtures/junit/", import.meta.url);
  const read = (file: string) => readFileSync(new URL(file, folder), "utf8");
  const parsed = parseCatalog(read("catalog.yml"));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const reports = ["vitest.xml", "pester.xml", "pytest.xml", "playwright.xml", "maven.xml"];
  const cases = reports.flatMap((file) =>
    parseJUnitReport(read(file), `tests/fixtures/junit/${file}`),
  );
  return { catalog: parsed.catalog, result: evaluate(parsed.catalog, cases) };
}

/** Text with everything that could break out of SVG or HTML. */
const HOSTILE = `<script>alert("x")</script> & 'quotes' \u{202E}evil\u{1}`;

const HOSTILE_CATALOG: Catalog = {
  project: HOSTILE,
  areas: [
    {
      id: "api",
      title: HOSTILE,
      items: [{ id: "api.get", title: HOSTILE, evidence: "junit" }],
    },
    {
      id: "docs",
      title: "Docs",
      items: [
        { id: "docs.guide", title: "Guide", evidence: "manual", done: false, dropped: HOSTILE },
      ],
    },
  ],
};

describe("sourceFromEnv @outputs.report", () => {
  const env = {
    GITHUB_SERVER_URL: "https://github.com/",
    GITHUB_REPOSITORY: "octo/demo",
    GITHUB_SHA: SOURCE.sha,
    GITHUB_RUN_ID: "42",
  };
  const from = (vars: Record<string, string>) => sourceFromEnv((name) => vars[name]);

  it("reads the variables that GitHub sets, without a trailing slash", () => {
    expect(from(env)).toEqual(SOURCE);
  });

  it("leaves out the run when its id is not a number", () => {
    expect(from({ ...env, GITHUB_RUN_ID: "42; rm" })?.runId).toBeUndefined();
  });

  it("gives no source outside a workflow or when a value is not what GitHub sets", () => {
    expect(from({})).toBeUndefined();
    for (const [name, value] of [
      ["GITHUB_SERVER_URL", "javascript:alert(1)"],
      ["GITHUB_SERVER_URL", "http://github.com"],
      ["GITHUB_SERVER_URL", 'https://github.com"><b'],
      ["GITHUB_REPOSITORY", "octo"],
      ["GITHUB_REPOSITORY", "../demo"],
      ["GITHUB_REPOSITORY", "octo/.."],
      ["GITHUB_SHA", "main"],
      ["GITHUB_SHA", SOURCE.sha.toUpperCase()],
    ] as const) {
      expect(from({ ...env, [name]: value }), `${name}=${value}`).toBeUndefined();
    }
  });
});

describe("test file links @outputs.report", () => {
  it("takes a plain relative path as a file path", () => {
    expect(relativeFilePath("tests/main.test.ts")).toBe("tests/main.test.ts");
    expect(relativeFilePath("Demo.Tests.ps1")).toBe("Demo.Tests.ps1");
  });

  it("refuses absolute paths, '..', backslashes and control characters", () => {
    for (const classname of [
      "",
      "/etc/passwd",
      "../secret.ts",
      "tests/../../x",
      "tests//a.ts",
      "./a.ts",
      "C:/a.ts",
      "tests\\a.ts",
      "a\nb.ts",
      "x".repeat(501),
    ]) {
      expect(relativeFilePath(classname), JSON.stringify(classname)).toBeUndefined();
    }
  });

  it("encodes each part of the path, so a name cannot change the link", () => {
    expect(fileUrl(SOURCE, 'tests/a b#c?d"e.ts')).toBe(
      `https://github.com/octo/demo/blob/${SOURCE.sha}/tests/a%20b%23c%3Fd%22e.ts`,
    );
  });
});

describe("renderMap @outputs.map", () => {
  it("draws the example reports from real tools", async () => {
    const { catalog, result } = examples();
    await expect(renderMap(catalog, result)).toMatchFileSnapshot("../docs/images/progress-map.svg");
  });

  it("is valid SVG with every catalog text escaped", async () => {
    const svg = renderMap(HOSTILE_CATALOG, evaluate(HOSTILE_CATALOG, []));
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("\u{202E}");
    expect(xmlTexts(svg).join(" ")).toContain('<script>alert("x")</script>');
    await expect(svg).toMatchFileSnapshot("./__snapshots__/report/escaped.svg");
  });

  it("says the whole result in its accessible name and each area in its description", () => {
    const { catalog, result } = examples();
    const svg = renderMap(catalog, result);
    expect(svg).toContain('aria-label="junit-examples progress map: 11 of 25 items done (44%)"');
    expect(svg).toContain(
      "<desc>Vitest: 2 of 5 items done (40%). Not done: vitest.list, vitest.export, vitest.import.",
    );
  });

  it("draws one cell per item, with a cross on each failure", () => {
    const { catalog, result } = examples();
    const svg = renderMap(catalog, result);
    // The background, 26 items and 4 legend swatches.
    expect(svg.match(/<rect /g)).toHaveLength(1 + 26 + 4);
    // 6 failed items and the legend's.
    expect(svg.match(/class="x"/g)).toHaveLength(6 + 1);
    expect(svg).toContain("<title>pytest.legacy: Legacy parser (Dropped)</title>");
  });

  it(`wraps an area with more than ${String(MAX_COLUMNS)} items onto more lines`, () => {
    const items = Array.from({ length: MAX_COLUMNS + 5 }, (_, n) => ({
      id: `item-${String(n)}`,
      title: `Item ${String(n)}`,
      evidence: "manual" as const,
      done: n % 2 === 0,
    }));
    const catalog: Catalog = { project: "wide", areas: [{ id: "a", title: "A", items }] };
    const svg = renderMap(catalog, evaluate(catalog, []));
    const ys = new Set(
      Array.from(svg.matchAll(/<rect class="done" x="[\d.]+" y="([\d.]+)"/g), (m) => m[1]),
    );
    // Done cells on two lines, and the legend's swatch.
    expect(ys.size).toBe(3);
  });

  it("writes 'no items' for an empty area and '–' for its count", () => {
    const catalog: Catalog = { project: "empty", areas: [{ id: "a", title: "A", items: [] }] };
    const svg = renderMap(catalog, evaluate(catalog, []));
    expect(svg).toContain(">no items</text>");
    expect(svg).toContain(">–</text>");
    expect(svg).toContain('aria-label="empty progress map: no items to count"');
  });

  it("keeps every cell colour at 3:1 or more against the page, in both themes", () => {
    for (const theme of ["light", "dark"] as const) {
      const colors = MAP_COLORS[theme];
      for (const key of ["done", "failed", "pending", "dropped", "text", "muted"] as const) {
        expect(contrastRatio(colors[key], colors.page), `${theme} ${key}`).toBeGreaterThanOrEqual(
          3,
        );
      }
      expect(contrastRatio(colors.mark, colors.failed), `${theme} cross`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("renderReport @outputs.report", () => {
  const always = () => true;

  it("reports the example results from real tools", async () => {
    const { catalog, result } = examples();
    const html = renderReport(catalog, result, {
      source: SOURCE,
      isFile: (path) => path === "pester/Demo.Tests.ps1",
    });
    await expect(html).toMatchFileSnapshot("./__snapshots__/report/example.html");
  });

  it("gives every item its result and why it is not done", () => {
    const { catalog, result } = examples();
    const html = renderReport(catalog, result, { isFile: always });
    expect(html).toContain('<tr id="item-vitest.list">');
    expect(html).toContain('<span class="pill failed">Failed</span>');
    expect(html).toContain('<span class="pill pending">No tests</span>');
    expect(html).toContain("No test is tagged <code>@vitest.import</code>.");
    // The reason is not repeated next to the result when the tests column says it.
    expect(html).not.toContain("no test is tagged @vitest.import");
    expect(html).toContain(
      '<span class="test missing">Not found</span> <span class="name">test_removed</span>',
    );
    expect(html).toContain(
      '<span class="pill dropped">Dropped</span><span class="why">Replaced by pytest.parse</span>',
    );
    expect(html).toContain("<code>@vitest.gte</code>");
  });

  it("forbids scripts and outside requests with a Content Security Policy", () => {
    const { catalog, result } = examples();
    const html = renderReport(catalog, result, { isFile: always });
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).not.toContain("script-src");
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    );
    expect(html).not.toMatch(/<script|<link|<iframe|<form|@import|url\(/i);
  });

  it("escapes every text from the catalog and the reports", async () => {
    const result = evaluate(HOSTILE_CATALOG, [tc(`${HOSTILE} @api.get`, "failed")]);
    const html = renderReport(HOSTILE_CATALOG, result, { source: SOURCE, isFile: always });
    expect(html).not.toContain("<script");
    expect(html).not.toContain('"x")');
    expect(html).not.toContain("\u{202E}");
    expect(html).not.toContain("\u{1}");
    expect(html).toContain(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &apos;quotes&apos;",
    );
    await expect(html).toMatchFileSnapshot("./__snapshots__/report/escaped.html");
  });

  it("links a test's file only when it is a file in the repository", () => {
    const catalog: Catalog = {
      project: "demo",
      areas: [{ id: "a", title: "A", items: [{ id: "a.b", title: "B", evidence: "junit" }] }],
    };
    const result = evaluate(catalog, [
      tc("one @a.b"),
      { ...tc("two @a.b"), classname: "../outside.ts" },
      { ...tc("three @a.b"), classname: "tests.test_demo" },
    ]);
    const html = renderReport(catalog, result, {
      source: SOURCE,
      isFile: (path) => path === "tests/demo.test.ts" || path === "../outside.ts",
    });
    expect(html).toContain(
      `<a class="file" href="https://github.com/octo/demo/blob/${SOURCE.sha}/tests/demo.test.ts">tests/demo.test.ts</a>`,
    );
    expect(html).toContain('<span class="file">../outside.ts</span>');
    expect(html).toContain('<span class="file">tests.test_demo</span>');
  });

  it("marks tests that ran more than once or passed after a retry", () => {
    const catalog: Catalog = {
      project: "demo",
      areas: [{ id: "a", title: "A", items: [{ id: "a.b", title: "B", evidence: "junit" }] }],
    };
    const result = evaluate(catalog, [tc("x @a.b"), tc("x @a.b", "passed", true)]);
    const html = renderReport(catalog, result, { isFile: always });
    expect(html).toContain('<span class="note">(passed after a retry, ran 2 times)</span>');
  });

  it(`folds the passing and skipped tests away when an item has more than ${String(FOLD_AFTER)}`, () => {
    const catalog: Catalog = {
      project: "demo",
      areas: [
        {
          id: "a",
          title: "A",
          items: [
            { id: "a.few", title: "Few", evidence: "junit" },
            {
              id: "a.many",
              title: "Many",
              evidence: "junit",
              tests: [{ name: "gone" }],
            },
          ],
        },
      ],
    };
    const result = evaluate(catalog, [
      ...Array.from({ length: FOLD_AFTER }, (_, n) => tc(`few ${String(n)} @a.few`)),
      tc("broken @a.many", "failed"),
      tc("skipped @a.many", "skipped"),
      ...Array.from({ length: FOLD_AFTER }, (_, n) => tc(`many ${String(n)} @a.many`)),
    ]);
    const html = renderReport(catalog, result, { isFile: always });
    const [few, many] = html.split('<tr id="item-a.many">') as [string, string];

    expect(few).not.toContain("<details>");
    expect(few.match(/class="test passed"/g)).toHaveLength(FOLD_AFTER);

    // The failure and the test not found stay in sight, before the fold.
    const fold = many.indexOf("<details>");
    expect(fold).toBeGreaterThan(many.indexOf("broken @a.many"));
    expect(fold).toBeGreaterThan(many.indexOf("Not found"));
    expect(many).toContain(
      `<summary>${String(FOLD_AFTER + 1)} more: ${String(FOLD_AFTER)} passed, 1 skipped</summary>`,
    );
    expect(many.slice(fold)).toContain("skipped @a.many");
    expect(many.slice(fold)).not.toContain("broken @a.many");
  });

  it("counts every test in the fold's summary when none failed", () => {
    const catalog: Catalog = {
      project: "demo",
      areas: [{ id: "a", title: "A", items: [{ id: "a.b", title: "B", evidence: "junit" }] }],
    };
    const result = evaluate(
      catalog,
      Array.from({ length: FOLD_AFTER + 1 }, (_, n) => tc(`t ${String(n)} @a.b`)),
    );
    const html = renderReport(catalog, result, { isFile: always });
    expect(html).toContain(
      `<details><summary>${String(FOLD_AFTER + 1)} tests: ${String(FOLD_AFTER + 1)} passed</summary>`,
    );
  });

  it("says when an item is decided by hand, and when an area has no items", () => {
    const catalog: Catalog = {
      project: "demo",
      areas: [
        { id: "a", title: "A", items: [{ id: "a.b", title: "B", evidence: "manual", done: true }] },
        { id: "empty", title: "Empty", items: [] },
      ],
    };
    const html = renderReport(catalog, evaluate(catalog, []), { isFile: always });
    expect(html).toContain("Decided by hand in the catalog.");
    expect(html).toContain("This area has no items yet.");
    expect(html).toContain('<span class="count">no items to count</span>');
  });
});
