// Reads assets-src/photos.json, takes the originals from assets-src/photos (downloading
// from Pexels on first run), and writes AVIF + WebP at three widths to public/img.
// Also writes src/data/photos.generated.json (dimensions and credit URLs).
import sharp from 'sharp';
import { mkdir, writeFile, readFile, access, copyFile } from 'node:fs/promises';
import path from 'node:path';

const WIDTHS = [480, 960, 1600];
const manifest = JSON.parse(await readFile('assets-src/photos.json', 'utf8'));
await mkdir('assets-src/photos', { recursive: true });
await mkdir('public/img', { recursive: true });

const out = {};
for (const p of manifest.photos) {
  const original = path.join('assets-src/photos', `${p.key}.jpg`);
  try {
    await access(original);
  } catch {
    const cached = path.join('assets-src/_candidates', `${p.pexelsId}.jpg`);
    try {
      await access(cached);
      await copyFile(cached, original);
    } catch {
      const url = `https://images.pexels.com/photos/${p.pexelsId}/pexels-photo-${p.pexelsId}.jpeg?auto=compress&cs=tinysrgb&w=1600`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed for ${p.key}: ${res.status}`);
      await writeFile(original, Buffer.from(await res.arrayBuffer()));
    }
  }
  const meta = await sharp(original).metadata();
  const width = meta.width ?? 1600;
  const height = meta.height ?? 1000;
  const widths = WIDTHS.filter((w) => w <= width);
  if (!widths.length) widths.push(width);
  for (const w of widths) {
    const img = sharp(original).resize({ width: w, withoutEnlargement: true });
    await img.clone().avif({ quality: 55, effort: 4 }).toFile(path.join('public/img', `${p.key}-${w}.avif`));
    await img.clone().webp({ quality: 74 }).toFile(path.join('public/img', `${p.key}-${w}.webp`));
  }
  out[p.key] = {
    widths,
    width,
    height,
    alt: p.alt,
    source: `https://www.pexels.com/photo/${p.pexelsId}/`,
  };
  console.log(`${p.key}: ${widths.join(', ')}`);
}
await mkdir('src/data', { recursive: true });
await writeFile(
  'src/data/photos.generated.json',
  JSON.stringify({ licence: manifest.licence, photos: out }, null, 2) + '\n',
);
