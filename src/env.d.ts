/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** True when the request carries a valid demo admin session. Set by src/middleware.ts. */
    admin: boolean;
  }
}

// Secrets that are set only when a feature is configured. See .dev.vars.example.
declare namespace Cloudflare {
  interface Env {
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
  }
}
