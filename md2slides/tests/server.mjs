import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, relative, isAbsolute, sep, extname } from 'node:path';

const defaultRoot = fileURLToPath(new URL('../', import.meta.url));
const types = new Map([
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.ico', 'image/x-icon'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'], ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.woff2', 'font/woff2'], ['.woff', 'font/woff'], ['.ttf', 'font/ttf'],
]);

function inside(directory, file) {
  const path = relative(directory, file);
  return path !== '' && path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

function allowedHost(request) {
  // Node discards duplicate Host values in request.headers. Count the original
  // fields, then compare against the actual listener port, including listen(0).
  const hosts = [];
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    if (request.rawHeaders[index].toLowerCase() === 'host') hosts.push(request.rawHeaders[index + 1]);
  }
  const port = request.socket.localPort;
  return hosts.length === 1 && Number.isInteger(port) &&
    (hosts[0] === `127.0.0.1:${port}` || hosts[0] === `localhost:${port}`);
}

// Importing the factory never opens a listener. The CLI below binds only IPv4
// loopback; tests can use an ephemeral port and an isolated fixture directory.
export function createMd2slidesServer({ root = defaultRoot, testMode = false } = {}) {
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    const end = (status, headers = {}) => response.writeHead(status, { 'Content-Length': 0, ...headers }).end();

    if (!allowedHost(request)) return end(403);
    if (request.method !== 'GET' && request.method !== 'HEAD') return end(405, { Allow: 'GET, HEAD' });

    try {
      // Validate the raw origin-form target before URL parsing can normalize
      // dot segments or backslashes. Encoded separators and repeated decoding
      // are unnecessary for the bundled assets and are rejected explicitly.
      const target = request.url;
      if (!target?.startsWith('/') || target.startsWith('//') || target.includes('#')) return end(400);
      const rawPath = target.split('?')[0];
      const pathname = decodeURIComponent(rawPath);
      if (rawPath.includes('\\') || /%(?:2f|5c)/i.test(rawPath) ||
          pathname.includes('%') || pathname.includes('\\') || pathname.includes('//') ||
          !/^\/[a-z0-9_./-]*$/i.test(pathname) ||
          pathname.split('/').some(segment => segment.startsWith('.'))) return end(403);

      if (pathname === '/__test__/redirect-image') {
        if (!testMode) return end(404);
        const params = new URL(target, 'http://127.0.0.1').searchParams;
        const value = params.get('to');
        if (params.getAll('to').length !== 1 || [...params.keys()].some(key => key !== 'to') ||
            !/^http:\/\/127\.0\.0\.1:[1-9]\d*\/(?:allowed|denied)\.png$/.test(value || '')) return end(400);
        const destination = new URL(value);
        const port = Number(destination.port);
        if (!Number.isInteger(port) || port < 1024 || port > 65535) return end(400);
        return end(302, { Location: destination.href });
      }

      const index = pathname === '/' || pathname === '/index.html';
      const type = index ? 'text/html; charset=utf-8' : types.get(extname(pathname).toLowerCase());
      if (!index && (!pathname.startsWith('/assets/') || !type || pathname.endsWith('/'))) return end(404);

      const projectRoot = await realpath(root);
      let file;
      if (index) {
        file = await realpath(resolve(projectRoot, 'index.html'));
        // Do not let an index.html symlink expose another project file.
        if (file !== resolve(projectRoot, 'index.html')) return end(403);
      } else {
        const assetsPath = resolve(projectRoot, 'assets');
        const assetsRoot = await realpath(assetsPath);
        if (assetsRoot !== assetsPath) return end(403);
        const requestedFile = resolve(projectRoot, '.' + pathname);
        file = await realpath(requestedFile);
        // No bundled resource needs a symlink/junction. Refuse redirects even
        // within the project, where a link could otherwise expose tests or a
        // private file under an innocuous asset extension.
        if (file !== requestedFile || !inside(assetsRoot, file)) return end(403);
      }
      if (!(await stat(file)).isFile()) return end(404);
      const contents = await readFile(file);
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': contents.length });
      response.end(request.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      return end(error instanceof URIError || error instanceof TypeError ? 400 : 404);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.MD2SLIDES_PORT || 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Invalid MD2SLIDES_PORT');
  createMd2slidesServer({ testMode: process.env.MD2SLIDES_TEST_SERVER === '1' }).listen(port, '127.0.0.1');
}
