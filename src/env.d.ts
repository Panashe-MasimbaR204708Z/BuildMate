/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** True for a fully signed-in admin: a demo session, or an account that finished any two-factor step. Set by src/middleware.ts. */
    admin: boolean;
    /** The signed-in account, or null for the demo session and for signed-out requests. */
    adminUser: { id: number; email: string; role: 'owner' | 'admin' } | null;
    /** True when the session is the shared one-click demo session. */
    demo: boolean;
    /** True when the password was right and a two-factor code is still needed. */
    mfaPending: boolean;
  }
}

// Secrets that are set only when a feature is configured. See .dev.vars.example.
declare namespace Cloudflare {
  interface Env {
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    /** At least 32 random characters. Peppers password hashes and encrypts two-factor seeds. */
    AUTH_SECRET?: string;
    /** Needed once, to claim a new site as its owner. */
    OWNER_SETUP_CODE?: string;
    /** PBKDF2 iterations for new passwords, 10000 to 100000. */
    PASSWORD_ITERATIONS?: string;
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
