// Runs axe-core (WCAG 2.1 A/AA rules) on each page. Usage: node scripts/a11y.mjs [base]
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:4321';
const axeSource = await readFile('node_modules/axe-core/axe.min.js', 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
let total = 0;
for (const path of ['/', '/products', '/products/pine-stud-2x4-8ft', '/cart', '/colours', '/contact', '/credits']) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  // Show everything the reveal animations hide, so contrast is measured on final colours.
  await page.addStyleTag({ content: '[data-reveal]{opacity:1!important;transform:none!important}' });
  await page.evaluate(axeSource);
  const result = await page.evaluate(() =>
    // @ts-ignore
    axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }),
  );
  console.log(`${path}: ${result.violations.length} violation(s)`);
  for (const v of result.violations) {
    total++;
    console.log(`  - ${v.id} (${v.impact}): ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1] ?? ''}`);
  }
}
await browser.close();
process.exit(total ? 1 : 0);
