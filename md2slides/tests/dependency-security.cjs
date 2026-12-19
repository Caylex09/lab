const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

test('fixed renderer and PDF versions agree across package, lock and shipped manifest', () => {
  const pkg = json('package.json');
  const lock = json('package-lock.json');
  const manifest = json('assets/js/vendor/versions.json');
  for (const [name, expected] of [['mermaid', '12.3.0'], ['katex', '0.19.1'], ['jspdf', '4.2.1']]) {
    assert.equal(pkg.dependencies[name], expected);
    assert.equal(lock.packages[''].dependencies[name], expected);
    assert.equal(lock.packages['node_modules/' + name].version, expected);
    assert.equal(manifest[name], expected);
  }
  for (const value of Object.values(lock.packages)) {
    if (value.resolved) assert.ok(value.resolved.startsWith('https://registry.npmjs.org/'), value.resolved);
  }
});

test('shipped renderer and PDF bytes match their pinned packages and the Promise adapter', () => {
  for (const file of ['katex.min.js', 'katex.min.css']) {
    assert.deepEqual(fs.readFileSync(path.join(root, 'assets/js/vendor/katex', file)),
      fs.readFileSync(path.join(root, 'node_modules/katex/dist', file)));
  }
  assert.equal(fs.readFileSync(path.join(root, 'assets/js/vendor/mermaid/mermaid.min.js'), 'utf8'),
    fs.readFileSync(path.join(root, 'node_modules/mermaid/dist/mermaid.min.js'), 'utf8') +
      '\n;globalThis.mermaid.md2slidesPromiseApi = true;globalThis.mermaid.md2slidesIsolatedRuntime = true;\n');
  assert.deepEqual(fs.readFileSync(path.join(root, 'assets/js/vendor/jspdf/jspdf.umd.min.js')),
    fs.readFileSync(path.join(root, 'node_modules/jspdf/dist/jspdf.umd.min.js')));
  assert.equal(require('../assets/js/vendor/jspdf/jspdf.umd.min.js').jsPDF.version, '4.2.1');
});

test('Mermaid embedded-version inventory describes the shipped upstream bundle', () => {
  const inventory = json('scripts/mermaid-bundle-inventory.json');
  assert.deepEqual(json('assets/js/vendor/mermaid/embedded-versions.json'), inventory);
  assert.equal(inventory.mermaidVersion, json('assets/js/vendor/versions.json').mermaid);
  const upstream = fs.readFileSync(path.join(root, 'node_modules', inventory.distributionPath));
  assert.equal(createHash('sha256').update(upstream).digest('hex'), inventory.upstreamSha256);
  assert.deepEqual(inventory.identifiedEmbeddedVersions, { dompurify: '3.4.17', katex: '0.18.11' });
  const source = upstream.toString('utf8');
  assert.match(source, /"DOMPurify"\);if\(\w+\.version="3\.4\.17"/);
  const katexVersion = source.match(/(\w+)="0\.18\.11",\w+=\{Span:/)?.[1];
  assert.ok(katexVersion, 'KaTeX embedded version declaration must be present');
  assert.ok(source.includes('version:' + katexVersion + ',render:'), 'Embedded KaTeX must export that version');
});

test('vendored KaTeX bounds exponential edef expansion in an isolated process', () => {
  // Never feed the availability regression to an interactive browser. Bound
  // both the child process lifetime and heap if an old library is reintroduced.
  const child = spawnSync(process.execPath, ['--max-old-space-size=64', '-e', String.raw`
    const katex = require('./assets/js/vendor/katex/katex.min.js');
    const source = '\\def\\a{a}' + '\\edef\\a{\\a\\a}'.repeat(40) + '\\a';
    try { katex.renderToString(source, {maxExpand: 1000, trust: false}); process.exit(2); }
    catch (error) { if (!/Too many expansions/.test(error.message)) throw error; }
  `], { cwd: root, timeout: 5000, encoding: 'utf8', maxBuffer: 8192 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
});

test('vendored Mermaid bounds Gantt excludes-all-days task expansion in an isolated process', () => {
  const child = spawnSync(process.execPath, ['--max-old-space-size=128', '-e', String.raw`
    const fs = require('node:fs');
    const vm = require('node:vm');
    vm.runInThisContext(fs.readFileSync('assets/js/vendor/mermaid/mermaid.min.js', 'utf8'));
    const source = 'gantt\nexcludes monday,tuesday,wednesday,thursday,friday,saturday,sunday\nTask :2025-01-01, 1d';
    mermaid.initialize({startOnLoad: false, securityLevel: 'loose'});
    (async () => {
      const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
      try { diagram.db.getTasks(); process.exit(2); }
      catch (error) {
        if (!/Failed to find a valid date.*10,000 iterations/.test(error.message)) throw error;
      }
    })().catch(error => { console.error(error.message); process.exit(3); });
  `], { cwd: root, timeout: 7000, encoding: 'utf8', maxBuffer: 8192 });
  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
});
