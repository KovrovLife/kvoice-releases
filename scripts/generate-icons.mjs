import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import fs from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve('build');
const src = path.join(out, 'logo-source.png');
await fs.mkdir(out, { recursive: true });

const S = 1024;
const raw = Buffer.alloc(S * S * 4);
const c = S / 2;
const r = S / 2 - 4;

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const dx = x - c + 0.5;
    const dy = y - c + 0.5;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const alpha = dist <= r - 1 ? 255 : dist >= r + 1 ? 0 : Math.round((r + 1 - dist) * 127.5);
    const idx = (y * S + x) * 4;
    raw[idx] = 255;
    raw[idx + 1] = 255;
    raw[idx + 2] = 255;
    raw[idx + 3] = alpha;
  }
}

const mask = await sharp(raw, { raw: { width: S, height: S, channels: 4 } }).png().toBuffer();

// 1220 слегка приближает картинку, чтобы космонавт заполнял весь круг без широких пустых краёв
const resized = await sharp(src)
  .resize(1220, 1220, { fit: 'cover' })
  .extract({ left: 98, top: 98, width: S, height: S })
  .ensureAlpha()
  .toBuffer();

const master = await sharp(resized)
  .composite(Array.of({ input: mask, blend: 'dest-in' }))
  .png()
  .toBuffer();

const render = (size) => sharp(master).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();

await fs.writeFile(path.join(out, 'icon.png'), await render(512));
await fs.writeFile(path.join(out, 'tray.png'), await render(32));
await fs.mkdir(path.resolve('src/assets'), { recursive: true });
await fs.writeFile(path.resolve('src/assets/logo.png'), await render(256));

const sizes = new Array(16, 24, 32, 48, 64, 128, 256);
const pngs = await Promise.all(sizes.map(render));
await fs.writeFile(path.join(out, 'icon.ico'), await pngToIco(pngs));
console.log('Готово! Круглые иконки обновлены.');
