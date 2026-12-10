package example;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Example suite for the JUnit reader's tests: generate.sh runs it with Maven
 * Surefire. Some tests fail or are disabled on purpose.
 */
@DisplayName("invoices")
class InvoiceTest {
  private static int sendAttempts = 0;

  @Test
  @DisplayName("adds up the lines @maven.total")
  void total() {
    assertEquals(30, 10 + 20);
  }

  @Test
  @DisplayName("applies the tax @maven.tax") // fails: the tax is wrong on purpose
  void tax() {
    assertEquals(121, 100 * 120 / 100);
  }

  @Test
  @Disabled("needs a PDF library")
  @DisplayName("prints a PDF @maven.pdf")
  void pdf() {}

  // Fails on the first run and passes when Surefire runs it again.
  @Test
  @DisplayName("sends the invoice @maven.send")
  void send() {
    sendAttempts++;
    assertEquals(2, sendAttempts);
  }

  // No display name, so the report has the method name: linked by a selector.
  @Test
  void numbersInvoices() {
    assertEquals("INV-0001", String.format("INV-%04d", 1));
  }
}
