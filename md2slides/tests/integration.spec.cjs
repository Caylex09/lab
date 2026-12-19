const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');

const source = [
  '# Integration First', '',
  'Formula $x^2+1$; escaped \\$literal\\$; `const example = "$code$"`.', '',
  '[Reference](https://example.com/lesson)', '',
  '```mermaid', 'flowchart LR', 'Start --> Done', '```',
  '---', '# Integration Second', '',
  '```python', 'print("finished")', '```',
].join('\n');

test.beforeEach(async ({ page }) => {
  // Real vendored libraries, CSS and fonts. No runtime external connection.
  await page.addInitScript(() => localStorage.setItem('m2s-markdown-content', '# Local'));
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ?
    route.continue() : route.abort());
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
  await page.locator('#markdownInput').fill(source);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide h1')).toHaveText('Integration First');
});

async function readPdf(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
}

function jpegStreamForReference(bytes, reference) {
  // PDF.js identifies the image actually painted by each page. Inspect that
  // exact indirect object, rather than assuming image-object creation order.
  const [, object, generation = '0'] = /^(\d+)R(\d*)$/.exec(reference) || [];
  expect(object).toBeTruthy();
  const source = bytes.toString('latin1');
  const header = new RegExp('(?:^|[\\r\\n])' + object + ' ' + (generation || '0') + ' obj\\r?\\n').exec(source);
  expect(header).not.toBeNull();
  const start = header.index + header[0].length;
  const stream = /\r?\nstream\r?\n/.exec(source.slice(start, start + 1024));
  expect(stream).not.toBeNull();
  const dictionary = source.slice(start, start + stream.index);
  expect(dictionary).toMatch(/\/Subtype\s*\/Image\b/);
  expect(dictionary).toMatch(/\/Filter\s*\/DCTDecode\b/);
  const length = /\/Length\s+(\d+)\b/.exec(dictionary);
  expect(length).not.toBeNull();
  const dataStart = start + stream.index + stream[0].length;
  return bytes.subarray(dataStart, dataStart + Number(length[1]));
}

test('real local math, diagrams and syntax highlighting render with external network blocked', async ({ page }, testInfo) => {
  await expect(page.locator('#currentSlide .katex')).toHaveCount(1);
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1);
  await expect(page.locator('#currentSlide')).toContainText('$literal$');
  await expect(page.locator('#currentSlide code')).toHaveText('const example = "$code$"');
  await expect(page.locator('#currentSlide .math-error')).toHaveCount(0);
  expect(await page.evaluate(() => typeof window.renderMathInElement)).toBe('undefined');
  await page.screenshot({ path: testInfo.outputPath('preview.png'), fullPage: true });
  await page.locator('#nextBtn').evaluate(el => el.click());
  await expect(page.locator('#currentSlide code.hljs')).toContainText('print("finished")');
});

test('real image PDF contains both rendered pages and its link annotation', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'PDF binary inspection runs in Chromium; all engines verify real preview.');
  test.setTimeout(60000);
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1);
  await page.evaluate(() => {
    const capture = window.html2canvas;
    window.__integrationCaptures = [];
    // Preserve the actual renderer and canvas. Record its original JPEG bytes
    // so a valid PDF with swapped/duplicated images cannot pass this test.
    window.html2canvas = async (...args) => {
      const canvas = await capture(...args);
      window.__integrationCaptures.push({
        heading: args[0].querySelector('h1')?.textContent,
        width: canvas.width,
        height: canvas.height,
        jpeg: canvas.toDataURL('image/jpeg', 0.98).split(',')[1],
      });
      return canvas;
    };
  });
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  const download = await downloadPromise;
  const path = testInfo.outputPath('slides-image.pdf');
  await download.saveAs(path);
  const bytes = await readFile(path);
  const pdf = await readPdf(bytes);
  const captures = await page.evaluate(() => window.__integrationCaptures);
  expect(captures.map(capture => capture.heading)).toEqual(['Integration First', 'Integration Second']);
  expect(pdf.numPages).toBe(2);
  for (let index = 1; index <= 2; index++) {
    const page = await pdf.getPage(index);
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    // Preserve the existing landscape format: 1392 x 816 application px map
    // to 1856 x 1088 PDF points under jsPDF's default px unit conversion.
    expect(page.view[2] - page.view[0]).toBeCloseTo(1856, 5);
    expect(page.view[3] - page.view[1]).toBeCloseTo(1088, 5);
    expect(page.rotate).toBe(0);
    const operators = await page.getOperatorList();
    const paintings = operators.fnArray.flatMap((op, at) => op === OPS.paintImageXObject ? [at] : []);
    expect(paintings).toHaveLength(1);
    const image = page.objs.get(operators.argsArray[paintings[0]][0]);
    const capture = captures[index - 1];
    expect([image.width, image.height]).toEqual([capture.width, capture.height]);
    expect(jpegStreamForReference(bytes, image.ref)).toEqual(Buffer.from(capture.jpeg, 'base64'));
  }
  expect((await (await pdf.getPage(1)).getAnnotations()).some(x => x.url === 'https://example.com/lesson')).toBe(true);
  await pdf.destroy();
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('real print PDF preserves text, diagram labels, math and page order', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Playwright page.pdf is supported by Chromium.');
  // Keep the actual printable DOM until the browser PDF has been inspected.
  await page.evaluate(() => { window.print = () => { window.__printReady = true; }; });
  await page.locator('#exportPdfPrint').click();
  await expect.poll(() => page.evaluate(() => !!window.__printReady)).toBe(true);
  await expect(page.locator('#print-container .katex')).toHaveCount(1);
  await expect(page.locator('#print-container .mermaid-render svg')).toHaveCount(1);
  const path = testInfo.outputPath('slides-print.pdf');
  const bytes = await page.pdf({ path, preferCSSPageSize: true, printBackground: true });
  const pdf = await readPdf(bytes);
  expect(pdf.numPages).toBe(2);
  const texts = [];
  for (let index = 1; index <= 2; index++) {
    texts.push((await (await pdf.getPage(index)).getTextContent()).items.map(x => x.str).join(' '));
  }
  expect(texts[0]).toContain('Integration First');
  expect(texts[0]).toContain('Start');
  expect(texts[0]).toContain('Done');
  expect(texts[1]).toContain('Integration Second');
  expect(texts[1]).toContain('finished');
  expect((await (await pdf.getPage(1)).getAnnotations()).some(x => x.url === 'https://example.com/lesson')).toBe(true);
  await pdf.destroy();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print-container')).toHaveCount(0);
  await expect(page.locator('#export-overlay')).toHaveCount(0);
});

test.describe('formula export asset protection', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Asset failure integration tests run in Chromium.');

  for (const [asset, pattern, message] of [
    ['stylesheet', '**/vendor/katex/katex.min.css', 'KaTeX stylesheet'],
    ['fonts', '**/vendor/katex/fonts/**', 'KaTeX fonts']
  ]) {
    for (const [type, selector] of [['image', '#exportPdfImg'], ['print', '#exportPdfPrint']]) {
      test(`real ${type} export stops when KaTeX ${asset} cannot load`, async ({ page }) => {
        let failedRequests = 0;
        let downloads = 0;
        await page.route(pattern, route => {
          failedRequests++;
          return route.abort('failed');
        });
        // Reload the healthy shared fixture with routing enabled, exercising
        // actual network failures rather than simulated font API failures.
        await page.reload();
        await page.locator('#paginationMode').selectOption('manual');
        await page.locator('#markdownInput').fill('Formula $x^2+1$');
        await expect(page.locator('#currentSlide .katex .katex-html')).toHaveCount(1);
        await expect(page.locator('#currentSlide .math-error')).toHaveCount(0);
        await expect.poll(() => failedRequests).toBeGreaterThan(0);
        page.on('download', () => downloads++);
        await page.evaluate(() => {
          const capture = window.html2canvas;
          window.html2canvas = (...args) => {
            window.__assetCaptureStarted = true;
            return capture(...args);
          };
          window.print = () => {
            window.__assetPrintStarted = true;
            setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0);
          };
        });
        await page.locator(selector).click();
        await expect(page.getByRole('alert')).toContainText(message);
        await expect(page.locator('#export-overlay, #print-container')).toHaveCount(0);
        await expect(page.locator('#markdownInput')).toBeEnabled();
        await expect(page.locator('#exportPdfImg')).toBeEnabled();
        await expect(page.locator('#exportPdfPrint')).toBeEnabled();
        expect(downloads).toBe(0);
        expect(await page.evaluate(() => !!window.__assetCaptureStarted || !!window.__assetPrintStarted)).toBe(false);
      });
    }
  }
});
