import { build } from 'vite';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

function replaceOnce(source, pattern, replacement) {
  const result = source.replace(pattern, replacement);
  const duplicate = typeof pattern === 'string' ? result.includes(pattern) : pattern.test(result);
  if (source === result || duplicate) throw Error('Check native integration for ' + pattern);
  return result;
}

// Pages serves plain JS. Substitute only the final window call in the native bundle.
const portalPath = 'src/services/hub-portals.js';
const portal = readFileSync(portalPath, 'utf8');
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
      entry: portalPath,
      formats: ['es'],
      fileName: () => portalPath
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
const shell = readFileSync('src/ui/app-shell.js', 'utf8');
const entry = replaceOnce(shell, /async function registerWorker\(\) \{[^]*?\n\}\s*/, '');
writeFileSync('dist/src/ui/app-shell.js', replaceOnce(entry, 'registerWorker();', ''));
