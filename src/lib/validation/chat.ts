import { z } from 'zod';
import { MAX_HISTORY_TURNS } from '../chat-core';

export const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(1500),
      }),
    )
    .min(1)
    .max(MAX_HISTORY_TURNS + 1),
});
