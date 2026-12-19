const { test, expect } = require('@playwright/test');

async function prepare(page, mode = 'working') {
  await page.addInitScript(mode => {
    localStorage.setItem('m2s-markdown-content', '# Initial');
    window.__formulas = [];
    window.__installKatex = () => {
      window.katex = { render(source, node, options) {
        if (source.includes('invalidCommand')) throw new Error('Invalid TeX command');
        window.__formulas.push({ source, display: options.displayMode, trust: options.trust });
        const rendered = document.createElement('span');
        rendered.className = 'katex';
        rendered.textContent = source;
        node.replaceChildren(rendered);
      } };
    };
    if (mode !== 'missing') window.__installKatex();
    // Any accidental return to a second delimiter parser must fail this test.
    window.renderMathInElement = () => { throw new Error('Global math scanning is forbidden'); };
    window.html2canvas = async container => {
      window.__capturedMath = container.querySelectorAll('.katex').length;
      return { toDataURL: () => 'data:image/jpeg;base64,dGVzdA==' };
    };
    window.jspdf = { jsPDF: class {
      addPage() {}
      addImage() {}
      link() {}
      save() { window.__saved = true; }
    } };
    window.print = () => {
      window.__printed = document.querySelectorAll('#print-container .katex').length;
      setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0);
    };
  }, mode);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' ||
        /\/vendor\/(?:katex|mermaid|highlight|html2canvas|jspdf)\//.test(url.pathname))
      return route.fulfill({ status: 200, body: '' });
    return route.continue();
  });
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
}

test('only explicit math tokens render; escaped dollars, entities and code stay literal', async ({ page }) => {
  await prepare(page);
  const source = [
    String.raw`Escaped: \$escaped\$ and &#36;entity&#36; and &dollar;named&dollar;`,
    '',
    '`$code$`',
    '',
    '~~~tex',
    '$fenced$',
    '~~~',
    '',
    String.raw`Inline: $x+1$ and \(y+2\) and \[z+3\]`,
    '',
    '$$a^2+b^2$$',
    '',
    String.raw`![caption $alt$](/missing.png)`
  ].join('\n');
  await page.locator('#markdownInput').fill(source);
  await expect(page.locator('#currentSlide .katex')).toHaveCount(4);
  expect(await page.evaluate(() => window.__formulas)).toEqual([
    { source: 'x+1', display: false, trust: false },
    { source: 'y+2', display: false, trust: false },
    { source: 'z+3', display: true, trust: false },
    { source: 'a^2+b^2', display: true, trust: false }
  ]);
  await expect(page.locator('#currentSlide')).toContainText('Escaped: $escaped$ and $entity$ and $named$');
  await expect(page.locator('#currentSlide code')).toHaveText(['$code$', '$fenced$']);
  await expect(page.locator('#currentSlide img')).toHaveCount(0);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveAttribute('data-image-alt', 'caption $alt$');
  await expect(page.locator('#currentSlide .blocked-image')).toHaveAttribute('data-blocked-image-src', new URL('/missing.png', page.url()).href);
  await expect(page.locator('#currentSlide .math-error')).toHaveCount(0);
});

test('formula tokens inside links and tables preserve their exact TeX', async ({ page }) => {
  await prepare(page);
  await page.locator('#markdownInput').fill([
    String.raw`[formula $\alpha+1$](/docs)`,
    '',
    '| Formula | Code |',
    '| --- | --- |',
    String.raw`| $\lvert x\rvert$ | ` + '`$literal$` |'
  ].join('\n'));
  await expect(page.locator('#currentSlide .katex')).toHaveCount(2);
  await expect(page.locator('#currentSlide a .katex')).toHaveText(String.raw`\alpha+1`);
  await expect(page.locator('#currentSlide td .katex')).toHaveText(String.raw`\lvert x\rvert`);
  await expect(page.locator('#currentSlide td code')).toHaveText('$literal$');
});

for (const [type, button] of [['raster', '#exportPdfImg'], ['print', '#exportPdfPrint']]) {
  for (const failure of ['missing', 'invalid']) {
    test(`${type} export refuses ${failure} formula rendering and leaves editing usable`, async ({ page }) => {
      await prepare(page, failure === 'missing' ? 'missing' : 'working');
      await page.locator('#markdownInput').fill(failure === 'invalid' ? '$\\invalidCommand$' : '$x$');
      await expect(page.locator('#currentSlide .math-error')).toHaveCount(1);
      await expect(page.locator('#currentSlide .math-error')).toHaveAttribute('title', /Formula could not be rendered/);
      await page.locator(button).click();
      await expect(page.getByRole('alert')).toContainText('Formula could not be rendered');
      if (failure === 'missing') await expect(page.getByRole('alert')).toContainText('KaTeX is unavailable');
      expect(await page.evaluate(() => !!window.__saved || window.__printed !== undefined)).toBe(false);
      await expect(page.locator('#export-overlay, #print-container')).toHaveCount(0);
      await expect(page.locator('#markdownInput')).toBeEnabled();
      await expect(page.locator('#exportPdfImg')).toBeEnabled();
      await expect(page.locator('#exportPdfPrint')).toBeEnabled();
    });
  }

  test(`${type} export retries failed preview math after KaTeX becomes available`, async ({ page }) => {
    await prepare(page, 'missing');
    await page.locator('#markdownInput').fill('$x+1$');
    await expect(page.locator('#currentSlide .math-error')).toHaveCount(1);
    await page.evaluate(() => window.__installKatex());
    await page.locator(button).click();
    if (type === 'raster') {
      await expect.poll(() => page.evaluate(() => !!window.__saved)).toBe(true);
      expect(await page.evaluate(() => window.__capturedMath)).toBe(1);
    } else {
      await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
    }
    await expect(page.locator('#export-overlay')).toHaveCount(0);
    await expect(page.locator('#currentSlide .math-error')).toHaveCount(0);
    await expect(page.locator('#currentSlide .katex')).toHaveText('x+1');
  });

  test(`${type} export needs no KaTeX when the document has no formula tokens`, async ({ page }) => {
    await prepare(page, 'missing');
    await page.locator('#markdownInput').fill(String.raw`# Literal \$x\$ and ` + '`$code$`');
    await expect(page.locator('#currentSlide h1')).toContainText('Literal $x$');
    await page.locator(button).click();
    if (type === 'raster') await expect.poll(() => page.evaluate(() => !!window.__saved)).toBe(true);
    else await expect.poll(() => page.evaluate(() => window.__printed)).toBe(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}
