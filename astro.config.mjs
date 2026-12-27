import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// Pages are prerendered by default. Pages and API routes that read the database
// or the request opt out with `export const prerender = false`.
export default defineConfig({
  adapter: cloudflare({
    // Photos are optimised ahead of time by scripts/optimise-images.mjs.
    imageService: 'passthrough',
  }),
  integrations: [react()],
  // /cart rather than /cart/, so static pages are served without a redirect.
  trailingSlash: 'never',
  build: { format: 'file' },
  session: false,
  security: { checkOrigin: true },
  vite: {
    plugins: [tailwindcss()],
  },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
});
