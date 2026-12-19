const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const { createServer } = require('node:http');

const root = resolve(__dirname, '..');
const diagram = '# HTTP diagram\n\n```mermaid\nflowchart LR\nStart --> Finish\n```';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
let httpServer;
let proxyOrigin;
const httpOrigin = 'http://md2slides-insecure.test';

test.beforeAll(async () => {
  // A loopback-only static test proxy supplies the ordinary HTTP origin. It
  // never forwards a request or resolves the test hostname, and exposes no LAN
  // listener. All engines, including isolated frames, use real HTTP responses.
  httpServer = createServer(async (request, response) => {
    if (!['md2slides-insecure.test', 'md2slides-insecure.test:80'].includes(request.headers.host) || request.method !== 'GET') return response.writeHead(403).end();
    try {
      const url = new URL(request.url, httpOrigin);
      if (url.origin !== httpOrigin) return response.writeHead(403).end();
      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      if (path !== '/index.html' && !/^\/assets\/[a-z0-9_./-]+$/i.test(path)) return response.writeHead(404).end();
      const body = await readFile(resolve(root, '.' + path));
      response.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => { httpServer.once('error', reject); httpServer.listen(0, '127.0.0.1', resolve); });
  proxyOrigin = 'http://127.0.0.1:' + httpServer.address().port;
});

test.afterAll(async () => {
  if (!httpServer) return;
  httpServer.closeAllConnections();
  await new Promise(resolve => httpServer.close(resolve));
});

function initializePage() {
    if (window === window.top) localStorage.setItem('m2s-markdown-content', '# Initial');
    window.__renderTokens = [];
    window.addEventListener('message', event => {
      if (typeof event.data?.svg === 'string' && typeof event.data?.token === 'string') window.__renderTokens.push(event.data.token);
    });
}

test.beforeEach(async ({ context, page }) => {
  await page.addInitScript(initializePage);
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
});

async function expectDiagram(page) {
  await page.locator('#paginationMode').selectOption('manual');
  await page.locator('#markdownInput').fill(diagram);
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1, { timeout: 12000 });
  await expect(page.locator('#currentSlide .mermaid-render')).toContainText('Finish');
  await expect(page.locator('iframe')).toHaveCount(0);
}

test('diagrams use secure random bytes when randomUUID is absent', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true }));
  await page.goto('/');
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
  await expectDiagram(page);
  const tokens = await page.evaluate(() => window.__renderTokens);
  expect(tokens.length).toBeGreaterThan(0);
  expect(tokens.every(token => /^[0-9a-f]{64}$/.test(token))).toBe(true);
});

test('real libraries render and export on an ordinary HTTP origin without randomUUID', async ({ playwright, browserName }, testInfo) => {
  test.setTimeout(60000);
  const isolatedBrowser = await playwright[browserName].launch({
    ...(browserName === 'chromium' ? { channel: 'chromium' } : {}),
    proxy: { server: proxyOrigin },
  });
  try {
  const context = await isolatedBrowser.newContext();
  await context.addInitScript(initializePage);
  const page = await context.newPage();
  await page.goto(httpOrigin);
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
  expect(await page.evaluate(() => typeof crypto.getRandomValues)).toBe('function');
  await expectDiagram(page);

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#exportPdfImg').click();
  const download = await downloadPromise;
  const file = testInfo.outputPath('http-image.pdf');
  await download.saveAs(file);
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const imagePdf = await getDocument({ data: new Uint8Array(await readFile(file)) }).promise;
  expect(imagePdf.numPages).toBe(1);
  expect((await (await imagePdf.getPage(1)).getOperatorList()).fnArray).toContain(OPS.paintImageXObject);
  await imagePdf.destroy();
  await expect(page.locator('#export-overlay')).toHaveCount(0);

  await page.evaluate(() => { window.print = () => { window.__printReady = true; }; });
  await page.locator('#exportPdfPrint').click();
  await expect.poll(() => page.evaluate(() => !!window.__printReady)).toBe(true);
  await expect(page.locator('#print-container .mermaid-render svg')).toHaveCount(1);
  if (browserName === 'chromium') {
    const bytes = await page.pdf({ path: testInfo.outputPath('http-print.pdf'), preferCSSPageSize: true, printBackground: true });
    const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
    expect(pdf.numPages).toBe(1);
    const text = (await (await pdf.getPage(1)).getTextContent()).items.map(item => item.str).join(' ');
    expect(text).toContain('Start');
    expect(text).toContain('Finish');
    await pdf.destroy();
  }
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#export-overlay, #print-container, iframe')).toHaveCount(0);
  const tokens = await page.evaluate(() => window.__renderTokens);
  expect(new Set(tokens).size).toBe(tokens.length);
  } finally { await isolatedBrowser.close(); }
});

test('missing secure randomness gives a clear error and blocks both PDF outputs', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true });
    Object.defineProperty(Crypto.prototype, 'getRandomValues', { value: undefined, configurable: true });
  });
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
  await page.locator('#markdownInput').fill(diagram);
  await expect(page.locator('#currentSlide .mermaid-render pre')).toHaveCount(1);
  let downloads = 0;
  page.on('download', () => downloads++);
  for (const selector of ['#exportPdfImg', '#exportPdfPrint']) {
    await page.locator(selector).click();
    await expect(page.getByRole('alert').last()).toContainText('Secure random generation is unavailable');
    await expect(page.locator('#export-overlay, #print-container, iframe')).toHaveCount(0);
    await expect(page.locator('#markdownInput')).toBeEnabled();
  }
  expect(downloads).toBe(0);
});
