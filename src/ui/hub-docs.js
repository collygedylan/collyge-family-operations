import { documentStore } from '../services/hub-docs.js';

function renderPins(root, docs, current, editable) {
  root.querySelector('form').hidden = !editable;
  const panel = root.querySelector('[data-panel]');
  panel.hidden = !current;
  root.querySelector('[data-empty]').hidden = Boolean(current);
  root.querySelector('[data-unpin]').hidden = !editable;
  const selector = panel.querySelector('select');
  selector.replaceChildren(...docs.map(doc => new Option(doc.kind + ' · ' + doc.title, doc.id)));
  const viewer = panel.querySelector('iframe');
  if (!current) {
    viewer.removeAttribute('src');
    return;
  }
  selector.value = current.id;
  viewer.title = current.title;
  if (viewer.src !== current.preview) viewer.src = current.preview;
}

export function mountDocs(root, ctx) {
  root.innerHTML = `<h2>Docs &amp; Sheets</h2>
    <p>Pin links for the family. Google sharing permissions still apply.</p>
    <form><label>Title<input name="title" maxlength="100" required></label>
      <label>Google Doc or Sheet URL<input name="url" type="url" required placeholder="https://docs.google.com/"></label>
      <button>Pin link</button></form>
    <p role="status"></p><p data-empty>No pinned documents yet.</p>
    <div data-panel hidden><label>Pinned documents<select data-view></select></label>
      <div class="hub-actions"><button data-view data-open>Open Full Screen</button>
      <button data-unpin>Unpin link</button></div>
      <iframe loading="lazy" referrerpolicy="no-referrer" title="Document preview"></iframe></div>`;
  const store = documentStore(ctx, (...args) => renderPins(root, ...args));
  const form = root.querySelector('form');
  const note = root.querySelector('[role=status]');
  const remove = root.querySelector('[data-unpin]');
  async function update(unpin) {
    if (remove.disabled) return;
    remove.disabled = form.querySelector('button').disabled = true;
    note.textContent = 'Saving to Sheets…';
    try {
      if (unpin) await store.remove();
      else await store.save(Object.fromEntries(new FormData(form)));
      if (!unpin) form.reset();
      note.textContent = unpin ? 'Link unpinned.' : 'Link pinned.';
    } catch (error) {
      note.textContent = error.message;
    } finally {
      remove.disabled = form.querySelector('button').disabled = false;
    }
  }
  root.querySelector('select').onchange = event => store.select(event.target.value);
  root.querySelector('[data-open]').onclick = () => store.open().catch(error => { note.textContent = error.message; });
  remove.onclick = () => update(true);
  form.onsubmit = event => {
    event.preventDefault();
    update(false);
  };
}
