/**
 * Where a value is in a YAML (or JSON) file, for error messages that point at
 * a line and column. The catalog and the OpenAPI reader both check the plain
 * data, then ask the parsed document where the faulty part was written.
 */
import { isMap, isScalar, type Document } from "yaml";

export type Path = readonly (string | number)[];

/**
 * Offset of the node at the path. When the path does not exist (a missing
 * field), it is the offset of the closest parent that does.
 */
export function nodeOffset(doc: Document, path: Path): number {
  for (let length = path.length; length >= 0; length--) {
    const node: unknown = doc.getIn(path.slice(0, length), true);
    if (hasRange(node)) return node.range[0];
  }
  return 0;
}

/** Offset of a key inside the mapping at the path. */
export function keyOffset(doc: Document, path: Path, key: string): number | undefined {
  const map: unknown = doc.getIn(path, true);
  if (!isMap(map)) return undefined;
  const pair = map.items.find((p) => isScalar(p.key) && p.key.value === key);
  return pair && hasRange(pair.key) ? pair.key.range[0] : undefined;
}

function hasRange(node: unknown): node is { range: [number, number, number] } {
  return isRecord(node) && Array.isArray(node.range) && typeof node.range[0] === "number";
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function firstLine(message: string): string {
  return message.split("\n", 1)[0] ?? message;
}
