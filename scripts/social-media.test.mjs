import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute } from '../src/core/module-registry.js';
import { activeStreak, cursorFilter, dimensions, prepareMedia, reactions, tags, socialSession } from '../src/services/social-media.js';
import { highlighted } from '../src/views/wall-view.js';
import { drawArtwork } from '../src/views/snap-view.js';

test('Wall escapes user content, highlights mentions and offers all six reactions', () => {
  assert.equal(highlighted('@Boston <b>hello</b>'), '<mark>@Boston</mark> &lt;b&gt;hello&lt;/b&gt;');
  assert.equal(highlighted('hello@example.com'), 'hello@example.com');
  assert.deepEqual(Object.keys(reactions), ['like','love','haha','wow','congrats','care']);
  assert.deepEqual(tags, ['Family','Block 1','Wood Shop','Green House','Well House']);
  assert.equal(resolveRoute('#snap').id, resolveRoute('#flash').id);
});

test('post cursor continues through equal dates, then moves from pinned into regular posts', () => {
  const row = { id: crypto.randomUUID(), created_at: '2027-01-01T12:30:00Z', is_pinned: true };
  const filter = cursorFilter(row);
  assert.ok(filter.startsWith('is_pinned.eq.false,'));
  assert.ok(filter.includes('created_at.lt.' + row.created_at));
  assert.ok(filter.includes('created_at.eq.' + row.created_at + ',id.lt.' + row.id));
  assert.ok(cursorFilter({ ...row, is_pinned: false }).startsWith('and(is_pinned.eq.false,'));
});

test('mutual streak stays visible through the following Chicago day only', () => {
  const pair = { last_mutual_snap_date: '2027-01-01', streak_count: 8 };
  assert.equal(activeStreak(pair, new Date('2027-01-03T05:59:59Z')), 8);
  assert.equal(activeStreak(pair, new Date('2027-01-03T06:00:00Z')), 0);
  assert.equal(activeStreak(null), 0);
});

test('media sizing respects portrait, landscape, square and smaller clips', async () => {
  assert.deepEqual(dimensions(3024, 4032, false), [960, 1280]);
  assert.deepEqual(dimensions(1920, 1080, true), [1280, 720]);
  assert.deepEqual(dimensions(1080, 1920, true), [720, 1280]);
  assert.deepEqual(dimensions(800, 800, true), [720, 720]);
  assert.deepEqual(dimensions(640, 480, false), [640, 480]);
  assert.throws(() => dimensions(0, 100, false), /Invalid/);
  await assert.rejects(prepareMedia(new Blob(), new AbortController().signal), /Choose/);
  await assert.rejects(prepareMedia(new Blob(), AbortSignal.abort()), { name: 'AbortError' });
});

test('doodles and captions use relative coordinates when exported', () => {
  const calls = [];
  const context = {
    canvas: { width: 720, height: 1280 }, beginPath() {}, stroke() {}, fillRect() {},
    lineTo: (...args) => calls.push(args), fillText: (...args) => calls.push(args)
  };
  const lines = [{ color: '#ff5599', points: [{ x: .5, y: .25 }] }];
  drawArtwork(context, { lines, text: 'Hello', y: .75 });
  assert.deepEqual(calls[0], [360, 320]);
  assert.deepEqual(calls[1].slice(0, 3), ['Hello', 360, 960]);
  assert.equal(context.strokeStyle, '#ff5599');
});

function channelFixture() {
  const subscriptions = [];
  const channel = {
    on(event, filter) {
      if (event === 'postgres_changes') subscriptions.push(filter.table);
      return this;
    },
    subscribe(report) { report('SUBSCRIBED'); },
    track: async () => 'ok'
  };
  let ended = false;
  const client = {
    channel(name, { config }) {
      assert.equal(name, 'cfo-social');
      assert.equal(config.private, true);
      return channel;
    },
    async removeChannel(value) {
      assert.equal(value, channel);
      ended = true;
    }
  };
  return { client, subscriptions, ended: () => ended };
}

test('Snap tracks only the inbox and streaks and leaves the channel on navigation', async () => {
  const fixture = channelFixture();
  const controller = new AbortController();
  const person = { user_id: crypto.randomUUID() };
  const scope = { person, rights: {}, client: fixture.client, signal: new AbortController().signal };
  const session = socialSession(scope, controller, 'snap', assert.fail, assert.fail, assert.fail);
  assert.deepEqual(fixture.subscriptions, ['cfo_snap_recipients', 'cfo_snap_streaks']);
  await assert.rejects(session.open(crypto.randomUUID(), true), /expired/);
  await assert.rejects(session.send(null, null, 5, []), /Choose/);
  controller.abort();
  assert.equal(fixture.ended(), true);
  assert.throws(session.refresh, { name: 'AbortError' });
});

test('Wall downloads shared media once per view, then revokes access on sign-out', async () => {
  const fixture = channelFixture();
  const controller = new AbortController();
  const person = { user_id: crypto.randomUUID() };
  const scope = { person, rights: {}, client: fixture.client, signal: controller.signal };
  let reads = 0;
  const download = async () => {
    reads++;
    return { data: new Blob(['test image'], { type: 'image/webp' }) };
  };
  scope.client.storage = { from: bucket => {
    assert.equal(bucket, 'cfo-wall-media');
    return { download };
  } };
  const session = socialSession(scope, new AbortController(), 'wall', assert.fail, assert.fail, assert.fail);
  const url = await session.media('owner/wall/photo.webp');
  assert.equal(await session.media('owner/wall/photo.webp'), url);
  assert.equal(reads, 1);
  assert.equal((await fetch(url)).status, 200);
  controller.abort();
  await assert.rejects(fetch(url));
  assert.throws(() => session.media('owner/wall/photo.webp'), { name: 'AbortError' });
});
