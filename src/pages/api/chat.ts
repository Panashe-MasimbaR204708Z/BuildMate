import type { APIRoute } from 'astro';
import { aiAvailable, runAi } from '../../lib/ai';
import { coloursLine, loadCatalogue, mentionsColour } from '../../lib/catalogue';
import {
  basicAnswer,
  buildChatMessages,
  buildChatSystemPrompt,
  MAX_QUESTION_CHARS,
  sanitiseReply,
  scoreProducts,
  smallTalk,
} from '../../lib/chat-core';
import { CATEGORIES } from '../../lib/categories';
import { allow, hashClient } from '../../lib/ratelimit';
import { chatSchema } from '../../lib/validation/chat';

export const prerender = false;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export const POST: APIRoute = async ({ request }) => {
  if (!request.headers.get('content-type')?.includes('application/json')) return json({ error: 'Unsupported request.' }, 415);
  const raw = await request.text();
  if (raw.length > 8_000) return json({ error: 'Request too large.' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'Invalid request.' }, 422);

  const messages = parsed.data.messages;
  const last = messages[messages.length - 1]!;
  if (last.role !== 'user') return json({ error: 'The last message must be a question.' }, 422);
  if (last.content.length > MAX_QUESTION_CHARS) return json({ error: `Please keep questions under ${MAX_QUESTION_CHARS} characters.` }, 422);

  // Greetings, thanks and "what can you do" get an instant reply with no AI call and no database use.
  const chat = smallTalk(last.content);
  if (chat) return json({ reply: chat, mode: 'chat', products: [] });

  // Limits: questions per visitor per hour, and per day for the whole site.
  const client = await hashClient(request);
  const [perClient, global] = await Promise.all([
    allow({ scope: 'chat', per: 'hour', max: 20 }, client),
    allow({ scope: 'chat-all', per: 'day', max: 500 }, 'all'),
  ]);
  if (!perClient) return json({ error: 'You have asked a lot of questions. Please try again in an hour.' }, 429, { 'Retry-After': '3600' });
  if (!global) return json({ error: 'The assistant has reached its daily limit for this demo. Please try again tomorrow.' }, 429, { 'Retry-After': '3600' });

  const catalogue = await loadCatalogue();
  // Search on the question and the one before it, so "how much is it?" still finds the product.
  const previousUser = [...messages.slice(0, -1)].reverse().find((m) => m.role === 'user')?.content ?? '';
  const matches = scoreProducts(`${last.content} ${previousUser}`, catalogue);
  const products = matches.slice(0, 3).map((m) => ({ slug: m.product.slug, name: m.product.name, priceCents: m.product.priceCents, unit: m.product.unit }));

  const fallback = (notice: string) =>
    json({ reply: basicAnswer(matches, CATEGORIES.map((c) => c.name)), mode: 'basic', notice, products });

  if (!aiAvailable()) return fallback('The AI assistant is not connected, so this is a basic search of the sample range.');

  const colours = mentionsColour(last.content) ? coloursLine() : '';
  const system = buildChatSystemPrompt(matches, catalogue, colours);
  const history = messages.slice(0, -1);
  const result = await runAi('chat', buildChatMessages(system, history, last.content), 400);

  if (!result.ok) {
    return fallback(
      result.reason === 'budget'
        ? 'The assistant has used its daily AI allowance for this demo, so this is a basic search of the sample range.'
        : 'The AI assistant could not answer just now, so this is a basic search of the sample range.',
    );
  }
  return json({ reply: sanitiseReply(result.text), mode: 'ai', products });
};
