// Dev helper: downloads Pexels candidates by id and builds a labelled contact sheet.
// Usage: node scripts/contact-sheet.mjs 12278576 8817831 ...
import sharp from 'sharp';
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const ids = process.argv.slice(2);
const dir = 'assets-src/_candidates';
await mkdir(dir, { recursive: true });

const tiles = [];
for (const id of ids) {
  const file = path.join(dir, `${id}.jpg`);
  try {
    await access(file);
  } catch {
    const res = await fetch(`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`);
    if (!res.ok) { console.log(`skip ${id}: ${res.status}`); continue; }
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  const buf = await sharp(file).resize(300, 220, { fit: 'cover' }).jpeg({ quality: 70 }).toBuffer();
  const label = Buffer.from(`<svg width="300" height="24"><rect width="300" height="24" fill="#1C1B19"/><text x="8" y="17" font-size="14" fill="#fff" font-family="Arial">${id}</text></svg>`);
  tiles.push(await sharp({ create: { width: 300, height: 244, channels: 3, background: '#fff' } })
    .composite([{ input: buf, top: 0, left: 0 }, { input: label, top: 220, left: 0 }]).jpeg().toBuffer());
}
const cols = 4;
const rows = Math.ceil(tiles.length / cols);
const sheet = sharp({ create: { width: cols * 304, height: rows * 248, channels: 3, background: '#fff' } })
  .composite(tiles.map((input, i) => ({ input, left: (i % cols) * 304, top: Math.floor(i / cols) * 248 })));
await sheet.jpeg({ quality: 75 }).toFile(path.join(dir, 'sheet.jpg'));
console.log('sheet written', tiles.length);
