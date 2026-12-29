import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function releaseApk(release) {
  const tag = release.tag_name;
  if (!/^v\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(tag)) throw Error('Invalid Android release tag');
  const name = 'CollygeFamilyOps-' + tag.slice(1) + '.apk';
  const asset = release.assets.find(item => item.name === name && item.state === 'uploaded');
  if (!asset || asset.size < 1 || asset.size >= 95_000_000) throw Error('Missing or oversized release APK');
  return asset;
}

export function webManifest(manifest, save) {
  // Give the browser stable, same-origin icon URLs backed by the original PWA artwork.
  const icons = manifest.icons.map(icon => {
    const size = Number(icon.sizes.split('x')[0]);
    const bytes = Buffer.from(icon.src.split(',')[1], 'base64');
    if (bytes.readUInt32BE(16) !== size || bytes.readUInt32BE(20) !== size) throw Error('Invalid app icon');
    const src = './assets/collyge-' + size + '.png';
    save(src, bytes);
    return { ...icon, src };
  });
  return { ...manifest, icons };
}

function publish(directory) {
  const asset = releaseApk(JSON.parse(readFileSync(join(directory, 'release.json'))));
  const source = join(directory, asset.name);
  const bytes = readFileSync(source);
  const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== asset.size || digest !== asset.digest) throw Error('Release APK digest mismatch');
  copyFileSync(source, '_site/CollygeFamilyOps-latest.apk');
  const path = '_site/manifest.webmanifest';
  const manifest = webManifest(JSON.parse(readFileSync(path)), (name, data) => writeFileSync(join('_site', name), data));
  writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
}

if (import.meta.main) publish(process.argv[2]);
