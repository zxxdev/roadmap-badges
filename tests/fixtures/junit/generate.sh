#!/usr/bin/env bash
# Regenerates the example JUnit reports in this folder with the real tools, so
# the reader is tested against what they actually write, not against files
# written by hand. The reports are committed; CI does not run this script.
#
# Usage: generate.sh [vitest] [pester] [pytest] [playwright] [maven]
# With no arguments it writes all five reports.
#
# Needs, for each report: the repository's dependencies (pnpm install) for
# Vitest and Playwright (no browser: the example tests open no page),
# PowerShell 7 with Pester 5 or later, Python 3 with pytest, and Java 21 or
# later with Maven 3.9 or later. Some example tests fail on purpose, so the
# tools' exit codes are ignored; the script checks instead that each report was
# written.
#
# The reports are changed in two ways only, so they do not depend on where
# they were generated: the absolute path of the repository is removed, and
# Surefire's <properties> block, the JVM's system properties (paths, user
# name, versions), is left out. Surefire can drop it only when every test
# passes.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(git -C "$here" rev-parse --show-toplevel)"
cd "$here"

tools=("$@")
[ "${#tools[@]}" -gt 0 ] || tools=(vitest pester pytest playwright maven)

for tool in "${tools[@]}"; do
  rm -f "$tool.xml"
  case "$tool" in
    vitest)
      pnpm --dir "$root" exec vitest run --config "$here/vitest/vitest.config.ts" \
        --reporter=junit --outputFile="$here/vitest.xml" > /dev/null || true ;;
    pester)
      pwsh -NoProfile -NonInteractive -Command '
        $config = New-PesterConfiguration
        $config.Run.Path = "pester"
        $config.Output.Verbosity = "None"
        $config.TestResult.Enabled = $true
        $config.TestResult.OutputFormat = "JUnitXml"
        $config.TestResult.OutputPath = "pester.xml"
        Invoke-Pester -Configuration $config
      ' || true ;;
    pytest)
      PYTHONDONTWRITEBYTECODE=1 python3 -m pytest pytest -q -p no:cacheprovider \
        --junitxml=pytest.xml > /dev/null || true ;;
    playwright)
      PLAYWRIGHT_JUNIT_OUTPUT_NAME="$here/playwright.xml" \
        pnpm --dir "$root" exec playwright test \
        --config "$here/playwright/playwright.config.ts" > /dev/null || true
      rm -rf playwright/test-results ;;
    maven)
      # Surefire writes one report per test class; the example has one class.
      rm -rf maven/target
      mvn -q -B -f maven/pom.xml test > /dev/null 2>&1 || true
      if [ -f maven/target/surefire-reports/TEST-example.InvoiceTest.xml ]; then
        sed -e '/^  <properties>$/,/^  <\/properties>$/d' \
          maven/target/surefire-reports/TEST-example.InvoiceTest.xml > maven.xml
      fi
      rm -rf maven/target ;;
    *)
      echo "error: unknown tool '$tool'" >&2
      exit 2 ;;
  esac
  test -s "$tool.xml" || { echo "error: $tool.xml was not written" >&2; exit 1; }
  sed -i -e "s#$here/##g" -e "s#$root/##g" "$tool.xml"
  echo "Wrote $tool.xml."
done
