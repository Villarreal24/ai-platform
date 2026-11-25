import { expect, test } from "@playwright/test";

function parseRgbChannels(color: string): [number, number, number] {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) {
    throw new Error(`Unexpected CSS color format: ${color}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function relativeLuminance(color: string): number {
  const [r, g, b] = parseRgbChannels(color).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const [dark, light] = [relativeLuminance(fg), relativeLuminance(bg)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

test.describe("Interactive design tokens (real-browser computed styles)", () => {
  test("enabled /login buttons darken on hover with pointer cursor and WCAG AA contrast, and inputs/labels show pointer cursor", async ({
    page,
  }) => {
    await page.goto("/login", { waitUntil: "networkidle" });

    const submitButton = page.getByRole("button", { name: "Send Magic Link" });
    const googleButton = page.getByRole("button", { name: /Continue with Google/i });
    const emailInput = page.getByLabel("Email address");
    const emailLabel = page.locator('label[for="email"]');

    const submitRest = await submitButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { color: styles.color, bg: styles.backgroundColor };
    });
    expect(contrastRatio(submitRest.color, submitRest.bg)).toBeGreaterThanOrEqual(4.5);

    await submitButton.hover();
    await expect
      .poll(() =>
        submitButton.evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .not.toBe(submitRest.bg);

    const submitHover = await submitButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, color: styles.color, bg: styles.backgroundColor };
    });
    expect(submitHover.cursor).toBe("pointer");
    expect(relativeLuminance(submitHover.bg)).toBeLessThan(
      relativeLuminance(submitRest.bg),
    );
    expect(contrastRatio(submitHover.color, submitHover.bg)).toBeGreaterThanOrEqual(4.5);

    const googleRestBg = await googleButton.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await googleButton.hover();
    await expect
      .poll(() =>
        googleButton.evaluate((el) => getComputedStyle(el).backgroundColor),
      )
      .not.toBe(googleRestBg);

    const googleHover = await googleButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, bg: styles.backgroundColor };
    });
    expect(googleHover.cursor).toBe("pointer");
    expect(relativeLuminance(googleHover.bg)).toBeLessThan(
      relativeLuminance(googleRestBg),
    );

    await emailInput.hover();
    expect(
      await emailInput.evaluate((el) => getComputedStyle(el).cursor),
    ).toBe("pointer");

    await emailLabel.hover();
    expect(
      await emailLabel.evaluate((el) => getComputedStyle(el).cursor),
    ).toBe("pointer");
  });

  test("disabled /login controls show not-allowed cursor and zero hover background change", async ({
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
    const emailLabel = page.locator('label[for="email"]');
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
    await page.waitForTimeout(220);

    const disabledHover = await googleButton.evaluate((el) => {
      const styles = getComputedStyle(el);
      return { cursor: styles.cursor, bg: styles.backgroundColor };
    });
    expect(disabledHover.cursor).toBe("not-allowed");
    expect(disabledHover.bg).toBe(disabledRestBg);

    const inputBox = await emailInput.boundingBox();
    expect(inputBox).not.toBeNull();
    await page.mouse.move(
      inputBox!.x + inputBox!.width / 2,
      inputBox!.y + inputBox!.height / 2,
    );
    expect(
      await emailInput.evaluate((el) => getComputedStyle(el).cursor),
    ).toBe("not-allowed");

    const labelBox = await emailLabel.boundingBox();
    expect(labelBox).not.toBeNull();
    await page.mouse.move(
      labelBox!.x + labelBox!.width / 2,
      labelBox!.y + labelBox!.height / 2,
    );
    expect(
      await emailLabel.evaluate((el) => getComputedStyle(el).cursor),
    ).toBe("not-allowed");

    releaseOtp?.();
  });

  test("all button variants, aria-disabled, fieldset disabled, select, textarea, checkbox, and menu items resolve compiled tokens", async ({
    page,
  }) => {
    await page.goto("/login", { waitUntil: "networkidle" });

    // Mount elements using the active Next.js compiled stylesheet from globals.css + src/components/ui/*
    await page.evaluate(() => {
      const host = document.createElement("div");
      host.id = "token-audit-harness";
      host.style.cssText =
        "position:fixed;top:0;left:0;z-index:9999;display:flex;flex-wrap:wrap;gap:12px;padding:16px;background:#0f172a;";
      host.innerHTML = `
        <button id="btn-outline" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer border border-surface-border bg-surface-raised text-text-primary not-disabled:not-aria-disabled:hover:bg-interactive-surface-hover px-4 py-2 text-sm">Outline</button>
        <button id="btn-ghost" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer bg-transparent text-text-secondary not-disabled:not-aria-disabled:hover:bg-interactive-ghost-hover not-disabled:not-aria-disabled:hover:text-text-primary px-4 py-2 text-sm">Ghost</button>
        <button id="btn-destructive" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer bg-destructive text-destructive-foreground not-disabled:not-aria-disabled:hover:bg-destructive-hover px-4 py-2 text-sm">Destructive</button>
        <button id="btn-destructive-outline" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer border border-destructive/30 bg-destructive-subtle text-error-400 not-disabled:not-aria-disabled:hover:bg-destructive-subtle-hover px-4 py-2 text-sm">Destructive Outline</button>
        <a id="link-primary" href="#test" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer bg-primary text-primary-foreground not-disabled:not-aria-disabled:hover:bg-primary-hover px-4 py-2 text-sm">Link Primary</a>
        <button id="btn-aria-disabled" aria-disabled="true" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer bg-primary text-primary-foreground not-disabled:not-aria-disabled:hover:bg-primary-hover aria-disabled:cursor-not-allowed aria-disabled:opacity-50 px-4 py-2 text-sm">Aria Disabled</button>
        <fieldset disabled>
          <button id="btn-fieldset-disabled" class="inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer bg-primary text-primary-foreground not-disabled:not-aria-disabled:hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 px-4 py-2 text-sm">Fieldset Disabled</button>
        </fieldset>
        <select id="sel-enabled" class="w-40 rounded-lg border border-input bg-surface-raised px-3 py-2 text-sm text-text-primary transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover disabled:cursor-not-allowed disabled:opacity-50"><option>MXN</option></select>
        <select id="sel-disabled" disabled class="w-40 rounded-lg border border-input bg-surface-raised px-3 py-2 text-sm text-text-primary transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover disabled:cursor-not-allowed disabled:opacity-50"><option>MXN</option></select>
        <textarea id="ta-enabled" class="w-40 rounded-lg border border-input bg-surface-raised px-3 py-2 text-sm text-text-primary transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover disabled:cursor-not-allowed disabled:opacity-50"></textarea>
        <textarea id="ta-disabled" disabled class="w-40 rounded-lg border border-input bg-surface-raised px-3 py-2 text-sm text-text-primary transition-colors duration-150 not-disabled:not-aria-disabled:hover:cursor-pointer not-disabled:not-aria-disabled:hover:border-interactive-border-hover not-disabled:not-aria-disabled:hover:bg-interactive-control-hover disabled:cursor-not-allowed disabled:opacity-50"></textarea>
        <input id="cb-enabled" type="checkbox" class="rounded-lg border border-input bg-surface-raised size-4 accent-primary not-disabled:not-aria-disabled:hover:cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" />
        <input id="cb-disabled" type="checkbox" disabled class="rounded-lg border border-input bg-surface-raised size-4 accent-primary not-disabled:not-aria-disabled:hover:cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" />
        <div id="menu-enabled" role="menuitem" class="relative flex select-none items-center gap-2 rounded-lg px-3 py-2 text-sm text-text-secondary outline-none transition-colors [&:not([data-disabled])]:cursor-pointer [&:not([data-disabled])]:hover:bg-interactive-surface-hover [&:not([data-disabled])]:hover:text-text-primary">Menu Enabled</div>
        <div id="menu-disabled" role="menuitem" data-disabled="" class="relative flex select-none items-center gap-2 rounded-lg px-3 py-2 text-sm text-text-secondary outline-none transition-colors [&:not([data-disabled])]:cursor-pointer [&:not([data-disabled])]:hover:bg-interactive-surface-hover [&:not([data-disabled])]:hover:text-text-primary data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50">Menu Disabled</div>
      `;
      document.body.appendChild(host);
    });

    // Verify enabled button variants & anchor link darken on hover with pointer cursor
    for (const id of [
      "btn-outline",
      "btn-destructive",
      "link-primary",
    ]) {
      const locator = page.locator(`#${id}`);
      const restBg = await locator.evaluate((el) => getComputedStyle(el).backgroundColor);
      await locator.hover();
      await expect
        .poll(() => locator.evaluate((el) => getComputedStyle(el).backgroundColor))
        .not.toBe(restBg);
      const hovered = await locator.evaluate((el) => ({
        cursor: getComputedStyle(el).cursor,
        bg: getComputedStyle(el).backgroundColor,
      }));
      expect(hovered.cursor).toBe("pointer");
      expect(relativeLuminance(hovered.bg)).toBeLessThan(relativeLuminance(restBg));
    }

    // Ghost & destructive-outline change surface background on hover with pointer cursor
    for (const id of ["btn-ghost", "btn-destructive-outline", "menu-enabled"]) {
      const locator = page.locator(`#${id}`);
      const restBg = await locator.evaluate((el) => getComputedStyle(el).backgroundColor);
      await locator.hover();
      await expect
        .poll(() => locator.evaluate((el) => getComputedStyle(el).backgroundColor))
        .not.toBe(restBg);
      expect(await locator.evaluate((el) => getComputedStyle(el).cursor)).toBe("pointer");
    }

    // Enabled select, textarea, checkbox show pointer cursor
    for (const id of ["sel-enabled", "ta-enabled", "cb-enabled"]) {
      const locator = page.locator(`#${id}`);
      await locator.hover();
      expect(await locator.evaluate((el) => getComputedStyle(el).cursor)).toBe("pointer");
    }

    // Disabled / aria-disabled / fieldset-disabled / data-disabled show not-allowed & zero hover bg shift
    for (const id of [
      "btn-aria-disabled",
      "btn-fieldset-disabled",
      "sel-disabled",
      "ta-disabled",
      "cb-disabled",
      "menu-disabled",
    ]) {
      await page.mouse.move(0, 0);
      const locator = page.locator(`#${id}`);
      const restBg = await locator.evaluate((el) => getComputedStyle(el).backgroundColor);
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.waitForTimeout(200);
      const hovered = await locator.evaluate((el) => ({
        cursor: getComputedStyle(el).cursor,
        bg: getComputedStyle(el).backgroundColor,
      }));
      expect(hovered.cursor).toBe("not-allowed");
      expect(hovered.bg).toBe(restBg);
    }
  });
});
