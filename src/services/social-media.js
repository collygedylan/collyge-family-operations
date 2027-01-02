const buckets = { snap: 'cfo-snaps', wall: 'cfo-wall-media', story: 'cfo-wall-media' };
export const reactions = { like: '👍', love: '❤️', haha: '😂', wow: '😮', congrats: '🎉', care: '🙏' };
export const tags = ['Family', 'Block 1', 'Wood Shop', 'Green House', 'Well House'];

export function dimensions(width, height, video) {
  if (!(width > 0 && height > 0)) throw Error('Invalid media size.');
  const scale = Math.min(1, 1280 / Math.max(width, height), video ? 720 / Math.min(width, height) : 1);
  return [width, height].map(value => Math.max(2, Math.floor(value * scale / 2) * 2));
}

function canvasFor(width, height, video) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = dimensions(width, height, video);
  return canvas;
}

export function webp(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === 'image/webp') resolve(blob);
      else reject(Error('This device cannot encode WebP.'));
    }, 'image/webp', quality);
  });
}

async function photo(file, decorate) {
  const bitmap = await createImageBitmap(file);
  const canvas = canvasFor(bitmap.width, bitmap.height, false);
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  decorate(context);
  for (const quality of [.9, .81, .7, .6, .47, .32, .2]) {
    const output = await webp(canvas, quality);
    if (output.size <= 180000) return output;
  }
  throw Error('Photo is too complex. Try a smaller crop.');
}

export function recordClip(stream, signal, onReady) {
  const choices = ['video/webm;codecs=vp8', 'video/mp4', 'video/webm'];
  const mimeType = choices.find(type => globalThis.MediaRecorder?.isTypeSupported(type));
  if (!mimeType) throw Error('Video recording unavailable. Choose a photo instead.');
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1450000 });
  const chunks = [];
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const result = new Promise((resolve, reject) => {
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onerror = () => reject(Error('Recording interrupted.'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
  });
  signal.throwIfAborted();
  recorder.start();
  const timer = setTimeout(stop, 9800);
  signal.addEventListener('abort', stop, { once: true });
  onReady(stop);
  return result.finally(() => {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  });
}

function playFile(video, file) {
  video.src = URL.createObjectURL(file);
  video.muted = true;
  video.playsInline = true;
  return video.play();
}

async function movie(file, signal, decorate) {
  const video = document.createElement('video');
  let stream, frame;
  try {
    await playFile(video, file);
    const canvas = canvasFor(video.videoWidth, video.videoHeight, true);
    const context = canvas.getContext('2d');
    function draw() {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      decorate(context);
      if (!video.ended && !signal.aborted) frame = requestAnimationFrame(draw);
    }
    stream = canvas.captureStream(25);
    const audio = video.captureStream?.().getAudioTracks()[0];
    if (audio) stream.addTrack(audio);
    draw();
    return await recordClip(stream, signal, stop => {
      video.onended = stop;
      if (video.ended) stop();
    });
  } finally {
    cancelAnimationFrame(frame);
    video.pause();
    stream?.getTracks().forEach(track => track.stop());
    URL.revokeObjectURL(video.src);
  }
}

export async function prepareMedia(file, signal, decorate = () => {}) {
  signal.throwIfAborted();
  if (file.type.startsWith('image/')) return photo(file, decorate);
  if (!file.type.startsWith('video/')) throw Error('Choose a photo or video.');
  const clip = await movie(file, signal, decorate);
  if (!clip.size || clip.size > 2500000) throw Error('Choose a shorter clip under 2.5 MB.');
  return clip;
}

function checked(result) {
  if (result.error) throw Error('Family service unavailable or access denied.');
  return result.data;
}

export function cursorFilter(row) {
  const group = 'is_pinned.eq.' + row.is_pinned;
  const older = 'created_at.lt.' + row.created_at;
  const tie = 'created_at.eq.' + row.created_at + ',id.lt.' + row.id;
  const rest = 'and(' + group + ',' + older + '),and(' + group + ',' + tie + ')';
  return row.is_pinned ? 'is_pinned.eq.false,' + rest : rest;
}

async function page(client, cursor) {
  let query = client.from('cfo_wall_posts').select('id,author_id,body,media_items,location_tag,is_pinned,created_at');
  if (cursor) query = query.or(cursorFilter(cursor));
  for (const key of ['is_pinned', 'created_at', 'id']) query = query.order(key, { ascending: false });
  return checked(await query.limit(20));
}

async function wallData(client, depth) {
  const posts = [];
  let more;
  for (let i = 0; i < depth; i++) {
    const next = await page(client, posts.at(-1));
    posts.push(...next);
    more = next.length === 20;
    if (!more) break;
  }
  const ids = posts.map(row => row.id);
  const fields = 'id,author_id,post_id,body,parent_comment_id,created_at';
  const [stories, comments, votes] = await Promise.all([
    client.from('cfo_stories').select('id,author_id,media_path,created_at,expires_at,cfo_story_views(viewer_id)')
      .order('created_at').limit(100),
    ids.length ? client.from('cfo_wall_comments').select(fields).in('post_id', ids).order('created_at') : { data: [] },
    ids.length ? client.from('cfo_wall_reactions').select('post_id,user_id,reaction').in('post_id', ids) : { data: [] }
  ]);
  return { posts, more, stories: checked(stories), comments: checked(comments), votes: checked(votes) };
}

export function activeStreak(row, now = new Date()) {
  if (!row?.last_mutual_snap_date) return 0;
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago' }).format(now);
  const age = Date.parse(day) - Date.parse(row.last_mutual_snap_date);
  return age >= 0 && age <= 86400000 ? row.streak_count : 0;
}

async function inboxData(client) {
  const fields = 'snap_id,recipient_id,sender_id,status,expires_at,cfo_snaps(seconds,media_path,created_at)';
  const [inbox, pairs] = await Promise.all([
    client.from('cfo_snap_recipients').select(fields).gt('expires_at', new Date().toISOString())
      .order('expires_at', { ascending: false }).limit(100),
    client.from('cfo_snap_streaks').select('user_a,user_b,streak_count,last_mutual_snap_date')
  ]);
  return { inbox: checked(inbox), pairs: checked(pairs) };
}

async function upload(scope, file, folder, signal, decorate) {
  const blob = await prepareMedia(file, signal, decorate);
  signal.throwIfAborted();
  const path = [scope.person.user_id, folder, crypto.randomUUID()].join('/') + '.' + blob.type.split('/')[1];
  const target = scope.client.storage.from(buckets[folder]);
  checked(await target.upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false }));
  signal.throwIfAborted();
  return path;
}

function commands(scope, signal, data) {
  const { client, person } = scope;
  const user = person.user_id;
  async function post(fields, files) {
    if (files.length > 6 || (!files.length && !fields.body.trim())) throw Error('Add text or up to six files.');
    const media_items = await Promise.all(files.map(file => upload(scope, file, 'wall', signal)));
    checked(await client.from('cfo_wall_posts').insert({ ...fields, media_items }));
  }
  async function story(file, decorate) {
    const media_path = await upload(scope, file, 'story', signal, decorate);
    checked(await client.from('cfo_stories').insert({ media_path }));
  }
  async function react(post_id, reaction) {
    const table = client.from('cfo_wall_reactions');
    const same = data.votes.some(r => r.user_id === user && r.post_id === post_id && r.reaction === reaction);
    const row = { user_id: user, post_id, reaction };
    checked(await (same ? table.delete().match(row) : table.upsert(row, { onConflict: 'post_id,user_id' })));
  }
  async function seen(story_id) {
    checked(await client.from('cfo_story_views').upsert({ story_id, viewer_id: user },
      { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }));
  }
  async function reply(post_id, parent_comment_id, body) {
    checked(await client.from('cfo_wall_comments').insert({ post_id, parent_comment_id, body: body.trim() }));
  }
  async function send(file, decorate, timer, recipients) {
    if (!recipients.length) throw Error('Choose a family member.');
    const path = await upload(scope, file, 'snap', signal, decorate);
    checked(await client.rpc('send_snap', { path, timer, recipients }));
  }
  return { post, story, react, seen, reply, send };
}

function mediaAccess(client, signal) {
  const shared = new Map();
  const urls = new Set();
  const replayable = new Map();
  function forget(target) {
    const entry = replayable.get(target);
    if (!entry) return;
    URL.revokeObjectURL(entry.url);
    clearTimeout(entry.timer);
    replayable.delete(target);
  }
  signal.addEventListener('abort', () => {
    for (const url of urls) URL.revokeObjectURL(url);
    shared.clear();
    urls.clear();
    for (const target of replayable.keys()) forget(target);
  }, { once: true });
  function media(path) {
    signal.throwIfAborted();
    if (shared.has(path)) return shared.get(path);
    const pending = client.storage.from(buckets.wall).download(path).then(result => {
      signal.throwIfAborted();
      const url = URL.createObjectURL(checked(result));
      urls.add(url);
      return url;
    }).catch(error => {
      shared.delete(path);
      throw error;
    });
    shared.set(path, pending);
    return pending;
  }
  async function open(target, replay) {
    const previous = replayable.get(target);
    if (replay && !previous) throw Error('Replay expired.');
    const ticket = checked(await client.rpc('open_snap', { target, replay }));
    signal.throwIfAborted();
    if (replay) return previous.url;
    if (!ticket.startsWith('/object/sign/cfo-snaps/')) throw Error('Invalid Snap link.');
    const response = await fetch(String(client.storageUrl).replace(/\/$/, '') + ticket, { signal, cache: 'no-store' });
    if (!response.ok) throw Error('Snap expired.');
    const blob = await response.blob();
    signal.throwIfAborted();
    const url = URL.createObjectURL(blob);
    const timer = setTimeout(() => forget(target), 60000);
    replayable.set(target, { url, timer });
    return url;
  }
  const purge = async () => checked(await client.rpc('purge_viewed_and_expired_snaps'));
  return { media, open, purge, forget, canReplay: id => replayable.has(id) };
}

function live(scope, mode, signal, refresh, presence, report) {
  const client = scope.client;
  const id = scope.person.user_id;
  const config = { private: true, presence: { key: id } };
  const channel = client.channel('cfo-social', { config });
  const tables = mode === 'wall' ? ['wall_posts','wall_comments','wall_reactions','stories','story_views']
    : ['snap_recipients','snap_streaks'];
  let timer, joined = false;
  const changed = () => {
    if (signal.aborted || timer) return;
    timer = setTimeout(() => {
      timer = null;
      if (!signal.aborted) refresh().catch(report);
    }, 240);
  };
  const track = async status => {
    if (!joined || signal.aborted) return;
    if (await channel.track({ status }) !== 'ok') report(Error('Presence unavailable.'));
  };
  for (const table of tables) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'cfo_' + table }, changed);
  }
  channel.on('presence', { event: 'sync' }, () => presence(channel.presenceState()));
  channel.subscribe(status => {
    joined = status === 'SUBSCRIBED';
    if (joined) track('Online').catch(report);
    if (['CHANNEL_ERROR','TIMED_OUT'].includes(status)) report(Error('Live updates interrupted.'));
  });
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    client.removeChannel(channel).catch(report);
  }, { once: true });
  return track;
}

export function socialSession(scope, ctx, mode, paint, presence, report) {
  const signal = AbortSignal.any([scope.signal, ctx.signal]);
  const data = { me: scope.person.user_id, people: new Map(), admin: scope.rights.admin };
  let depth = 1, pending, again = false;
  async function read() {
    if (!data.people.size) {
      const people = checked(await scope.client.from('cfo_social_members').select('id,name'));
      data.people = new Map(people.map(row => [row.id, row.name]));
    }
    do {
      again = false;
      const rows = mode === 'wall' ? await wallData(scope.client, depth) : await inboxData(scope.client);
      signal.throwIfAborted();
      Object.assign(data, rows);
      paint(data);
    } while (again && !signal.aborted);
  }
  function refresh() {
    signal.throwIfAborted();
    if (pending) again = true;
    pending ??= read().finally(() => { pending = null; });
    return pending;
  }
  function more() {
    if (data.more && !pending) depth++;
    return refresh();
  }
  const track = live(scope, mode, signal, refresh, presence, report);
  return { data, signal, track, refresh, more, ...commands(scope, signal, data), ...mediaAccess(scope.client, signal) };
}
const household = {
  dylan_collyge: '8c2ca831-8204-4b55-b4ef-2384cb01ff70',
  clarissa_collyge: 'adfaf018-0ecf-40b2-83ac-76a706ed3965',
  boston_collyge: 'd88d18b2-65f6-4e0d-b3be-37536e6e7521'
};
let current;

function disconnect(scope) {
  if (scope !== current) return;
  current = undefined;
  scope.controller.abort();
  scope.client.auth.stopAutoRefresh();
}

export async function leaveFamily() {
  const scope = current;
  if (!scope) return;
  disconnect(scope);
  const { error } = await scope.client.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

if (typeof window !== 'undefined') {
  window.addEventListener('cfo-sign-out', () => {
    leaveFamily().catch(() => window.reportError(Error('Could not end remote family session.')));
  });
}

export function familySession(username) {
  if (current?.username === username) return current;
}

async function attach(client, user, username, signal) {
  if (user.id !== household[username]) throw Error('Sign in with the matching family email.');
  const result = await client.from('user_access').select('user_id,role')
    .eq('user_id', user.id).eq('is_active', true).single();
  const person = checked(result);
  signal.throwIfAborted();
  await leaveFamily();
  signal.throwIfAborted();
  const controller = new AbortController();
  const rights = { admin: person.role === 'admin' };
  const scope = { username, person, rights, client, controller, signal: controller.signal };
  current = scope;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || session?.user.id !== user.id) disconnect(scope);
  });
  scope.signal.addEventListener('abort', () => data.subscription.unsubscribe(), { once: true });
}

export async function connectFamily(username, email, password, signal) {
  const url = new URL('./assets/family-client.js', document.baseURI);
  const { createFamilyClient } = await import(url.href);
  signal.throwIfAborted();
  const client = createFamilyClient();
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw Error('Check your family email and password.');
  try {
    await attach(client, data.user, username, signal);
  } catch (cause) {
    const result = await client.auth.signOut({ scope: 'local' });
    if (result.error) throw new AggregateError([cause, result.error], 'Sign-in failed.');
    throw cause;
  }
}
