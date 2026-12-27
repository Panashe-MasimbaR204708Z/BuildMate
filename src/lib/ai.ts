import { env } from 'cloudflare:workers';
import { DEFAULT_MODEL, extractText, neuronsFor, parseCap, withinBudget } from './ai-core';
import { mockAiRun } from './ai-mock';
import { getAiSpend, recordAiSpend, type AiFeature } from './db/usage';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type AiResult =
  | { ok: true; text: string; neurons: number; mock: boolean }
  | { ok: false; reason: 'unavailable' | 'budget' | 'error' | 'empty' };

const TIMEOUT_MS = 25_000;

type Runner = { run: (model: string, input: unknown) => Promise<unknown> };

function binding(): Runner | null {
  const ai = env.AI as unknown as Runner | undefined;
  return ai && typeof ai.run === 'function' ? ai : null;
}

export function aiMockEnabled(): boolean {
  return env.AI_MOCK === 'true';
}

/** True when a call could be attempted: the real binding exists, or mock mode is on. */
export function aiAvailable(): boolean {
  return aiMockEnabled() || binding() !== null;
}

export async function dailyBudget(): Promise<{ cap: number; spent: number; calls: number }> {
  const cap = parseCap(env.AI_DAILY_NEURON_CAP);
  const spend = await getAiSpend();
  return { cap, spent: spend.neurons, calls: spend.calls };
}

/**
 * Runs one chat completion with the daily Neuron guard. The guard checks the day's recorded spend
 * before the call and records the real usage after it. Callers apply their own rate limits first.
 */
export async function runAi(feature: AiFeature, messages: ChatMessage[], maxTokens: number): Promise<AiResult> {
  const mock = aiMockEnabled();
  const ai = binding();
  if (!mock && !ai) return { ok: false, reason: 'unavailable' };

  const { cap, spent } = await dailyBudget();
  if (!withinBudget(spent, cap)) return { ok: false, reason: 'budget' };

  let result: unknown;
  try {
    if (mock) {
      result = mockAiRun(messages);
    } else {
      const call = ai!.run(env.AI_MODEL || DEFAULT_MODEL, { messages, max_completion_tokens: maxTokens, temperature: 0.3 });
      result = await Promise.race([
        call,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Workers AI timed out')), TIMEOUT_MS)),
      ]);
    }
  } catch (error) {
    console.error('Workers AI call failed', error instanceof Error ? error.message : error);
    return { ok: false, reason: 'error' };
  }

  const text = extractText(result);
  const neurons = neuronsFor(result, messages.map((m) => m.content).join('\n'), text ?? '');
  await recordAiSpend(feature, neurons);
  return text ? { ok: true, text, neurons, mock } : { ok: false, reason: 'empty' };
}
