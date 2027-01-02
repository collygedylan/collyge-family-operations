import { icon } from '../ui/icons.js';
import { socialFrame } from './wall-view.js';
import { socialSession, activeStreak, webp, recordClip } from '../services/social-media.js';
import { escapeText as esc } from '../ui/family-feed.js';

function screen() {
  return `<section class="snap-camera"><div class="viewfinder">
    <video class="live" muted autoplay playsinline></video>
    <div class="editor" hidden><canvas aria-label="Draw on your Snap or position caption"></canvas></div>
    <button data-flip aria-label="Flip camera">↺</button>
    <div class="shutter-row"><label>Library<input type="file" hidden accept="image/*,video/*" name="library"></label>
      <button data-shutter aria-label="Tap for photo, hold for video"></button>
      <label>Camera<input type="file" hidden name="native" capture="environment" accept="image/*,video/*"></label></div>
    </div><small data-tip>Tap for a photo · Hold for up to 10 seconds</small>
    <section class="tools" hidden><div class="controls"><button data-retake>Retake</button>
      <button data-tool="caption" aria-pressed="true">T</button><button data-tool="pen">✎ Draw</button>
      <input aria-label="Pen color" type="color" value="#ff486e"><button data-clear>Clear</button>
      <select aria-label="Countdown"><option value="3">3s</option><option selected value="5">5s</option>
      <option value="10">10s</option></select></div>
      <input name="caption" placeholder="Caption · drag to position" maxlength="80">
      <h3>Send to</h3><div class="recipients"></div><footer><button data-story>My 24h Story</button>
      <button class="primary" data-send>Send Snap →</button></footer></section>
    </section><section class="inbox"><header><strong>Inbox</strong><small>Replay once within 60s</small></header>
      <div data-deliveries></div></section><dialog class="viewer"></dialog>`;
}

export function drawArtwork(context, art) {
  const { width, height } = context.canvas;
  context.lineWidth = Math.max(2, width / 120);
  context.lineCap = context.lineJoin = 'round';
  for (const { color, points } of art.lines) {
    context.beginPath();
    context.strokeStyle = color;
    for (const point of points) context.lineTo(point.x * width, point.y * height);
    context.stroke();
  }
  if (!art.text) return;
  const y = art.y * height;
  const size = Math.min(width / 19, height / 10);
  context.fillStyle = 'rgba(0,0,0,.62)';
  context.fillRect(0, y - size, width, size * 2);
  context.fillStyle = '#fff';
  context.font = '600 ' + size + 'px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(art.text, width / 2, y, width * .94);
}

function drawing(root) {
  const canvas = root.querySelector('canvas');
  const caption = root.querySelector('[name=caption]');
  const color = root.querySelector('[type=color]');
  const art = { text: '', y: .5, lines: [] };
  let tool = 'caption';
  function render() {
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawArtwork(context, art);
  }
  function point(event) {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }
  function move(event) {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    if (tool === 'pen') art.lines.at(-1).points.push(point(event));
    else art.y = Math.min(.9, Math.max(.1, point(event).y));
    render();
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    if (tool === 'pen') art.lines.push({ color: color.value, points: [point(event)] });
    else if (!caption.value) caption.focus();
    move(event);
  };
  canvas.onpointermove = move;
  caption.oninput = () => {
    art.text = caption.value;
    render();
  };
  for (const button of root.querySelectorAll('[data-tool]')) {
    button.onclick = () => {
      tool = button.dataset.tool;
      for (const peer of root.querySelectorAll('[data-tool]')) peer.setAttribute('aria-pressed', String(peer === button));
    };
  }
  function clear() {
    art.lines = [];
    art.y = .5;
    caption.value = art.text = '';
    render();
  }
  root.querySelector('[data-clear]').onclick = clear;
  return { clear, decorate: context => drawArtwork(context, art) };
}

function editor(root, session, frame) {
  const stage = root.querySelector('.editor');
  const canvas = stage.querySelector('canvas');
  const camera = root.querySelector('.snap-camera');
  const tools = camera.querySelector('.tools');
  const artwork = drawing(root);
  let file, preview;
  function reset() {
    if (preview) {
      URL.revokeObjectURL(preview.src);
      preview.remove();
    }
    file = preview = null;
    artwork.clear();
    camera.classList.remove('editing');
    tools.hidden = stage.hidden = true;
  }
  function show(blob) {
    session.signal.throwIfAborted();
    reset();
    file = blob;
    const video = blob.type.startsWith('video/');
    preview = document.createElement(video ? 'video' : 'img');
    preview.muted = preview.autoplay = preview.loop = preview.playsInline = true;
    preview[video ? 'onloadedmetadata' : 'onload'] = () => {
      canvas.width = preview.videoWidth || preview.naturalWidth;
      canvas.height = preview.videoHeight || preview.naturalHeight;
      stage.style.aspectRatio = canvas.width + '/' + canvas.height;
    };
    preview.onerror = () => frame.report(Error('Preview unavailable. Choose another file.'));
    preview.src = URL.createObjectURL(blob);
    stage.prepend(preview);
    camera.classList.add('editing');
    tools.hidden = stage.hidden = false;
    frame.status.textContent = '';
  }
  session.signal.addEventListener('abort', reset, { once: true });
  return { show, reset, send: recipients => session.send(file, artwork.decorate, +tools.querySelector('select').value, recipients),
    story: () => session.story(file, artwork.decorate) };
}

function shutter(root, session, capture, report) {
  const button = root.querySelector('[data-shutter]');
  const video = root.querySelector('.live');
  let timer, stop, busy = false;
  const ready = end => { stop = end; };
  async function take(clip) {
    if (busy || !video.srcObject) return;
    busy = true;
    button.classList.toggle('recording', clip);
    try {
      if (clip) return capture(await recordClip(video.srcObject, session.signal, ready));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      capture(await webp(canvas, .95));
    } catch (error) {
      if (!session.signal.aborted) report(error);
    } finally {
      stop = null;
      busy = false;
      button.classList.remove('recording');
    }
  }
  button.oncontextmenu = event => event.preventDefault();
  button.onpointerdown = event => {
    if (!event.isPrimary || busy) return;
    button.setPointerCapture(event.pointerId);
    timer = setTimeout(() => take(true), 300);
  };
  button.onpointerup = event => {
    if (!event.isPrimary) return;
    clearTimeout(timer);
    if (stop) stop();
    else take(false);
  };
  button.onpointercancel = () => {
    clearTimeout(timer);
    stop?.();
  };
  button.onclick = event => {
    if (!event.detail) take(false);
  };
  session.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
}

function stopTracks(stream) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

function viewfinder(root, session, edit, frame) {
  const video = root.querySelector('.live');
  const native = root.querySelector('[name=native]');
  const button = root.querySelector('[data-shutter]');
  let facingMode = 'user', generation = 0;
  function stop() {
    generation++;
    stopTracks(video.srcObject);
    video.srcObject = null;
  }
  async function start() {
    stop();
    const ticket = generation;
    const options = { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } };
    button.disabled = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: options });
      if (ticket !== generation || session.signal.aborted) return stopTracks(stream);
      video.srcObject = stream;
      await video.play();
      button.disabled = false;
    } catch (error) {
      if (ticket !== generation) return;
      stop();
      button.disabled = false;
      root.querySelector('[data-tip]').textContent = 'Camera unavailable (' + error.name + '). Tap for native capture.';
    }
  }
  function capture(file) {
    stop();
    edit.show(file);
  }
  root.querySelector('[data-flip]').onclick = () => {
    facingMode = facingMode === 'user' ? 'environment' : 'user';
    native.setAttribute('capture', facingMode);
    start();
  };
  for (const field of root.querySelectorAll('[type=file]')) {
    field.onchange = () => {
      if (field.files[0]) capture(field.files[0]);
      field.value = '';
    };
  }
  shutter(root, session, capture, frame.report);
  button.addEventListener('click', () => {
    if (!video.srcObject && !root.querySelector('.editing')) native.click();
  });
  session.signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!root.querySelector('.editing')) start();
  }, { signal: session.signal });
  start();
  return start;
}

function sendControls(root, edit, start, session, frame) {
  const tools = root.querySelector('.tools');
  const reset = () => {
    edit.reset();
    start();
  };
  async function send(story) {
    if (tools.inert) return;
    const peers = [...tools.querySelectorAll('[name=peer]:checked')].map(field => field.value);
    tools.inert = true;
    frame.status.textContent = 'Preparing media…';
    try {
      if (story) await edit.story();
      else await edit.send(peers);
      session.signal.throwIfAborted();
      reset();
      frame.status.textContent = story ? 'Added to your Story.' : 'Snap delivered.';
      await session.refresh();
    } catch (error) {
      frame.report(error);
    } finally {
      tools.inert = false;
    }
  }
  tools.querySelector('[data-retake]').onclick = reset;
  tools.querySelector('[data-story]').onclick = () => send(true);
  tools.querySelector('[data-send]').onclick = () => send(false);
  tools.onchange = event => {
    if (event.target.name !== 'everyone') return;
    for (const peer of tools.querySelectorAll('[name=peer]')) peer.checked = event.target.checked;
  };
}

function paintInbox(root, session, presence) {
  const { me, people, pairs, inbox } = session.data;
  const target = root.querySelector('.recipients');
  const selected = new Set([...target.querySelectorAll(':checked')].map(node => node.value));
  function peer([id, name]) {
    const row = pairs.find(pair => pair.user_a === id || pair.user_b === id);
    const streak = activeStreak(row);
    const online = presence[id]?.some(entry => entry.status === 'Opening...') ? 'Opening...' : 'Online';
    const status = presence[id]?.length ? online : 'Offline';
    return `<label><input type="checkbox" name="peer" value="${id}" ${selected.has(id) ? 'checked' : ''}>
      ${esc(name)} ${streak ? '<span class="snap-streak" aria-label="' + streak + ' day streak">' + icon('flame') + streak + '</span>' : ''}<small>${status}</small></label>`;
  }
  target.innerHTML = '<label><input type="checkbox" name="everyone">Whole Family</label>' +
    [...people].filter(([id]) => id !== me).map(peer).join('');
  root.querySelector('[data-deliveries]').innerHTML = inbox.map(row => {
    const received = row.recipient_id === me;
    const partner = received ? row.sender_id : row.recipient_id;
    const photo = row.cfo_snaps.media_path.endsWith('.webp');
    const fresh = row.status === 'delivered';
    const replay = received && row.status === 'opened' && session.canReplay(row.snap_id);
    const label = replay ? 'Hold to Replay 1x' : row.status;
    return `<button data-id="${row.snap_id}" data-replay="${replay}" ${received && (fresh || replay) ? '' : 'disabled'}>
      <i class="${photo ? 'red' : 'purple'} ${fresh ? 'solid' : ''}"></i>
      ${received ? 'From' : 'To'} ${esc(people.get(partner))}<small>${label}</small></button>`;
  }).join('') || '<p>No Snaps yet.</p>';
}

function viewer(root, session, report) {
  const dialog = root.querySelector('dialog');
  let timer, active;
  async function close() {
    if (!active) return;
    clearTimeout(timer);
    if (active.replay) session.forget(active.id);
    active = null;
    dialog.replaceChildren();
    dialog.close();
    await session.purge();
    if (session.signal.aborted) return;
    await session.track('Online');
    await session.refresh();
  }
  const finish = () => close().catch(report);
  dialog.onclick = finish;
  dialog.oncancel = finish;
  session.signal.addEventListener('abort', finish, { once: true });
  return async (id, replay) => {
    const row = session.data.inbox.find(item => item.snap_id === id);
    if (!row || active) return;
    const { seconds, media_path } = row.cfo_snaps;
    const token = active = { id, replay };
    try {
      await session.track('Opening...');
      const url = await session.open(id, replay);
      if (active !== token) return;
      const media = document.createElement(media_path.endsWith('.webp') ? 'img' : 'video');
      media.src = url;
      media.muted = media.playsInline = media.autoplay = true;
      dialog.innerHTML = '<button data-close>×</button><span class="clock">' + seconds + '</span>';
      dialog.style.setProperty('--seconds', seconds + 's');
      dialog.append(media);
      dialog.showModal();
      timer = setTimeout(finish, seconds * 1000);
    } catch (error) {
      report(error);
      finish();
    }
  };
}

function bindInbox(root, session, report) {
  const inbox = root.querySelector('[data-deliveries]');
  const open = viewer(root, session, report);
  let timer;
  inbox.onclick = event => {
    const button = event.target.closest('button');
    if (button?.dataset.replay === 'false') open(button.dataset.id, false);
  };
  inbox.onpointerdown = event => {
    const button = event.target.closest('button');
    if (button?.dataset.replay !== 'true') return;
    button.setPointerCapture(event.pointerId);
    timer = setTimeout(() => open(button.dataset.id, true), 500);
  };
  inbox.onpointercancel = inbox.onpointerup = () => clearTimeout(timer);
  session.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
}

export function mountView(root, ctx) {
  const frame = socialFrame(root, ctx, 'snap', screen(), mountView);
  if (!frame) return;
  let presence = {};
  const paint = () => {
    if (session.data.inbox && !session.signal.aborted) paintInbox(root, session, presence);
  };
  const status = peers => {
    presence = peers;
    paint();
  };
  const session = socialSession(frame.scope, ctx, 'snap', paint, status, frame.report);
  const edit = editor(root, session, frame);
  const start = viewfinder(root, session, edit, frame);
  sendControls(root, edit, start, session, frame);
  bindInbox(root, session, frame.report);
  session.refresh().catch(frame.report);
}
