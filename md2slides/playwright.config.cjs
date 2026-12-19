const { defineConfig } = require('@playwright/test');
const baseURL = `http://127.0.0.1:${process.env.MD2SLIDES_PORT || 4173}`;

module.exports = defineConfig({
  testDir: './tests',
  workers: 4,
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
    { name: 'firefox', testMatch: /(?:integration|drafts|math-rendering|rendering-security|secure-random|export-integrity|image-privacy|sample-rendering|shortcuts)\.spec\.cjs/, use: { browserName: 'firefox' } },
    { name: 'webkit', testMatch: /(?:integration|drafts|math-rendering|rendering-security|secure-random|export-integrity|image-privacy|sample-rendering|shortcuts)\.spec\.cjs/, use: { browserName: 'webkit' } },
  ],
  use: {
    baseURL,
    browserName: 'chromium',
  },
  webServer: {
    command: 'node tests/server.mjs',
    env: { MD2SLIDES_TEST_SERVER: '1' },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 15000,
  },
});
