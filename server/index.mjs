import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openDatabase } from './inventory-db.mjs';
import { inventoryAI } from './providers.mjs';
import { mediaStorage } from './media.mjs';
import { inventoryRoutes } from './inventory-api.mjs';
import { inventoryAccess, allowRequest } from './access.mjs';

const root = resolve(import.meta.dirname, '..');
const types = {
  js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml', webp: 'image/webp',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', woff2: 'font/woff2'
};

function send(res, status, data, mime = 'application/json') {
  res.writeHead(status, {
    'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY'
  });
  res.end(mime === 'application/json' && !Buffer.isBuffer(data) ? JSON.stringify(data) : data);
}

async function requestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 18000000) throw Error('Request too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function serve(path, res, storage, ai) {
  if (/^\/inventory-(raw|stock)\//.test(path)) {
    const file = await storage.read(path);
    return send(res, 200, file.data, file.mime);
  }
  const name = path === '/' ? 'index.html' : path.slice(1);
  const type = types[name.split('.').at(-1)];
  const allowed = /^(?:src\/|assets\/|index\.html$|sw\.js$|manifest\.webmanifest$|version\.json$)/;
  if (!type || !allowed.test(name) || /\.\.|\\|%/.test(name)) return send(res, 404, {});
  const data = await readFile(join(root, name));
  if (name !== 'index.html') return send(res, 200, data, type);
  const meta = '<meta name="inventory-api" content="' + (ai ? 'ai' : 'manual') + '">';
  send(res, 200, data.toString().replace('<head>', '<head>' + meta), type);
}

export function inventoryServer({ db, directory, ai, access = inventoryAccess({}) }) {
  const storage = mediaStorage(directory);
  const route = inventoryRoutes({ db, storage, ai });
  return createServer(async (req, res) => {
    if (!allowRequest(req, res, access)) return;
    try {
      const path = new URL(req.url, 'http://' + req.headers.host).pathname;
      if (req.method === 'GET') return await serve(path, res, storage, ai);
      if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return send(res, 415, {});
      const match = /^\/api\/inventory\/([a-z-]+)$/.exec(path);
      if (!match) return send(res, 404, {});
      const result = await route(match[1], await requestBody(req));
      send(res, 200, result);
    } catch (error) {
      const status = error.code === 'ENOENT' ? 404 : 400;
      send(res, status, { error: 'Could not process inventory request. Review your inputs and retry.' });
    }
  });
}

async function start() {
  const settings = join(root, '.env');
  if (existsSync(settings)) process.loadEnvFile(settings);
  const access = inventoryAccess(process.env);
  const directory = join(import.meta.dirname, 'data');
  await mkdir(directory, { recursive: true });
  const db = await openDatabase(join(directory, 'postgres'));
  const ai = inventoryAI(process.env);
  const server = inventoryServer({ db, directory, ai, access });
  server.listen(Number(process.env.PORT || 4173), access.host, () => {
    const url = 'http://' + access.host + ':' + server.address().port + '/#stockroom';
    console.log('Inventory (' + (ai ? 'AI enabled' : 'manual review') + ') ' + url);
  });
  const close = () => server.close(() => db.close());
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}

if (import.meta.main) await start();
