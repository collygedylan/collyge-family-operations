import { connectFamily, familyPhoto } from '../services/family-sync.js';
import { preparePhoto } from '../services/family-photo.js';
import { newId } from '../core/uuid.js';

export function escapeText(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function frame(root, area) {
  root.className = 'family-board';
  const pages = { kitchen: 'Kitchen', wall: 'Wall', flash: 'Flash' };
  const links = Object.entries(pages).map(([id, label]) =>
    '<a href="#' + id + '" aria-current="' + (id === area) + '">' + label + '</a>');
  root.innerHTML = '<nav>' + links.join('') + '</nav><div class="fb-status"><small role="status"></small>' +
    '<button data-act="refresh">Refresh</button></div><div data-controls></div><section data-list></section>';
  const find = selector => root.querySelector(selector);
  return { controls: find('[data-controls]'), list: find('[data-list]'), refresh: find('[data-act=refresh]'),
    status: text => { find('[role=status]').textContent = text; } };
}

function composer(flash) {
  return '<form class="fb-compose"><textarea name="body" maxlength="4000" rows="2" aria-label="Message" placeholder="' +
    (flash ? 'Add a caption' : 'What’s happening?') + '"></textarea>' +
    '<label>Share with <select name="circle_scope"></select></label>' +
    '<label>Photo<input name="photo" type="file" accept="image/*"></label>' +
    '<label class="fb-camera">Camera<input name="camera" type="file" accept="image/*" capture="environment"></label>' +
    '<button class="fb-primary">' + (flash ? 'Share for 24 hours' : 'Post to Wall') + '</button></form>';
}

function bindComposer(form, tab, save, status) {
  const { camera, photo } = form.elements;
  camera.onchange = () => { if (camera.files.length) photo.value = ''; };
  photo.onchange = () => { if (photo.files.length) camera.value = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    const body = form.elements.body.value.trim();
    const file = camera.files[0] || photo.files[0];
    if (!file && (tab === 'flash_snaps' || !body)) return status('Choose a photo or add a Wall message.');
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const row = { id: newId(), body, circle_scope: form.elements.circle_scope.value };
      if (file) status('Preparing photo…');
      if (await save(tab, [row], await preparePhoto(file))) form.reset();
    } catch (error) {
      status(error.message);
    } finally {
      button.disabled = false;
    }
  };
}

export function mountFeed(root, ctx, build) {
  const area = ctx.route.id;
  const ui = frame(root, area);
  ui.controls.innerHTML = composer(area === 'flash');
  const form = ui.controls.querySelector('form');
  const select = form.elements.circle_scope;
  const connection = connectFamily(ctx, update, ui.status);
  const render = build({ ...ui, save: connection.save });
  function update(tables, circles) {
    const previous = select.value;
    select.replaceChildren(...circles.map(name => new Option(name, name)));
    if (circles.includes(previous)) select.value = previous;
    render(tables, circles);
  }
  ui.refresh.onclick = connection.refresh;
  bindComposer(form, area === 'wall' ? 'wall_posts' : 'flash_snaps', connection.save, ui.status);
  connection.start();
}

export function loadPhotos(host, area, signal, status) {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      showPhoto(target);
    }
  });
  async function showPhoto(target) {
    try {
      const src = await familyPhoto(area, target.dataset.photo);
      if (target.isConnected && !signal.aborted) target.src = src;
    } catch (error) {
      if (!signal.aborted && target.isConnected) status('Photo unavailable (' + error.message + ').');
    }
  }
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  return () => {
    observer.disconnect();
    for (const image of host.querySelectorAll('img[data-photo]:not([src])')) observer.observe(image);
  };
}
