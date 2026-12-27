import { execFile, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { get } from 'node:https';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const script = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const run = promisify(execFile);
const stamp = /^\d{2}\.\d{2}\.\d{2}\.\d{2}$/;
const endpoint = 'https://collygedylan.github.io/collyge-family-operations/version.json';

async function git(...args) {
  const result = await run('git', args, { cwd: root, windowsHide: true, encoding: 'utf8' });
  return result.stdout.trimEnd();
}

function liveStatus(status, body) {
  if (status !== 'HTTP 200') return status;
  try {
    const { version } = JSON.parse(body);
    return status + (stamp.test(version) ? '  ' + version : ' (invalid version)');
  } catch {
    return status + ' (invalid JSON)';
  }
}

function liveVersion() {
  return new Promise(resolveLive => {
    const signal = AbortSignal.timeout(750);
    const request = get(endpoint + '?t=' + Date.now(), { signal, agent: false }, response => {
      const status = 'HTTP ' + response.statusCode;
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('error', () => resolveLive(status + ' (read failed)'));
      response.on('end', () => resolveLive(liveStatus(status, body)));
    });
    request.on('error', () => resolveLive(signal.aborted ? 'Timed out' : 'Unavailable'));
  });
}

function subject(line) {
  const ascii = line.replace(/[^ -~]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/file:\/\/|[a-z]:[\\/]|passcode|verifier|api[_ -]?key|\.env\b/i.test(ascii)) return ascii.split(' ')[0] + ' [subject omitted]';
  return ascii.length <= 106 ? ascii : ascii.slice(0, 103) + '...';
}

function recorded(value) {
  return /^\d+(?:\.\d+)?$/.test(value) ? value + ' ms' : 'Not recorded';
}

async function releaseStatus(dryRun) {
  const [json, status, log, head, names, live] = await Promise.all([
    readFile(new URL('../version.json', import.meta.url), 'utf8'),
    git('status', '--short'),
    git('log', '-5', '--oneline', '--no-decorate', '--no-color', '--no-show-signature'),
    git('log', '-1', '--format=%h%n%(trailers:key=AST-ms,valueonly,separator=%x20)%n%(trailers:key=Smoke-ms,valueonly,separator=%x20)'),
    git('diff-tree', '--root', '--no-commit-id', '-r', '--name-only', '-z', 'HEAD'),
    dryRun ? 'Not checked (dry run)' : liveVersion()
  ]);
  const { version } = JSON.parse(json);
  if (!stamp.test(version)) throw Error('Invalid local version.');
  const [hash, ast, smoke] = head.split(/\r?\n/);
  const changes = status ? status.split(/\r?\n/).length : 0;
  const fields = [
    ['Local version', version], ['Pages version.json', live], ['Commit', hash],
    ['AST lock (HEAD)', recorded(ast)], ['Smoke (HEAD)', recorded(smoke)],
    ['Files in HEAD', names.split('\0').filter(Boolean).length],
    ['Working tree', changes ? changes + ' changed entries' : 'Clean'],
    ['Drive', 'Not checked']
  ];
  return [
    'Collyge Family Operations', ...fields.map(([label, value]) => label.padEnd(21) + value),
    '', 'Recent commits', ...log.split(/\r?\n/).map(subject), ''
  ].join('\r\n');
}

async function main(args) {
  if (args.some(arg => !['--clip', '--dry-run'].includes(arg))) throw Error('Usage: node scripts/copy-release-status.mjs [--clip] [--dry-run]');
  const dryRun = args.includes('--dry-run');
  const text = await releaseStatus(dryRun);
  process.stdout.write(text);
  if (!args.includes('--clip') || dryRun) return;
  if (process.platform !== 'win32') throw Error('Clipboard export needs Windows. Plain text was printed above.');
  const result = spawnSync('clip', { input: text, windowsHide: true, timeout: 1000 });
  if (result.error || result.status !== 0) throw Error('clip.exe failed. Plain text was printed above.');
}

// Smoke fixtures exercise the public paste listener and the actual CLI without contacting Pages or the clipboard.
export async function checkClipboard() {
  const { default: assert } = await import('node:assert/strict');
  const { installPlainTextPasteGuard } = await import('../src/ui/cfo-custom-controls.js');
  const field = Object.assign(new EventTarget(), {
    tagName: 'TEXTAREA', selectionStart: 1, selectionEnd: 2, maxLength: -1, value: 'abc',
    setRangeText(text, start, end, mode) {
      assert.deepEqual([start, end, mode], [1, 2, 'end']);
      this.value = this.value.slice(0, start) + text + this.value.slice(end);
    }
  });
  const events = [];
  field.addEventListener('input', event => events.push(event.bubbles));
  const remove = installPlainTextPasteGuard(field);
  installPlainTextPasteGuard(field);
  function paste(text, types = ['text/plain', 'text/html']) {
    const clipboardData = { types, getData(type) {
      assert.equal(type, 'text/plain');
      return text;
    } };
    return field.dispatchEvent(Object.assign(new Event('paste', { cancelable: true }), { clipboardData }));
  }
  const csv = 'item,qty\r\n'.repeat(10000);
  assert.equal(paste(csv), false);
  assert.equal(field.value, 'a' + 'item,qty\n'.repeat(10000) + 'c');
  assert(paste('plain', ['text/plain']));
  assert.equal(paste('', ['text/html']), false);
  Object.assign(field, { tagName: 'INPUT', type: 'password', maxLength: 5, value: 'abc' });
  assert(paste('skip'));
  field.type = 'text';
  field.readOnly = true;
  assert(paste('skip'));
  field.readOnly = false;
  assert.equal(paste('a\r\nbc'), false);
  assert.equal(field.value, 'aa bc');
  remove();
  assert(paste('skip'));
  assert.deepEqual(events, [true, true]);
  const { stdout } = await run(process.execPath, [script, '--dry-run'], { cwd: root, windowsHide: true });
  assert.match(stdout, /Pages version\.json +Not checked \(dry run\)/);
  assert.match(stdout, /Recent commits\r?\n[0-9a-f]{7,} /);
  assert(['AST lock', 'Smoke', 'Working tree'].every(name => stdout.includes(name)));
  assert(stdout.trimEnd().split('\n').length < 25 && !/[^ -~\r\n]|file:\/\//i.test(stdout));
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
