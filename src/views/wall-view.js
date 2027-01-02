import { icon, reactionIcon } from '../ui/icons.js';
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
  const buttons = ['love', 'like', 'haha'].map(key => {
    const rows = reactions.filter(row => row.reaction === reactions[key]);
    const pressed = rows.some(row => row.author_id === actor);
    return `<button data-vote="${key}" aria-label="${key}, ${rows.length}" aria-pressed="${pressed}">${reactionIcon(key)} ${rows.length}</button>`;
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
  const photos = new Map([...list.querySelectorAll('img[data-photo][src]')].map(img => [img.dataset.photo, img.src]));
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
    const key = event.target.closest('[data-vote]')?.dataset.vote;
    const emoji = reactions[key];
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

import { mountView as login } from './wall-login.js';
import { reactions, tags, socialSession, familySession } from '../services/social-media.js';

export function socialFrame(root, ctx, mode, content, ready) {
  const sheet = './src/styles/social.css';
  if (!document.querySelector('link[href="' + sheet + '"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sheet;
    document.head.append(link);
  }
  root.className = 'social ' + mode;
  root.innerHTML = `<header><strong>Collyge ${mode === 'wall' ? 'Wall' : 'Snap'}</strong><nav>
    <a href="#wall" aria-current="${mode === 'wall'}">Wall</a>
    <a href="#snap" aria-current="${mode === 'snap'}">Snap</a></nav></header>
    <p class="social-note" role="status" aria-live="polite"></p>${content}`;
  const status = root.querySelector('.social-note');
  const report = error => {
    if (!ctx.signal.aborted) status.textContent = error?.message || 'Could not complete that action.';
  };
  const scope = familySession(ctx.state.username);
  if (!scope) {
    login(root, { ...ctx, onConnected: ready });
    return;
  }
  scope.signal.addEventListener('abort', () => root.replaceChildren(), { signal: ctx.signal });
  return { scope, report, status };
}

function composer() {
  return `<section class="story-strip"><label class="add-story"><b>+</b>Add Story
    <input hidden type="file" name="story" accept="image/*,video/*"></label><div data-stories></div></section>
    <form class="composer"><textarea name="body" maxlength="4000" rows="2" aria-label="New post"
      placeholder="What’s happening around the farm?"></textarea>
    <div class="tag-list">${tags.map((tag, i) => `<label><input type="radio" name="place"
      value="${tag}" ${i ? '' : 'checked'}><span>${tag}</span></label>`).join('')}</div>
    <div class="gallery" data-preview></div><footer>
      <label class="add-photo">+ Photos or clips<input type="file" name="files" hidden multiple accept="image/*,video/*"></label>
      <label data-pin hidden><input type="checkbox" name="pinned"> Pin Announcement</label>
      <button class="primary">Post</button></footer></form>
    <section class="feed"></section><button data-more hidden>Load earlier posts</button>
    <dialog class="viewer"></dialog>`;
}

export function highlighted(body) {
  return esc(body).replace(/(^|\s)(@[\p{L}\p{N}_-]+)/gu, '$1<mark>$2</mark>');
}

function commentTree(post, comments, people) {
  const groups = new Map();
  for (const row of comments) {
    if (!groups.has(row.parent_comment_id)) groups.set(row.parent_comment_id, []);
    groups.get(row.parent_comment_id).push(row);
  }
  function branch(parent) {
    return (groups.get(parent) || []).map(row => `<section class="thread">
      <b>${esc(people.get(row.author_id))}</b><p>${highlighted(row.body)}</p>
      <details><summary>Reply</summary>${reply(post, row.id)}</details>${branch(row.id)}</section>`).join('');
  }
  return branch(null) + reply(post);
}

function dock(rows, me) {
  const buttons = Object.keys(reactions).map(key => {
    const votes = rows.filter(row => row.reaction === key);
    const active = votes.some(row => row.user_id === me);
    const html = `<button data-react="${key}" aria-label="${key}" aria-pressed="${active}">${reactionIcon(key)}`;
    return { choice: html + '</button>', count: votes.length ? html + ' ' + votes.length + '</button>' : '' };
  });
  return `<div class="react"><button data-dock>React</button>
    <div class="reaction-dock">${buttons.map(b => b.choice).join('')}</div>
    ${buttons.map(b => b.count).join('')}</div>`;
}

function feedCard(post, data) {
  const match = row => row.post_id === post.id;
  const gallery = post.media_items.map((path, index) =>
    `<button data-photo-index="${index}">${mediaTag(path)}</button>`).join('');
  return `<article data-id="${post.id}"><header><strong>${esc(data.people.get(post.author_id))}</strong>
    <small>${post.is_pinned ? icon('pin') + ' ' : ''}${esc(post.location_tag)} · ${new Date(post.created_at).toLocaleDateString()}</small>
    </header><p>${highlighted(post.body)}</p><div class="gallery">${gallery}</div>
    ${dock(data.votes.filter(match), data.me)}
    ${commentTree(post.id, data.comments.filter(match), data.people)}</article>`;
}

function mediaTag(path) {
  const tag = path.endsWith('.webp') ? 'img' : 'video';
  return `<${tag} data-path="${esc(path)}" alt="Family media" muted playsinline preload="metadata">` +
    (tag === 'video' ? '</video>' : '');
}

function storyBar(data) {
  return data.stories.map((row, i) => {
    const name = data.people.get(row.author_id) || 'Family';
    const seen = row.cfo_story_views.some(view => view.viewer_id === data.me);
    const count = row.author_id === data.me ? ' · ' + row.cfo_story_views.length : '';
    return `<button data-story="${i}" data-seen="${seen}"><b>${esc(name[0])}</b>${esc(name.split(' ')[0])}${count}</button>`;
  }).join('');
}

function lightbox(dialog, session, report) {
  let revision = 0, timer, startX;
  const close = () => {
    revision++;
    clearTimeout(timer);
    dialog.replaceChildren();
    dialog.close();
  };
  session.signal.addEventListener('abort', close, { once: true });
  dialog.oncancel = close;
  return function show(rows, index, stories) {
    async function move(step) {
      index += step;
      const row = rows[index];
      if (!row) return close();
      const token = ++revision;
      clearTimeout(timer);
      dialog.classList.remove('playing');
      const path = stories ? row.media_path : row;
      const bars = rows.map((_, i) => '<i class="' + (i < index ? 'done' : i === index ? 'running' : '') + '"></i>');
      dialog.innerHTML = `<div class="bars">${bars.join('')}</div><button data-close aria-label="Close">×</button>
        ${mediaTag(path)}<button data-prev aria-label="Previous">‹</button><button data-next aria-label="Next">›</button>`;
      if (!dialog.open) dialog.showModal();
      const media = dialog.querySelector('[data-path]');
      media.src = await session.media(path);
      if (revision !== token) return;
      if (media.tagName === 'VIDEO') await media.play();
      else await media.decode();
      if (revision !== token || !stories) return;
      const duration = media.tagName === 'VIDEO' ? 10000 : 5000;
      timer = setTimeout(() => move(1).catch(report), duration);
      dialog.style.setProperty('--duration', duration + 'ms');
      dialog.classList.add('playing');
      await session.seen(row.id);
      await session.refresh();
    }
    dialog.onclick = event => {
      if (event.target.closest('[data-close]')) return close();
      move(event.target.closest('[data-prev]') ? -1 : 1).catch(report);
    };
    dialog.ontouchstart = event => { startX = event.touches[0].clientX; };
    dialog.ontouchend = event => {
      const dx = event.changedTouches[0].clientX - startX;
      if (Math.abs(dx) < 48) return;
      event.preventDefault();
      move(Math.sign(-dx)).catch(report);
    };
    return move(0);
  };
}

function previewFiles(form, signal) {
  const target = form.querySelector('[data-preview]');
  function clear() {
    for (const node of target.children) URL.revokeObjectURL(node.src);
    target.replaceChildren();
  }
  form.elements.files.onchange = event => {
    clear();
    for (const file of [...event.target.files].slice(0, 6)) {
      const node = document.createElement(file.type.startsWith('video/') ? 'video' : 'img');
      node.src = URL.createObjectURL(file);
      node.muted = true;
      target.append(node);
    }
  };
  signal.addEventListener('abort', clear, { once: true });
  return clear;
}

function compose(root, session, report) {
  const form = root.querySelector('.composer');
  const fields = form.elements;
  const clear = previewFiles(form, session.signal);
  form.querySelector('[data-pin]').hidden = !session.data.admin;
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.inert) return;
    form.inert = true;
    try {
      const post = { body: fields.body.value.trim(), location_tag: fields.place.value, is_pinned: fields.pinned.checked };
      await session.post(post, [...fields.files.files]);
      form.reset();
      clear();
      await session.refresh();
    } catch (error) {
      report(error);
    } finally {
      form.inert = false;
    }
  };
  const story = root.querySelector('[name=story]');
  story.onchange = () => {
    if (!story.files.length) return;
    story.disabled = true;
    session.story(story.files[0]).then(session.refresh).catch(report).finally(() => {
      story.value = '';
      story.disabled = false;
    });
  };
}

function bindFeed(root, session, report) {
  const show = lightbox(root.querySelector('dialog'), session, report);
  const feed = root.querySelector('.feed');
  let hold;
  feed.onpointerdown = event => {
    const dock = event.target.closest('[data-dock]');
    if (!dock) return;
    clearTimeout(hold);
    hold = setTimeout(() => dock.parentElement?.classList.add('expanded'), 400);
  };
  feed.onpointerup = feed.onpointercancel = () => clearTimeout(hold);
  session.signal.addEventListener('abort', () => clearTimeout(hold), { once: true });
  root.querySelector('[data-stories]').onclick = event => {
    const button = event.target.closest('[data-story]');
    if (button) show(session.data.stories, +button.dataset.story, true).catch(report);
  };
  root.querySelector('[data-more]').onclick = () => session.more().catch(report);
  feed.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const id = button.closest('article').dataset.id;
    const { react, photoIndex } = button.dataset;
    if ('dock' in button.dataset) button.parentElement.classList.toggle('expanded');
    if (react) session.react(id, react).then(session.refresh).catch(report);
    if (photoIndex != null) {
      const row = session.data.posts.find(post => post.id === id);
      show(row.media_items, Number(photoIndex), false).catch(report);
    }
  };
  feed.onsubmit = async event => {
    event.preventDefault();
    const form = event.target;
    const field = form.elements.comment;
    if (!field.value.trim() || field.disabled) return;
    field.disabled = true;
    try {
      await session.reply(form.dataset.post, form.dataset.parent || null, field.value);
      field.value = '';
      await session.refresh();
    } catch (error) {
      report(error);
    } finally {
      field.disabled = false;
    }
  };
}

function legacy(board, ctx) {
  mountFeed(board, ctx, ui => wall(board, ctx, ui));
}

export function mountView(root, ctx) {
  if (!ctx.state.username || ctx.state.preview) return legacy(root, ctx);
  const frame = socialFrame(root, { ...ctx, legacy }, 'wall', composer(), mountView);
  if (!frame) return;
  const { scope, report } = frame;
  const feed = root.querySelector('.feed');
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      session.media(entry.target.dataset.path).then(url => { entry.target.src = url; }).catch(report);
    }
  });
  function paint(data) {
    observer.disconnect();
    root.querySelector('[data-stories]').innerHTML = storyBar(data);
    root.querySelector('[data-more]').hidden = !data.more;
    preserveDrafts(feed, data.posts.map(post => feedCard(post, data)).join('') || '<p>Share the first update.</p>');
    for (const media of feed.querySelectorAll('[data-path]')) observer.observe(media);
  }
  const session = socialSession(scope, ctx, 'wall', paint, () => {}, report);
  session.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  compose(root, session, report);
  bindFeed(root, session, report);
  session.refresh().catch(report);
}
