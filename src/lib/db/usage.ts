import { env } from 'cloudflare:workers';
import { todayUtc } from '../dates';

export type AiFeature = 'chat' | 'draft';

export interface AiSpend {
  calls: number;
  neurons: number;
}

export async function getAiSpend(day: string = todayUtc()): Promise<AiSpend> {
  const row = await env.DB.prepare(
    'SELECT COALESCE(SUM(calls), 0) AS calls, COALESCE(SUM(neurons), 0) AS neurons FROM ai_usage WHERE day = ?1',
  )
    .bind(day)
    .first<{ calls: number; neurons: number }>();
  return { calls: row?.calls ?? 0, neurons: row?.neurons ?? 0 };
}

export async function recordAiSpend(feature: AiFeature, neurons: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO ai_usage (day, feature, calls, neurons) VALUES (?1, ?2, 1, ?3)
     ON CONFLICT (day, feature) DO UPDATE SET calls = calls + 1, neurons = neurons + excluded.neurons`,
  )
    .bind(todayUtc(), feature, neurons)
    .run();
}

/** Test emails sent today, read from the same counter the send limit uses. */
export async function getEmailsSentToday(): Promise<number> {
  const row = await env.DB.prepare(`SELECT count FROM rate_limits WHERE key = 'email-all:all' AND window = ?1`)
    .bind(todayUtc())
    .first<{ count: number }>();
  return row?.count ?? 0;
}
