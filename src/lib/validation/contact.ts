import { z } from 'zod';

export const TOPICS = ['Product question', 'Quote for a project', 'Colour advice', 'Something else'] as const;

export const contactSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80, 'Keep the name under 80 characters.'),
  email: z.string().trim().max(120, 'Keep the email under 120 characters.').pipe(z.email('Enter a valid email address.')),
  topic: z.enum(TOPICS, { error: 'Choose a topic.' }),
  message: z.string().trim().min(10, 'Write at least 10 characters.').max(2000, 'Keep the message under 2000 characters.'),
  /** Honeypot. Must stay empty. */
  website: z.string().max(200).optional().default(''),
});

export type ContactInput = z.infer<typeof contactSchema>;
