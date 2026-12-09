# 0009. Make an area's items from the operations of an OpenAPI specification

- **Status:** accepted
- **Date:** 2026-12-09

## Context

An API already lists what it sets out to do: the operations in its OpenAPI specification. Writing
them again in `progress.yml` is a chore, and the two lists drift apart: an operation added to the
specification without an item is work that the percentage never sees. An area should be able to
take its items from the specification, so the catalog grows with the API.

The same worries as for tests and metrics apply (docs/adr/0003, 0008): the count must not shrink
without anyone noticing, and the specification is input that the action reads, not code it trusts.

## Options

1. **A full OpenAPI library** (a parser that validates the document and resolves every `$ref`,
   including other files and URLs). Thorough, but it is a large dependency for the bundle and the
   supply chain, and following URLs would make the action fetch from the network.
2. **Read only `paths` with the YAML parser the action already has**, follow a `$ref` inside the
   same file, and refuse what it does not read. Small, no new dependency, and JSON is YAML, so one
   parser reads both and keeps the line of every operation for error messages.
3. **Ask the user to generate the items with a script** and commit them to `progress.yml`. No code
   in the action, but the drift comes back as soon as someone forgets to run the script.

## Decision

Option 2. In detail:

- An area can have `openapi` (a path inside the repository, checked like a metric file), `items`,
  or both. OpenAPI 3.0, 3.1 and 3.2, and Swagger 2.0, are read; another version is an error.
- One item per operation (a method on a path: `get`, `put`, `post`, `delete`, `options`, `head`,
  `patch`, `trace`, and `query` from OpenAPI 3.2 on), in the order of the specification. Its id is
  `<area id>.<operation>`: the `operationId` in lowercase words (`listPets` gives `list-pets`), or
  the method and path without one (`GET /pets/{petId}` gives `get-pets-pet-id`). Its title is the
  method, the path and the summary. It is proved by tests, linked by tag like any other item.
- An item written by hand in the area with the same id takes the operation's place: that is how an
  operation is dropped, or linked to tests by name. The area's other items follow the operations.
- Anything that would change the count without a word is an error that fails the step before
  anything is written, with the file, line and column: a specification that is missing, does not
  parse or is not OpenAPI; two operations that would get the same id; an id longer than 64
  characters; an id that another area uses; a method in uppercase, which OpenAPI does not read as
  a method; `query` before OpenAPI 3.2, where it is not a method; a path item with both a `$ref` and operations of its own; a `$ref` to another file or
  to another `$ref`. A specification with no operations is a warning: OpenAPI 3.1 allows one.
- `webhooks`, callbacks and `additionalOperations` (OpenAPI 3.2) are not read: they are requests
  the API sends, or methods outside the list, and not what most catalogs mean by "the API".

## Consequences

- An operation added to the specification shows up as an item that is not done until a test
  proves it, so the percentage drops; that is the point (the total can grow, docs/adr/0003).
- Renaming an `operationId` renames the item, so its tests' tags must change too; the action warns
  about the old tag as a tag that matches no item, and in strict mode fails.
- A specification split over several files must be bundled into one first (most OpenAPI tools
  can). The action never follows a reference to another file or a URL, so it reads nothing outside
  the repository and nothing from the network.
- The action does not validate the whole specification: only what it needs to count operations. A
  specification can be wrong elsewhere and still give the right items; a linter is the tool for
  that.
