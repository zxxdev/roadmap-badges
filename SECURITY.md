# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting instead:
[Report a vulnerability](https://github.com/zxxdev/roadmap-badges/security/advisories/new).

Include the file or input involved, what an attacker could do, and the steps to reproduce it.
I will acknowledge the report within a week and keep you updated until it is fixed.

## Scope

This is a GitHub Action: it runs inside other people's workflows, with their token and their files.
The main risks are:

- a compromised build dependency that ends up inside the bundled `dist/index.js`;
- input from a repository (catalog, test reports, names) that breaks the generated badges or
  reports, for example text that injects markup into an SVG or HTML file;
- the action asking for more permissions than it needs.

Reports about any of these are welcome.

## Supported versions

Only the latest release of the current major version receives fixes: today 1.x, which workflows
get through the `v1` tag. A fix is released as a new 1.x version and `v1` is moved to it, so
workflows that use `@v1` get it without changes; workflows pinned to a commit SHA must update the
pin.
