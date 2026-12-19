const { test, expect } = require('@playwright/test');

for (const theme of ['light', 'dark']) {
  test(`the built-in sample renders every section with real local libraries in ${theme} theme`, async ({ page }) => {
    test.setTimeout(60000);
    const externalRequests = [];
    await page.route('**/*', route => {
      if (new URL(route.request().url()).hostname === '127.0.0.1') return route.continue();
      externalRequests.push(route.request().url());
      return route.abort();
    });
    await page.goto('/');
    await page.locator('#paginationMode').selectOption('manual');
    await page.locator('#themeSelect').selectOption(theme);
    const count = Number(await page.locator('#slideTotal').textContent());
    expect(count).toBeGreaterThan(10);
    let formulas = 0;
    let diagrams = 0;
    for (let index = 1; index <= count; index++) {
      await page.locator('#slideInput').fill(String(index));
      await page.locator('#slideInput').blur();
      const slide = page.locator('#currentSlide');
      if (await slide.locator('.math-inline, .math-display, .katex-display-wrapper').count()) {
        await expect(slide.locator('.math-error')).toHaveCount(0);
        await expect(slide.locator('.katex').first()).toBeVisible();
        formulas++;
      }
      if (await slide.locator('.mermaid, .mermaid-render').count()) {
        await expect(slide.locator('.mermaid-render svg')).toHaveCount(1);
        await expect(slide.locator('.mermaid-render pre')).toHaveCount(0);
        diagrams++;
      }
    }
    expect(formulas).toBeGreaterThan(0);
    expect(diagrams).toBeGreaterThan(0);
    expect(externalRequests).toEqual([]);
  });
}
