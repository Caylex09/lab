const { test, expect } = require('@playwright/test');
const { createServer } = require('node:http');
const { deflateSync } = require('node:zlib');
const { readFile } = require('node:fs/promises');

// A real image origin exercises browser CORS enforcement, which route.fulfill
// and an html2canvas stub alone cannot validate.
function solidPng(red, green, blue) {
  const crc32 = bytes => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length);
    name.copy(result, 4);
    data.copy(result, 8);
    result.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
    return result;
  };
  const width = 96, height = 96;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = y * (width * 3 + 1) + 1 + x * 3;
      pixels[offset] = red;
      pixels[offset + 1] = green;
      pixels[offset + 2] = blue;
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

let imageServer;
let imageOrigin;
let corsReads;
const redPng = solidPng(220, 30, 30);
const greenPng = solidPng(20, 180, 60);
const bluePng = solidPng(30, 60, 220);

test.beforeAll(async () => {
  imageServer = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname;
    const cors = request.headers['sec-fetch-mode'] === 'cors';
    if (cors) corsReads[path] = (corsReads[path] || 0) + 1;
    if (path !== '/denied.png') response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', 'image/png');
    response.end(path === '/changing.png'
      ? (cors ? corsReads[path] === 1 ? redPng : bluePng : greenPng)
      : redPng);
  });
  await new Promise(resolve => imageServer.listen(0, '127.0.0.1', resolve));
  imageOrigin = 'http://127.0.0.1:' + imageServer.address().port;
});

test.afterAll(async () => {
  imageServer.closeAllConnections();
  await new Promise(resolve => imageServer.close(resolve));
});

test.beforeEach(async ({ page }) => {
  corsReads = {};
  test.setTimeout(60000);
  await page.addInitScript(() => localStorage.setItem('m2s-markdown-content', '# Initial'));
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
    ? route.continue() : route.abort());
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
  await page.evaluate(() => {
    const capture = window.html2canvas;
    window.__capturePixels = [];
    window.__captureSources = [];
    // Call the actual renderer and inspect the canvas that enters the real PDF.
    window.html2canvas = async (root, options) => {
      window.__captureStarted = true;
      const canvas = await capture(root, options);
      const image = root.querySelector('img');
      if (image) {
        const rect = root.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();
        const x = Math.floor((imageRect.left - rect.left + imageRect.width / 2) * canvas.width / rect.width);
        const y = Math.floor((imageRect.top - rect.top + imageRect.height / 2) * canvas.height / rect.height);
        window.__capturePixels.push([...canvas.getContext('2d').getImageData(x, y, 1, 1).data]);
        window.__captureSources.push(image.src);
      }
      return canvas;
    };
  });
});

async function fillImage(page, source) {
  await page.locator('#markdownInput').fill('![Lesson illustration](' + source + ')');
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(1);
  await page.locator('#loadDocumentImages').click();
  await expect.poll(() => page.locator('#currentSlide img').evaluate(img => img.complete && img.naturalWidth)).toBe(96);
}

async function readPdf(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
}

async function downloadPdf(page, testInfo, name) {
  const pending = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  const download = await pending;
  const file = testInfo.outputPath(name);
  await download.saveAs(file);
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  return readPdf(await readFile(file));
}

for (const redirected of [false, true]) {
  test(`image PDF rejects ${redirected ? 'a same-origin URL redirected to' : 'a direct'} unreadable cross-origin image`, async ({ page, baseURL }) => {
    let downloads = 0;
    page.on('download', () => downloads++);
    const source = redirected
      ? baseURL + '/__test__/redirect-image?to=' + encodeURIComponent(imageOrigin + '/denied.png')
      : imageOrigin + '/denied.png';
    await fillImage(page, source);
    // A normal image load succeeds even when the browser forbids canvas access.
    await page.locator('#exportPdfImg').click();
    await expect(page.getByRole('alert')).toContainText('Cross-origin images require CORS permission');
    await expect(page.locator('#export-overlay')).toHaveCount(0);
    await expect(page.locator('#markdownInput')).toBeEnabled();
    expect(downloads).toBe(0);
    expect(await page.evaluate(() => !!window.__captureStarted)).toBe(false);
  });
}

test('image PDF captures a readable cross-origin image and freezes its bytes across progressive pages', async ({ page }, testInfo) => {
  await page.locator('#markdownInput').fill('![Changing illustration](' + imageOrigin + '/changing.png)\n\n\\pause\n\nSecond step');
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(1);
  await page.locator('#loadDocumentImages').click();
  await expect.poll(() => page.locator('#currentSlide img').evaluate(img => img.complete && img.naturalWidth)).toBe(96);
  const pdf = await downloadPdf(page, testInfo, 'cors-snapshot.pdf');
  expect(pdf.numPages).toBe(2);
  // The no-CORS preview is green. The first readable response is red, and any
  // second remote CORS load would be blue: both captured pages must stay red.
  expect(await page.evaluate(() => window.__capturePixels)).toEqual([[220, 30, 30, 255], [220, 30, 30, 255]]);
  expect(await page.evaluate(() => window.__captureSources.every(src => src.startsWith('data:image/png;base64,')))).toBe(true);
  expect(corsReads['/changing.png']).toBe(1);
  await pdf.destroy();
});

test('image PDF accepts a same-origin redirect when the final image grants CORS permission', async ({ page, baseURL }, testInfo) => {
  await fillImage(page, baseURL + '/__test__/redirect-image?to=' + encodeURIComponent(imageOrigin + '/allowed.png'));
  const pdf = await downloadPdf(page, testInfo, 'redirect-image.pdf');
  expect(pdf.numPages).toBe(1);
  expect(await page.evaluate(() => window.__capturePixels)).toEqual([[220, 30, 30, 255]]);
  await pdf.destroy();
});

test('print PDF retains ordinary cross-origin images without requiring CORS permission', async ({ page, browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'Playwright page.pdf is supported by Chromium.');
  await fillImage(page, imageOrigin + '/denied.png');
  await page.evaluate(() => { window.print = () => { window.__printReady = true; }; });
  await page.locator('#exportPdfPrint').click();
  await expect.poll(() => page.evaluate(() => !!window.__printReady)).toBe(true);
  const pdf = await readPdf(await page.pdf({ path: testInfo.outputPath('print-cross-origin.pdf'), preferCSSPageSize: true, printBackground: true }));
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  expect((await (await pdf.getPage(1)).getOperatorList()).fnArray).toContain(OPS.paintImageXObject);
  expect(corsReads['/denied.png'] || 0).toBe(0);
  await pdf.destroy();
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print-container')).toHaveCount(0);
});

test('real image PDF annotations resolve relative links to the same targets as the preview', async ({ page, baseURL }, testInfo) => {
  await page.locator('#markdownInput').fill([
    '[Relative](./lessons/one?unit=2#task)', '', '[Root](/guide)', '',
    '[Absolute](https://example.com/lesson)', '', '[Email](mailto:teacher@example.com)', '',
    '[Unsafe](javascript:alert%281%29)', '', '[Local anchor](#slide)',
  ].join('\n'));
  await expect(page.locator('#currentSlide a')).toHaveCount(5);
  const expected = await page.locator('#currentSlide a').evaluateAll(links => links
    .filter(link => !link.getAttribute('href').startsWith('#')).map(link => link.href));
  expect(expected).toContain(baseURL + '/lessons/one?unit=2#task');
  const pdf = await downloadPdf(page, testInfo, 'resolved-links.pdf');
  const annotations = await (await pdf.getPage(1)).getAnnotations();
  expect(annotations.map(annotation => annotation.url).sort()).toEqual(expected.sort());
  expect(annotations.some(annotation => annotation.unsafeUrl?.startsWith('javascript:'))).toBe(false);
  await pdf.destroy();
});
