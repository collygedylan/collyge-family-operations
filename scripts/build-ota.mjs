import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';

const archive = 'ota-bundle.zip';
const zipPath = 'dist/' + archive;
const read = file => readFileSync('dist/' + file);

export function includeInOta(name) {
  return name !== archive && !/\.apk$/i.test(name);
}

function buildBundle() {
  const entries = Object.create(null);
  const files = readdirSync('dist', { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || !includeInOta(file.name)) continue;
    const path = (file.parentPath + '/' + file.name).replaceAll('\\', '/').slice('dist/'.length);
    if (path.startsWith('/') || path.split('/').some(part => part.startsWith('.'))) throw Error('Unexpected OTA asset');
    const level = /\.(webp|jpg|png)$/.test(path) ? 0 : 6;
    entries[path] = [read(path), { level }];
  }
  if (!entries['index.html'] || !entries['version.json']) throw Error('Missing OTA entry point');
  writeFileSync(zipPath, zipSync(entries));
}

export function pagesManifest() {
  const manifest = JSON.parse(read('version.json'));
  const otaSha256 = createHash('sha256').update(read(archive)).digest('hex');
  return { ...manifest, otaSha256 };
}

function publish() {
  const manifest = pagesManifest();
  if (!read('version.json').equals(readFileSync('version.json'))) throw Error('Stale OTA build');
  copyFileSync(zipPath, '_site/' + archive);
  writeFileSync('_site/version.json', JSON.stringify(manifest, null, 2) + '\n');
}

if (import.meta.main) {
  if (process.argv.includes('--publish')) publish();
  else buildBundle();
}
