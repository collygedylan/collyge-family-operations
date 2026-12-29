import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const write = (file, text) => writeFileSync(new URL(file, root), text);

export function nextVersion(previous, date, continueSeries = false) {
  const today = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', year: '2-digit', month: '2-digit', day: '2-digit'
  }).format(date).replaceAll('/', '.');
  if (previous !== '1.0.0' && !/^\d{2}\.\d{2}\.\d{2}\.\d{2}$/.test(previous)) {
    throw new Error('Unrecognized version.json stamp');
  }
  const series = continueSeries && previous !== '1.0.0' ? previous.slice(0, 8) : today;
  const count = previous.startsWith(series + '.') ? Number(previous.slice(-2)) + 1 : 1;
  if (count > 99) throw new Error('Chicago daily release limit reached');
  return series + '.' + String(count).padStart(2, '0');
}

function stampedSource(file, name, prefix, previous, version) {
  const source = read(file);
  const declaration = "const " + name + " = '" + prefix;
  const stamp = declaration + previous + "';";
  if (source.split(stamp).length !== 2) throw new Error(file + ' missing unique matching ' + name);
  return source.replace(stamp, declaration + version + "';");
}

function bump() {
  const now = new Date();
  const { version: previous, nativeBuild } = JSON.parse(read('version.json'));
  const version = nextVersion(previous, now, process.argv.includes('--continue-series'));
  const worker = stampedSource('sw.js', 'CACHE_VERSION', 'cfo-v', previous, version);
  const client = stampedSource('src/core/version-check.js', 'runningVersion', '', previous, version);
  const release = { version, nativeBuild, builtAt: now.toISOString(), channel: 'production' };
  write('sw.js', worker);
  write('src/core/version-check.js', client);
  write('version.json', JSON.stringify(release, null, 2) + '\n');
  console.log('Production release v' + version);
}

if (import.meta.main) bump();
