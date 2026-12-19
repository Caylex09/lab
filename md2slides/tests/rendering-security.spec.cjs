const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('m2s-markdown-content', '# Initial'));
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
});

test('fixed real renderers load locally and use the Mermaid Promise API', async ({ page }) => {
  expect(await page.evaluate(() => window.katex.version)).toBe('0.19.1');
  expect(await page.evaluate(() => window.mermaid.md2slidesPromiseApi)).toBe(true);
  await page.locator('#markdownInput').fill('$x^2$\n\n```mermaid\nflowchart LR\nStart --> End\n```');
  await expect(page.locator('#currentSlide .katex')).toHaveCount(1);
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1);
  await expect(page.locator('#currentSlide .mermaid-render')).toContainText('Start');
  await expect(page.locator('#currentSlide .mermaid-render foreignObject')).toHaveCount(0);
});

test('diagram frontmatter cannot override host security, labels or host font styles', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    '```mermaid', '---', 'config:', '  securityLevel: loose', '  htmlLabels: true',
    '  flowchart:', '    htmlLabels: true',
    '  themeCSS: "body { --md2slides-injected: yes; }"',
    '  fontFamily: "Arial;}body{--md2slides-font-injected:yes}/*"',
    '---', 'flowchart LR', 'Start --> End', '```'
  ].join('\n'));
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1);
  await expect(page.locator('#currentSlide .mermaid-render foreignObject')).toHaveCount(0);
  expect(await page.evaluate(() => ({
    css: getComputedStyle(document.body).getPropertyValue('--md2slides-injected'),
    font: getComputedStyle(document.body).getPropertyValue('--md2slides-font-injected')
  }))).toEqual({ css: '', font: '' });
});

test('SVG CSS is parsed, scoped and stripped of network URLs while preserving local styles and keyframes', async ({ page }) => {
  await page.evaluate(() => {
    window.mermaid = {
      md2slidesPromiseApi: true, initialize() {},
      async render(id) { return { svg: `<svg xmlns="http://www.w3.org/2000/svg" id="${id}" onload="window.svgInjected=true">
        <style>
          @import url("https://invalid.test/import.css");
          @namespace fixture url("http://www.w3.org/2000/svg");
          fixture|rect { position: fixed; stroke: rgb(99, 88, 77); }
          body { --md2slides-injected: yes; }
          body::before { content: "scope breakout"; }
          b\\6f dy { --md2slides-escaped: yes; }
          .safe { fill: rgb(12, 34, 56); animation: pulse 1s linear infinite; }
          svg { position: fixed; z-index: 2147483647; inset: 0; }
          .unsafe { --tracker: \\75rl("https://invalid.test/tracker"); fill: var(--tracker); }
          @keyframes pulse { from { opacity: 0.5; } to { opacity: 1; } }
        </style>
        <rect class="safe" width="20" height="20"/>
        <rect class="unsafe" width="20" height="20"/>
        <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">unsafe</div></foreignObject>
        <script>window.svgInjected=true</script>
        <image href="https://invalid.test/image.png"/>
      </svg>` }; }
    };
  });
  await page.locator('#markdownInput').fill('```mermaid\nflowchart LR\nA --> B\n```');
  const svg = page.locator('#currentSlide .mermaid-render svg');
  await expect(svg).toHaveCount(1);
  const result = await svg.evaluate(svg => ({
    host: getComputedStyle(document.body).getPropertyValue('--md2slides-injected'),
    escaped: getComputedStyle(document.body).getPropertyValue('--md2slides-escaped'),
    before: getComputedStyle(document.body, '::before').content,
    rootPosition: getComputedStyle(svg).position,
    containment: getComputedStyle(svg.parentElement).contain,
    fill: getComputedStyle(svg.querySelector('.safe')).fill,
    animation: getComputedStyle(svg.querySelector('.safe')).animationName,
    css: svg.querySelector('style').textContent,
    injected: !!window.svgInjected,
    unsafeNodes: svg.querySelectorAll('script, foreignObject, image, [onload]').length
  }));
  expect(result.host).toBe('');
  expect(result.escaped).toBe('');
  expect(result.before).not.toBe('"scope breakout"');
  expect(result.rootPosition).not.toBe('fixed');
  expect(result.containment).toContain('paint');
  expect(result.fill).toBe('rgb(12, 34, 56)');
  expect(result.animation).toMatch(/^mmd-export-\d+-pulse$/);
  expect(result.css).not.toContain('invalid.test');
  expect(result.css).toContain('@keyframes mmd-export-');
  expect(result.injected).toBe(false);
  expect(result.unsafeNodes).toBe(0);
});

test('fixed Mermaid rejects state class CSS breakout without changing the application', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    '```mermaid', 'stateDiagram-v2', 'classDef x }body{--md2slides-breakout:yes}',
    '[*] --> Start', 'class Start x', '```'
  ].join('\n'));
  await expect(page.locator('#currentSlide .mermaid-render')).toHaveCount(1);
  await expect(page.locator('#currentSlide .mermaid-render svg, #currentSlide .mermaid-render pre')).toHaveCount(1);
  expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--md2slides-breakout'))).toBe('');
  await expect(page.locator('#markdownInput')).toBeEnabled();
});

test('real Mermaid measurement stays in the isolated frame and cannot load CSS resources', async ({ page }) => {
  let requests = 0;
  await page.route('**/mermaid-tracker.svg*', route => {
    requests++;
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"><linearGradient id="paint"/></svg>' });
  });
  await page.evaluate(() => {
    const original = mermaid.render;
    mermaid.render = (...args) => { window.__renderedInParent = true; return original(...args); };
  });
  await page.locator('#markdownInput').fill([
    '```mermaid', 'stateDiagram-v2', 'classDef tracker fill:url(/mermaid-tracker.svg#paint)',
    '[*] --> Start', 'class Start tracker', '```'
  ].join('\n'));
  await expect(page.locator('#currentSlide .mermaid-render svg')).toHaveCount(1);
  expect(await page.evaluate(() => !!window.__renderedInParent)).toBe(false);
  expect(requests).toBe(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('SVG namespace validation rejects HTML roots and removes HTML descendants before insertion', async ({ page }) => {
  let requests = 0;
  await page.route('**/mermaid-tracker.png', route => { requests++; return route.abort(); });
  for (const rootNamespace of ['http://www.w3.org/1999/xhtml', 'http://www.w3.org/2000/svg']) {
    await page.evaluate(namespace => {
      window.mermaid = { md2slidesPromiseApi: true, initialize() {}, async render() {
        return { svg: `<svg xmlns="${namespace}"><img xmlns="http://www.w3.org/1999/xhtml" srcset="/mermaid-tracker.png 1x" /></svg>` };
      } };
    }, rootNamespace);
    await page.locator('#markdownInput').fill('```mermaid\nflowchart LR\nA --> ' + (rootNamespace.endsWith('xhtml') ? 'B' : 'C') + '\n```');
    await expect(page.locator('#currentSlide .mermaid-render svg, #currentSlide .mermaid-render pre')).toHaveCount(1);
    await expect(page.locator('#currentSlide .mermaid-render img')).toHaveCount(0);
    expect(requests).toBe(0);
  }
});

test('namespaced and pseudo-element CSS selectors cannot escape the diagram scope', async ({ page }) => {
  await page.evaluate(() => {
    window.mermaid = { md2slidesPromiseApi: true, initialize() {}, async render() {
      return { svg: `<svg xmlns="http://www.w3.org/2000/svg"><style>
        @namespace h url("http://www.w3.org/1999/xhtml");
        h|body { --namespace-breakout: yes; }
        body::after { content: "namespace breakout"; }
        g > .safe { fill: rgb(45, 67, 89); }
      </style><g><rect class="safe" width="20" height="20"/></g></svg>` };
    } };
  });
  await page.locator('#markdownInput').fill('```mermaid\nflowchart LR\nA --> B\n```');
  const svg = page.locator('#currentSlide .mermaid-render svg');
  await expect(svg).toHaveCount(1);
  const styles = await svg.evaluate(svg => ({
    outside: getComputedStyle(document.body).getPropertyValue('--namespace-breakout'),
    after: getComputedStyle(document.body, '::after').content,
    fill: getComputedStyle(svg.querySelector('.safe')).fill,
    css: svg.querySelector('style').textContent,
  }));
  expect(styles.outside).toBe('');
  expect(styles.after).not.toBe('"namespace breakout"');
  expect(styles.fill).toBe('rgb(45, 67, 89)');
  expect(styles.css).not.toContain('@namespace');
});
