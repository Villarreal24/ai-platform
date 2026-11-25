import { expect, test } from "@playwright/test";

function parseRgbLuminance(color: string): number {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) {
    throw new Error(`Unexpected CSS color format: ${color}`);
  }
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test.describe("Interactive design tokens (hover pointer, darker buttons, disabled guard)", () => {
  test("enabled buttons darken on hover with pointer cursor and inputs show pointer cursor", async ({
    page,
  }) => {
    await page.goto("/login", { waitUntil: "networkidle" });

    const submitButton = page.getByRole("button", { name: "Send Magic Link" });
    const googleButton = page.getByRole("button", { name: /Continue with Google/i });
    const emailInput = page.getByLabel("Email address");

    const submitRestBg = await submitButton.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await submitButton.hover();
    await expect
      .poll(() =>
        submitButton.evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .not.toBe(submitRestBg);

    const submitHoverStyles = await submitButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, bg: styles.backgroundColor };
    });
    expect(submitHoverStyles.cursor).toBe("pointer");
    expect(parseRgbLuminance(submitHoverStyles.bg)).toBeLessThan(
      parseRgbLuminance(submitRestBg),
    );

    const googleRestBg = await googleButton.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await googleButton.hover();
    await expect
      .poll(() =>
        googleButton.evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .not.toBe(googleRestBg);

    const googleHoverStyles = await googleButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, bg: styles.backgroundColor };
    });
    expect(googleHoverStyles.cursor).toBe("pointer");
    expect(parseRgbLuminance(googleHoverStyles.bg)).toBeLessThan(
      parseRgbLuminance(googleRestBg),
    );

    await emailInput.hover();
    const inputCursor = await emailInput.evaluate(
      (el) => getComputedStyle(el).cursor,
    );
    expect(inputCursor).toBe("pointer");
  });

  test("disabled buttons and inputs show not-allowed cursor and do not change color on hover", async ({
    page,
  }) => {
    let releaseOtp: (() => void) | undefined;
    const otpHold = new Promise<void>((resolve) => {
      releaseOtp = resolve;
    });

    await page.route("**/auth/v1/otp**", async (route) => {
      await otpHold;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
    });

    await page.goto("/login", { waitUntil: "networkidle" });

    const googleButton = page.getByRole("button", { name: /Continue with Google/i });
    const emailInput = page.getByLabel("Email address");
    const submitButton = page.getByRole("button", { name: "Send Magic Link" });

    await emailInput.fill("owner@example.com");
    await submitButton.click();

    await expect(googleButton).toBeDisabled();
    await expect(emailInput).toBeDisabled();

    await page.mouse.move(0, 0);
    const disabledRestBg = await googleButton.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );

    const box = await googleButton.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);

    // Wait longer than the 150ms color transition to ensure no hover shift occurs.
    await page.waitForTimeout(220);

    const disabledHoverStyles = await googleButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, bg: styles.backgroundColor };
    });
    expect(disabledHoverStyles.cursor).toBe("not-allowed");
    expect(disabledHoverStyles.bg).toBe(disabledRestBg);

    const inputBox = await emailInput.boundingBox();
    expect(inputBox).not.toBeNull();
    await page.mouse.move(
      inputBox!.x + inputBox!.width / 2,
      inputBox!.y + inputBox!.height / 2,
    );
    const disabledInputCursor = await emailInput.evaluate(
      (el) => getComputedStyle(el).cursor,
    );
    expect(disabledInputCursor).toBe("not-allowed");

    releaseOtp?.();
  });
});
