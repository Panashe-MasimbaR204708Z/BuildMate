export const CATEGORIES = [
  {
    slug: 'timber',
    name: 'Timber',
    blurb: 'Studs, cladding and structural sections, graded and kiln dried.',
    imageKey: 'timber-stack',
  },
  {
    slug: 'sheet-materials',
    name: 'Sheet materials',
    blurb: 'Plywood, OSB and fibreboard in full sheets.',
    imageKey: 'sheet-osb',
  },
  {
    slug: 'masonry',
    name: 'Masonry',
    blurb: 'Clay brick for new walls, repairs and garden structures.',
    imageKey: 'brick-orange',
  },
  {
    slug: 'paint-finishes',
    name: 'Paint and finishes',
    blurb: 'Interior and exterior paint, primers and sealers.',
    imageKey: 'paint-orange',
  },
  {
    slug: 'fixings',
    name: 'Fixings',
    blurb: 'Screws, bolts and hangers for secure joints.',
    imageKey: 'fixings-nuts',
  },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]['slug'];

export function getCategory(slug: string) {
  return CATEGORIES.find((c) => c.slug === slug);
}

export function isCategorySlug(value: string | null | undefined): value is CategorySlug {
  return !!value && CATEGORIES.some((c) => c.slug === value);
}
