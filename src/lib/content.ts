import { env } from 'cloudflare:workers';

/** Editable text blocks. Defaults are used until an admin saves a value. */
export const CONTENT_FIELDS = {
  hero_headline: {
    label: 'Home: headline',
    hint: 'The large text at the top of the home page. The last word is shown in the accent colour.',
    default: 'Materials for people who build well.',
    max: 90,
    multiline: false,
  },
  hero_intro: {
    label: 'Home: introduction',
    hint: 'One or two sentences under the headline.',
    default:
      'Timber, sheet materials, masonry, paint and fixings. A small, carefully chosen range, shown in an editorial catalogue.',
    max: 240,
    multiline: true,
  },
  about_statement: {
    label: 'Home: statement',
    hint: 'The large paragraph in the second section.',
    default:
      'BuildMate is a fictional supplier. It exists to show how a small building-supplies business could sell online and run its day-to-day work from one system.',
    max: 300,
    multiline: true,
  },
  about_detail: {
    label: 'Home: statement detail',
    hint: 'The smaller paragraph under the statement.',
    default:
      'Everything you see is sample data: products, prices, colours and contact details. The store is real software. The company and its stock are not.',
    max: 300,
    multiline: true,
  },
  contact_email: {
    label: 'Contact: email',
    hint: 'Shown on the contact page. Use an address ending in .example.',
    default: 'hello@buildmate.example',
    max: 120,
    multiline: false,
  },
  contact_address: {
    label: 'Contact: address',
    hint: 'Shown on the contact page.',
    default: '12 Sample Yard, Exampleton',
    max: 160,
    multiline: false,
  },
} as const;

export type ContentKey = keyof typeof CONTENT_FIELDS;
export const CONTENT_KEYS = Object.keys(CONTENT_FIELDS) as ContentKey[];

export type Content = Record<ContentKey, string>;

export function defaultContent(): Content {
  return Object.fromEntries(CONTENT_KEYS.map((k) => [k, CONTENT_FIELDS[k].default])) as Content;
}

export async function getContent(): Promise<Content> {
  const content = defaultContent();
  try {
    const { results } = await env.DB.prepare('SELECT key, value FROM site_content').all<{ key: string; value: string }>();
    for (const row of results) {
      if ((CONTENT_KEYS as string[]).includes(row.key) && row.value.trim()) content[row.key as ContentKey] = row.value;
    }
  } catch {
    // Fall back to defaults if the table is missing, so the public site never breaks on content.
  }
  return content;
}

export async function saveContent(values: Partial<Content>): Promise<void> {
  const statements = Object.entries(values).map(([key, value]) =>
    env.DB.prepare(
      `INSERT INTO site_content (key, value, updated_at) VALUES (?1, ?2, datetime('now'))
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    ).bind(key, value),
  );
  if (statements.length) await env.DB.batch(statements);
}

/** Splits a headline so the final word can be styled. */
export function splitLastWord(text: string): [string, string, string] {
  const trimmed = text.trim();
  const match = trimmed.match(/^(.*?)([\p{L}\p{N}-]+)([^\p{L}\p{N}]*)$/su);
  if (!match) return [trimmed, '', ''];
  return [match[1] ?? '', match[2] ?? '', match[3] ?? ''];
}
