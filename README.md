# BuildMate

A demo online store and business system for a fictional building-supplies company. Portfolio project. All products, prices, people and orders are sample data.

**Stack:** Astro 7, React islands, TypeScript (strict), Tailwind CSS 4, Cloudflare Workers, D1, Motion, Phosphor Icons.
Later phases add Workers AI, Stripe test mode and Resend.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Home, products, product page, cart, colour picker, contact form | Done |
| 2 | Demo admin login, product and content management, test checkout | Not started |
| 3 | Daily sales summary, printable invoices (ft³ to m³) | Not started |
| 4 | Chatbot, AI product descriptions, email previews | Not started |

## Run locally

```powershell
npm install
copy .dev.vars.example .dev.vars   # local-only values, never committed
npm run db:migrate                 # create tables in the local D1 database
npm run db:seed                    # load sample products
npm run dev                        # http://localhost:4321
```

Other commands:

| Command | What it does |
|---|---|
| `npm run check` | Generate Worker types, then typecheck Astro and TypeScript |
| `npm run build` / `npm run preview` | Production build, then run it in the Workers runtime |
| `npm run db:reset` | Clear products, messages and rate-limit counters, then reseed (local) |
| `npm run db:reset:remote` | The same against the deployed D1 database |
| `npm run images` | Re-create optimised photos from `assets-src/photos.json` |
| `node scripts/e2e.mjs [base]` | Browser checks (needs Chrome and a running server) |
| `node scripts/a11y.mjs [base]` | axe-core WCAG A/AA scan of every page |
| `node scripts/test-contact.ps1` | API checks for the contact endpoint |

Sample products live in `seed/products.json`. Edit that file, then run `npm run db:reset`.

## Deploy (Cloudflare free plan)

```powershell
npx wrangler login
npx wrangler d1 create buildmate          # copy the database_id into wrangler.jsonc
npm run db:migrate:remote
npm run db:reset:remote
npx wrangler secret put IP_HASH_SALT      # any long random string
npm run deploy
```

## Free-plan limits this design respects

| Service | Limit | How the project stays under it |
|---|---|---|
| Workers | 100,000 requests/day, 10 ms CPU per request | Cart, colour picker, contact and cart pages are prerendered. Only product pages and the API use the Worker. |
| D1 | Checked before Phase 2 | Phase 1 reads about two queries per product page. |
| Workers AI | 10,000 Neurons/day | Phase 4: model chosen from the free plan, with a daily budget guard. |
| Resend | 100 emails/day, 3,000/month | Phase 4: per-visitor and global daily caps. |

## Design system

- **Colour:** charcoal `#1C1B19`, warm white `#F7F4EF`, stone `#D8D2C7`, burnt orange `#D35F2D` (the only accent). Tokens are in `src/styles/global.css`.
- **Contrast:** ember on warm white is 3.5:1, so it is used for large text, marks, rules and focus rings. Button text is charcoal on ember at 19 px bold, which meets the 3:1 large-text rule (4.46:1 measured). Small body text is always charcoal or the muted tint (6.1:1).
- **Type:** Bricolage Grotesque for headings, Inter for body, both self-hosted through Fontsource. Fluid scale defined as `text-display`, `text-h1` to `text-h3`, `text-lead`, `label`.
- **Icons:** Phosphor, regular weight only.
- **Motion:** the Motion library handles scroll reveals, the cart drawer, the colour change and the add-to-cart message. Astro view transitions handle page changes. With `prefers-reduced-motion`, reveals are shown immediately and transitions are off.

## Security notes

- Secrets go in `.dev.vars` (ignored by Git) locally and in Wrangler secrets when deployed. `.dev.vars.example` holds placeholders only.
- `POST /api/contact` validates input with Zod on the server, checks the request origin and content type, limits bodies to 10 KB, hashes client IPs with a secret salt before storing counters, and limits each visitor to 5 messages per hour and the site to 200 per day.
- The cart lives in the browser. Prices in it are display values only. Checkout in Phase 2 will recalculate totals on the server from the database.
- Security headers come from `public/_headers` (static pages) and `src/middleware.ts` (Worker responses).

## Photography

Photos come from Pexels (Pexels License), are stored in `assets-src/photos`, and are resized to AVIF and WebP in `public/img`. Source links are on the `/credits` page and in `assets-src/photos.json`. Photographer names are on each Pexels page and are not stored in this repository yet.

## Known notes

- `npm audit` reports advisories in Astro's build-time dependencies (for example `svgo` and `domutils`). They do not ship in the Worker bundle. Check again before each phase.
- Product photos are illustrative. Several products in a category share a photo.
