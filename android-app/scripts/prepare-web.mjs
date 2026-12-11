import { mkdir, copyFile, readFile, writeFile, access, cp } from 'node:fs/promises';
import { resolve } from 'node:path';

const repoRoot = resolve(process.cwd(), '..');
const webRoot = resolve(process.cwd(), 'www');
await mkdir(webRoot, { recursive: true });

for (const name of ['index.html', 'exam.html']) {
  const source = resolve(repoRoot, name);
  try { await access(source); }
  catch { throw new Error(`Required website file is missing: ${name}`); }
  await copyFile(source, resolve(webRoot, name));
}

await cp(resolve(process.cwd(), 'icons'), resolve(webRoot, 'icons'), { recursive: true });

for (const name of ['service-worker.js', 'manifest.webmanifest']) {
  await copyFile(resolve(process.cwd(), name), resolve(webRoot, name));
}

const indexPath = resolve(webRoot, 'index.html');
let html = await readFile(indexPath, 'utf8');
const boot = `
<script>
(function () {
  if (!('serviceWorker' in navigator)) return;
  function flush() {
    navigator.serviceWorker.ready.then(function (registration) {
      if (registration.active) registration.active.postMessage({ type: 'FLUSH_QUEUE' });
    }).catch(function () {});
  }
  navigator.serviceWorker.register('./service-worker.js').then(flush).catch(function (error) {
    console.warn('Offline support could not be enabled:', error);
  });
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && navigator.onLine) flush();
  });
})();
</script>
`;
if (!html.includes("register('./service-worker.js')")) {
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, boot + '</body>') : html + boot;
}
await writeFile(indexPath, html, 'utf8');
console.log('Website and exam pages copied; offline cache registration added.');
