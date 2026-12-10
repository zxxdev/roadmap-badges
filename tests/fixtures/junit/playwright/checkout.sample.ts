// Example suite for the JUnit reader's tests: generate.sh runs it with
// Playwright's JUnit reporter. Some tests fail or are skipped on purpose. They
// do not open a page, so no browser is needed to regenerate the report; a real
// suite would use the `page` fixture, and its report has the same shape. The
// file name does not end in .test.ts, so the repository's own test run leaves
// it out.
import { expect, test } from "@playwright/test";

test.describe("checkout", () => {
  test("adds an item to the cart @playwright.cart", () => {
    expect(["book"]).toHaveLength(1);
  });

  test("pays by card @playwright.pay", () => {
    expect("declined").toBe("paid");
  });

  test.skip("pays by bank transfer @playwright.transfer", () => {
    expect(true).toBe(true);
  });

  // Fails on the first run and passes on the retry, as a flaky test would.
  test("sends the receipt @playwright.receipt", () => {
    expect(test.info().retry).toBe(1);
  });
});

// A tag given as an option instead of in the title.
test("shows the order history", { tag: "@playwright.history" }, () => {
  expect([1, 2, 3]).toContain(2);
});
