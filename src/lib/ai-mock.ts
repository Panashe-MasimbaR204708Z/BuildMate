// Stand-in for Workers AI, used only when AI_MOCK is "true" (local testing without a Cloudflare
// login). It returns the same OpenAI-style shape the real model returns, so the code that
// parses replies, counts tokens and applies budgets is exercised end to end.
import { guessTokens } from './ai-core';

interface Message {
  role: string;
  content: string;
}

function respond(text: string, messages: Message[]) {
  const prompt = messages.map((m) => m.content).join('\n');
  return {
    id: 'mock',
    object: 'chat.completion',
    model: 'mock',
    choices: [{ index: 0, message: { role: 'assistant', content: text } }],
    usage: { prompt_tokens: guessTokens(prompt), completion_tokens: guessTokens(text), total_tokens: guessTokens(prompt) + guessTokens(text) },
  };
}

export function mockAiRun(messages: Message[]) {
  const system = messages.find((m) => m.role === 'system')?.content ?? '';
  const user = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  if (system.includes('You write product copy')) {
    const name = /Product name: (.+)/.exec(user)?.[1] ?? 'This product';
    return respond(
      `SUMMARY: ${name}, described from the supplied facts.\nDESCRIPTION: ${name} is listed with the specification supplied. This is mock output for local testing, not model output.`,
      messages,
    );
  }

  const first = /Most relevant products:\n- ([^|]+)\|/.exec(system)?.[1]?.trim();
  return respond(
    first
      ? `Mock reply: the closest match in the catalogue is ${first}.`
      : 'Mock reply: I could not find a close match in the catalogue.',
    messages,
  );
}
