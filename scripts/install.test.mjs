import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import test from 'node:test';
import { installMode } from '../src/ui/pwa-install-modal.js';
import { inviteSvg, inviteUrl, shareInvite } from '../src/ui/install-invite.js';
import { releaseApk, webManifest } from './publish-install.mjs';
import { nextVersion } from './bump-version.mjs';

test('standalone PWA and native mode offer invitations without installation prompts', () => {
  assert.equal(installMode({ userAgent: 'Android' }, true), 'invite');
  assert.equal(installMode({ standalone: true, userAgent: 'iPhone' }), 'invite');
  assert.equal(installMode({ userAgent: 'Android' }), 'android');
  assert.equal(installMode({ userAgent: 'iPhone' }), 'apple');
  assert.equal(installMode({ platform: 'MacIntel', maxTouchPoints: 5 }), 'apple');
  assert.equal(installMode({ platform: 'MacIntel', maxTouchPoints: 0 }), 'desktop');
});

test('the offline SVG matches the independently decoded family invite QR', () => {
  assert.equal(inviteUrl, 'https://collygedylan.github.io/collyge-family-operations/?install=1');
  const svg = inviteSvg();
  assert.match(svg, /aria-label="Scan to install Collyge Family Operations"/);
  assert.doesNotMatch(svg, /<image|href=|<script/);
  assert.equal(crc32(Buffer.from(svg.match(/ d="([^"]+)/)[1])), 1139284375);
});

test('native sharing sends only the public URL and cancelling does not touch the clipboard', async () => {
  const actions = [];
  const device = {
    share: async data => actions.push(data.url),
    clipboard: { writeText: async value => actions.push(value) }
  };
  assert.equal(await shareInvite(device), 'sent');
  device.share = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  assert.equal(await shareInvite(device), 'cancelled');
  assert.deepEqual(actions, [inviteUrl]);
  assert.equal(await shareInvite(device, true), 'copied');
  assert.deepEqual(actions, [inviteUrl, inviteUrl]);
});

test('unavailable Web Share falls back to clipboard and manual selection', async () => {
  let copied;
  const clipboard = { writeText: async url => { copied = url; } };
  assert.equal(await shareInvite({ clipboard }), 'copied');
  assert.equal(copied, inviteUrl);
  assert.equal(await shareInvite({ share: async () => { throw Error('Denied'); } }), 'select');
});

test('Pages manifest uses standalone mode and keeps both PNGs intact', () => {
  const source = JSON.parse(readFileSync('manifest.webmanifest'));
  const icons = new Map();
  const web = webManifest(source, (path, bytes) => icons.set(path, bytes));
  assert.equal(web.display, 'standalone');
  assert.equal(web.prefer_related_applications, false);
  assert(web.description.length > 20);
  for (const size of [192, 512]) {
    const { src } = web.icons.find(item => item.sizes === size + 'x' + size);
    assert.equal(src, './assets/collyge-' + size + '.png');
    assert.equal(icons.get(src).readUInt32BE(16), size);
    assert.equal(icons.get(src).readUInt32BE(20), size);
  }
});

test('Pages mirror accepts the matching release only below 95 MB', () => {
  const asset = { name: 'CollygeFamilyOps-12.28.26.15.apk', state: 'uploaded', size: 60580639 };
  const release = { tag_name: 'v12.28.26.15', assets: [asset] };
  assert.equal(releaseApk(release), asset);
  assert.throws(() => releaseApk({ ...release, tag_name: 'v12.28.26.16' }));
  for (const size of [0, 95_000_000, 100_000_000]) {
    assert.throws(() => releaseApk({ ...release, assets: [{ ...asset, size }] }));
  }
});

test('a queued patch can continue a series after midnight without changing normal date bumps', () => {
  const date = new Date('2026-12-29T17:00:00Z');
  assert.equal(nextVersion('12.28.26.15', date, true), '12.28.26.16');
  assert.equal(nextVersion('12.28.26.15', date), '12.29.26.01');
  assert.throws(() => nextVersion('12.28.26.99', date, true));
});
