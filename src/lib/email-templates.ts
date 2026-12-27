// Email templates for the welcome and abandoned-cart previews. Pure functions with no runtime
// dependencies, so they can be unit tested. Every dynamic value is HTML-escaped.

export interface EmailProduct {
  name: string;
  slug: string;
  priceCents: number;
  unit: string;
  summary: string;
}

export interface EmailCartItem {
  name: string;
  unit: string;
  priceCents: number;
  qty: number;
}

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

const COLOURS = { charcoal: '#1C1B19', paper: '#F7F4EF', stone: '#D8D2C7', ember: '#D35F2D', muted: '#595855' };
const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function cleanName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 60);
  return n || 'there';
}

function normaliseOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

function layout(opts: { preheader: string; heading: string; bodyHtml: string; ctaLabel: string; ctaHref: string; footer: string }): string {
  const { preheader, heading, bodyHtml, ctaLabel, ctaHref, footer } = opts;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOURS.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${COLOURS.paper};">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOURS.paper};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${COLOURS.paper};font-family:${FONT};color:${COLOURS.charcoal};">
<tr><td style="background:${COLOURS.charcoal};color:${COLOURS.stone};padding:10px 24px;font-size:13px;line-height:18px;"><strong style="color:${COLOURS.paper};">Demo email.</strong> BuildMate is a fictional company. Nothing here can be bought.</td></tr>
<tr><td style="padding:32px 24px 8px 24px;font-size:26px;line-height:30px;font-weight:700;letter-spacing:-0.5px;">BuildMate<span style="color:${COLOURS.ember};">.</span></td></tr>
<tr><td style="padding:8px 24px 0 24px;border-bottom:2px solid ${COLOURS.charcoal};font-size:1px;line-height:1px;">&nbsp;</td></tr>
<tr><td style="padding:32px 24px 8px 24px;font-size:34px;line-height:36px;font-weight:700;letter-spacing:-1px;">${escapeHtml(heading)}</td></tr>
<tr><td style="padding:8px 24px 0 24px;font-size:16px;line-height:25px;">${bodyHtml}</td></tr>
<tr><td style="padding:28px 24px 8px 24px;"><a href="${escapeHtml(ctaHref)}" style="display:inline-block;background:${COLOURS.ember};color:${COLOURS.charcoal};font-size:18px;font-weight:700;line-height:22px;text-decoration:none;padding:15px 28px;border-radius:2px;">${escapeHtml(ctaLabel)}</a></td></tr>
<tr><td style="padding:40px 24px 32px 24px;font-size:13px;line-height:20px;color:${COLOURS.muted};border-top:1px solid ${COLOURS.stone};">${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

const FOOTER =
  'You are seeing a preview of an email that BuildMate, a fictional company, could send. Nothing is sent to customers in this demo.';

export function renderWelcomeEmail(input: { name: string; origin: string; products: EmailProduct[] }): RenderedEmail {
  const name = cleanName(input.name);
  const origin = normaliseOrigin(input.origin);
  const subject = 'Welcome to BuildMate (demo)';
  const preheader = 'A short tour of the range, and where to start.';
  const rows = input.products
    .slice(0, 3)
    .map(
      (p) => `<tr><td style="padding:14px 0;border-top:1px solid ${COLOURS.stone};">
<a href="${escapeHtml(`${origin}/products/${encodeURIComponent(p.slug)}`)}" style="color:${COLOURS.charcoal};font-size:18px;line-height:23px;font-weight:700;text-decoration:underline;text-decoration-color:${COLOURS.ember};">${escapeHtml(p.name)}</a>
<div style="font-size:14px;line-height:21px;color:${COLOURS.muted};">${escapeHtml(p.summary)}</div>
<div style="font-size:15px;line-height:22px;padding-top:2px;">${escapeHtml(usd(p.priceCents))} ${escapeHtml(p.unit)}</div>
</td></tr>`,
    )
    .join('\n');
  const bodyHtml = `<p style="margin:0 0 16px 0;">Hello ${escapeHtml(name)},</p>
<p style="margin:0 0 16px 0;">Thank you for looking around. BuildMate sells timber, sheet materials, masonry, paint and fixings, and everything is laid out so you can find what you need quickly.</p>
<p style="margin:0 0 8px 0;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">A few places to start</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<p style="margin:16px 0 0 0;">Not sure about a paint colour? Try the colour picker and order a sample pot first.</p>`;
  const html = layout({ preheader, heading: `Welcome, ${name}.`, bodyHtml, ctaLabel: 'Browse the range', ctaHref: `${origin}/products`, footer: FOOTER });
  const text = [
    `Hello ${name},`,
    '',
    'Thank you for looking around. BuildMate sells timber, sheet materials, masonry, paint and fixings.',
    '',
    'A few places to start:',
    ...input.products.slice(0, 3).map((p) => `- ${p.name}, ${usd(p.priceCents)} ${p.unit}: ${origin}/products/${encodeURIComponent(p.slug)}`),
    '',
    'Not sure about a paint colour? Try the colour picker and order a sample pot first.',
    '',
    `Browse the range: ${origin}/products`,
    '',
    `${FOOTER}`,
  ].join('\n');
  return { subject, preheader, html, text };
}

export function renderAbandonedCartEmail(input: { name: string; origin: string; items: EmailCartItem[] }): RenderedEmail {
  const name = cleanName(input.name);
  const origin = normaliseOrigin(input.origin);
  const items = input.items.slice(0, 10);
  const total = items.reduce((s, i) => s + i.priceCents * i.qty, 0);
  const subject = 'You left something in your cart';
  const preheader = items.length ? `${items.length} item${items.length === 1 ? '' : 's'} saved, ${usd(total)} in total.` : 'Your cart is waiting.';
  const rows = items
    .map(
      (i) => `<tr>
<td style="padding:12px 0;border-top:1px solid ${COLOURS.stone};font-size:16px;line-height:22px;">${escapeHtml(i.name)}<div style="font-size:13px;line-height:19px;color:${COLOURS.muted};">${i.qty} × ${escapeHtml(usd(i.priceCents))} ${escapeHtml(i.unit)}</div></td>
<td align="right" style="padding:12px 0;border-top:1px solid ${COLOURS.stone};font-size:16px;line-height:22px;white-space:nowrap;vertical-align:top;">${escapeHtml(usd(i.priceCents * i.qty))}</td>
</tr>`,
    )
    .join('\n');
  const bodyHtml = `<p style="margin:0 0 16px 0;">Hello ${escapeHtml(name)},</p>
<p style="margin:0 0 16px 0;">You added these items to your cart and did not finish checking out. They are still there if you would like to pick up where you left off.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
<tr><td style="padding:14px 0 0 0;border-top:2px solid ${COLOURS.charcoal};font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">Subtotal</td>
<td align="right" style="padding:14px 0 0 0;border-top:2px solid ${COLOURS.charcoal};font-size:22px;line-height:26px;font-weight:700;">${escapeHtml(usd(total))}</td></tr>
</table>`;
  const html = layout({ preheader, heading: 'Your cart is waiting.', bodyHtml, ctaLabel: 'Return to your cart', ctaHref: `${origin}/cart`, footer: FOOTER });
  const text = [
    `Hello ${name},`,
    '',
    'You added these items to your cart and did not finish checking out:',
    ...items.map((i) => `- ${i.name}: ${i.qty} x ${usd(i.priceCents)} ${i.unit} = ${usd(i.priceCents * i.qty)}`),
    '',
    `Subtotal: ${usd(total)}`,
    '',
    `Return to your cart: ${origin}/cart`,
    '',
    FOOTER,
  ].join('\n');
  return { subject, preheader, html, text };
}
