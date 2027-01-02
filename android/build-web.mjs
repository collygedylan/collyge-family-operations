import { build, loadEnv } from 'vite';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { apkRelease } from '../src/services/otaUpdater.ts';

function replaceOnce(source, pattern, replacement) {
  const result = source.replace(pattern, replacement);
  const duplicate = typeof pattern === 'string' ? result.includes(pattern) : pattern.test(result);
  if (source === result || duplicate) throw Error('Check native integration for ' + pattern);
  return result;
}

// Keep the PWA allowlist unchanged. The shell also permits this exact release URL.
const portalPath = 'src/services/hub-portals.js';
const portal = replaceOnce(readFileSync(portalPath, 'utf8'), 'if (!hosts.has(target.origin) ||',
  "if ((!hosts.has(target.origin) && target.href !== " + JSON.stringify(apkRelease) + ") ||");
const nativePortal = replaceOnce(portal,
  "window.open(target.href, '_blank', 'noopener,noreferrer');",
  'return openValidatedPortal(target.href);'
);

await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  base: './',
  plugins: [{
    name: 'capacitor-portals',
    load(id) {
      if (resolve(id) !== resolve(portalPath)) return null;
      return "import { openValidatedPortal } from './portalLauncher.ts';\n" + nativePortal;
    }
  }],
  build: {
    outDir: 'dist',
    lib: {
      entry: { 'src/services/hub-portals': portalPath, 'src/ui/ota-header': 'src/ui/ota-header.ts' },
      formats: ['es'],
      fileName: (_, name) => name + '.js'
    }
  }
});

// Preserve relative photo URLs and leave the web service worker out of APK updates.
const runtime = new Set(['.js', '.css', '.jpg', '.svg', '.webp']);
for (const folder of ['src', 'assets']) {
  cpSync(folder, 'dist/' + folder, {
    recursive: true,
    filter: path => resolve(path) !== resolve(portalPath) && (!extname(path) || runtime.has(extname(path)))
  });
}
for (const file of ['manifest.webmanifest', 'version.json']) cpSync(file, 'dist/' + file);

const index = readFileSync('index.html', 'utf8');
writeFileSync('dist/index.html', replaceOnce(index, 'viewport-fit=cover', 'viewport-fit=contain'));
let shell = readFileSync('src/ui/app-shell.js', 'utf8');
shell = replaceOnce(shell, /async function registerWorker\(\) \{[^]*?\n\}\s*/, '');
shell = replaceOnce(shell, 'createVersionCheck, ', '');
shell = replaceOnce(shell, /sheet\.showModal\(\);\s+release.reload\(\);/, 'release.reload();');
shell = replaceOnce(shell, /startSession\(\);\s+release.check\(\);\s+registerWorker\(\);/,
  'release.check();\n    startSession();');
const hook = "import { createNativeRelease as createVersionCheck } from './ota-header.js';\n";
writeFileSync('dist/src/ui/app-shell.js', hook + shell);

function browserKey() {
  const env = loadEnv('production', process.cwd(), ['CFO_FAMILY_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY']);
  if (/^sb_publishable_[\w-]+$/.test(env.CFO_FAMILY_PUBLISHABLE_KEY)) return env.CFO_FAMILY_PUBLISHABLE_KEY;
  const token = env.SUPABASE_ANON_KEY;
  if (token?.startsWith('eyJ')) {
    const claim = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    if (claim.role === 'anon' && claim.ref === 'rawailbbirtlsfuhjdmb') return token;
  }
  throw Error('Missing public family client configuration.');
}

await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  define: { FAMILY_PUBLIC_KEY: JSON.stringify(browserKey()) },
  build: {
    outDir: 'dist/assets',
    emptyOutDir: false,
    lib: { entry: 'android/family-client/index.js', formats: ['es'], fileName: () => 'family-client.js' },
    rolldownOptions: { output: { codeSplitting: false } }
  }
});
