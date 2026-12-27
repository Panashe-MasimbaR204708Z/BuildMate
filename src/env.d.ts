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
    RESEND_API_KEY?: string;
    /** Sender for test emails. Defaults to Resend's onboarding address. */
    RESEND_FROM?: string;
    /** The only address test emails are sent to. */
    RESEND_TEST_TO?: string;
    /** Overrides the Workers AI model. */
    AI_MODEL?: string;
    /** Daily Neuron cap for AI calls. Defaults to 6000 of the 10,000 free. */
    AI_DAILY_NEURON_CAP?: string;
    /** "true" swaps Workers AI for a local stand-in. For testing only. */
    AI_MOCK?: string;
  }
}
