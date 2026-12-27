import { z } from 'zod';
import { CATEGORIES } from '../categories';
import type { ProductInput } from '../db/products-admin';

const categorySlugs = CATEGORIES.map((c) => c.slug) as [string, ...string[]];

/** Parses "Label: value" lines into spec pairs. */
export function parseSpecs(text: string): Array<[string, string]> | null {
  const rows: Array<[string, string]> = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const i = trimmed.indexOf(':');
    if (i < 1) return null;
    const label = trimmed.slice(0, i).trim();
    const value = trimmed.slice(i + 1).trim();
    if (!label || !value || label.length > 40 || value.length > 80) return null;
    rows.push([label, value]);
  }
  return rows.length <= 12 ? rows : null;
}

export function specsToText(specs: Array<[string, string]>): string {
  return specs.map(([k, v]) => `${k}: ${v}`).join('\n');
}

const priceRe = /^\d{1,6}(\.\d{1,2})?$/;

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(120, 'Keep the name under 120 characters.'),
  slug: z
    .string()
    .trim()
    .min(2, 'Enter a web address.')
    .max(80, 'Keep the address under 80 characters.')
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens.'),
  category: z.enum(categorySlugs, { error: 'Choose a category.' }),
  summary: z.string().trim().min(5, 'Write a short summary.').max(200, 'Keep the summary under 200 characters.'),
  description: z.string().trim().min(10, 'Write a description.').max(1200, 'Keep the description under 1200 characters.'),
  price: z.string().trim().regex(priceRe, 'Enter a price such as 12.50.'),
  unit: z.string().trim().min(1, 'Enter a unit, for example each.').max(30, 'Keep the unit under 30 characters.'),
  specs: z.string().max(1500, 'Too much text in the specification.'),
  imageKey: z.string().min(1, 'Choose a photo.'),
  volume: z
    .string()
    .trim()
    .regex(/^(\d{1,4}(\.\d{1,3})?)?$/, 'Enter cubic feet such as 0.292, or leave blank.'),
  sortOrder: z.string().trim().regex(/^\d{1,3}$/, 'Enter a whole number from 0 to 999.'),
});

export type ProductFormValues = Record<keyof z.infer<typeof productFormSchema>, string> & {
  isFeatured: boolean;
  isActive: boolean;
};

export function readProductForm(form: FormData): ProductFormValues {
  const get = (k: string) => String(form.get(k) ?? '');
  return {
    name: get('name'),
    slug: get('slug'),
    category: get('category'),
    summary: get('summary'),
    description: get('description'),
    price: get('price'),
    unit: get('unit'),
    specs: get('specs'),
    imageKey: get('imageKey'),
    volume: get('volume'),
    sortOrder: get('sortOrder'),
    isFeatured: form.get('isFeatured') === 'on',
    isActive: form.get('isActive') === 'on',
  };
}

export type ProductParse =
  | { ok: true; input: ProductInput }
  | { ok: false; errors: Partial<Record<keyof ProductFormValues, string>> };

export function parseProductForm(values: ProductFormValues, validPhotoKeys: string[]): ProductParse {
  const result = productFormSchema.safeParse(values);
  const errors: Partial<Record<keyof ProductFormValues, string>> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0] as keyof ProductFormValues;
      errors[key] ??= issue.message;
    }
  }
  const specs = parseSpecs(values.specs);
  if (specs === null && !errors.specs) errors.specs = 'Use one "Label: value" per line, up to 12 lines.';
  if (!validPhotoKeys.includes(values.imageKey) && !errors.imageKey) errors.imageKey = 'Choose a photo from the list.';
  if (!result.success || Object.keys(errors).length || specs === null) return { ok: false, errors };

  const d = result.data;
  const [dollars = '0', cents = ''] = d.price.split('.');
  return {
    ok: true,
    input: {
      slug: d.slug,
      name: d.name,
      category: d.category as ProductInput['category'],
      summary: d.summary,
      description: d.description,
      priceCents: Number(dollars) * 100 + Number(cents.padEnd(2, '0')),
      unit: d.unit,
      specs,
      imageKey: d.imageKey,
      volumeCuft: d.volume === '' ? null : Number(d.volume),
      isFeatured: values.isFeatured,
      isActive: values.isActive,
      sortOrder: Number(d.sortOrder),
    },
  };
}
