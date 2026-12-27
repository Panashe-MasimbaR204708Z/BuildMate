import data from '../data/photos.generated.json';

export interface Photo {
  widths: number[];
  width: number;
  height: number;
  alt: string;
  source: string;
}

const photos = data.photos as Record<string, Photo>;

export function getPhoto(key: string): Photo {
  const photo = photos[key];
  if (!photo) throw new Error(`Unknown photo key: ${key}`);
  return photo;
}

export function allPhotos(): Array<[string, Photo]> {
  return Object.entries(photos);
}

export const photoLicence: string = data.licence;

/** Path to one optimised file. Used by React islands that cannot read the manifest. */
export function photoSrc(key: string, width: 480 | 960 | 1600 = 480, format: 'webp' | 'avif' = 'webp'): string {
  return `/img/${key}-${width}.${format}`;
}
