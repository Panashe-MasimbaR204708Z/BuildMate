// Pure helpers for Workers AI calls. No runtime dependencies, so they can be unit tested.

export const DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';

/** Neurons per million tokens for the default model (Cloudflare pricing page). */
export const NEURONS_PER_M_INPUT = 9091;
export const NEURONS_PER_M_OUTPUT = 27273;

/** Daily cap, well under the 10,000 free Neurons so nothing else on the account is starved. */
export const DEFAULT_DAILY_NEURON_CAP = 6000;

/** Worst-case cost of one call, used to stop a call that could push spend over the cap. */
export const RESERVE_NEURONS = 60;

export function estimateNeurons(promptTokens: number, completionTokens: number): number {
  return (promptTokens * NEURONS_PER_M_INPUT + completionTokens * NEURONS_PER_M_OUTPUT) / 1_000_000;
}

/** Rough token count when the API does not report usage: about four characters per token. */
export function guessTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function parseCap(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : DEFAULT_DAILY_NEURON_CAP;
}

/**
 * Pulls the reply text out of a Workers AI result. Handles the OpenAI-style chat shape
 * (choices[0].message.content) and the older { response } shape. Reasoning text is never returned.
 */
export function extractText(result: unknown): string | null {
  if (typeof result === 'string') return result.trim() || null;
  if (typeof result !== 'object' || result === null) return null;
  const r = result as Record<string, unknown>;
  const choices = r.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const message = (choices[0] as { message?: { content?: unknown } } | undefined)?.message;
    const content = message?.content;
    if (typeof content === 'string') return content.trim() || null;
    if (Array.isArray(content)) {
      const text = content
        .map((part) => (typeof part === 'object' && part !== null && typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
        .join('')
        .trim();
      return text || null;
    }
    return null;
  }
  if (typeof r.response === 'string') return r.response.trim() || null;
  return null;
}

export function extractUsage(result: unknown): { prompt: number; completion: number } | null {
  if (typeof result !== 'object' || result === null) return null;
  const usage = (result as { usage?: Record<string, unknown> }).usage;
  if (!usage) return null;
  const prompt = Number(usage.prompt_tokens ?? usage.input_tokens);
  const completion = Number(usage.completion_tokens ?? usage.output_tokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion) || prompt < 0 || completion < 0) return null;
  return { prompt, completion };
}

/** Neurons used by a result, from reported usage when present, otherwise estimated from text length. */
export function neuronsFor(result: unknown, promptText: string, replyText: string): number {
  const usage = extractUsage(result);
  return usage
    ? estimateNeurons(usage.prompt, usage.completion)
    : estimateNeurons(guessTokens(promptText), guessTokens(replyText));
}

/** Can another call start without risking the cap? */
export function withinBudget(spentToday: number, cap: number): boolean {
  return spentToday + RESERVE_NEURONS <= cap;
}
