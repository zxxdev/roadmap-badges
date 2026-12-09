/**
 * Items from the operations of an OpenAPI specification, so the catalog of an
 * API does not have to repeat what its specification already lists.
 *
 * readOperations reads the specification: OpenAPI 3.0, 3.1 or 3.2, or Swagger
 * 2.0, in YAML or JSON. JSON is also YAML, so one parser reads both and keeps
 * the line of every operation for error messages. expandCatalog then gives
 * each operation an item proved by tests, with the id "<area id>.<operation>".
 *
 * The rules (docs/adr/0009): one item per operation, in the order of the
 * specification; an item written by hand with the same id takes its place;
 * and whatever would make the count wrong without anyone noticing, such as two
 * operations with one id or a $ref to another file, is an error, not a guess.
 */
import { LineCounter, parseDocument, type Document } from "yaml";
import { firstLine, isRecord, keyOffset, nodeOffset, type Path } from "./positions.js";
import { ID_MAX_LENGTH, type Catalog, type CatalogArea, type CatalogItem } from "./schema.js";

/** Far larger than any real specification: a bigger file is probably not one. */
export const MAX_SPEC_CHARS = 20 * 1024 * 1024;

/** YAML aliases can repeat a node many times ("billion laughs"); this stops that. */
const MAX_ALIAS_COUNT = 1000;

/** The methods a path item can have. "query" is new in OpenAPI 3.2, and only counts from there. */
const METHODS = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
  "query",
]);

const SUPPORTED = "roadmap-badges reads OpenAPI 3.0, 3.1 and 3.2, and Swagger 2.0";

/** One operation: a method on a path. Line and column start at 1. */
export interface Operation {
  /** Lowercase, as the specification writes it: "get". */
  method: string;
  path: string;
  operationId?: string | undefined;
  summary?: string | undefined;
  /** Where the method is written in the specification. */
  line: number;
  column: number;
}

/** A problem in a specification. Line and column start at 1. */
export interface SpecProblem {
  line: number;
  column: number;
  message: string;
}

export type SpecResult =
  { ok: true; operations: Operation[] } | { ok: false; problems: SpecProblem[] };

/** Reads the operations of a specification, in the order it lists them. */
export function readOperations(text: string): SpecResult {
  const lines = new LineCounter();
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const doc = parseDocument(source, { lineCounter: lines, prettyErrors: false });
  const position = (offset: number) => {
    const { line, col } = lines.linePos(offset);
    return { line, column: col };
  };

  if (doc.errors.length > 0) {
    return {
      ok: false,
      problems: doc.errors.map((error) => ({
        ...position(error.pos[0]),
        message: `not valid YAML or JSON: ${firstLine(error.message)}`,
      })),
    };
  }

  let data: unknown;
  try {
    data = doc.toJS({ maxAliasCount: MAX_ALIAS_COUNT });
  } catch (error) {
    const message = error instanceof Error ? firstLine(error.message) : String(error);
    return { ok: false, problems: [{ line: 1, column: 1, message }] };
  }

  const reader = new Reader(doc, position);
  const operations = reader.read(data);
  return reader.problems.length > 0
    ? {
        ok: false,
        problems: reader.problems.toSorted((a, b) => a.line - b.line || a.column - b.column),
      }
    : { ok: true, operations };
}

class Reader {
  readonly problems: SpecProblem[] = [];
  /** "OpenAPI 3.1.0" or "Swagger 2.0", for messages. */
  private version = "";
  /** Whether "query" is a method: only from OpenAPI 3.2 on. */
  private hasQuery = false;

  constructor(
    private readonly doc: Document,
    private readonly position: (offset: number) => { line: number; column: number },
  ) {}

  read(data: unknown): Operation[] {
    if (!isRecord(data)) {
      this.problem(
        [],
        'not an OpenAPI specification: it must be a mapping with "openapi" and "paths"',
      );
      return [];
    }
    if (!this.checkVersion(data)) return [];

    // OpenAPI 3.1 allows a specification without paths (only webhooks or
    // components): it has no operations.
    if (data.paths === undefined) return [];
    if (!isRecord(data.paths)) {
      this.problem(["paths"], "paths must be a mapping from each path to its operations");
      return [];
    }

    const operations: Operation[] = [];
    for (const [route, value] of Object.entries(data.paths)) {
      // Keys that start with "x-" are extensions, not paths.
      if (route.startsWith("x-")) continue;
      const item = this.pathItem(data, route, value);
      if (item !== undefined) operations.push(...this.operations(route, item.path, item.value));
    }
    return operations;
  }

  /** True for "openapi: 3.x" and "swagger: 2.0", the versions whose paths it knows. */
  private checkVersion(data: Record<string, unknown>): boolean {
    // Unquoted in YAML, "3.1" and "2.0" are numbers; the specification says
    // text, but the meaning is clear.
    const version = (value: unknown) =>
      typeof value === "string" || typeof value === "number" ? String(value) : undefined;
    if ("openapi" in data) {
      const openapi = version(data.openapi);
      if (openapi !== undefined && /^3(?:\.\d+){0,2}$/.test(openapi)) {
        this.version = `OpenAPI ${openapi}`;
        this.hasQuery = Number(openapi.split(".")[1] ?? "0") >= 2;
        return true;
      }
      this.problem(
        ["openapi"],
        openapi === undefined
          ? `openapi must be a version such as "3.1.0"; ${SUPPORTED}`
          : `OpenAPI ${openapi} is not supported: ${SUPPORTED}`,
      );
      return false;
    }
    if ("swagger" in data) {
      const swagger = version(data.swagger);
      if (swagger === "2.0" || swagger === "2") {
        this.version = "Swagger 2.0";
        return true;
      }
      this.problem(
        ["swagger"],
        `Swagger ${swagger ?? "without a version"} is not supported: ${SUPPORTED}`,
      );
      return false;
    }
    this.problem([], 'not an OpenAPI specification: it has no "openapi" or "swagger" field');
    return false;
  }

  /**
   * The path item at a path, following a $ref inside the same file, as
   * OpenAPI 3.1 writes shared path items under components/pathItems. A $ref
   * to another file is not followed: the operations there would be missing
   * from the count without a word, so it is an error.
   */
  private pathItem(
    data: Record<string, unknown>,
    route: string,
    value: unknown,
  ): { path: Path; value: Record<string, unknown> } | undefined {
    const path: Path = ["paths", route];
    if (!isRecord(value)) {
      this.problem(path, `the path ${route} must be a mapping from each method to its operation`);
      return undefined;
    }
    if (value.$ref === undefined) return { path, value };

    if (Object.keys(value).some((key) => METHODS.has(key))) {
      this.problem(
        [...path, "$ref"],
        `the path ${route} has both a $ref and operations of its own, which OpenAPI leaves undefined: keep one`,
      );
      return undefined;
    }
    const target = resolveRef(data, value.$ref);
    if ("problem" in target) {
      this.problem([...path, "$ref"], target.problem);
      return undefined;
    }
    return target;
  }

  private operations(route: string, path: Path, item: Record<string, unknown>): Operation[] {
    const operations: Operation[] = [];
    for (const [key, value] of Object.entries(item)) {
      if (!METHODS.has(key)) {
        // Field names are case-sensitive in OpenAPI, so "GET" is not a method;
        // skipping it quietly would leave an operation out of the count.
        if (METHODS.has(key.toLowerCase())) {
          this.problem(
            [...path, key],
            `methods are lowercase in OpenAPI: ${key.toLowerCase()}, not ${key}`,
            key,
          );
        }
        continue;
      }
      // Before 3.2, "query" is not a method; counting it would add an item
      // that the API does not have.
      if (key === "query" && !this.hasQuery) {
        this.problem(
          [...path, key],
          `query is a method only from OpenAPI 3.2 on, and this specification is ${this.version}`,
          key,
        );
        continue;
      }
      const name = `${key.toUpperCase()} ${route}`;
      if (!isRecord(value)) {
        this.problem([...path, key], `the operation ${name} must be a mapping`, key);
        continue;
      }
      let operationId: string | undefined;
      if (typeof value.operationId === "string") {
        operationId = value.operationId.trim() || undefined;
      } else if (value.operationId !== undefined) {
        this.problem([...path, key, "operationId"], `the operationId of ${name} must be text`);
        continue;
      }
      const summary = typeof value.summary === "string" ? oneLine(value.summary) : "";
      operations.push({
        method: key,
        path: route,
        operationId,
        summary: summary === "" ? undefined : summary,
        ...this.at(path, key),
      });
    }
    return operations;
  }

  /** Where the key is written in the mapping at the path, or the mapping itself. */
  private at(path: Path, key?: string): { line: number; column: number } {
    const offset =
      (key === undefined ? undefined : keyOffset(this.doc, path, key)) ??
      nodeOffset(this.doc, key === undefined ? path : [...path, key]);
    return this.position(offset);
  }

  private problem(path: Path, message: string, key?: string): void {
    const where =
      key === undefined
        ? this.position(nodeOffset(this.doc, path))
        : this.at(path.slice(0, -1), key);
    this.problems.push({ ...where, message });
  }
}

/**
 * Follows a $ref such as "#/components/pathItems/pets" inside the same file:
 * a JSON pointer after "#", with "~1" for "/" and "~0" for "~". It follows
 * one step only; a $ref that leads to another $ref is an error.
 */
function resolveRef(
  data: Record<string, unknown>,
  ref: unknown,
): { path: Path; value: Record<string, unknown> } | { problem: string } {
  if (typeof ref !== "string") return { problem: "$ref must be text" };
  if (!ref.startsWith("#")) {
    return {
      problem: `$ref "${ref}" points to another file, which roadmap-badges does not follow: bundle the specification into one file first`,
    };
  }
  if (!ref.startsWith("#/")) return { problem: `$ref "${ref}" is not a pointer to a path item` };
  let keys: string[];
  try {
    keys = decodeURIComponent(ref.slice(2))
      .split("/")
      .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
  } catch {
    return { problem: `$ref "${ref}" is not a valid pointer` };
  }

  let value: unknown = data;
  for (const key of keys) {
    value = isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
  }
  if (!isRecord(value)) return { problem: `$ref "${ref}" points to no path item in this file` };
  if (value.$ref !== undefined) {
    return { problem: `$ref "${ref}" leads to another $ref, which roadmap-badges does not follow` };
  }
  return { path: keys, value };
}

/**
 * The part of an item id that names the operation: its operationId in
 * lowercase words joined by "-" ("listPets" gives "list-pets"), or, without
 * one, its method and path ("GET /pets/{petId}" gives "get-pets-pet-id").
 */
export function operationSlug(
  operation: Pick<Operation, "method" | "path" | "operationId">,
): string {
  const fromId = operation.operationId === undefined ? "" : slug(operation.operationId);
  return fromId !== "" ? fromId : slug(`${operation.method} ${operation.path}`);
}

function slug(text: string): string {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** "GET /pets/{petId}: Info for a specific pet", or without the summary when there is none. */
export function operationTitle(operation: Pick<Operation, "method" | "path" | "summary">): string {
  const name = `${operation.method.toUpperCase()} ${operation.path}`;
  return operation.summary === undefined ? name : `${name}: ${operation.summary}`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** A problem with the items made from a specification, at its place in that file. */
export interface ExpandProblem extends SpecProblem {
  file: string;
}

/** The operations read from each specification, by its path as the catalog writes it. */
export type Specifications = ReadonlyMap<string, readonly Operation[]>;

/**
 * Adds to each area with "openapi" one item per operation of its
 * specification, in the specification's order. An item written by hand in the
 * same area with the id of an operation takes that operation's place, so it
 * can be dropped or linked to tests by name; the area's other hand-written
 * items follow the operations.
 */
export function expandCatalog(
  catalog: Catalog,
  specifications: Specifications,
): { catalog: Catalog; problems: ExpandProblem[] } {
  const problems: ExpandProblem[] = [];
  // Every id written by hand, with its area. parseCatalog has already checked
  // that these are unique; an id made here must not take one from another area.
  const owners = new Map<string, string>();
  for (const area of catalog.areas) {
    for (const item of area.items) owners.set(item.id, area.id);
  }

  const areas = catalog.areas.map((area): CatalogArea => {
    if (area.openapi === undefined) return area;
    const file = area.openapi;
    const own = new Map(area.items.map((item) => [item.id, item]));
    const made = new Map<string, Operation>();
    const items: CatalogItem[] = [];

    for (const operation of specifications.get(file) ?? []) {
      const id = `${area.id}.${operationSlug(operation)}`;
      const name = `${operation.method.toUpperCase()} ${operation.path}`;
      const problem = (message: string) =>
        problems.push({ file, line: operation.line, column: operation.column, message });

      // The area id and the slug both follow the id rule, so the id does too;
      // only its length can break it.
      if (id.length > ID_MAX_LENGTH) {
        problem(
          `${name} would get the item id "${id}", longer than ${String(ID_MAX_LENGTH)} characters: give it a shorter operationId`,
        );
        continue;
      }
      const first = made.get(id);
      if (first !== undefined) {
        problem(
          `${name} and ${first.method.toUpperCase()} ${first.path} (line ${String(first.line)}) would both get the item id "${id}": give one of them a different operationId`,
        );
        continue;
      }
      const owner = owners.get(id);
      if (owner !== undefined && owner !== area.id) {
        problem(`${name} would get the item id "${id}", which the area "${owner}" already uses`);
        continue;
      }
      made.set(id, operation);
      items.push(own.get(id) ?? { id, title: operationTitle(operation), evidence: "junit" });
    }

    items.push(...area.items.filter((item) => !made.has(item.id)));
    return { ...area, items };
  });

  return { catalog: { ...catalog, areas }, problems };
}
