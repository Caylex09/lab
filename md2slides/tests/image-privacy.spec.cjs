const { test: base, expect } = require('@playwright/test');
const { deflateSync } = require('node:zlib');

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  body.copy(chunk, 4);
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, data.length + 8);
  return chunk;
}
const png = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  pngChunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
  pngChunk('IDAT', deflateSync(Buffer.from([0, 255, 255, 255]))),
  pngChunk('IEND', Buffer.alloc(0)),
]);
const dataImage = 'data:image/png;base64,' + png.toString('base64');

const test = base.extend({
  imageRequestDetails: async ({}, use) => { await use([]); },
  imageRequests: async ({ context, baseURL, imageRequestDetails }, use) => {
    const requests = [];
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      // All document image traffic is fulfilled inside Playwright, including
      // the private/loopback sentinel URLs. Nothing reaches those addresses.
      if (url.pathname.startsWith('/privacy-') ||
          (request.resourceType() === 'image' && !url.pathname.endsWith('/favicon.ico'))) {
        requests.push(url.href);
        const headers = await request.allHeaders();
        imageRequestDetails.push({ url: url.href, type: request.resourceType(), referer: headers.referer });
        return route.fulfill({
          contentType: 'image/png', body: png,
          headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
        });
      }
      return url.origin === new URL(baseURL).origin ? route.continue() : route.abort();
    });
    await use(requests);
  },
});

test.beforeEach(async ({ page, imageRequests }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('m2s-markdown-content') === null)
      localStorage.setItem('m2s-markdown-content', '# Initial');
  });
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
  await page.evaluate(() => {
    const capture = window.html2canvas;
    window.__privacyCaptures = 0;
    window.__privacyPrints = 0;
    window.html2canvas = (...args) => {
      window.__privacyCaptures++;
      return capture(...args);
    };
    window.print = () => {
      window.__privacyPrints++;
      setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0);
    };
  });
  imageRequests.length = 0;
});

async function fillBlocked(page, source, count = 1) {
  await page.locator('#markdownInput').fill(source);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(count);
}

async function allowImages(page, count = 1) {
  await page.locator('#loadDocumentImages').click();
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(0);
  await expect(page.locator('#currentSlide img')).toHaveCount(count);
  await expect.poll(() => page.locator('#currentSlide img').evaluateAll(images =>
    images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
}

async function saveCurrent(page, source) {
  await page.locator('#saveContent').click();
  await expect.poll(() => page.evaluate(expected => localStorage.getItem('m2s-markdown-content') === expected, source)).toBe(true);
}

async function expectNoImageRequest(page, requests) {
  // Include the real editor debounce and any queued image resource task.
  await page.waitForTimeout(250);
  expect(requests).toEqual([]);
}

test('all HTTP image forms remain inert, including unseen pages and both export paths', async ({ page, baseURL, imageRequests }) => {
  const authored = [
    baseURL + '/privacy-same-origin.png', './privacy-relative.png',
    '//images.example.invalid/privacy-protocol-relative.png',
    'http://127.0.0.1:9/privacy-loopback.png', 'http://192.168.50.2/privacy-private.png',
    'https://outside.example.invalid/privacy-external.png',
  ];
  const source = '# No images on this page\n---\n# Unseen illustrations\n\n' +
    authored.map((url, index) => `![Picture ${index + 1}](${url})`).join('\n\n');
  await fillBlocked(page, source, authored.length);
  expect(await page.locator('#currentSlide .blocked-image').evaluateAll(elements =>
    elements.every(element => element.tagName === 'SPAN' && !element.hasAttribute('src')))).toBe(true);
  const actual = await page.locator('#currentSlide .blocked-image').evaluateAll(elements =>
    elements.map(element => element.dataset.blockedImageSrc));
  expect(actual).toEqual(authored.map(value => new URL(value, baseURL).href));
  await expect(page.locator('#imagePrivacyStatus')).toContainText(/6\s+blocked/i);
  await expectNoImageRequest(page, imageRequests);

  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(0);
  for (const selector of ['#exportPdfImg', '#exportPdfPrint']) {
    await page.locator(selector).click();
    await expect(page.getByRole('alert').last()).toContainText('Load or remove blocked images before exporting');
    await expect(page.locator('#export-overlay, #print-container')).toHaveCount(0);
    await expect(page.locator('#markdownInput')).toBeEnabled();
  }
  expect(await page.evaluate(() => [window.__privacyCaptures, window.__privacyPrints])).toEqual([0, 0]);
  await expectNoImageRequest(page, imageRequests);
});

test('Load images grants the current document and enables real raster and print export', async ({ page, baseURL, imageRequests, imageRequestDetails }) => {
  test.setTimeout(60000);
  const first = baseURL + '/privacy-first.png';
  const second = baseURL + '/privacy-second.png';
  await fillBlocked(page, '# First\n\n![First](' + first + ')\n---\n# Second\n\n![Second](' + second + ')');
  await expectNoImageRequest(page, imageRequests);
  await allowImages(page);
  await expect(page.locator('#imagePrivacyStatus')).toContainText(/2\s+approved/i);
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide img')).toHaveAttribute('src', first);
  await expect.poll(() => imageRequests.includes(first) && imageRequests.includes(second)).toBe(true);

  const pending = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('slides.pdf');
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => window.__privacyCaptures)).toBe(2);
  await page.locator('#exportPdfPrint').click();
  await expect.poll(() => page.evaluate(() => window.__privacyPrints)).toBe(1);
  await expect(page.locator('#print-container, #export-overlay')).toHaveCount(0);
  const documentRequests = imageRequestDetails.filter(request => [first, second].includes(request.url));
  expect(documentRequests.some(request => request.type === 'image')).toBe(true);
  expect(documentRequests.some(request => request.type === 'fetch')).toBe(true);
  // Includes preview images, the readable raster-export fetch, and any fresh
  // image loads from capture/print clones. None may disclose the document URL.
  for (const request of documentRequests) expect(request.referer).toBeUndefined();
});

test('authorization matches exact URLs and never grants a newly added image', async ({ page, baseURL, imageRequests }) => {
  const first = baseURL + '/privacy-exact.png?version=1';
  const second = baseURL + '/privacy-exact.png?version=2';
  await fillBlocked(page, '![Approved](' + first + ')');
  await allowImages(page);
  imageRequests.length = 0;
  await fillBlocked(page, '![Approved](' + first + ')\n\n![New](' + second + ')');
  await expect(page.locator('#currentSlide img')).toHaveAttribute('src', first);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveAttribute('data-blocked-image-src', second);
  await expect(page.locator('#imagePrivacyStatus')).toContainText(/1\s+blocked/i);
  await page.waitForTimeout(250);
  expect(imageRequests).not.toContain(second);
  await allowImages(page, 2);
  expect(imageRequests).toContain(second);
});

test('Block images revokes approval immediately and reload never restores consent from storage', async ({ page, baseURL, imageRequests }) => {
  const source = '# Revocation\n\n![Private](' + baseURL + '/privacy-revoke.png)';
  await fillBlocked(page, source);
  await allowImages(page);
  imageRequests.length = 0;
  await page.locator('#blockDocumentImages').click();
  await expect(page.locator('#currentSlide img')).toHaveCount(0);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(1);
  await page.locator('#markdownInput').fill(source + '\n\nStill blocked');
  await expectNoImageRequest(page, imageRequests);
  await allowImages(page);
  await saveCurrent(page, source + '\n\nStill blocked');
  imageRequests.length = 0;
  await page.reload();
  await expect(page.locator('#imagePrivacyStatus')).toContainText(/1\s+blocked/i);
  await page.locator('#paginationMode').selectOption('manual');
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(1);
  await expect(page.locator('#currentSlide img')).toHaveCount(0);
  await expectNoImageRequest(page, imageRequests);
});

for (const replacement of ['import', 'recover']) {
  test(`replacing with identical Markdown through ${replacement} still revokes image permission`, async ({ page, baseURL, imageRequests }) => {
    const source = '# Same document\n\n![Picture](' + baseURL + '/privacy-same-document.png)';
    await fillBlocked(page, source);
    await saveCurrent(page, source);
    await allowImages(page);
    imageRequests.length = 0;
    page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? '1' : undefined));
    if (replacement === 'import') {
      await page.locator('#importMarkdownFile').setInputFiles({ name: 'same.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
    } else {
      await page.locator('#restoreDraft').click();
    }
    await expect(page.locator('#markdownInput')).toHaveValue(source);
    await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(1);
    await expect(page.locator('#currentSlide img')).toHaveCount(0);
    await expectNoImageRequest(page, imageRequests);
  });
}

test('Load Sample resets the old URL grant before that URL is pasted back into the editor', async ({ page, baseURL, imageRequests }) => {
  const source = '![Previously approved](' + baseURL + '/privacy-before-sample.png)';
  await fillBlocked(page, source);
  await allowImages(page);
  imageRequests.length = 0;
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#loadSample').click();
  await expect(page.locator('#markdownInput')).not.toHaveValue(source);
  await fillBlocked(page, source);
  await expectNoImageRequest(page, imageRequests);
});

test('embedded raster data stays usable and unsafe schemes never create image elements', async ({ page, imageRequests }) => {
  test.setTimeout(60000);
  await page.locator('#markdownInput').fill([
    '![Embedded](' + dataImage + ')', '',
    '![Script alt](javascript:alert%281%29)', '', '![File alt](file:///private/image.png)', '',
    '![SVG alt](data:image/svg+xml;base64,PHN2Zy8+)',
  ].join('\n'));
  await expect(page.locator('#currentSlide img')).toHaveCount(1);
  await expect(page.locator('#currentSlide img')).toHaveAttribute('src', dataImage);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(0);
  await expect(page.locator('#currentSlide')).toContainText('Script alt');
  await expect(page.locator('#currentSlide')).toContainText('File alt');
  await expect(page.locator('#currentSlide')).toContainText('SVG alt');
  const pending = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  await pending;
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  await expectNoImageRequest(page, imageRequests);
});

test('a pending file import cannot replace a document or revoke permission during PDF capture', async ({ page, baseURL, imageRequests }) => {
  test.setTimeout(60000);
  const approved = baseURL + '/privacy-pending-approved.png';
  const unapproved = baseURL + '/privacy-pending-import.png';
  const original = '# Original first\n\n![Approved](' + approved + ')\n---\n# Original second\n\n![Approved](' + approved + ')';
  const imported = '# Imported document\n\n![Unapproved](' + unapproved + ')';
  await fillBlocked(page, original);
  await allowImages(page);
  let confirmations = 0;
  page.on('dialog', async dialog => { confirmations++; await dialog.accept(); });
  await page.evaluate(nextSource => {
    File.prototype.text = () => new Promise(resolve => {
      window.__finishPrivacyImport = () => resolve(nextSource);
    });
    const capture = window.html2canvas;
    let paused = false;
    window.__pendingCaptureHeadings = [];
    window.html2canvas = async (...args) => {
      window.__pendingCaptureHeadings.push(args[0].querySelector('h1')?.textContent);
      if (!paused) {
        paused = true;
        await new Promise(resolve => { window.__releasePrivacyCapture = resolve; });
      }
      return capture(...args);
    };
  }, imported);
  await page.locator('#importMarkdownFile').setInputFiles({ name: 'pending.md', mimeType: 'text/markdown', buffer: Buffer.from(imported) });
  await expect.poll(() => page.evaluate(() => typeof window.__finishPrivacyImport)).toBe('function');
  const pending = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  await expect.poll(() => page.evaluate(() => typeof window.__releasePrivacyCapture)).toBe('function');

  await page.evaluate(() => window.__finishPrivacyImport());
  await expect(page.locator('#storageStatus')).toContainText('Wait for PDF export to finish');
  await expect(page.locator('#markdownInput')).toHaveValue(original);
  await expect(page.locator('#currentSlide .blocked-image')).toHaveCount(0);
  expect(confirmations).toBe(0);
  expect(imageRequests).not.toContain(unapproved);

  await page.evaluate(() => window.__releasePrivacyCapture());
  await pending;
  await expect(page.locator('#export-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pendingCaptureHeadings)).toEqual(['Original first', 'Original second']);
  await expect(page.locator('#markdownInput')).toHaveValue(original);
  await expect(page.locator('#imagePrivacyStatus')).toContainText(/1\s+approved/i);
  expect(imageRequests).not.toContain(unapproved);
});
