const { test, expect } = require('@playwright/test');
const { isStubbedDependency } = require('./dependency-route.cjs');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('m2s-markdown-content', '# Initial'));
  await page.route('**/*', route => isStubbedDependency(route.request().url())
    ? route.fulfill({ status: 200, body: '' }) : route.continue());
  await page.goto('/');
  await page.evaluate(() => {
    window.__pageCopies = 0;
    const cloneNode = Node.prototype.cloneNode;
    Node.prototype.cloneNode = function (...args) {
      window.__pageCopies++;
      return cloneNode.apply(this, args);
    };
    const cloneContents = Range.prototype.cloneContents;
    Range.prototype.cloneContents = function (...args) {
      window.__pageCopies++;
      return cloneContents.apply(this, args);
    };
  });
});

test('hundreds of automatic steps only expand the visible page while editing', async ({ page }) => {
  const items = Array.from({ length: 400 }, (_, i) => '- Point ' + (i + 1));
  await page.locator('#markdownInput').fill('# Large deck\n\n' + items.join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('401');
  await expect(page.locator('#currentSlide h1')).toHaveText('Large deck');
  // Editing follows the caret to the final step of its authored section.
  await expect(page.locator('#currentSlide li')).toHaveCount(400);
  expect(await page.evaluate(() => window.__pageCopies)).toBeLessThanOrEqual(2);

  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide li')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pageCopies)).toBeLessThanOrEqual(3);
});

test('manual pauses expand on navigation instead of cloning every cumulative page', async ({ page }) => {
  await page.locator('#paginationMode').selectOption('manual');
  await page.evaluate(() => { window.__pageCopies = 0; });
  const blocks = Array.from({ length: 120 }, (_, i) => 'Point ' + (i + 1));
  await page.locator('#markdownInput').fill(blocks.join('\n\n\\pause\n\n'));
  await expect(page.locator('#slideTotal')).toHaveText('120');
  await expect(page.locator('#currentSlide')).toContainText('Point 120');
  expect(await page.evaluate(() => window.__pageCopies)).toBeLessThanOrEqual(2);

  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide')).toContainText('Point 1');
  await expect(page.locator('#currentSlide')).not.toContainText('Point 2');
  await expect(page.locator('#currentSlide .pause-marker')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pageCopies)).toBeLessThanOrEqual(3);
});

test('editing one section reuses the compiled content of unchanged sections', async ({ page }) => {
  await page.locator('#paginationMode').selectOption('manual');
  await page.locator('#markdownInput').fill('# Unchanged\n\nKeep this\n---\n# Edited\n\nOld');
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.evaluate(() => {
    window.__compiledSources = [];
    const render = window.md2slidesMarkdown.render;
    window.md2slidesMarkdown.render = function (source) {
      window.__compiledSources.push(source);
      return render.call(this, source);
    };
  });
  await page.locator('#markdownInput').fill('# Unchanged\n\nKeep this\n---\n# Edited\n\nNew');
  await expect.poll(() => page.evaluate(() => window.__compiledSources)).toEqual(['# Edited\n\nNew']);
  await page.locator('#slideInput').fill('2');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide')).toContainText('New');
});

test('both PDF paths materialize cumulative steps in order and restore the preview', async ({ page }) => {
  await page.evaluate(() => {
    const points = root => [...root.querySelectorAll('li')].map(el => el.textContent);
    window.__rasterSteps = [];
    window.html2canvas = async root => {
      window.__rasterSteps.push(points(root));
      return { toDataURL: () => 'data:image/jpeg;base64,dGVzdA==' };
    };
    window.jspdf = { jsPDF: class {
      addPage() {}
      addImage() {}
      link() {}
      save() { window.__pdfSaved = true; }
    } };
    window.print = () => {
      window.__printSteps = [...document.querySelectorAll('#print-container .print-slide-page')].map(points);
      setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0);
    };
  });
  await page.locator('#markdownInput').fill('# Steps\n\n- One\n- Two');
  await expect(page.locator('#slideTotal')).toHaveText('3');
  await page.locator('#slideInput').fill('2');
  await page.locator('#slideInput').blur();
  await page.locator('#exportPdfImg').click();
  await expect.poll(() => page.evaluate(() => window.__pdfSaved)).toBe(true);
  expect(await page.evaluate(() => window.__rasterSteps)).toEqual([[], ['One'], ['One', 'Two']]);
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  await expect(page.locator('#slideInput')).toHaveValue('2');
  await expect(page.locator('#currentSlide li')).toHaveText(['One']);

  await page.locator('#exportPdfPrint').click();
  await expect.poll(() => page.evaluate(() => window.__printSteps)).toEqual([[], ['One'], ['One', 'Two']]);
  await expect(page.locator('#print-container')).toHaveCount(0);
  await expect(page.locator('#slideInput')).toHaveValue('2');
  await expect(page.locator('#currentSlide li')).toHaveText(['One']);
});
