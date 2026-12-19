const { isStubbedDependency } = require('./dependency-route.cjs');
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.mermaid = {
      initialize() {},
      render(_id, _code, callback) {
        callback('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
      },
    };
  });
  await page.route('**/*', route => {
    if (isStubbedDependency(route.request().url())) {
      return route.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } });
    }
    return route.continue();
  });
  await page.goto('/');
  await page.locator('#paginationMode').selectOption('manual');
});

test('four-backtick fence keeps shorter fences and separators inside code', async ({ page }) => {
  const markdown = [
    '## First', '````js', 'console.log("safe");', '```',
    '---', '````', '---', '## Second'
  ].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('```');
  await expect(page.locator('#currentSlide pre.code code')).toHaveClass(/language-js/);
  await page.locator('#slideInput').fill('2');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide h2')).toHaveText('Second');
});

test('tilde fences keep slide separators as literal code', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    '~~~python', 'a = 1', '---', 'b = 2', '~~~', '---', '## Following'
  ].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('a = 1\n---\nb = 2');
  await expect(page.locator('#currentSlide pre.code code')).toHaveClass(/language-python/);
});

test('display math and pause syntax inside fenced code remain literal', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    'Before', '```text', '$$', 'x^2', '$$', '\\pause', '```', 'After'
  ].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('1');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('$$\nx^2\n$$\n\\pause');
  await expect(page.locator('#currentSlide .pause-marker')).toHaveCount(0);
  await expect(page.locator('#currentSlide .katex-display-wrapper')).toHaveCount(0);
  await expect(page.locator('#currentSlide pre.code')).toHaveCount(1);
  await expect(page.locator('#currentSlide p')).toHaveCount(2);
});

test('unclosed fences consume the rest of the slide', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    '## Title', '```js', 'const n = 1;', '---', 'literal'
  ].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('1');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('literal');
});

test('a different fence marker does not close the current code block', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    '```js', '~~~', '---', '```', '---', '# Next'
  ].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('~~~\n---');
});

test('fenced code is rendered as a sibling, not inside a paragraph', async ({ page }) => {
  await page.locator('#markdownInput').fill([
    'Before', '```js extra-info', 'console.log("hi");', '```', 'After'
  ].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('1');
  await expect(page.locator('#currentSlide p')).toHaveCount(2);
  await expect(page.locator('#currentSlide p pre')).toHaveCount(0);
  await expect(page.locator('#currentSlide pre.code')).toHaveCount(1);
});


test('caret inside tilde-fenced --- stays on the containing slide', async ({ page }) => {
  const markdown = ['~~~python', 'first', '---', 'inside fence', '~~~', '---', '## Next slide'].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#markdownInput').evaluate(el => {
    const position = el.value.indexOf('inside fence');
    el.setSelectionRange(position, position);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('1');

  await page.locator('#markdownInput').evaluate(el => {
    const position = el.value.indexOf('## Next slide');
    el.setSelectionRange(position, position);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('2');
});

test('caret after shorter fence within long fence does not switch slides', async ({ page }) => {
  const markdown = ['````js', '```', '---', 'still code', '````', '---', '## Next'].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#markdownInput').evaluate(el => {
    const position = el.value.indexOf('still code');
    el.setSelectionRange(position, position);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('1');
});

test('caret on an actual separator selects the following slide', async ({ page }) => {
  const markdown = ['## First', '---', '## Second'].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#markdownInput').evaluate(el => {
    const position = el.value.indexOf('---');
    el.setSelectionRange(position, position);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('2');
});


test('list-indented backtick fences do not split at internal separators', async ({ page }) => {
  const markdown = [
    '- First list item',
    '    ```js',
    '    console.log("inside");',
    '    ---',
    '    ```',
    '---',
    '## Next slide'
  ].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('inside');
  await page.locator('#markdownInput').evaluate(el => {
    const caret = el.value.indexOf('    ---') + 5;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('1');
});

test('tab-indented tilde fences remain intact including literal separators', async ({ page }) => {
  const markdown = [
    '- Item',
    '\t~~~text',
    '\t---',
    '\tcontent',
    '\t~~~',
    '---',
    '## Outside fence'
  ].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('content');
});

test('a short nested fence cannot close a longer indented fence', async ({ page }) => {
  const markdown = [
    '- Parent',
    '    ````python',
    '    ```',
    '    ---',
    '    still inside',
    '    ````',
    '---',
    '## Following'
  ].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toContainText('still inside');
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
});

test('fences on a list marker line keep internal separators and caret ownership', async ({ page }) => {
  for (const fence of ['```', '~~~']) {
    const markdown = ['- ' + fence + 'text', '  inside', '  ---', '  still code',
      '  ' + fence, '---', '# Next slide'].join('\n');
    await page.locator('#markdownInput').fill(markdown);
    await expect(page.locator('#slideTotal')).toHaveText('2');
    await page.locator('#slideInput').fill('1');
    await page.locator('#slideInput').blur();
    await expect(page.locator('#currentSlide pre.code code')).toHaveText('inside\n---\nstill code');
    await page.locator('#markdownInput').evaluate(el => {
      const caret = el.value.indexOf('  ---') + 3;
      el.setSelectionRange(caret, caret);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(page.locator('#slideInput')).toHaveValue('1');
    await page.locator('#markdownInput').evaluate(el => {
      const caret = el.value.lastIndexOf('\n---\n') + 1;
      el.setSelectionRange(caret, caret);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(page.locator('#slideInput')).toHaveValue('2');
    await expect(page.locator('#currentSlide h1')).toHaveText('Next slide');
  }
});

test('root indented fence-like code does not swallow the next slide', async ({ page }) => {
  for (const indent of ['    ', '\t']) {
    await page.locator('#markdownInput').fill([indent + '~~~', '---', '# Next slide'].join('\n'));
    await expect(page.locator('#slideTotal')).toHaveText('2');
    await page.locator('#slideInput').fill('1');
    await page.locator('#slideInput').blur();
    await expect(page.locator('#currentSlide pre.code code')).toHaveText('~~~');
    await page.locator('#markdownInput').evaluate(el => {
      const caret = el.value.indexOf('---');
      el.setSelectionRange(caret, caret);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(page.locator('#slideInput')).toHaveValue('2');
    await expect(page.locator('#currentSlide h1')).toHaveText('Next slide');
  }
});

test('legacy ordered-list blank lines do not shift fence source ranges', async ({ page }) => {
  const markdown = ['10. parent', '  3. child', '    ```js', '    ---',
    '    ```', '---', '# Next slide'].join('\n');
  await page.locator('#markdownInput').fill(markdown);
  await expect(page.locator('#slideTotal')).toHaveText('2');
  await page.locator('#slideInput').fill('1');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code')).toHaveCount(1);
  await expect(page.locator('#currentSlide pre.code code')).toContainText('---');
  await page.locator('#markdownInput').evaluate(el => {
    const caret = el.value.indexOf('    ---') + 5;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('1');
  await page.locator('#markdownInput').evaluate(el => {
    const caret = el.value.indexOf('# Next slide');
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#slideInput')).toHaveValue('2');
  await expect(page.locator('#currentSlide h1')).toHaveText('Next slide');
});

test('slide boundaries reset block context before a later fenced slide', async ({ page }) => {
  await page.locator('#markdownInput').fill(['- ```text', '  first', '  ```', '---',
    '~~~text', 'second', '---', 'still', '~~~', '---', '# Next'].join('\n'));
  await expect(page.locator('#slideTotal')).toHaveText('3');
  await page.locator('#slideInput').fill('2');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide pre.code code')).toHaveText('second\n---\nstill');
  await page.locator('#slideInput').fill('3');
  await page.locator('#slideInput').blur();
  await expect(page.locator('#currentSlide h1')).toHaveText('Next');
});
