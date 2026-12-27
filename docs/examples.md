# Workflows for common test tools

Workflows that run a project's tests and then Roadmap Badges on the JUnit XML report they write.
The first one, for Vitest, is a whole workflow file; the others show only their `jobs:` part,
and take the same `name`, `on` and `permissions` and the same last step, which uploads the
results. Each one is checked against a report that the real tool wrote: the example suites
and reports are in [tests/fixtures/junit](../tests/fixtures/junit), and CI runs the action on
them on every change (see [Quality](../README.md#quality)).

Two things are the same in all of them:

- The action step has `if: ${{ !cancelled() }}`, so it also runs when some tests fail. A failed
  test is evidence too: its item counts as not done.
- The badges, the map and the report go to the folder in the `output` output. The workflows
  upload it as an artifact; [Publishing on GitHub Pages](../README.md#publishing-on-github-pages)
  shows how to put it on a site.

Each workflow tags an item in the test's name, like `@api.get-user`, which links it to the item
`api.get-user` in `progress.yml` ([Linking tests to items](../README.md#linking-tests-to-items)).

## Contents

- [Vitest](#vitest)
- [Playwright](#playwright)
- [pytest](#pytest)
- [Maven Surefire (JUnit 5)](#maven-surefire-junit-5)
- [Pester](#pester)
- [Pinning the version](#pinning-the-version)

## Vitest

```yaml
name: Progress
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  progress:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx vitest run --reporter=default --reporter=junit --outputFile.junit=reports/junit.xml
      - uses: zxxdev/roadmap-badges@v1
        id: progress
        if: ${{ !cancelled() }}
        with:
          reports: reports/*.xml
      - uses: actions/upload-artifact@v7
        if: ${{ !cancelled() }}
        with:
          name: progress
          path: ${{ steps.progress.outputs.output }}
```

Vitest names a test `describe > test`, so the tag can go anywhere in the test's title:
`it("gets one user @api.get-user", ...)`. The classname is the test file's path, so the report
links each test to its file. For line coverage as a metric item, add
`--coverage.enabled --coverage.reporter=json-summary` and see
[Metrics from JSON files](../README.md#metrics-from-json-files).

## Playwright

```yaml
jobs:
  progress:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --reporter=junit
        env:
          PLAYWRIGHT_JUNIT_OUTPUT_NAME: reports/playwright.xml
      - uses: zxxdev/roadmap-badges@v1
        id: progress
        if: ${{ !cancelled() }}
        with:
          reports: reports/*.xml
```

What to know, from the [example report](../tests/fixtures/junit/playwright.xml):

- Playwright names a test `describe › test`. **Put the tag in the title**:
  `test("pays by card @checkout.pay", ...)`. A tag given as an option,
  `test("pays by card", { tag: "@checkout.pay" }, ...)`, is not written to the JUnit report, so
  the action cannot see it, and the item shows as having no test.
- With `retries`, a test that fails and then passes on a retry is reported as passed, with
  nothing to say it was flaky, so it proves its item. A test that fails on every try is a
  failure.
- The classname is the file's path from the `testDir` in your Playwright configuration. The
  report links it to the file only when that path also works from the repository's root, that is
  when `testDir` is the root.

## pytest

```yaml
jobs:
  progress:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-python@v7
        with:
          python-version: "3.x"
      - run: pip install -r requirements-dev.txt
      - run: python -m pytest --junitxml=reports/pytest.xml
      - uses: zxxdev/roadmap-badges@v1
        id: progress
        if: ${{ !cancelled() }}
        with:
          reports: reports/*.xml
```

A test function's name cannot hold `@`, so link pytest tests from the catalog, by name, and by
classname (the module) if two tests share a name:

```yaml
- id: api.get-user
  title: Get a user by id
  evidence: junit
  tests:
    - name: test_get_user
      classname: tests.test_users
```

A single `parametrize` id can carry a tag instead: `@pytest.mark.parametrize("n", [1], ids=["@api.get-user"])`.
When a fixture fails, pytest writes an `<error>`, which counts as not done, like a failure. The
classname is a module name, not a file, so the report shows the test without a link.

## Maven Surefire (JUnit 5)

Surefire writes one report per test class in `target/surefire-reports`. By default it names each
test after its method, which cannot hold `@`. To put the tag in a `@DisplayName`, tell Surefire to
use display names:

```xml
<plugin>
  <groupId>org.apache.maven.plugins</groupId>
  <artifactId>maven-surefire-plugin</artifactId>
  <version>3.6.1</version> <!-- the version the example report was written with -->
  <configuration>
    <statelessTestsetReporter implementation="org.apache.maven.plugin.surefire.extensions.junit5.JUnit5Xml30StatelessReporter">
      <usePhrasedTestCaseMethodName>true</usePhrasedTestCaseMethodName>
    </statelessTestsetReporter>
  </configuration>
</plugin>
```

```java
@Test
@DisplayName("sends the invoice @invoices.send")
void send() { ... }
```

```yaml
jobs:
  progress:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: 25
          verify-signature: true # stop if the signature of the JDK is not valid
          cache: maven
      - run: mvn -B test
      - uses: zxxdev/roadmap-badges@v1
        id: progress
        if: ${{ !cancelled() }}
        with:
          reports: target/surefire-reports/TEST-*.xml
```

A test without a display name keeps its method name (`numbersInvoices`) and is linked from the
catalog by `name` and `classname` (`example.InvoiceTest`). With `rerunFailingTestsCount`, a test
that passes on a rerun gets a `<flakyFailure>`: it counts as passed and is marked flaky. One that
fails every time keeps its `<failure>`, followed by a `<rerunFailure>`, and counts as failed.

## Pester

Pester writes NUnit XML by default; ask for JUnit XML:

```yaml
jobs:
  progress:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - shell: pwsh
        run: |
          $config = New-PesterConfiguration
          $config.Run.Path = "tests"
          $config.TestResult.Enabled = $true
          $config.TestResult.OutputFormat = "JUnitXml"
          $config.TestResult.OutputPath = "reports/pester.xml"
          Invoke-Pester -Configuration $config
      - uses: zxxdev/roadmap-badges@v1
        id: progress
        if: ${{ !cancelled() }}
        with:
          reports: reports/*.xml
```

Pester names a test `Describe.It`: put the tag in the `It` text,
`It "reads the audit log @audit.read" { ... }`. At the end of a `Describe` it would run into the
dot before the test's name and become part of the id. Windows-only tests that are skipped on
Linux and pass on Windows prove their item when both reports are read: a pass counts over a skip.

## Pinning the version

`@v1` is a tag that moves to each new 1.x release, so a workflow that uses it gets fixes without
changes, and never a version that breaks it (that would be 2.0). A workflow that must run exactly
the code it was reviewed with can pin the commit of a release instead, with the version in a
comment for people and for Dependabot:

```yaml
- uses: zxxdev/roadmap-badges@<commit SHA of the release> # v1.0.0
```

The commit of each release is on the
[releases page](https://github.com/zxxdev/roadmap-badges/releases). A tag can be moved; a commit
SHA cannot.
