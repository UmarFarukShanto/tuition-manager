import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const root = resolve(process.cwd());
const androidRes = resolve(root, 'android/app/src/main/res');
await mkdir(resolve(root, 'icons'), { recursive: true });
const b64 = (await readFile(resolve(root, 'assets/shanto-mededu-logo.jpg.b64'), 'utf8')).trim();
const source = Buffer.from(b64, 'base64');
const background = '#10224a';

// Keep the original uploaded emblem intact; only add safe padding for launcher masks.
const foreground = await sharp({
  create: { width: 432, height: 432, channels: 4, background: { r: 16, g: 34, b: 74, alpha: 0 } }
}).composite([{
  input: await sharp(source).resize(300, 300, { fit: 'contain' }).png().toBuffer(),
  gravity: 'centre'
}]).png().toBuffer();

const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, size] of Object.entries(sizes)) {
  const dir = resolve(androidRes, 'mipmap-' + density);
  await mkdir(dir, { recursive: true });
  const icon = await sharp({ create: { width: size, height: size, channels: 3, background } })
    .composite([{ input: await sharp(source).resize(Math.round(size * 0.82), Math.round(size * 0.82), { fit: 'contain' }).png().toBuffer(), gravity: 'centre' }])
    .png().toBuffer();
  await writeFile(resolve(dir, 'ic_launcher.png'), icon);
  await writeFile(resolve(dir, 'ic_launcher_round.png'), icon);
  await writeFile(resolve(dir, 'ic_launcher_foreground.png'), await sharp(foreground).resize(Math.round(size * 2.25), Math.round(size * 2.25)).png().toBuffer());
}
const anydpi = resolve(androidRes, 'mipmap-anydpi-v26');
await mkdir(anydpi, { recursive: true });
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>`;
await writeFile(resolve(anydpi, 'ic_launcher.xml'), adaptive);
await writeFile(resolve(anydpi, 'ic_launcher_round.xml'), adaptive);
const values = resolve(androidRes, 'values');
await mkdir(values, { recursive: true });
const colorsPath = resolve(values, 'colors.xml');
let colors = '';
try { colors = await readFile(colorsPath, 'utf8'); } catch {}
if (!colors.includes('ic_launcher_background')) {
  if (colors.includes('</resources>')) colors = colors.replace('</resources>', '    <color name="ic_launcher_background">#10224a</color>\n</resources>');
  else colors = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#10224a</color>\n</resources>\n';
  await writeFile(colorsPath, colors);
}
for (const [name, size] of [['icon-192.png',192],['icon-512.png',512]]) {
  const icon = await sharp({ create: { width: size, height: size, channels: 3, background } })
    .composite([{ input: await sharp(source).resize(Math.round(size * 0.82), Math.round(size * 0.82), { fit: 'contain' }).png().toBuffer(), gravity: 'centre' }])
    .png().toBuffer();
  await writeFile(resolve(root, 'icons', name), icon);
}
console.log('Original Shanto MedEdu emblem installed as Android launcher and web app icons.');
