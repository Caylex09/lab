const { test, expect } = require('@playwright/test');
const { isStubbedDependency } = require('./dependency-route.cjs');

test.beforeEach(async ({ context, page }) => {
  await context.addInitScript(() => {
    window.mermaid = { initialize() {}, render(_id, _source, callback) { callback('<svg xmlns="http://www.w3.org/2000/svg"></svg>'); } };
  });
  await context.route('**/*', route => isStubbedDependency(route.request().url())
    ? route.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } }) : route.continue());
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
});

async function save(page, content, activateInPage = false) {
  await page.locator('#markdownInput').fill(content);
  if (activateInPage) {
    await expect(page.locator('#saveContent')).toBeEnabled();
    await page.locator('#saveContent').evaluate(button => button.click());
  } else {
    await page.locator('#saveContent').click();
  }
  await expect.poll(() => page.evaluate(expected => localStorage.getItem('m2s-markdown-content') === expected, content)).toBe(true);
}

async function recoveryContents(page) {
  return page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('m2s-draft-recovery:'))
    .map(key => JSON.parse(localStorage.getItem(key)).content));
}

// Use UTF-16 byte accounting, including key sizes, instead of rejecting all
// writes. This reproduces localStorage filling up as real draft history grows.
async function installQuotaModel(page, bytes) {
  await page.evaluate(limit => {
    const originalSetItem = Storage.prototype.setItem;
    window.__quotaLimit = limit;
    window.__quotaFailures = 0;
    window.__storageBytes = () => {
      let used = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        used += 2 * (key.length + localStorage.getItem(key).length);
      }
      return used;
    };
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage) {
        const previous = localStorage.getItem(key);
        const projected = window.__storageBytes() + 2 * (String(key).length + String(value).length)
          - (previous === null ? 0 : 2 * (String(key).length + previous.length));
        if (projected > window.__quotaLimit) {
          window.__quotaFailures++;
          throw new DOMException('The storage quota has been exceeded.', 'QuotaExceededError');
        }
      }
      return originalSetItem.call(this, key, value);
    };
  }, bytes);
}

test('an unchanged stale tab never overwrites a newer saved draft on timer or close', async ({ context, page }) => {
  await save(page, '# Original');
  const stale = await context.newPage();
  await stale.clock.install();
  await stale.goto('/');
  await expect(stale.locator('#markdownInput')).toHaveValue('# Original');
  await save(page, '# Latest from first tab');
  await stale.clock.fastForward(20000);
  await stale.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  expect(await stale.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Latest from first tab');
  await expect(stale.locator('#markdownInput')).toHaveValue('# Original');
  await expect(stale.locator('#restoreDraft')).toBeEnabled();
});

test('conflicting edits keep both documents until an explicit confirmed Save', async ({ context, page }) => {
  await save(page, '# Shared original');
  const other = await context.newPage();
  await other.clock.install();
  await other.goto('/');
  await save(page, '# First tab saved');
  await other.locator('#markdownInput').fill('# Second tab unsaved');
  await other.clock.fastForward(11000);
  await expect(other.locator('#storageStatus')).toContainText('Another tab');
  expect(await other.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# First tab saved');
  expect(await recoveryContents(other)).toContain('# Second tab unsaved');
  const dismissConflict = other.waitForEvent('dialog').then(dialog => dialog.dismiss());
  await other.locator('#saveContent').click();
  await dismissConflict;
  await expect(other.locator('#saveContent')).toBeEnabled();
  expect(await other.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# First tab saved');
  const acceptConflict = other.waitForEvent('dialog').then(dialog => dialog.accept());
  await other.locator('#saveContent').click();
  await acceptConflict;
  await expect.poll(() => other.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Second tab unsaved');
  expect(await recoveryContents(other)).toContain('# First tab saved');
});

for (const webLocks of [true, false]) {
test(`simultaneous saves preserve each tab’s content ${webLocks ? 'with Web Locks' : 'without Web Locks'}`, async ({ context, page }) => {
  if (!webLocks) {
    const disableLocks = () => Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true });
    await context.addInitScript(disableLocks);
    await page.reload();
  }
  await save(page, '# Initial');
  const other = await context.newPage();
  await other.goto('/');
  await page.locator('#markdownInput').fill('# Concurrent A');
  await other.locator('#markdownInput').fill('# Concurrent B');
  page.on('dialog', dialog => dialog.dismiss());
  other.on('dialog', dialog => dialog.dismiss());
  await Promise.all([page.locator('#saveContent').click(), other.locator('#saveContent').click()]);
  await expect(page.locator('#saveContent')).toBeEnabled();
  await expect(other.locator('#saveContent')).toBeEnabled();
  await expect.poll(async () => {
    const current = await page.evaluate(() => localStorage.getItem('m2s-markdown-content'));
    const copies = await recoveryContents(page);
    return ['# Concurrent A', '# Concurrent B'].every(content => current === content || copies.includes(content));
  }).toBe(true);
});
}

test('Load Sample can be cancelled, and accepted replacement retains a recovery copy', async ({ page }) => {
  await save(page, '# Keep this document');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#loadSample').click();
  await expect(page.locator('#markdownInput')).toHaveValue('# Keep this document');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#loadSample').click();
  expect(await page.locator('#markdownInput').inputValue()).toContain('# Markdown → Slides');
  expect(await recoveryContents(page)).toContain('# Keep this document');
});

test('closing with unsaved edits retains a recoverable draft without changing the shared copy', async ({ page }) => {
  await save(page, '# Saved document');
  await page.locator('#markdownInput').fill('# Edits before closing');
  await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  expect(await page.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Saved document');
  await page.reload();
  await expect(page.locator('#restoreDraft')).toBeEnabled();
  page.on('dialog', dialog => {
    if (dialog.type() === 'prompt') {
      const line = dialog.message().split('\n').find(value => value.includes('# Edits before closing'));
      return dialog.accept(line.match(/^\d+/)[0]);
    }
    return dialog.accept();
  });
  await page.locator('#restoreDraft').click();
  await expect(page.locator('#markdownInput')).toHaveValue('# Edits before closing');
});

test('Markdown import and download preserve Unicode and empty documents', async ({ page }) => {
  const content = '# 验收\n\n$a+b$\n';
  page.on('dialog', dialog => dialog.accept());
  await page.locator('#importMarkdownFile').setInputFiles({ name: 'lesson.md', mimeType: 'text/markdown', buffer: Buffer.from(content) });
  await expect(page.locator('#markdownInput')).toHaveValue(content);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#downloadMarkdown').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('lesson.md');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString('utf8')).toBe(content);
  await page.locator('#importMarkdownFile').setInputFiles({ name: 'empty.md', mimeType: 'text/markdown', buffer: Buffer.from('') });
  await expect(page.locator('#markdownInput')).toHaveValue('');
});

test('a failed recovery backup prevents destructive replacement', async ({ page }) => {
  await save(page, '# Cannot lose this');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('m2s-draft-recovery:')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#loadSample').click();
  await expect(page.locator('#markdownInput')).toHaveValue('# Cannot lose this');
  await expect(page.locator('#storageStatus')).toBeVisible();
});

test('repeated 128 KiB edits keep saving within a 5 MiB origin quota', async ({ page }) => {
  test.setTimeout(60000);
  await installQuotaModel(page, 5 * 1024 * 1024);
  // Another tool on the same origin consumes part of the browser's quota.
  await page.evaluate(() => localStorage.setItem('other-tool:data', 'u'.repeat(768 * 1024)));
  const body = 'x'.repeat(128 * 1024);
  for (let revision = 0; revision < 24; revision++) {
    const content = `# Revision ${revision}\n\n\`\`\`text\n${body}\n\`\`\``;
    // This stress case measures storage retention rather than pointer hit
    // testing during frequent feedback-label changes. Other cases use clicks.
    await save(page, content, true);
    await expect(page.locator('#saveContent')).toBeEnabled();
    expect(await page.evaluate(() => window.__storageBytes())).toBeLessThanOrEqual(5 * 1024 * 1024);
  }
  const count = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('m2s-draft-recovery:')).length);
  for (let repeat = 0; repeat < 3; repeat++) {
    await page.locator('#saveContent').click();
    await expect(page.locator('#saveContent')).toBeEnabled();
  }
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('m2s-draft-recovery:')).length)).toBe(count);
  expect(await page.evaluate(() => localStorage.getItem('other-tool:data').length)).toBe(768 * 1024);
  expect(count).toBeLessThanOrEqual(21);
  await expect(page.locator('#storageStatus')).toBeHidden();
});

test('a smaller real quota evicts eligible history and retries without touching active work', async ({ page }) => {
  await save(page, '# Baseline');
  await page.evaluate(() => {
    for (let i = 0; i < 8; i++) {
      localStorage.setItem('m2s-draft-recovery:old:' + i, JSON.stringify({ content: 'old-' + i + 'x'.repeat(64 * 1024), updatedAt: i, reason: 'Old history' }));
    }
    localStorage.setItem('m2s-draft-recovery:working:other-tab', JSON.stringify({ content: 'protected-other-tab-' + 'p'.repeat(64 * 1024), updatedAt: Date.now(), active: true }));
    localStorage.setItem('other-tool:keep', 'u'.repeat(64 * 1024));
  });
  await installQuotaModel(page, 1536 * 1024);
  await save(page, '# Updated\n\n' + 'n'.repeat(128 * 1024));
  expect(await page.evaluate(() => window.__quotaFailures)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__quotaFailures)).toBeLessThanOrEqual(20);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('m2s-draft-recovery:working:other-tab')).content)).toContain('protected-other-tab-');
  expect(await page.evaluate(() => localStorage.getItem('other-tool:keep').length)).toBe(64 * 1024);
  expect(await page.evaluate(() => window.__storageBytes())).toBeLessThanOrEqual(1536 * 1024);
  await expect(page.locator('#storageStatus')).toBeHidden();
});

test('quota exhaustion preserves the shared document and the editor’s unique recovery copy', async ({ page }) => {
  await save(page, '# Shared document');
  const edited = '# Current edits\n' + 'e'.repeat(8192);
  await page.evaluate(content => {
    localStorage.setItem('m2s-draft-recovery:unique-editor-copy', JSON.stringify({ content, updatedAt: 1 }));
    localStorage.setItem('m2s-draft-recovery:working:other-tab', JSON.stringify({ content: 'another-tab-' + 'a'.repeat(4096), updatedAt: Date.now(), active: true }));
  }, edited);
  await installQuotaModel(page, 1024 * 1024);
  await page.evaluate(() => { window.__quotaLimit = window.__storageBytes() + 128; });
  await page.locator('#markdownInput').fill(edited);
  await page.locator('#saveContent').click();
  await expect(page.locator('#saveContent')).toBeEnabled();
  await expect(page.locator('#storageStatus')).toContainText('Draft could not be saved');
  expect(await page.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Shared document');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('m2s-draft-recovery:unique-editor-copy')).content)).toBe(edited);
  expect(await page.evaluate(() => localStorage.getItem('m2s-draft-recovery:working:other-tab'))).not.toBeNull();
  await expect(page.locator('#markdownInput')).toHaveValue(edited);
});

test('a failed shared write rolls back revision metadata and retains unsaved edits', async ({ page }) => {
  await save(page, '# Shared before failure');
  const revision = await page.evaluate(() => localStorage.getItem('m2s-draft-revision'));
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'm2s-markdown-content') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.locator('#markdownInput').fill('# Unsaved after failure');
  await page.locator('#saveContent').click();
  await expect(page.locator('#saveContent')).toBeEnabled();
  await expect(page.locator('#storageStatus')).toContainText('Draft could not be saved');
  expect(await page.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Shared before failure');
  expect(await page.evaluate(() => localStorage.getItem('m2s-draft-revision'))).toBe(revision);
  expect(await recoveryContents(page)).toContain('# Unsaved after failure');
});

test('a failed revision write reports a draft failure and recovers after retry', async ({ page }) => {
  await save(page, '# Saved before metadata failure');
  const revision = await page.evaluate(() => localStorage.getItem('m2s-draft-revision'));
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.__denyDraftRevision = true;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'm2s-draft-revision' && window.__denyDraftRevision) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await page.locator('#markdownInput').fill('# Current edits after metadata failure');
  await page.locator('#saveContent').click();
  await expect(page.locator('#saveContent')).toBeEnabled();
  await expect(page.locator('#storageStatus')).toContainText('Draft could not be saved');
  expect(await page.evaluate(() => localStorage.getItem('m2s-markdown-content'))).toBe('# Saved before metadata failure');
  expect(await page.evaluate(() => localStorage.getItem('m2s-draft-revision'))).toBe(revision);
  await expect(page.locator('#markdownInput')).toHaveValue('# Current edits after metadata failure');
  expect(await recoveryContents(page)).toContain('# Current edits after metadata failure');
  await page.evaluate(() => { window.__denyDraftRevision = false; });
  await save(page, '# Current edits after metadata failure');
  await expect(page.locator('#storageStatus')).toBeHidden();
});

async function workingCopy(page, content) {
  return page.evaluate(value => {
    for (const key of Object.keys(localStorage).filter(key => key.startsWith('m2s-draft-recovery:working:'))) {
      const entry = JSON.parse(localStorage.getItem(key));
      if (entry.content === value) return { key, ...entry };
    }
    return null;
  }, content);
}

test('a real renderer crash releases ownership and preserves the unsaved document as recoverable history', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium exposes a real renderer-crash command through CDP.');
  test.setTimeout(60000);
  await save(page, '# Shared before renderer crash');
  await page.evaluate(() => window.addEventListener('beforeunload', () => localStorage.setItem('__crash_unload_ran', 'yes')));
  const unsaved = '# Unsaved renderer crash document';
  await page.locator('#markdownInput').fill(unsaved);
  await expect.poll(async () => (await workingCopy(page, unsaved))?.liveness).toBe('lock');
  const copy = await workingCopy(page, unsaved);
  const cdp = await context.newCDPSession(page);
  const crashed = page.waitForEvent('crash');
  void cdp.send('Page.crash').catch(() => {});
  await crashed;

  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect.poll(() => reopened.evaluate(key => JSON.parse(localStorage.getItem(key))?.active, copy.key)).toBe(false);
  expect(await reopened.evaluate(() => localStorage.getItem('__crash_unload_ran'))).toBeNull();
  expect(await recoveryContents(reopened)).toContain(unsaved);
  reopened.on('dialog', dialog => {
    if (dialog.type() === 'prompt') {
      const choice = dialog.message().split('\n').find(line => line.includes(unsaved));
      return dialog.accept(choice.match(/^\d+/)[0]);
    }
    return dialog.accept();
  });
  await reopened.locator('#restoreDraft').click();
  await expect(reopened.locator('#markdownInput')).toHaveValue(unsaved);
  await save(reopened, unsaved);

  // Fresh timestamps cannot pin copies whose Web Lock owners no longer exist.
  await reopened.evaluate(() => {
    for (let i = 0; i < 12; i++) localStorage.setItem('m2s-draft-recovery:working:crashed-' + i,
      JSON.stringify({ content: 'crashed-' + i + 'x'.repeat(48 * 1024), updatedAt: Date.now(),
        active: true, owner: 'crashed-' + i, liveness: 'lock', leaseUntil: Date.now() + 86400000 }));
  });
  await installQuotaModel(reopened, 1536 * 1024);
  for (let revision = 0; revision < 10; revision++) {
    await save(reopened, '# Continued after crash ' + revision + '\n' + 'x'.repeat(128 * 1024), true);
  }
  expect(await reopened.evaluate(() => Object.keys(localStorage).filter(key => {
    if (!key.startsWith('m2s-draft-recovery:working:crashed-')) return false;
    return JSON.parse(localStorage.getItem(key)).active !== false;
  }).length)).toBe(0);
  await expect(reopened.locator('#storageStatus')).toBeHidden();
});

test('a frozen tab retains its owner lock even with stale timestamps and a closed marker', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium exposes page freezing through CDP.');
  const content = '# Frozen tab must survive';
  await save(page, content);
  const copy = await workingCopy(page, content);
  expect(copy.liveness).toBe('lock');
  const other = await context.newPage();
  await other.goto('/');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
  try {
    await other.evaluate(key => {
      const entry = JSON.parse(localStorage.getItem(key));
      entry.active = false;
      entry.lastSeen = 0;
      entry.leaseUntil = 0;
      localStorage.setItem(key, JSON.stringify(entry));
    }, copy.key);
    await save(other, '# Other tab while original is frozen');
    const retained = await other.evaluate(key => JSON.parse(localStorage.getItem(key)), copy.key);
    expect(retained.content).toBe(content);
    expect(retained.liveness).toBe('lock');
    expect(retained.leaseUntil).toBe(0);
  } finally {
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
  }
});

test('expired no-lock and legacy copies become bounded history while fresh leases remain protected', async ({ context, page }) => {
  test.setTimeout(60000);
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }));
  await page.reload();
  await save(page, '# Lease fallback');
  expect((await workingCopy(page, '# Lease fallback')).liveness).toBe('lease');
  await page.evaluate(() => {
    const now = Date.now(), expired = now - 86400001;
    localStorage.setItem('m2s-draft-recovery:working:legacy-expired', JSON.stringify({ content: '# Legacy recovery', updatedAt: expired, active: true }));
    localStorage.setItem('m2s-draft-recovery:working:lease-expired', JSON.stringify({ content: '# Lease recovery', updatedAt: expired,
      owner: 'lease-expired', liveness: 'lease', lastSeen: expired, leaseUntil: now - 1, active: true }));
    localStorage.setItem('m2s-draft-recovery:working:lock-no-api', JSON.stringify({ content: '# Old lock fallback', updatedAt: expired,
      owner: 'lock-no-api', liveness: 'lock', lastSeen: expired, leaseUntil: now - 1, active: true }));
    localStorage.setItem('m2s-draft-recovery:working:lock-no-owner', JSON.stringify({ content: '# Old incomplete lock', updatedAt: expired,
      liveness: 'lock', active: true }));
    localStorage.setItem('m2s-draft-recovery:working:legacy-fresh', JSON.stringify({ content: '# Fresh legacy', updatedAt: now, active: true }));
    localStorage.setItem('m2s-draft-recovery:working:lease-fresh', JSON.stringify({ content: '# Fresh lease', updatedAt: expired,
      owner: 'lease-fresh', liveness: 'lease', lastSeen: now, leaseUntil: now + 86400000, active: true }));
  });
  await save(page, '# Check expired leases');
  for (const key of ['legacy-expired', 'lease-expired', 'lock-no-api', 'lock-no-owner']) {
    const retired = await page.evaluate(name => JSON.parse(localStorage.getItem('m2s-draft-recovery:working:' + name)), key);
    expect(retired.active).toBe(false);
    expect(retired.owner).toBeUndefined();
  }
  expect(await recoveryContents(page)).toContain('# Legacy recovery');
  expect(await recoveryContents(page)).toContain('# Lease recovery');
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) localStorage.setItem('m2s-draft-recovery:working:legacy-quota-' + i,
      JSON.stringify({ content: 'legacy-' + i + 'x'.repeat(48 * 1024), updatedAt: Date.now() - 86400001, active: true }));
  });
  await installQuotaModel(page, 1536 * 1024);
  for (let revision = 0; revision < 10; revision++) await save(page, '# Lease continued ' + revision + '\n' + 'y'.repeat(128 * 1024), true);
  for (const key of ['legacy-fresh', 'lease-fresh']) {
    expect(await page.evaluate(name => JSON.parse(localStorage.getItem('m2s-draft-recovery:working:' + name)).active, key)).toBe(true);
  }
  expect(await page.evaluate(() => window.__storageBytes())).toBeLessThanOrEqual(1536 * 1024);
  await expect(page.locator('#storageStatus')).toBeHidden();
});

test('BroadcastChannel confirms a live no-lock owner before an expired lease is retired', async ({ context, page }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }));
  await page.reload();
  const content = '# Live BroadcastChannel owner';
  await save(page, content);
  const copy = await workingCopy(page, content);
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(key => {
    const entry = JSON.parse(localStorage.getItem(key));
    entry.lastSeen = 0;
    entry.leaseUntil = 0;
    localStorage.setItem(key, JSON.stringify(entry));
  }, copy.key);
  await save(other, '# Probe live owner');
  const retained = await other.evaluate(key => JSON.parse(localStorage.getItem(key)), copy.key);
  expect(retained.active).toBe(true);
  expect(retained.owner).toBe(copy.owner);
  expect(retained.leaseUntil).toBeGreaterThan(Date.now());
});

test('denied liveness detection keeps unknown lock-backed work protected and editing available', async ({ context, page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', {
    value: { request() { return Promise.reject(new DOMException('Locks denied', 'SecurityError')); } }, configurable: true,
  }));
  await page.reload();
  await page.evaluate(() => localStorage.setItem('m2s-draft-recovery:working:unknown-owner', JSON.stringify({
    content: '# Unknown protected owner', updatedAt: 0, active: true, owner: 'unknown-owner', liveness: 'lock', leaseUntil: 0,
  })));
  await save(page, '# Editable despite denied detection');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('m2s-draft-recovery:working:unknown-owner')).liveness)).toBe('lock');
  expect(await recoveryContents(page)).toContain('# Unknown protected owner');
  expect(errors).toEqual([]);
});

test('minimal expired legacy records can be retired when quota cannot fit an extra metadata byte', async ({ context, page }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }));
  await page.reload();
  await save(page, '# Shared before completely full storage');
  await page.evaluate(() => {
    for (let i = 0; i < 12; i++) localStorage.setItem('m2s-draft-recovery:working:minimal-legacy-' + i,
      JSON.stringify({ content: 'old-' + i + 'x'.repeat(48 * 1024), updatedAt: Date.now() - 86400001 }));
  });
  await installQuotaModel(page, 1536 * 1024);
  await page.evaluate(() => { window.__quotaLimit = window.__storageBytes(); });
  const content = '# New document after full legacy quota\n' + 'y'.repeat(64 * 1024);
  await save(page, content, true);
  expect(await page.evaluate(() => window.__quotaFailures)).toBeGreaterThan(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('m2s-draft-recovery:working:minimal-legacy-')).length)).toBeLessThan(12);
  expect(await recoveryContents(page)).toContain(content);
  expect(await page.evaluate(() => window.__storageBytes())).toBeLessThanOrEqual(await page.evaluate(() => window.__quotaLimit));
  await expect(page.locator('#storageStatus')).toBeHidden();
});
