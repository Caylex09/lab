import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
// npm's resolved transitive versions do not describe a prebuilt upstream UMD.
// Require its embedded-version inventory to be reviewed when that bundle changes.
const inventory = JSON.parse(await readFile(resolve(root, 'scripts/mermaid-bundle-inventory.json'), 'utf8'));
const upstreamMermaid = await readFile(resolve(root, 'node_modules', inventory.distributionPath));
const installedMermaid = JSON.parse(await readFile(resolve(root, 'node_modules/mermaid/package.json'), 'utf8')).version;
if (installedMermaid !== inventory.mermaidVersion ||
    createHash('sha256').update(upstreamMermaid).digest('hex') !== inventory.upstreamSha256) {
  throw new Error('Mermaid bundle changed. Review its embedded versions and update scripts/mermaid-bundle-inventory.json before vendoring.');
}
const files = [
  ['katex/dist/katex.min.js', 'katex/katex.min.js'],
  ['katex/dist/katex.min.css', 'katex/katex.min.css'],
  ['katex/dist/fonts', 'katex/fonts'],
  ['katex/LICENSE', 'katex/LICENSE'],
  ['mermaid/dist/mermaid.min.js', 'mermaid/mermaid.min.js'],
  ['mermaid/LICENSE', 'mermaid/LICENSE'],
  ['@highlightjs/cdn-assets/highlight.min.js', 'highlight/highlight.min.js'],
  ['@highlightjs/cdn-assets/styles/github.min.css', 'highlight/styles/github.min.css'],
  ['@highlightjs/cdn-assets/styles/github-dark.min.css', 'highlight/styles/github-dark.min.css'],
  ['@highlightjs/cdn-assets/LICENSE', 'highlight/LICENSE'],
  ['html2canvas/dist/html2canvas.min.js', 'html2canvas/html2canvas.min.js'],
  ['html2canvas/LICENSE', 'html2canvas/LICENSE'],
  ['jspdf/dist/jspdf.umd.min.js', 'jspdf/jspdf.umd.min.js'],
  ['jspdf/LICENSE', 'jspdf/LICENSE'],
];
for (const [source, target] of files) {
  const destination = resolve(root, 'assets/js/vendor', target);
  await mkdir(dirname(destination), { recursive: true });
  await cp(resolve(root, 'node_modules', source), destination, { recursive: true });
}
// Versioned host adapter: Mermaid 12 uses Promise<{svg}>, while older
// integrations/test doubles can still supply their callback API.
const mermaidFile = resolve(root, 'assets/js/vendor/mermaid/mermaid.min.js');
await writeFile(mermaidFile, await readFile(mermaidFile, 'utf8') +
  '\n;globalThis.mermaid.md2slidesPromiseApi = true;globalThis.mermaid.md2slidesIsolatedRuntime = true;\n');
const packages = ['katex', 'mermaid', '@highlightjs/cdn-assets', 'html2canvas', 'jspdf'];
const versions = {};
for (const name of packages) {
  versions[name] = JSON.parse(await readFile(resolve(root, 'node_modules', name, 'package.json'), 'utf8')).version;
}
await writeFile(resolve(root, 'assets/js/vendor/versions.json'), JSON.stringify(versions, null, 2) + '\n');
await writeFile(resolve(root, 'assets/js/vendor/mermaid/embedded-versions.json'), JSON.stringify(inventory, null, 2) + '\n');
console.log('Copied pinned browser dependencies and their licenses.');
