import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DAILY_NEURON_CAP,
  RESERVE_NEURONS,
  estimateNeurons,
  extractText,
  extractUsage,
  guessTokens,
  neuronsFor,
  parseCap,
  withinBudget,
} from '../src/lib/ai-core.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('estimateNeurons uses the published per-million rates', () => {
  close(estimateNeurons(1_000_000, 0), 9091);
  close(estimateNeurons(0, 1_000_000), 27273);
  // A typical chat: 1,800 tokens in, 300 out.
  close(estimateNeurons(1800, 300), (1800 * 9091 + 300 * 27273) / 1_000_000);
  assert.ok(estimateNeurons(1800, 300) < RESERVE_NEURONS, 'a typical call stays under the reserve');
});

test('extractText reads the chat-completions shape', () => {
  assert.equal(extractText({ choices: [{ message: { role: 'assistant', content: '  Hello there.  ' } }] }), 'Hello there.');
});

test('extractText reads content parts and the older response shape', () => {
  assert.equal(extractText({ choices: [{ message: { content: [{ type: 'text', text: 'One ' }, { type: 'text', text: 'two' }] } }] }), 'One two');
  assert.equal(extractText({ response: ' Old shape ' }), 'Old shape');
  assert.equal(extractText('plain'), 'plain');
});

test('extractText ignores reasoning and returns null when there is no answer', () => {
  assert.equal(extractText({ choices: [{ message: { content: null, reasoning_content: 'thinking...' } }] }), null);
  assert.equal(extractText({ choices: [{ message: { content: '   ' } }] }), null);
  assert.equal(extractText({ choices: [] }), null);
  assert.equal(extractText(null), null);
  assert.equal(extractText({}), null);
  assert.equal(extractText(42), null);
});

test('extractUsage reads token counts and rejects nonsense', () => {
  assert.deepEqual(extractUsage({ usage: { prompt_tokens: 120, completion_tokens: 30 } }), { prompt: 120, completion: 30 });
  assert.deepEqual(extractUsage({ usage: { input_tokens: 5, output_tokens: 7 } }), { prompt: 5, completion: 7 });
  assert.equal(extractUsage({ usage: { prompt_tokens: -1, completion_tokens: 3 } }), null);
  assert.equal(extractUsage({ usage: { prompt_tokens: 'x' } }), null);
  assert.equal(extractUsage({}), null);
});

test('neuronsFor prefers reported usage and falls back to a length estimate', () => {
  close(neuronsFor({ usage: { prompt_tokens: 1000, completion_tokens: 100 } }, 'ignored', 'ignored'), estimateNeurons(1000, 100));
  const guess = neuronsFor({}, 'a'.repeat(400), 'b'.repeat(80));
  close(guess, estimateNeurons(100, 20));
  assert.equal(guessTokens('abcd'), 1);
  assert.equal(guessTokens('abcde'), 2);
});

test('withinBudget keeps a reserve below the cap', () => {
  assert.equal(withinBudget(0, 6000), true);
  assert.equal(withinBudget(6000 - RESERVE_NEURONS, 6000), true);
  assert.equal(withinBudget(6000 - RESERVE_NEURONS + 0.01, 6000), false);
  assert.equal(withinBudget(6000, 6000), false);
});

test('parseCap accepts sensible values and never exceeds the free allocation', () => {
  assert.equal(parseCap(undefined), DEFAULT_DAILY_NEURON_CAP);
  assert.equal(parseCap('abc'), DEFAULT_DAILY_NEURON_CAP);
  assert.equal(parseCap('-5'), DEFAULT_DAILY_NEURON_CAP);
  assert.equal(parseCap('0'), DEFAULT_DAILY_NEURON_CAP);
  assert.equal(parseCap('2500'), 2500);
  assert.equal(parseCap('999999'), 10000);
});
