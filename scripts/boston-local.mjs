import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { inventoryServer } from '../server/index.mjs';
import { openDatabase } from '../server/inventory-db.mjs';
import { allowRequest } from '../server/access.mjs';
import { canAccessBostonTracker } from '../src/core/boston-access.js';

const host = '127.0.0.1';
const root = join(import.meta.dirname, '..');
const directory = join(root, 'server', 'data');
const limit = 128 * 1024 * 1024;

async function archive(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Error('Archive exceeds the local backup limit.');
    chunks.push(chunk);
  }
  if (length < 44) throw Error('Incomplete archive.');
  const bytes = Buffer.concat(chunks);
  const privateDir = join(directory, 'boston');
  await mkdir(privateDir, { recursive: true, mode: 0o700 });
  const path = join(privateDir, bytes.subarray(0, 16).toString('hex') + '.cfo');
  const temporary = path + '.' + crypto.randomUUID();
  await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' });
  await rename(temporary, path);
}

// Write-only loopback mirror. No endpoint reads the archive, setup file or encryption key.
export async function localBackup(req, res, save = archive) {
  if (!allowRequest(req, res, { host })) return;
  const actor = req.headers['x-tracker-actor'];
  const valid = req.headers.origin === 'http://' + req.headers.host && canAccessBostonTracker(actor)
    && req.method === 'POST' && req.headers['content-type'] === 'application/octet-stream';
  if (!valid) return res.writeHead(403).end();
  try {
    await save(req);
    res.writeHead(204).end();
  } catch (error) {
    console.error('Private backup failed', error.code || error.name);
    res.writeHead(500).end();
  }
}

async function start() {
  execFileSync('git', ['check-ignore', '-q', 'server/data/boston/test.cfo'], { cwd: root, windowsHide: true });
  await mkdir(directory, { recursive: true });
  const db = await openDatabase(join(directory, 'postgres'));
  const app = inventoryServer({ db, directory, ai: null });
  const server = createServer((req, res) => {
    if (req.url === '/api/boston/backup') return localBackup(req, res);
    app.emit('request', req, res);
  });
  server.listen(Number(process.env.PORT || 4173), host, () => {
    console.log('Local app with encrypted tracker backup · http://' + host + ':' + server.address().port + '/?boston-local');
  });
  const stop = () => server.close(() => db.close());
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (import.meta.main) await start();
