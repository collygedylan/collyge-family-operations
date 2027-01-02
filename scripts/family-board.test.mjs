import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { weekOf, isActive } from '../src/core/family-board.js';
import { watchFamilyFeed } from '../src/services/family-sync.js';

test('weeks start Monday and flash is excluded at the 24 hour boundary', () => {
  assert.equal(weekOf(new Date(2027, 0, 3)), '2026-12-28');
  const snap = { created_at: '2026-12-28T01:00Z', expires_at: '2026-12-29T01:00Z' };
  assert(isActive(snap, Date.parse(snap.expires_at) - 1));
  assert(!isActive(snap, Date.parse(snap.expires_at)));
});

test('feed refresh is visible-only, single flight, event-driven without polling and stops on teardown', async () => {
  const controller = new AbortController();
  const page = new EventTarget();
  let reads = 0, resolve, timer = null;
  const clock = {
    setTimeout(fn, delay) { timer = { fn, delay }; },
    clearTimeout() { timer = null; }
  };
  const read = () => new Promise(done => {
    reads++;
    resolve = done;
  });
  watchFamilyFeed(read, controller.signal, page, clock);
  assert.equal(reads, 0);
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(reads, 1);
  resolve(false);
  await setImmediate();
  assert.equal(timer, null);
  page.dispatchEvent(new Event('visibilitychange'));
  resolve(true);
  await setImmediate();
  assert.equal(timer, null);
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(timer, null);
  controller.abort();
  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(reads, 2);
})
