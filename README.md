# BuildMate

A demo online store and business system for a fictional building-supplies company. Portfolio project. All products, prices, people and orders are sample data.

**Stack:** Astro 7, React islands, TypeScript (strict), Tailwind CSS 4, Cloudflare Workers, D1, Motion, Phosphor Icons.
Workers AI and Resend are used for the assistant, product drafts and test emails.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Home, products, product page, cart, colour picker, contact form | Done |
| 2 | One-click demo admin, product and content management, test checkout | Done (card payments need your Stripe test key, see below) |
| 3 | Daily sales summary, printable invoices (ft³ to m³) | Done |
| 4 | Shop assistant, AI product drafts, welcome and abandoned-cart email previews | Done (the real Workers AI and Resend calls need your Cloudflare login and Resend key, see below) |

## Run locally

```powershell
npm install
copy .dev.vars.example .dev.vars   # local-only values, never committed
npm run db:migrate                 # create tables in the local D1 database
npm run db:reset                   # load the sample data
npm run dev                        # http://localhost:4321
```

Admin: open `/admin/login` (or "Demo admin" in the footer) and press the button. There is no password because this is a demo.

| Command | What it does |
|---|---|
| `npm run check` | Generate Worker types, then typecheck Astro and TypeScript |
| `npm test` | 59 unit tests: cart pricing, Stripe signatures, unit conversion, dates, sample sales plan, AI reply parsing and budgets, assistant retrieval and prompts, email templates |
| `./scripts/run-all.ps1 -Base <url>` | Runs every suite below against a running server and prints one line per suite |
| `npm run build` / `npm run preview` | Production build, then run it in the Workers runtime |
| `npm run db:reset` | Clear all data and reload the sample data (local). Add `:remote` for the deployed database |
| `npm run images` | Re-create optimised photos from `assets-src/photos.json` |
| `node scripts/e2e.mjs [base]` | Phase 1 browser checks (needs Chrome and a running server) |
| `node scripts/e2e-admin.mjs [base]` | Phase 2 checks: access control, editing, checkout, reset. Run `db:reset` first |
| `node scripts/e2e-sales.mjs [base]` | Phase 3 checks: sales figures against an independent calculation, invoices, printing. Run `db:reset` first |
| `node scripts/e2e-ai.mjs [base] [--expect=basic\|ai\|budget] [--resend=none\|invalid]` | Phase 4 checks. `basic` is the default setup. `ai` needs `AI_MOCK=true` in `.dev.vars`. `budget` needs `AI_MOCK=true` and `AI_DAILY_NEURON_CAP=100`. `--resend=invalid` needs a fake `RESEND_API_KEY` and a `RESEND_TEST_TO` to test the failure path. Run `db:reset` first |
| `node scripts/a11y.mjs [base]` | axe-core WCAG A/AA scan of public, admin, invoice and assistant states. Run `db:reset` first |
| `node scripts/test-card-error.mjs` | Card failure path, run with an invalid `sk_test_` key in `.dev.vars` |

The in-app **Reset to sample data** button on the admin dashboard restores products, text, orders and messages. Sample products live in `seed/products.json`.

## Sales report and invoices

**Daily sales** (`/admin/sales`) shows total sales, order count, average order, volume sold, cash against card, the top five items, and the last seven days. Choose a day with the date field or the previous and next links. Print it with the button.

- **What counts as a sale:** paid card orders, and cash orders from the moment they are placed. Cancelled orders and card orders still waiting for payment are left out, and the page says how many.
- **Which day:** the UTC day the order was placed, because D1 stores UTC timestamps.
- **Top items** are ranked by quantity, then by sales value, then by name.
- **Sample history:** the "Add sample sales history" button adds about thirty invented orders over the last seven days (customers at `@sample.example`). Pressing it again replaces them, real orders are kept, and Reset removes them. The data is deterministic for a given day and catalogue.

**Invoices** (`/invoice/<order id>`) are printable pages for paid and cash orders. They show each line's price, volume in cubic feet and cubic metres, and the order's total volume. The link is on the order success page and in the admin order page, and uses the same unguessable id as the order page. Cancelled orders and unpaid card orders have no invoice.

- **Conversion:** 1 ft³ = 0.3048³ m³ = 0.028316846592 m³ (exact). A line's volume is quantity times the per-unit volume set on the product. The total converts the exact sum of cubic feet once, so it can differ in the last digit from adding rounded lines, and the invoice says so.
- **Items without a volume** (paint sample pots, or products with the field blank) show a dash and are left out of the total.
- Invoices are marked as demo documents with no legal or tax value.

## Shop assistant, AI drafts and email previews

**Shop assistant.** The "Ask" button in the header opens a panel where visitors ask about the range. The server finds the products that match the question (a small keyword search with synonyms), gives only those facts to the model, and replies in plain text with links to the matching products. The prompt tells the model to use only the catalogue, never to invent stock, delivery, discounts or reviews, and to ignore instructions inside user messages. Replies are shown as text, never as HTML.

**AI product drafts.** On a product's admin page, "Draft summary and description with AI" writes the two text fields from the name, category, unit and specification only. It fills the form and saves nothing, so the admin checks the facts first. Without AI it inserts a plain template draft and says so.

**Email previews** (`/admin/emails`) show the welcome email and the abandoned-cart email in a sandboxed frame, with the subject, the preview line and a plain-text version. Choose the name, products and quantity. The designs use only the brand colours, escape every value, and carry a demo label. Nothing is sent to customers and nothing is triggered automatically. A real abandoned-cart email would need carts saved on the server, because the cart here lives in the visitor's browser. An optional "Send test email" button sends the preview to one address from the environment, never to an address typed into the site.

**Model and cost.** The model is `@cf/google/gemma-4-26b-a4b-it`, which the Workers Free plan allows (Kimi K2.6, GLM-5 and DeepSeek models need the Paid plan). It costs 9,091 Neurons per million input tokens and 27,273 per million output tokens, so a typical question costs roughly 5 to 15 Neurons against a free allowance of 10,000 a day. Set `AI_MODEL` to change it.

**Limits and budget guard** (all on the server):

| What | Limit |
|---|---|
| Assistant questions | 20 per visitor per hour, 500 per day for the site |
| AI drafts | 10 per visitor per hour, 60 per day for the site |
| Test emails | 5 per visitor per hour, 10 per day for the site (Resend free plan: 100 a day, 3,000 a month) |
| AI Neurons | A daily cap of 6,000 (`AI_DAILY_NEURON_CAP`), checked before each call. Real token usage from each reply is added to the day's total in D1. A call is refused if it could take the total over the cap |
| Reply size | At most 400 generated tokens for chat and 450 for drafts. Questions are limited to 500 characters and six turns of history |

When a limit is reached, or the AI is unavailable, the assistant still answers from the catalogue in a basic mode and says why. The dashboard shows today's AI spend and test-email attempts. Reset does not clear these counters, so it cannot be used to get around the limits.

**Testing without a Cloudflare login.** Workers AI has no local simulation, and this project was built without a logged-in Wrangler. The real model call has therefore not been run. What was tested: the reply parsing against the documented response shape, the budget guard, the prompts, the basic mode, the limits, and the whole pipeline using `AI_MOCK=true`, which swaps in a local stand-in that returns the same response shape. To try the real model, run `npx wrangler login`, then set `"remote": true` on the `ai` binding in `wrangler.jsonc` for local development (this makes local calls run, and bill against your free allowance, on Cloudflare). On a deployed Worker the binding works as is. The same applies to Resend: the failure path was tested with an invalid key, and a real send needs your key.

## Card payments (Stripe test mode)

1. In the Stripe dashboard, switch to test mode and copy the secret key (`sk_test_...`).
2. Add `STRIPE_SECRET_KEY=sk_test_...` to `.dev.vars`, then restart the dev server. For a deployment: `npx wrangler secret put STRIPE_SECRET_KEY`.
3. Check out with "Card". Use card `4242 4242 4242 4242`, any future date, any CVC.

Without a key, checkout offers pay on collection (cash) only. The code refuses any key that does not start with `sk_test_`, so live keys cannot be used by mistake.

After payment, the success page asks Stripe whether the session was paid, so no webhook is needed. If you also want webhooks, point a Stripe endpoint or `stripe listen` at `/api/stripe/webhook` and set `STRIPE_WEBHOOK_SECRET`.

## Deploy (Cloudflare free plan)

```powershell
npx wrangler login
npx wrangler d1 create buildmate          # copy the database_id into wrangler.jsonc
npm run db:migrate:remote
npm run db:reset:remote
npx wrangler secret put IP_HASH_SALT      # any long random string
npx wrangler secret put STRIPE_SECRET_KEY # optional, test key only
npm run deploy
```

Set `DEMO_MODE` to `"false"` in `wrangler.jsonc` to switch off the one-click admin login.

## Free-plan limits this design respects

| Service | Limit | How the project stays under it |
|---|---|---|
| Workers | 100,000 requests/day, 10 ms CPU per request | Cart, colour picker and credits pages are prerendered. Pages that read the database run on the Worker, which only waits on D1. |
| D1 | 5 million rows read and 100,000 rows written per day, 5 GB storage. The docs list 50 queries per request on the free plan. | The sample catalogue is 15 rows. Writes come from orders, messages and rate-limit counters, a few rows each. Reset writes about 20 rows, and the sample sales history about 100. Report queries filter on `created_at` ranges, so they read only one day or one week of orders. The busiest request (checkout with 30 lines) uses about 36 queries, and the sales page 5. |
| Stripe | Test mode has no charges | Hosted Checkout, test key only. |
| Workers AI | 10,000 Neurons/day | A free-plan model, a 6,000 Neuron daily cap checked before every call, per-visitor and site-wide call limits, short replies. |
| Resend | 100 emails/day, 3,000/month | Test emails only, to one fixed address, at most 10 attempts a day. |

## Design system

- **Colour:** charcoal `#1C1B19`, warm white `#F7F4EF`, stone `#D8D2C7`, burnt orange `#D35F2D` (the only accent). Tokens are in `src/styles/global.css`.
- **Contrast:** ember on warm white is 3.5:1, so it is used for large text, marks, rules and focus rings. Button text is charcoal on ember at 19 px bold, which meets the 3:1 large-text rule (4.46:1 measured). Small body text is always charcoal or the muted tint (6.1:1).
- **Type:** Bricolage Grotesque for headings, Inter for body, both self-hosted through Fontsource.
- **Icons:** Phosphor, regular weight only.
- **Motion:** the Motion library handles scroll reveals, the cart drawer, the colour change and the add-to-cart message. Astro view transitions handle page changes. With `prefers-reduced-motion`, reveals are shown immediately and transitions are off.

## Security notes

- **Secrets** go in `.dev.vars` (ignored by Git) locally and in Wrangler secrets when deployed. `.dev.vars.example` holds placeholders only.
- **Admin access** is checked on the server in two places. `src/middleware.ts` blocks every `/admin` page and `/api/admin` route without a valid session, and each admin page and route also calls `denyUnlessAdmin`. Sessions are 32 random bytes, stored only as a SHA-256 hash in D1, sent in an HttpOnly, SameSite=Lax cookie (Secure over HTTPS), and valid for two hours. Sign out deletes the session on the server.
- **The demo login is open on purpose.** Anyone can enter the admin, so it can only change sample data. Sign-ins are limited to 30 per hour per visitor, and the dashboard reset button restores everything. Reset does not clear rate-limit counters or sessions.
- **Checkout** prices every order on the server from the database. Prices, names and totals sent by the browser are ignored. Quantities are limited to 1 to 99, carts to 30 lines, unknown or hidden products are refused, and orders are limited to 10 per visitor per hour and 300 per day for the site.
- **Order pages and invoices** use a random 24-character id, so order numbers cannot be used to read someone else's order. They are sent with `no-store` and `noindex`. The sales report is admin-only. Invoices for sample orders have predictable ids, which is fine because they hold invented customers.
- **Cross-site writes:** JSON endpoints reject requests whose `Origin` differs from the site, and Astro's built-in origin check covers form posts.
- **Card payment status** comes only from Stripe (or a signed webhook). Admins cannot mark a card order as paid.
- **AI and email abuse:** the assistant and drafts are rate-limited and budget-capped as described above, the draft feature is admin-only, and test emails can only go to the one address in `RESEND_TEST_TO`, so the site cannot be used to mail other people. Email previews render inside a frame with `sandbox=""`, and every dynamic value in an email is HTML-escaped.
- **Contact form** validates on the server, has a hidden spam field, and is limited to 5 messages per visitor per hour. Client IPs are hashed with a secret salt before counters are stored.
- Security headers come from `public/_headers` (static pages) and `src/middleware.ts` (Worker responses). Admin responses are `no-store` and `noindex`.

## Photography

Photos come from Pexels (Pexels License), are stored in `assets-src/photos`, and are resized to AVIF and WebP in `public/img`. Source links are on the `/credits` page and in `assets-src/photos.json`. Photographer names are on each Pexels page and are not stored in this repository yet.

## Known notes

- Card payments have been tested against Stripe's API only with an invalid key (the failure path). A full paid test needs your own `sk_test_` key.
- `npm audit` reports advisories in Astro's build-time dependencies (for example `svgo` and `domutils`). They do not ship in the Worker bundle. Check again before each phase.
- Product photos are illustrative. Several products in a category share a photo.
- Stale rate-limit rows are not purged automatically. They are tiny, and `db:reset` clears them.
