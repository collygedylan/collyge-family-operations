import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { guardPassword } from '../src/services/password-guard.js';

const online = () => true;
const blocked = () => assert.fail('Network request was not expected.');

test('password range sends only the five uppercase digits, checks suffix locally and ignores padded hits', async () => {
  const secret = randomUUID().slice(0, 12);
  const digest = createHash('sha1').update(secret).digest('hex');
  const input = [];
  const clean = async (url, init) => {
    input.push({ url, init });
    return new Response(digest.slice(5) + ':0\r\n' + '1'.repeat(35) + ':3\r\n');
  };
  assert.equal(await guardPassword(secret, clean, online), 'checked');
  assert.equal(input.length, 1);
  const [{ url, init }] = input;
  assert.equal(url, 'https://api.pwnedpasswords.com/range/' + digest.slice(0, 5).toUpperCase());
  assert.equal(init.body, undefined);
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.redirect, 'error');
  assert.deepEqual(init.headers, { 'Add-Padding': 'true' });
  assert.ok(init.signal instanceof AbortSignal);
  const hit = () => new Response('0'.repeat(35) + ':0\n' + digest.slice(5) + ':1');
  await assert.rejects(guardPassword(secret, hit, online), /breached_password/);
});

test('offline bypass applies only after length checks, including Unicode and connection loss', async () => {
  const secret = randomUUID();
  const offline = () => false;
  await assert.rejects(guardPassword(secret.slice(0, 11), blocked, offline), /invalid_password/);
  await assert.rejects(guardPassword('🌱'.repeat(6), blocked, online), /invalid_password/);
  await assert.rejects(guardPassword(secret.repeat(17), blocked, online), /invalid_password/);
  assert.equal(await guardPassword(secret, blocked, offline), 'offline');
  let connected = true;
  function lost() {
    connected = false;
    throw new TypeError();
  }
  assert.equal(await guardPassword(secret, lost, () => connected), 'offline');
});

test('an online failed, malformed or timed out range is never considered a clean result', async () => {
  const secret = randomUUID();
  const deadline = () => Promise.reject(new DOMException('Expired', 'TimeoutError'));
  for (const req of [deadline, () => new Response('', { status: 429 }), () => new Response('invalid')]) {
    await assert.rejects(guardPassword(secret, req, online), /breach_unavailable/);
  }
});
