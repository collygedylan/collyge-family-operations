import { mountFeed, loadPhotos, escapeText as esc } from '../ui/family-feed.js';
import { reactionFor } from '../core/family-board.js';
import { newId } from '../core/uuid.js';
import { accountName } from '../core/family-auth.js';

function reply(post, parent = '') {
  return `<form data-post="${esc(post)}" data-parent="${esc(parent)}">
    <input name="comment" maxlength="4000" required aria-label="Comment" placeholder="Write a comment">
    <button>Send</button></form>`;
}

function thread(post, comments) {
  const line = row => '<p><strong>' + esc(row.author_name) + '</strong> ' + esc(row.body) + '</p>';
  return comments.filter(row => !row.parent_id).map(row => {
    const children = comments.filter(child => child.parent_id === row.id);
    return line(row) + '<div class="fb-thread">' + children.map(line).join('') +
      '<details><summary>Reply</summary>' + reply(post, row.id) + '</details></div>';
  }).join('') + reply(post);
}

function postCard(post, data, actor) {
  const matches = row => row.post_id === post.id;
  const reactions = data.wall_reactions.filter(matches);
  const buttons = ['❤️', '👍', '😂'].map(emoji => {
    const rows = reactions.filter(row => row.reaction === emoji);
    const pressed = rows.some(row => row.author_id === actor);
    return `<button data-emoji="${emoji}" aria-pressed="${pressed}">${emoji} ${rows.length}</button>`;
  });
  const media = post.media_drive_id ? '<img data-photo="' + esc(post.id) + '" alt="Family photo">' : '';
  return `<article data-id="${esc(post.id)}"><h3>${esc(post.author_name)}</h3>
    <small>${esc(post.circle_scope)} · ${new Date(post.created_at).toLocaleString()}</small>
    <p>${esc(post.body)}</p>${media}<div class="fb-actions">${buttons.join('')}</div>
    ${thread(post.id, data.wall_comments.filter(matches))}</article>`;
}

function preserveDrafts(list, markup) {
  const drafts = new Map();
  for (const form of list.querySelectorAll('form')) {
    const input = form.elements.comment;
    drafts.set(form.dataset.parent || form.dataset.post, { value: input.value, focus: input === document.activeElement });
  }
  const photos = new Map([...list.querySelectorAll('img[src]')].map(img => [img.dataset.photo, img.src]));
  list.innerHTML = markup;
  for (const form of list.querySelectorAll('form')) {
    const draft = drafts.get(form.dataset.parent || form.dataset.post);
    if (!draft?.value && !draft?.focus) continue;
    const input = form.elements.comment;
    input.value = draft.value;
    if (form.parentElement.matches('details')) form.parentElement.open = true;
    if (draft.focus) input.focus({ preventScroll: true });
  }
  for (const img of list.querySelectorAll('img')) {
    if (photos.has(img.dataset.photo)) img.src = photos.get(img.dataset.photo);
  }
}

function wall(root, ctx, { controls, list, save, status }) {
  const filters = document.createElement('nav');
  controls.append(filters);
  const actor = accountName(ctx.state.username);
  const observe = loadPhotos(root, 'wall', ctx.signal, status);
  let scope = 'All';
  let data, scopes;
  function paint() {
    filters.innerHTML = scopes.map(name =>
      `<button aria-pressed="${scope === name}">${esc(name)}</button>`).join('');
    const posts = (data.wall_posts || []).filter(row => scope === 'All' || row.circle_scope === scope);
    const markup = posts.reverse().map(post => postCard(post, data, actor)).join('');
    preserveDrafts(list, markup || '<p>No posts here yet.</p>');
    observe();
  }
  filters.onclick = event => {
    if (!event.target.matches('button')) return;
    scope = event.target.textContent;
    paint();
  };
  list.onclick = event => {
    const emoji = event.target.dataset.emoji;
    if (!emoji) return;
    const post = event.target.closest('article').dataset.id;
    save('wall_reactions', [reactionFor(post, actor, emoji, data.wall_reactions)]);
  };
  list.onsubmit = async event => {
    event.preventDefault();
    const { post, parent } = event.target.dataset;
    const input = event.target.elements.comment;
    const row = { id: newId(), post_id: post, parent_id: parent, body: input.value.trim() };
    input.value = '';
    if (!await save('wall_comments', [row])) input.value = row.body;
  };
  return (tables, circles) => {
    data = tables;
    scopes = ['All', ...circles];
    if (!scopes.includes(scope)) scope = 'All';
    paint();
  };
}

export function mountView(root, ctx) {
  mountFeed(root, ctx, ui => wall(root, ctx, ui));
}
