import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  expandCatalog,
  operationSlug,
  operationTitle,
  readOperations,
  type Operation,
  type SpecProblem,
} from "../src/catalog/openapi.js";
import { parseCatalog } from "../src/catalog/parse.js";
import type { Catalog } from "../src/catalog/schema.js";
import { evaluate } from "../src/evidence/evaluate.js";
import { parseJUnitReport } from "../src/evidence/junit.js";

/** Joins lines into a YAML document, so tests can show the file as it reads. */
const yaml = (...lines: string[]) => lines.join("\n") + "\n";

/** "METHOD /path operationId? @line:column" for every operation of a valid specification. */
function operationsOf(text: string): string[] {
  const result = readOperations(text);
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.operations.map(
    (op) =>
      `${op.method.toUpperCase()} ${op.path}${op.operationId === undefined ? "" : ` ${op.operationId}`} @${String(op.line)}:${String(op.column)}`,
  );
}

/** The problems of a specification that must be refused. */
function problemsOf(text: string): SpecProblem[] {
  const result = readOperations(text);
  if (result.ok) throw new Error("expected the specification to be refused");
  return result.problems;
}

const PETS = yaml(
  "openapi: 3.1.0",
  "info:",
  "  title: Pets",
  "  version: 1.0.0",
  "paths:",
  "  /pets:",
  "    summary: Every pet",
  "    parameters:",
  "      - name: limit",
  "        in: query",
  "    get:",
  "      operationId: listPets",
  "      summary: List all pets",
  "    post:",
  "      operationId: createPets",
  "  /pets/{petId}:",
  "    get:",
  "      summary: Info for a specific pet",
  "    x-internal: true",
  "  x-generated-by: a tool",
);

describe("readOperations @catalog.openapi", () => {
  it("lists every operation in the order of the specification, with where it is", () => {
    expect(operationsOf(PETS)).toEqual([
      "GET /pets listPets @11:5",
      "POST /pets createPets @14:5",
      "GET /pets/{petId} @17:5",
    ]);
  });

  it("keeps the summary on one line, and leaves out an empty operationId or summary", () => {
    const result = readOperations(
      yaml(
        "openapi: 3.0.3",
        "paths:",
        "  /a:",
        "    get:",
        "      operationId: '  '",
        "      summary: |",
        "        Gets a",
        "        and more",
        "    put:",
        "      summary: ''",
      ),
    );
    if (!result.ok) throw new Error(JSON.stringify(result.problems));
    expect(result.operations.map(({ operationId, summary }) => ({ operationId, summary }))).toEqual(
      [
        { operationId: undefined, summary: "Gets a and more" },
        { operationId: undefined, summary: undefined },
      ],
    );
  });

  it("reads JSON as well as YAML", () => {
    const json = JSON.stringify(
      {
        openapi: "3.0.0",
        paths: { "/users": { get: { operationId: "getUsers" }, delete: {} } },
      },
      null,
      "\t",
    );
    expect(operationsOf(json)).toEqual(["GET /users getUsers @5:4", "DELETE /users @8:4"]);
  });

  it("reads a file that starts with a byte order mark", () => {
    expect(
      operationsOf(
        String.fromCharCode(0xfeff) + yaml("openapi: 3.0.0", "paths:", "  /a:", "    get: {}"),
      ),
    ).toEqual(["GET /a @4:5"]);
  });

  it("reads Swagger 2.0 and the query method of OpenAPI 3.2", () => {
    expect(operationsOf(yaml('swagger: "2.0"', "paths:", "  /a:", "    patch: {}"))).toEqual([
      "PATCH /a @4:5",
    ]);
    expect(operationsOf(yaml("openapi: 3.2.0", "paths:", "  /search:", "    query: {}"))).toEqual([
      "QUERY /search @4:5",
    ]);
  });

  it("accepts a version that YAML reads as a number", () => {
    expect(operationsOf(yaml("openapi: 3.1", "paths:", "  /a:", "    get: {}"))).toHaveLength(1);
    expect(operationsOf(yaml("swagger: 2.0", "paths:", "  /a:", "    get: {}"))).toHaveLength(1);
  });

  it("gives no operations for a specification without paths", () => {
    expect(operationsOf(yaml("openapi: 3.1.0", "webhooks:", "  newPet:", "    post: {}"))).toEqual(
      [],
    );
  });

  it("follows a $ref to a path item in the same file", () => {
    const spec = yaml(
      "openapi: 3.1.0",
      "paths:",
      "  /pets:",
      "    $ref: '#/components/pathItems/pets'",
      "  /a~b/c:",
      "    $ref: '#/components/pathItems/a~0b~1c'",
      "components:",
      "  pathItems:",
      "    pets:",
      "      get:",
      "        operationId: listPets",
      "    a~b/c:",
      "      get: {}",
    );
    expect(operationsOf(spec)).toEqual(["GET /pets listPets @10:7", "GET /a~b/c @13:7"]);
  });
});

describe("readOperations refuses what would make the count wrong @catalog.openapi", () => {
  it("refuses a $ref to another file, which it does not follow", () => {
    expect(
      problemsOf(yaml("openapi: 3.0.0", "paths:", "  /pets:", "    $ref: './pets.yaml'")),
    ).toEqual([
      {
        line: 4,
        column: 11,
        message:
          '$ref "./pets.yaml" points to another file, which roadmap-badges does not follow: bundle the specification into one file first',
      },
    ]);
  });

  it("refuses a $ref that points to nothing, to another $ref, or that is not a pointer", () => {
    const spec = yaml(
      "openapi: 3.1.0",
      "paths:",
      "  /a:",
      "    $ref: '#/components/pathItems/none'",
      "  /b:",
      "    $ref: '#/components/pathItems/again'",
      "  /c:",
      "    $ref: '#'",
      "  /d:",
      "    $ref: 1",
      "  /e:",
      "    $ref: '#/components/pathItems/pets'",
      "    get: {}",
      "components:",
      "  pathItems:",
      "    again:",
      "      $ref: '#/components/pathItems/pets'",
      "    pets:",
      "      get: {}",
    );
    expect(problemsOf(spec).map(({ line, message }) => `${String(line)} ${message}`)).toEqual([
      '4 $ref "#/components/pathItems/none" points to no path item in this file',
      '6 $ref "#/components/pathItems/again" leads to another $ref, which roadmap-badges does not follow',
      '8 $ref "#" is not a pointer to a path item',
      "10 $ref must be text",
      "12 the path /e has both a $ref and operations of its own, which OpenAPI leaves undefined: keep one",
    ]);
  });

  it("refuses an uppercase method instead of leaving it out", () => {
    expect(problemsOf(yaml("openapi: 3.0.0", "paths:", "  /a:", "    GET: {}"))).toEqual([
      { line: 4, column: 5, message: "methods are lowercase in OpenAPI: get, not GET" },
    ]);
  });

  it("refuses the query method before OpenAPI 3.2, where it is not a method", () => {
    expect(problemsOf(yaml("openapi: 3.1.0", "paths:", "  /search:", "    query: {}"))).toEqual([
      {
        line: 4,
        column: 5,
        message:
          "query is a method only from OpenAPI 3.2 on, and this specification is OpenAPI 3.1.0",
      },
    ]);
    expect(problemsOf(yaml('swagger: "2.0"', "paths:", "  /a:", "    query: {}"))[0]?.message).toBe(
      "query is a method only from OpenAPI 3.2 on, and this specification is Swagger 2.0",
    );
    expect(operationsOf(yaml("openapi: 3.3.0", "paths:", "  /a:", "    query: {}"))).toEqual([
      "QUERY /a @4:5",
    ]);
  });

  it("refuses paths, path items and operations that are not mappings", () => {
    expect(problemsOf(yaml("openapi: 3.0.0", "paths: []"))).toEqual([
      { line: 2, column: 8, message: "paths must be a mapping from each path to its operations" },
    ]);
    const spec = yaml(
      "openapi: 3.0.0",
      "paths:",
      "  /a: yes",
      "  /b:",
      "    get: nothing",
      "  /c:",
      "    get:",
      "      operationId: 12",
    );
    expect(problemsOf(spec).map(({ line, message }) => `${String(line)} ${message}`)).toEqual([
      "3 the path /a must be a mapping from each method to its operation",
      "5 the operation GET /b must be a mapping",
      "8 the operationId of GET /c must be text",
    ]);
  });

  it("refuses a file that is not an OpenAPI specification", () => {
    expect(problemsOf("- a list\n")).toEqual([
      {
        line: 1,
        column: 1,
        message: 'not an OpenAPI specification: it must be a mapping with "openapi" and "paths"',
      },
    ]);
    expect(problemsOf(yaml("info:", "  title: x", "paths: {}"))[0]?.message).toBe(
      'not an OpenAPI specification: it has no "openapi" or "swagger" field',
    );
  });

  it("refuses versions whose paths it does not know", () => {
    const message = (text: string) => problemsOf(text)[0]?.message;
    expect(message(yaml("openapi: 4.0.0", "paths: {}"))).toBe(
      "OpenAPI 4.0.0 is not supported: roadmap-badges reads OpenAPI 3.0, 3.1 and 3.2, and Swagger 2.0",
    );
    expect(message(yaml('swagger: "1.2"', "paths: {}"))).toBe(
      "Swagger 1.2 is not supported: roadmap-badges reads OpenAPI 3.0, 3.1 and 3.2, and Swagger 2.0",
    );
    expect(message(yaml("openapi: [3]", "paths: {}"))).toBe(
      'openapi must be a version such as "3.1.0"; roadmap-badges reads OpenAPI 3.0, 3.1 and 3.2, and Swagger 2.0',
    );
  });

  it("refuses YAML that does not parse, with its line", () => {
    const [problem] = problemsOf(yaml("openapi: 3.0.0", "paths:", "  /a: [", "    get"));
    expect(problem?.message).toMatch(/^not valid YAML or JSON: /);
    expect(problem?.line).toBeGreaterThanOrEqual(3);
  });

  it("stops a file that repeats aliases to blow up in memory", () => {
    const bomb = yaml(
      "openapi: 3.0.0",
      "a: &a [x, x, x, x, x, x, x, x, x, x]",
      "b: &b [*a, *a, *a, *a, *a, *a, *a, *a, *a, *a]",
      "c: &c [*b, *b, *b, *b, *b, *b, *b, *b, *b, *b]",
      "d: &d [*c, *c, *c, *c, *c, *c, *c, *c, *c, *c]",
      "paths: [*d, *d, *d, *d, *d, *d, *d, *d, *d, *d]",
    );
    const problems = problemsOf(bomb);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toMatch(/alias/i);
  });
});

describe("operationSlug and operationTitle @catalog.openapi", () => {
  const op = (operationId: string | undefined, method = "get", path = "/pets/{petId}") => ({
    method,
    path,
    operationId,
  });

  it("makes lowercase words from the operationId", () => {
    expect(operationSlug(op("listPets"))).toBe("list-pets");
    expect(operationSlug(op("getUserByID"))).toBe("get-user-by-id");
    expect(operationSlug(op("HTTPServerList"))).toBe("http-server-list");
    expect(operationSlug(op("users_get-v2"))).toBe("users-get-v2");
    expect(operationSlug(op("pets.find"))).toBe("pets-find");
  });

  it("uses the method and path without an operationId, or when it has no letters or digits", () => {
    expect(operationSlug(op(undefined))).toBe("get-pets-pet-id");
    expect(operationSlug(op("éè"))).toBe("get-pets-pet-id");
    expect(operationSlug(op(undefined, "delete", "/"))).toBe("delete");
  });

  it("titles an operation by its method and path, and its summary when it has one", () => {
    expect(operationTitle({ method: "get", path: "/pets", summary: "List all pets" })).toBe(
      "GET /pets: List all pets",
    );
    expect(operationTitle({ method: "post", path: "/pets", summary: undefined })).toBe(
      "POST /pets",
    );
  });
});

/** A catalog with the given areas, as parseCatalog would return it. */
function catalogWith(...areas: Catalog["areas"]): Catalog {
  return { project: "demo", areas };
}

/** An operation as readOperations would return it, on the given line. */
function operation(method: string, path: string, line: number, operationId?: string): Operation {
  return { method, path, operationId, summary: undefined, line, column: 5 };
}

describe("expandCatalog @catalog.openapi", () => {
  const specs = new Map([
    [
      "openapi.yaml",
      [
        operation("get", "/pets", 11, "listPets"),
        operation("post", "/pets", 14, "createPets"),
        operation("get", "/pets/{petId}", 17),
      ],
    ],
  ]);

  it("gives the area one item per operation, proved by the tests tagged with its id", () => {
    const { catalog, problems } = expandCatalog(
      catalogWith({ id: "api", title: "API", openapi: "openapi.yaml", items: [] }),
      specs,
    );
    expect(problems).toEqual([]);
    expect(catalog.areas[0]?.items).toEqual([
      { id: "api.list-pets", title: "GET /pets", evidence: "junit" },
      { id: "api.create-pets", title: "POST /pets", evidence: "junit" },
      { id: "api.get-pets-pet-id", title: "GET /pets/{petId}", evidence: "junit" },
    ]);
  });

  it("puts an item written by hand in the place of the operation with its id, and the rest after", () => {
    const dropped = {
      id: "api.create-pets",
      title: "Create a pet",
      evidence: "junit" as const,
      dropped: "Moved to the admin API",
    };
    const extra = { id: "api.docs", title: "Docs", evidence: "manual" as const, done: true };
    const { catalog } = expandCatalog(
      catalogWith(
        { id: "api", title: "API", openapi: "openapi.yaml", items: [extra, dropped] },
        { id: "docs", title: "Docs", items: [] },
      ),
      specs,
    );
    expect(catalog.areas[0]?.items.map((item) => item.id)).toEqual([
      "api.list-pets",
      "api.create-pets",
      "api.get-pets-pet-id",
      "api.docs",
    ]);
    expect(catalog.areas[0]?.items[1]).toBe(dropped);
    expect(catalog.areas[1]?.items).toEqual([]);
  });

  it("refuses two operations that would get the same id", () => {
    const { problems } = expandCatalog(
      catalogWith({ id: "api", title: "API", openapi: "spec.json", items: [] }),
      new Map([
        [
          "spec.json",
          [
            operation("get", "/pets/{id}", 3),
            operation("get", "/pets/id", 9),
            operation("get", "/a", 12, "getPetsId"),
          ],
        ],
      ]),
    );
    expect(problems).toEqual([
      {
        file: "spec.json",
        line: 9,
        column: 5,
        message:
          'GET /pets/id and GET /pets/{id} (line 3) would both get the item id "api.get-pets-id": give one of them a different operationId',
      },
      {
        file: "spec.json",
        line: 12,
        column: 5,
        message:
          'GET /a and GET /pets/{id} (line 3) would both get the item id "api.get-pets-id": give one of them a different operationId',
      },
    ]);
  });

  it("refuses an id that another area uses, and an id that is too long", () => {
    const long = "a".repeat(61);
    const { problems } = expandCatalog(
      catalogWith(
        {
          id: "other",
          title: "Other",
          items: [{ id: "api.list-pets", title: "x", evidence: "junit" }],
        },
        { id: "api", title: "API", openapi: "openapi.yaml", items: [] },
      ),
      new Map([
        [
          "openapi.yaml",
          [operation("get", "/pets", 4, "listPets"), operation("get", "/x", 8, long)],
        ],
      ]),
    );
    expect(problems.map(({ line, message }) => `${String(line)} ${message}`)).toEqual([
      '4 GET /pets would get the item id "api.list-pets", which the area "other" already uses',
      `8 GET /x would get the item id "api.${long}", longer than 64 characters: give it a shorter operationId`,
    ]);
  });

  it("lets two areas read the same specification, each with its own ids", () => {
    const { catalog, problems } = expandCatalog(
      catalogWith(
        { id: "v1", title: "v1", openapi: "openapi.yaml", items: [] },
        { id: "v2", title: "v2", openapi: "openapi.yaml", items: [] },
      ),
      specs,
    );
    expect(problems).toEqual([]);
    expect(catalog.areas.map((area) => area.items[0]?.id)).toEqual([
      "v1.list-pets",
      "v2.list-pets",
    ]);
  });
});

describe("the example OpenAPI areas @catalog.openapi", () => {
  // The CI runs the action on the same files; catalog.yml works the result out by hand.
  const FOLDER = new URL("fixtures/openapi/", import.meta.url);
  const read = (file: string) => readFileSync(new URL(file, FOLDER), "utf8");

  it("gives the result worked out by hand in catalog.yml", () => {
    const parsed = parseCatalog(read("catalog.yml"));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const specifications = new Map<string, Operation[]>();
    for (const file of ["petstore.yaml", "store.json"]) {
      const result = readOperations(read(file));
      if (!result.ok) throw new Error(JSON.stringify(result.problems));
      specifications.set(`tests/fixtures/openapi/${file}`, result.operations);
    }
    const { catalog, problems } = expandCatalog(parsed.catalog, specifications);
    expect(problems).toEqual([]);

    const result = evaluate(catalog, parseJUnitReport(read("junit.xml"), "junit.xml"));
    const statuses = Object.fromEntries(
      result.areas.flatMap((area) => area.items).map((item) => [item.id, item.status]),
    );
    expect(statuses).toEqual({
      "pets.list-pets": "done",
      "pets.create-pet": "failed",
      "pets.get-pets-pet-id": "done",
      "pets.delete-pet": "dropped",
      "store.place-order": "done",
      "store.get-order-by-id": "skipped",
    });
    expect(result).toMatchObject({ done: 3, total: 5, percent: 60, orphans: [] });
    expect(catalog.areas[0]?.items[2]?.title).toBe("GET /pets/{petId}: Info for a specific pet");
  });
});
