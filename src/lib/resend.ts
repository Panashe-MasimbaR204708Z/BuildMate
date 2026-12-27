import { env } from 'cloudflare:workers';

const API = 'https://api.resend.com/emails';

/**
 * Test emails go to one fixed address from the environment, never to an address typed into the
 * site. That keeps the demo from being used to send mail to other people.
 */
export function resendConfigured(): boolean {
  return !!env.RESEND_API_KEY && !!env.RESEND_TEST_TO && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.RESEND_TEST_TO);
}

export async function sendTestEmail(mail: { subject: string; html: string; text: string }): Promise<{ ok: boolean }> {
  if (!resendConfigured()) return { ok: false };
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.RESEND_FROM || 'BuildMate Demo <onboarding@resend.dev>',
        to: [env.RESEND_TEST_TO],
        subject: `[Demo] ${mail.subject}`,
        html: mail.html,
        text: mail.text,
      }),
    });
    if (!res.ok) {
      // Log the status only. The response body can echo request details.
      console.error('Resend rejected the request', res.status);
      return { ok: false };
    }
    return { ok: true };
  } catch (error) {
    console.error('Resend request failed', error instanceof Error ? error.message : error);
    return { ok: false };
  }
}
