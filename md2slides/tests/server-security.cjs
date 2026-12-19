const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { request } = require('node:http');
const { connect } = require('node:net');
const { mkdtemp, mkdir, writeFile, symlink, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { resolve, join, dirname, basename } = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

let createMd2slidesServer;
let fixture;
let project;
const secret = 'PRIVATE_FILE_MUST_NOT_BE_SERVED';
const page = '<!doctype html><title>Slides fixture</title><h1>Presentation</h1>';
const script = 'window.runtimeFixture = true;';
const serverPath = resolve(__dirname, 'server.mjs');

before(async () => {
  ({ createMd2slidesServer } = await import(pathToFileURL(serverPath).href));
  fixture = await mkdtemp(join(tmpdir(), 'md2slides-server-security-'));
  project = join(fixture, 'project');
  const files = new Map([
    ['index.html', page], ['package.json', JSON.stringify({ secret })],
    ['package-lock.json', secret], ['README.md', secret],
    ['tests/private.js', secret], ['acceptance/private.html', secret],
    ['node_modules/private.js', secret], ['.git/config', secret],
    ['assets/js/app.js', script], ['assets/css/style.css', 'body { color: #123456; }'],
    ['assets/img/pixel.png', Buffer.from('89504e470d0a1a0a', 'hex')],
    ['assets/fonts/font.woff2', Buffer.from('wOF2font-fixture')],
    ['assets/internal.json', secret], ['assets/blocked.html', secret],
    ['assets/blocked.cjs', secret], ['assets/js/.private.js', secret],
  ]);
  for (const [file, content] of files) {
    const destination = join(project, file);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  await mkdir(join(fixture, 'outside'), { recursive: true });
  await writeFile(join(fixture, 'outside', 'secret.js'), secret);
});

after(async () => {
  if (!fixture) return;
  // Verify the recursive removal still targets our unique temporary fixture,
  // including when junction tests run on Windows.
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith('md2slides-server-security-'));
  await rm(fixture, { recursive: true, force: true });
});

async function listen(t, options = {}) {
  const server = createMd2slidesServer({ root: project, ...options });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  assert.equal(server.address().address, '127.0.0.1');
  return server.address().port;
}

function get(port, path = '/', { method = 'GET', host = `127.0.0.1:${port}`, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const outgoing = request({
      hostname: '127.0.0.1', port, path, method, agent: false, setHost: false,
      headers: { Host: host, ...headers },
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on('error', reject);
    });
    outgoing.setTimeout(5000, () => outgoing.destroy(new Error('HTTP request timed out')));
    outgoing.on('error', reject);
    outgoing.end();
  });
}

function rawRequest(port, fields, path = '/', version = 'HTTP/1.1') {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port });
    const chunks = [];
    socket.setTimeout(5000, () => socket.destroy(new Error('Raw HTTP request timed out')));
    socket.on('connect', () => socket.write(`GET ${path} ${version}\r\n${fields.join('\r\n')}\r\nConnection: close\r\n\r\n`));
    socket.on('data', chunk => chunks.push(chunk));
    socket.on('error', reject);
    socket.on('end', () => {
      const response = Buffer.concat(chunks).toString('utf8');
      resolve({ status: Number(/^HTTP\/1\.[01] (\d+)/.exec(response)?.[1]), response });
    });
  });
}

test('importing the server exports a factory without opening a listener', () => {
  const imported = spawnSync(process.execPath, ['--input-type=module', '-e',
    `const module = await import(${JSON.stringify(pathToFileURL(serverPath).href)}); console.log(typeof module.createMd2slidesServer);`], {
    encoding: 'utf8', timeout: 3000,
    env: { ...process.env, MD2SLIDES_PORT: '0', MD2SLIDES_TEST_SERVER: '1' },
  });
  assert.equal(imported.error, undefined);
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout.trim(), 'function');
});

test('GET and HEAD serve only the entry page and runtime assets with accurate types', async t => {
  const port = await listen(t);
  for (const host of [`127.0.0.1:${port}`, `localhost:${port}`]) {
    for (const path of ['/', '/index.html', '/index.html?v=1']) {
      const response = await get(port, path, { host });
      assert.equal(response.status, 200);
      assert.equal(response.body.toString(), page);
      assert.match(response.headers['content-type'], /^text\/html/);
      assert.equal(response.headers['x-content-type-options'], 'nosniff');
    }
  }
  for (const [path, type] of [
    ['/assets/js/app.js', 'text/javascript'], ['/assets/css/style.css', 'text/css'],
    ['/assets/img/pixel.png', 'image/png'], ['/assets/fonts/font.woff2', 'font/woff2'],
  ]) {
    const full = await get(port, path);
    const head = await get(port, path, { method: 'HEAD' });
    assert.equal(full.status, 200);
    assert.ok(full.headers['content-type'].startsWith(type));
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(Number(head.headers['content-length']), full.body.length);
  }
});

test('Host must exactly identify an allowed name and the actual listener port', async t => {
  const port = await listen(t);
  const wrongPort = port === 65535 ? port - 1 : port + 1;
  const hosts = [
    '127.0.0.1', 'localhost', `127.0.0.1:${wrongPort}`, `localhost:${wrongPort}`,
    `127.0.0.1:0${port}`, `localhost:0${port}`, `attacker.invalid:${port}`,
    `localhost.attacker.invalid:${port}`, `localhost.:${port}`, `127.1:${port}`,
    `2130706433:${port}`, `0x7f000001:${port}`, `[::1]:${port}`,
    `127.0.0.1:${port},attacker.invalid`, `http://localhost:${port}`, '',
  ];
  for (const host of hosts) {
    const response = await get(port, '/index.html', { host, headers: { 'X-Forwarded-Host': `127.0.0.1:${port}` } });
    assert.equal(response.status, 403, host);
    assert.equal(response.body.length, 0);
  }
});

test('raw HTTP rejects missing or duplicate Host fields, including identical duplicates', async t => {
  const port = await listen(t);
  const valid = `127.0.0.1:${port}`;
  for (const [fields, version] of [
    [[], 'HTTP/1.0'], [[], 'HTTP/1.1'],
    [[`Host: ${valid}`, `Host: ${valid}`], 'HTTP/1.1'],
    [[`hOsT: ${valid}`, 'HOST: attacker.invalid'], 'HTTP/1.1'],
    [['Host: attacker.invalid', `Host: ${valid}`], 'HTTP/1.1'],
  ]) {
    const response = await rawRequest(port, fields, '/', version);
    assert.ok([400, 403].includes(response.status), response.response);
    assert.ok(!response.response.includes(page));
  }
  assert.equal((await rawRequest(port, [`hOsT: ${valid}`])).status, 200);
});

test('private project files and unsupported asset types are never served', async t => {
  const port = await listen(t);
  for (const path of [
    '/package.json', '/package-lock.json', '/README.md', '/tests/private.js',
    '/acceptance/private.html', '/node_modules/private.js', '/.git/config',
    '/assets/internal.json', '/assets/blocked.html', '/assets/blocked.cjs', '/assets/js/.private.js',
    '/assets/', '/tests/', '/favicon.ico',
  ]) {
    const response = await get(port, path);
    assert.ok([403, 404].includes(response.status), path);
    assert.ok(!response.body.includes(secret), path);
  }
});

test('raw, encoded, double-encoded and Windows traversal forms fail before path normalization', async t => {
  const port = await listen(t);
  for (const path of [
    '/assets/../package.json', '/assets/../../outside/secret.js', '/assets/./js/app.js',
    '/assets/%2e%2e/package.json', '/assets/.%2e/package.json', '/assets/%2E%2E%2Fpackage.json',
    '/assets%2f..%2fpackage.json', '/assets/%252e%252e/package.json',
    '/assets/%255c..%255cpackage.json', '/assets\\..\\package.json',
    '/assets/%5c..%5cpackage.json', '/%2e%2e/outside/secret.js', '/assets//js/app.js',
    '/assets/js/app.js%00.html', '/assets/js/app.js::$DATA', '/assets/%', '/assets/%c0%ae%c0%ae/secret.js',
    '//assets/js/app.js', '/assets/js/app.js#fragment', 'http://attacker.invalid/index.html',
  ]) {
    const response = await get(port, path);
    assert.ok([400, 403, 404].includes(response.status), path);
    assert.ok(!response.body.includes(secret), path);
    assert.ok(!response.body.includes(script), path);
  }
});

test('only GET and HEAD are accepted, and invalid Host is rejected first', async t => {
  const port = await listen(t);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const response = await get(port, '/index.html', { method });
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.allow, 'GET, HEAD');
    assert.equal(response.body.length, 0);
  }
  assert.equal((await get(port, '/index.html', { method: 'POST', host: 'attacker.invalid' })).status, 403);
});

test('asset junctions cannot expose external files, private project directories or redirected assets', async t => {
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(join(fixture, 'outside'), join(project, 'assets', 'outside'), type);
  await symlink(join(project, 'tests'), join(project, 'assets', 'private'), type);
  await symlink(join(project, 'assets', 'js'), join(project, 'assets', 'linked-js'), type);
  const port = await listen(t);
  for (const path of ['/assets/outside/secret.js', '/assets/private/private.js', '/assets/linked-js/app.js']) {
    const response = await get(port, path);
    assert.equal(response.status, 403, path);
    assert.equal(response.body.length, 0);
  }
});

test('an assets-root junction to an internal private directory is rejected', async t => {
  const redirectedRoot = join(fixture, 'redirected-project');
  await mkdir(join(redirectedRoot, 'tests'), { recursive: true });
  await writeFile(join(redirectedRoot, 'index.html'), page);
  await writeFile(join(redirectedRoot, 'tests', 'private.js'), secret);
  await symlink(join(redirectedRoot, 'tests'), join(redirectedRoot, 'assets'), process.platform === 'win32' ? 'junction' : 'dir');
  const port = await listen(t, { root: redirectedRoot });
  assert.equal((await get(port, '/')).status, 200);
  const response = await get(port, '/assets/private.js');
  assert.equal(response.status, 403);
  assert.ok(!response.body.includes(secret));
});

test('the redirect helper is disabled by default and narrowly constrained in test mode', async t => {
  const normalPort = await listen(t);
  const testPort = await listen(t, { testMode: true });
  const destination = `http://127.0.0.1:${testPort}/allowed.png`;
  const helper = '/__test__/redirect-image?to=';
  const normal = await get(normalPort, helper + encodeURIComponent(destination));
  assert.equal(normal.status, 404);
  assert.equal(normal.headers.location, undefined);
  for (const method of ['GET', 'HEAD']) {
    const response = await get(testPort, helper + encodeURIComponent(destination), { method });
    assert.equal(response.status, 302);
    assert.equal(response.headers.location, destination);
    assert.equal(response.body.length, 0);
  }
  for (const target of [
    `https://127.0.0.1:${testPort}/allowed.png`, `http://attacker.invalid:${testPort}/allowed.png`,
    `http://127.1:${testPort}/allowed.png`, `http://localhost:${testPort}/allowed.png`,
    `http://127.0.0.1.attacker.invalid:${testPort}/allowed.png`,
    `http://user@127.0.0.1:${testPort}/allowed.png`, 'http://127.0.0.1:80/allowed.png',
    'http://127.0.0.1:65536/allowed.png', `http://127.0.0.1:${testPort}/private.js`,
    destination + '?x=1', destination + '#fragment', 'javascript:alert(1)', '/allowed.png',
  ]) {
    assert.equal((await get(testPort, helper + encodeURIComponent(target))).status, 400, target);
  }
  assert.equal((await get(testPort, '/__test__/redirect-image')).status, 400);
  assert.equal((await get(testPort, helper + encodeURIComponent(destination) + '&to=' + encodeURIComponent(destination))).status, 400);
  assert.equal((await get(testPort, helper + encodeURIComponent(destination), { host: 'attacker.invalid' })).status, 403);
});
