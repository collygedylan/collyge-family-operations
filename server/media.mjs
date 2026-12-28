import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const idPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function identify(data) {
  if (!data?.length || data.length > 16000000) throw Error('Invalid image size.');
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  throw Error('Expected a JPEG, PNG or WebP image.');
}

function webp(data) {
  if (identify(data) === 'image/webp') return data;
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-loglevel', 'error', '-protocol_whitelist', 'pipe', '-f', 'image2pipe',
      '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '92', '-f', 'webp', 'pipe:1'],
    { timeout: 25000, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks = [];
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.stdout.on('data', chunk => chunks.push(chunk));
    child.on('close', code => {
      if (code || !chunks.length) return reject(Error('Image conversion failed.'));
      resolve(Buffer.concat(chunks));
    });
    child.stdin.end(data);
  });
}

export function mediaStorage(root) {
  async function read(url) {
    if (typeof url !== 'string') throw Error('An uploaded image is required.');
    if (/^data:image\/(webp|jpeg|png);base64,/.test(url)) {
      const data = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      return { data, mime: identify(data) };
    }
    const [path] = url.split('?');
    const match = /^\/(inventory-raw|inventory-stock)\/([\da-f-]+)\.webp$/i.exec(path);
    if (!match || !idPattern.test(match[2])) throw Error('Use a local inventory upload.');
    const data = await readFile(join(root, match[1], match[2] + '.webp'));
    return { data, mime: identify(data) };
  }

  async function write(data, itemId) {
    const id = itemId ?? randomUUID();
    if (!idPattern.test(id)) throw Error('Invalid item ID.');
    const folder = itemId ? 'inventory-stock' : 'inventory-raw';
    const directory = join(root, folder);
    await mkdir(directory, { recursive: true });
    const tmp = join(directory, randomUUID() + '.tmp');
    await writeFile(tmp, await webp(data), { mode: 0o600 });
    await rename(tmp, join(directory, id + '.webp'));
    return '/' + folder + '/' + id + '.webp' + (itemId ? '?v=' + randomUUID() : '');
  }
  return { read, write };
}
